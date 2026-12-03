const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createLoader, plain } = require("./helpers/loader.cjs");

function fakeClock() {
  let now = 0;
  const timers = new Map();
  return {
    globals: {
      Date: { now: () => now },
      setTimeout(fn, ms) {
        const id = Symbol();
        timers.set(id, { fn, dueAt: now + ms });
        return id;
      },
      clearTimeout: (id) => timers.delete(id),
    },
    advanceBy(ms) {
      now += ms;
      for (const [id, { fn, dueAt }] of timers) {
        if (dueAt > now) continue;
        timers.delete(id);
        fn();
      }
    },
  };
}

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const flush = () => new Promise(setImmediate);
const host = { hostId: "host" };

function fixture(globals, createClient) {
  const load = createLoader({}, globals);
  const pool = load("server/daemon.ts").createDaemonConnection(createClient);
  return {
    pool,
    icons: load("server/project-icon.ts").createProjectIconReader(pool),
    projects: load("server/remove-project.ts").createProjectActions(pool),
    workspaces: load("server/workspace-actions.ts").createWorkspaceActions(pool),
  };
}

function fakeClient(overrides = {}) {
  return {
    connect: async () => {}, close: async () => {},
    getLastServerInfoMessage: () => ({ serverId: "host" }),
    listProjects: async () => ({ projects: [{ projectId: "one" }] }),
    getProjectIcon: async () => ({ icon: null }),
    listWorkspaceLabels: async () => ({ labels: [] }),
    ...overrides,
  };
}

test("32 failed connection waiters close once and the next request reconnects", async () => {
  let created = 0;
  let closed = 0;
  const connection = deferred();
  const { pool, workspaces } = fixture({}, async () => ++created === 1
    ? fakeClient({ connect: () => connection.promise, close: async () => { closed++; } })
    : fakeClient());
  try {
    const requests = Promise.allSettled(Array.from({ length: 32 }, () => workspaces.labels(host)));
    await flush();
    connection.reject(new Error("Connection failed"));
    assert.ok((await requests).every((result) => result.reason?.message === "Connection failed"));
    await flush();
    assert.equal(closed, 1);
    assert.deepEqual(plain(await workspaces.labels(host)), { labels: [] });
    assert.equal(created, 2);
  } finally {
    await pool.close();
  }
});

test("32 overlapping transport failures retire the old socket once and preserve its replacement", async () => {
  const rpc = deferred();
  const lateRpc = deferred();
  let calls = 0;
  let created = 0;
  let closed = 0;
  const { pool, workspaces } = fixture({}, async () => ++created === 1
    ? fakeClient({ listWorkspaceLabels: () => ++calls === 32 ? lateRpc.promise : rpc.promise, close: async () => { closed++; } })
    : fakeClient());
  try {
    const requests = Promise.allSettled(Array.from({ length: 32 }, () => workspaces.labels(host)));
    await flush();
    assert.equal(calls, 32);
    const lost = Object.assign(new Error("Connection lost"), { code: "DAEMON_CONNECTION_LOST" });
    rpc.reject(lost);
    assert.ok((await requests).every((result) => result.reason?.message === "Connection lost"));
    assert.deepEqual(plain(await workspaces.labels(host)), { labels: [] });
    lateRpc.reject(lost);
    await flush();
    assert.deepEqual(plain(await workspaces.labels(host)), { labels: [] });
    assert.equal(closed, 1);
    assert.equal(created, 2);
  } finally {
    await pool.close();
  }
});

test("a workspace business rejection does not interrupt the shared icon or project list", async () => {
  let created = 0;
  let closed = 0;
  const icon = deferred();
  const { pool, icons, projects, workspaces } = fixture({}, async () => {
    created++;
    return fakeClient({
      getProjectIcon: () => icon.promise,
      markWorkspaceUnread: async () => { throw new Error("Workspace has been archived"); },
      close: async () => { closed++; },
    });
  });
  try {
    const reading = icons.read({ ...host, projectId: "one" });
    await assert.rejects(workspaces.mark({ ...host, workspaceId: "wks", read: false }), /archived/);
    assert.deepEqual(plain(await projects.projectIds()), { serverId: "host", projectIds: ["one"] });
    icon.resolve({ icon: null });
    assert.deepEqual(plain(await reading), { icon: null });
    assert.equal(created, 1);
    assert.equal(closed, 0);
  } finally {
    await pool.close();
  }
  assert.equal(closed, 1);
});

test("removal can outlast the default timeout while the shared socket serves icons and labels", async () => {
  const clock = fakeClock();
  const removal = deferred();
  const icon = deferred();
  const labels = deferred();
  const started = [];
  let created = 0;
  let closed = 0;
  const { pool, icons, projects, workspaces } = fixture(clock.globals, () => {
    created++;
    return fakeClient({
      removeProject: () => { started.push("remove"); return removal.promise; },
      getProjectIcon: () => { started.push("icon"); return icon.promise; },
      listWorkspaceLabels: () => { started.push("labels"); return labels.promise; },
      close: async () => { closed++; },
    });
  });
  try {
    const removing = Promise.allSettled([projects.removeProject({ ...host, projectId: "one" })]);
    await flush();
    assert.deepEqual(started, ["remove"]);

    clock.advanceBy(9_000);
    const reads = Promise.allSettled([
      icons.read({ ...host, projectId: "one" }),
      workspaces.labels(host),
    ]);
    await flush();
    assert.deepEqual(started.sort(), ["icon", "labels", "remove"]);

    clock.advanceBy(2_000);
    icon.resolve({ icon: null });
    labels.resolve({ labels: [{ name: "Review", color: "#123456" }] });
    assert.deepEqual(plain(await reads), [
      { status: "fulfilled", value: { icon: null } },
      { status: "fulfilled", value: { labels: [{ name: "Review", color: "#123456" }] } },
    ]);

    removal.resolve({ removedWorkspaceIds: ["wks"] });
    assert.deepEqual(plain(await removing), [
      { status: "fulfilled", value: { removedWorkspaceIds: ["wks"] } },
    ]);
    assert.equal(created, 1);
    assert.equal(closed, 0);
  } finally {
    await pool.close();
  }
});

test("timed-out requests never dispatch writes when a pending connection appears later", async () => {
  const clock = fakeClock();
  const connecting = deferred();
  let writes = 0;
  let closed = 0;
  let connects = 0;
  const { pool, icons, projects, workspaces } = fixture(clock.globals, () => connecting.promise);
  const mark = workspaces.mark({ ...host, workspaceId: "wks", read: true });
  const remove = projects.removeProject({ ...host, projectId: "one" });
  const list = projects.projectIds();
  const read = icons.read({ ...host, projectId: "one" });
  const results = Promise.allSettled([mark, remove, list, read]);
  await flush();
  clock.advanceBy(10_000);
  assert.ok((await results).every((result) => /timed out/.test(result.reason?.message)));
  connecting.resolve(fakeClient({
    connect: async () => { connects++; },
    clearWorkspaceAttention: async () => { writes++; },
    removeProject: async () => { writes++; },
    close: async () => { closed++; },
  }));
  await pool.close();
  assert.equal(connects, 0);
  assert.equal(writes, 0);
  assert.equal(closed, 1);
});

test("late connection and RPC rejections after a timeout do not go unhandled", async () => {
  const unhandled = [];
  const onUnhandledRejection = (error) => unhandled.push(error);
  process.on("unhandledRejection", onUnhandledRejection);
  try {
    for (const stage of ["connect", "listWorkspaceLabels"]) {
      const clock = fakeClock();
      const started = deferred();
      const pending = deferred();
      let closed = 0;
      const { pool, workspaces } = fixture(clock.globals, () => fakeClient({
        [stage]: () => { started.resolve(); return pending.promise; },
        close: async () => { closed++; },
      }));
      try {
        const timedOut = assert.rejects(workspaces.labels(host), /timed out/);
        await started.promise;
        clock.advanceBy(10_000);
        await timedOut;
        pending.reject(new Error(`Late ${stage} failure`));
        await flush();
        assert.equal(closed, 1);
        assert.deepEqual(unhandled, []);
      } finally {
        await pool.close();
      }
    }
  } finally {
    process.off("unhandledRejection", onUnhandledRejection);
  }
});

test("a timed-out or unloaded removal cannot write after its project list resolves", async () => {
  for (const stop of ["timeout", "unload"]) {
    const clock = fakeClock();
    const listing = deferred();
    let lists = 0;
    let writes = 0;
    let closed = 0;
    const { pool, projects } = fixture(clock.globals, async () => fakeClient({
      listProjects: () => { lists++; return listing.promise; },
      removeProject: async () => { writes++; },
      close: async () => { closed++; },
    }));
    const removing = assert.rejects(projects.removeProject({ ...host, projectId: "one" }), /timed out|closed|unavailable/);
    await flush();
    assert.equal(lists, 1);
    if (stop === "timeout") {
      clock.advanceBy(59_999);
      await flush();
      assert.equal(closed, 0);
      clock.advanceBy(1);
    } else await pool.close();
    await removing;
    listing.resolve({ projects: [{ projectId: "one" }] });
    await flush();
    await pool.close();
    assert.equal(writes, 0);
    assert.equal(closed, 1);
  }
});
