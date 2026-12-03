/// <reference types="node" />
import { createHash } from "node:crypto";
import { TextDecoder } from "node:util";
import { findSvgIconProblem, PLUGIN_SVG_ICON_MAX_BYTES, type RpcInput, type RpcOutput } from "@getpaseo/plugin";
import { MAX_ICON_BYTES, MAX_ICON_URI_LENGTH, type projectIconRpc, type ProjectIcon } from "../shared/rpc";
import type { DaemonConnection, DaemonIcon, LocalDaemon } from "./daemon";

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const RASTER_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);
const utf8 = new TextDecoder("utf-8", { fatal: true });

function paddingOf(data: string): number {
  return data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0;
}

function fitsIconBudget(data: string, maxBytes: number): boolean {
  return data.length <= 4 * Math.ceil(maxBytes / 3) && data.length * 3 / 4 - paddingOf(data) <= maxBytes;
}

function validBase64(data: string, maxBytes: number): boolean {
  if (typeof data !== "string" || !data.length || data.length % 4 || !fitsIconBudget(data, maxBytes)) return false;
  const padding = paddingOf(data);
  const end = data.length - padding;
  if (/[^A-Za-z0-9+/]/.test(data.slice(0, end))) return false;
  // Node's decoder also accepts noncanonical padding bits. Paseo sends canonical base64.
  return !padding || BASE64.indexOf(data[end - 1]) % (padding === 2 ? 16 : 4) === 0;
}

export function renderableIcon(icon: DaemonIcon | null): ProjectIcon | null {
  if (!icon) return null;
  const isSvg = icon.mimeType === "image/svg+xml";
  if (!isSvg && !RASTER_TYPES.has(icon.mimeType)) return null;
  if (!validBase64(icon.data, isSvg ? PLUGIN_SVG_ICON_MAX_BYTES : MAX_ICON_BYTES)) return null;
  if (isSvg) {
    let svg: string;
    try {
      svg = utf8.decode(Buffer.from(icon.data, "base64")).replace(/^\s*<\?xml[^>]*\?>\s*/i, "");
    } catch {
      return null;
    }
    return findSvgIconProblem(svg) ? null : { kind: "svg", svg };
  }
  const uri = `data:${icon.mimeType};base64,${icon.data}`;
  return uri.length <= MAX_ICON_URI_LENGTH ? { kind: "image", uri } : null;
}

type ProjectRevision = { projectIconRevision?: string; projectCustomIconRevision?: string | null };

type Snapshot = {
  revisions: Map<string, ProjectRevision>;
  refreshedAt: number;
  readers: number;
};

type RefreshState = { pending?: Promise<Snapshot>; latest?: Snapshot };

// Rows mounted in adjacent render batches can reuse a recent snapshot when their revision matches.
const SNAPSHOT_WINDOW_MS = 100;

function revisionMismatch() {
  return new Error("Project icon revision changed during read");
}

function verifyIconRevision(icon: DaemonIcon | null, revision: string | undefined) {
  if (!icon) {
    if (revision === "automatic:none:v1" || revision?.startsWith("custom:none:")) return;
    throw revisionMismatch();
  }
  const fingerprint = /^(?:automatic|custom):([a-f\d]{64})$/.exec(revision ?? "")?.[1];
  if (!fingerprint || !fitsIconBudget(icon.data, MAX_ICON_BYTES)) throw revisionMismatch();
  // The daemon can update its session snapshot between listProjects and getProjectIcon.
  const actual = createHash("sha256").update(icon.mimeType).update("\0").update(icon.data).digest("hex");
  if (actual !== fingerprint) throw revisionMismatch();
}

export function createProjectIconReader(connection: DaemonConnection) {
  const refreshes = new WeakMap<LocalDaemon, RefreshState>();

  return {
    read({ hostId, projectId, revision }: RpcInput<typeof projectIconRpc>): Promise<RpcOutput<typeof projectIconRpc>> {
      return connection.run(async (daemon, call) => {
        if (daemon.getLastServerInfoMessage()?.serverId !== hostId) return { icon: null };
        let state = refreshes.get(daemon);
        if (!state) refreshes.set(daemon, state = {});
        const refreshState = state;
        function refresh() {
          return refreshState.pending ??= call(() => daemon.listProjects()).then(({ projects }) => {
            const revisions = new Map<string, ProjectRevision>();
            if (Array.isArray(projects)) {
              for (const project of projects) {
                if (typeof project?.projectId === "string") {
                  revisions.set(project.projectId, {
                    projectCustomIconRevision: project.projectCustomIconRevision,
                    projectIconRevision: project.projectIconRevision,
                  });
                }
              }
            }
            const snapshot = { revisions, refreshedAt: Date.now(), readers: 0 };
            refreshState.latest = snapshot;
            return snapshot;
          }).finally(() => { refreshState.pending = undefined; });
        }
        function matches(project: ProjectRevision | undefined) {
          return (project?.projectCustomIconRevision ?? project?.projectIconRevision) === revision;
        }

        const recent = state.latest;
        const reuseRecent = recent && (revision == null
          ? recent.readers > 0
          : Date.now() - recent.refreshedAt <= SNAPSHOT_WINDOW_MS && matches(recent.revisions.get(projectId)));
        let snapshot = await (state.pending ?? (reuseRecent ? recent : refresh()));
        let project = snapshot.revisions.get(projectId);
        if (revision != null && !matches(project)) {
          // Reuse a newer in-flight or completed refresh, or start one if this was still the latest.
          if (state.pending || !state.latest || state.latest === snapshot) snapshot = await refresh();
          else snapshot = state.latest;
          project = snapshot.revisions.get(projectId);
          if (!matches(project)) throw revisionMismatch();
        }
        snapshot.readers++;
        try {
          const result = await call(() => daemon.getProjectIcon(projectId));
          if (result.error) throw new Error(result.error);
          if (revision != null && project?.projectIconRevision != null) {
            verifyIconRevision(result.icon, project.projectIconRevision);
          }
          return { icon: renderableIcon(result.icon) };
        } finally {
          snapshot.readers--;
        }
      });
    },
  };
}
