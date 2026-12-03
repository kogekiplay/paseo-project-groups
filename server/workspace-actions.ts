import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import type { labelCatalogRpc, markWorkspaceRpc } from "../shared/rpc";
import type { DaemonConnection } from "./daemon";

export function createWorkspaceActions(connection: DaemonConnection) {
  return {
    labels({ hostId }: RpcInput<typeof labelCatalogRpc>): Promise<RpcOutput<typeof labelCatalogRpc>> {
      return connection.run(async (daemon, call) => {
        if (daemon.getLastServerInfoMessage()?.serverId !== hostId) return { labels: null };
        const { labels } = await call(() => daemon.listWorkspaceLabels());
        return { labels: labels.map(({ name, color }) => ({ name, color })) };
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
