import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import type {
  labelCatalogRpc,
  markWorkspaceRpc,
  ModelCatalogEntry,
  modelCatalogRpc,
  providerSubagentsRpc,
  ProviderSubagent,
} from "../shared/rpc";
import { readCodexModels } from "./codex-models";
import type { DaemonConnection } from "./daemon";
import { createSubagentReader, READ_MS } from "./subagent-reader";

/** The first line of a task, which can be a whole prompt. The sidebar has no room for more. */
function firstLine(task: string | null | undefined): string | undefined {
  return task?.split("\n").map((line) => line.trim()).find(Boolean)?.slice(0, 200);
}

function records(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => item !== null && typeof item === "object" && !Array.isArray(item));
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function modelLabel(item: Record<string, unknown>) {
  const id = text(item.id);
  const label = text(item.label);
  return id && label ? { id, label } : undefined;
}

function modelCatalog(entries: unknown): RpcOutput<typeof modelCatalogRpc> {
  const models: ModelCatalogEntry[] = [];
  let loading = false;
  for (const entry of records(entries)) {
    if (entry.enabled === false) continue;
    const provider = text(entry.provider);
    if (!provider) continue;
    const status = text(entry.status);
    if (status === "idle" || status === "loading") loading = true;
    for (const model of records(entry.models)) {
      const name = modelLabel(model);
      if (!name) continue;
      const item: ModelCatalogEntry = { provider, ...name };
      const aliases = Array.isArray(model.aliases) ? model.aliases.map(text).filter(Boolean) : [];
      if (aliases.length) item.aliases = aliases;
      const options = records(model.thinkingOptions).map(modelLabel).filter((option) => option !== undefined);
      if (options.length) item.thinkingOptions = options;
      models.push(item);
    }
  }
  return { models, loading };
}

export function createWorkspaceActions(connection: DaemonConnection, lookup = readCodexModels) {
  const readParents = createSubagentReader();
  return {
    subagents({ parents, live }: RpcInput<typeof providerSubagentsRpc>): Promise<RpcOutput<typeof providerSubagentsRpc>> {
      return connection.run(async (daemon, call) => {
        const hostId = daemon.getLastServerInfoMessage()?.serverId;
        const list = daemon.listProviderSubagents?.bind(daemon);
        if (!hostId || !list) return { subagents: [], unread: [] };
        const ids = [...new Set(parents.filter((ref) => ref.hostId === hostId).map((ref) => ref.id))];
        const subagents: ProviderSubagent[] = [];
        const codex: ProviderSubagent[] = [];
        const { running, unread } = await readParents(ids, live, daemon, call, list);
        for (const child of running) {
          const item: ProviderSubagent = {
            hostId, parentAgentId: child.parentAgentId, parentSubagentId: child.parentSubagentId ?? null,
            id: child.id, title: child.title, status: child.status,
          };
          if (child.model) item.model = child.model;
          if (child.thinkingOptionId) item.thinkingOptionId = child.thinkingOptionId;
          if (child.subtitle) item.subtitle = child.subtitle;
          const task = firstLine(child.description);
          if (task) item.description = task;
          // omp has no subtitle and writes "scout · model (provider)" in the title.
          const split = child.provider === "omp" && !item.subtitle ? child.title?.lastIndexOf(" · ") ?? -1 : -1;
          if (split > 0) {
            item.title = child.title!.slice(0, split);
            item.subtitle = child.title!.slice(split + 3);
          }
          subagents.push(item);
          if (child.provider === "codex" && (!item.model || !item.thinkingOptionId)) codex.push(item);
        }
        if (codex.length) {
          const models = lookup(codex.map((worker) => worker.id));
          for (const worker of codex) {
            const info = models.get(worker.id);
            if (info?.model) worker.model ??= info.model;
            if (info?.thinkingOptionId) worker.thinkingOptionId ??= info.thinkingOptionId;
          }
        }
        return { subagents, unread };
      }, { timeoutMs: READ_MS });
    },

    labels({ hostId }: RpcInput<typeof labelCatalogRpc>): Promise<RpcOutput<typeof labelCatalogRpc>> {
      return connection.run(async (daemon, call) => {
        if (daemon.getLastServerInfoMessage()?.serverId !== hostId) return { labels: null };
        const { labels } = await call(() => daemon.listWorkspaceLabels());
        return { labels: labels.map(({ name, color }) => ({ name, color })) };
      });
    },

    models({ hostId }: RpcInput<typeof modelCatalogRpc>): Promise<RpcOutput<typeof modelCatalogRpc>> {
      return connection.run(async (daemon, call) => {
        if (daemon.getLastServerInfoMessage()?.serverId !== hostId || typeof daemon.getProvidersSnapshot !== "function") {
          return { models: null, loading: false };
        }
        const snapshot = daemon.getProvidersSnapshot.bind(daemon);
        const result = await call(() => snapshot());
        return modelCatalog(result?.entries);
      });
    },

    mark({ hostId, workspaceId, read }: RpcInput<typeof markWorkspaceRpc>): Promise<RpcOutput<typeof markWorkspaceRpc>> {
      return connection.run(async (daemon, call) => {
        if (daemon.getLastServerInfoMessage()?.serverId !== hostId) return { done: false };
        await call(() => read ? daemon.clearWorkspaceAttention(workspaceId) : daemon.markWorkspaceUnread(workspaceId));
        return { done: true };
      });
    },
  };
}
