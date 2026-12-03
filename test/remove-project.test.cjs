const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createLoader, plain } = require("./helpers/loader.cjs");

const load = createLoader({}, { console: { log() {} } });
const { createProjectActions, NOT_ON_THIS_DAEMON } = load("server/remove-project.ts");
const { createDaemonConnection } = load("server/daemon.ts");

function actionsFor(daemon, t) {
  const connection = createDaemonConnection(async () => ({ connect: async () => {}, ...daemon }));
  t.after(connection.close);
  return createProjectActions(connection);
}

function fakeDaemon({ serverId = "srv_local", projects = ["prj_a", "prj_b"], removed = ["wks_1"] } = {}) {
  const calls = { removed: [], closed: 0 };
  return {
    calls,
    daemon: {
      getLastServerInfoMessage: () => ({ serverId }),
      listProjects: async () => ({ requestId: "r", projects: projects.map((projectId) => ({ projectId })) }),
      removeProject: async (projectId) => {
        calls.removed.push(projectId);
        return { removedWorkspaceIds: removed };
      },
      close: async () => {
        calls.closed++;
      },
    },
  };
}

test("removal goes through the daemon connection, not a CLI process", async (t) => {
  const { daemon, calls } = fakeDaemon();
  const actions = actionsFor(daemon, t);
  const result = await actions.removeProject({ projectId: "prj_a", hostId: "srv_local" });
  assert.deepEqual(plain(result), { removedWorkspaceIds: ["wks_1"] });
  assert.deepEqual(calls.removed, ["prj_a"]);
  assert.equal(calls.closed, 0);
});

test("project removal uses a 60-second timeout and project listing keeps the 10-second default", async (t) => {
  const timeouts = [];
  const loadWithTimers = createLoader({}, {
    setTimeout: (_expire, ms) => timeouts.push(ms),
    clearTimeout() {},
  });
  const { daemon } = fakeDaemon();
  const connection = loadWithTimers("server/daemon.ts").createDaemonConnection(() => ({ connect: async () => {}, ...daemon }));
  t.after(connection.close);
  const actions = createProjectActions(connection);
  await actions.projectIds();
  await actions.removeProject({ projectId: "prj_a", hostId: "srv_local" });
  assert.deepEqual(timeouts, [10_000, 60_000]);
});

test("a project of another host or one the daemon does not list is never removed", async (t) => {
  const { daemon, calls } = fakeDaemon();
  const actions = actionsFor(daemon, t);
  await assert.rejects(actions.removeProject({ projectId: "prj_a", hostId: "srv_other" }), {
    message: NOT_ON_THIS_DAEMON,
  });
  await assert.rejects(actions.removeProject({ projectId: "prj_gone", hostId: "srv_local" }), {
    message: NOT_ON_THIS_DAEMON,
  });
  assert.deepEqual(calls.removed, []);
  assert.equal(calls.closed, 0);
});

test("project ids come from the daemon itself and fail on an unexpected answer", async (t) => {
  const { daemon } = fakeDaemon({ projects: ["prj_a"] });
  assert.deepEqual(plain(await actionsFor(daemon, t).projectIds()), {
    serverId: "srv_local",
    projectIds: ["prj_a"],
  });
  const broken = { ...daemon, listProjects: async () => ({ error: "nope" }) };
  await assert.rejects(actionsFor(broken, t).projectIds(), /Unexpected answer/);
});

test("a malformed entry rejects the entire project list and cannot authorize a removal", async (t) => {
  const { daemon, calls } = fakeDaemon();
  for (const project of [{}, { projectId: 12 }, { projectId: "" }, { projectId: "  " }, null]) {
    daemon.listProjects = async () => ({ projects: [{ projectId: "prj_a" }, project] });
    const actions = actionsFor(daemon, t);
    await assert.rejects(actions.projectIds(), /Unexpected answer/);
    await assert.rejects(actions.removeProject({ projectId: "prj_a", hostId: "srv_local" }), /Unexpected answer/);
  }
  assert.deepEqual(calls.removed, []);
});

test("the removal RPC requires a non-empty host ID", () => {
  const { removeProjectRpc } = createLoader()("shared/rpc.ts");
  for (const hostId of [undefined, "", " ", null]) {
    assert.equal(removeProjectRpc.input.safeParse({ projectId: "prj_a", hostId }).success, false);
  }
  assert.equal(removeProjectRpc.input.safeParse({ projectId: "prj_a", hostId: "srv_local" }).success, true);
});
