const assert = require("node:assert/strict");
const { test } = require("node:test");
const React = require("react");
const { act, create } = require("react-test-renderer");
const { createLoader, makeHarness, ref, plain, textOf } = require("./helpers/loader.cjs");

const load = createLoader();
const { modelCatalogRpc } = load("shared/rpc.ts");
const host = { hostId: "host-a" };

function modelReader(t, getProvidersSnapshot) {
  const connection = load("server/daemon.ts").createDaemonConnection(() => ({
    connect: async () => {}, close: async () => {},
    getLastServerInfoMessage: () => ({ serverId: host.hostId }),
    getProvidersSnapshot,
  }));
  t.after(connection.close);
  return load("server/workspace-actions.ts").createWorkspaceActions(connection).models;
}

test("models.list keeps provider model names, aliases and thinking labels, dropping unrelated fields", async (t) => {
  const astra = { id: "codex/gpt-6.3-astra", label: "GPT-6.3 Astra · ChatGPT" };
  const deepSeek = {
    id: "nexus-plan/accounts/fireworks/routers/deepseek-v4p1-flash-1214-ultrafast",
    label: "DeepSeek V4.1 Flash 1214 Ultra-fast · Fireworks Nexus",
  };
  const neon = { id: "gemini-4-neon", label: "Gemini Neon" };
  const read = modelReader(t, async function () {
    assert.equal(this.getLastServerInfoMessage().serverId, host.hostId);
    return { entries: [
      { provider: "magpie", status: "ready", models: [
        { ...astra, description: "extra", base_instructions: "private" },
        { ...deepSeek, capabilities: ["tools"] },
      ] },
      { provider: "antigravity", status: "ready", models: [neon] },
      { provider: "claude", status: "ready", models: [{
        id: "claude-opus-5-6", label: "Opus 5.6", aliases: ["opus"],
        thinkingOptions: [{ id: "high", label: "High", description: "extra" }],
      }] },
    ] };
  });
  const result = await read(host);
  const expected = {
    models: [
      { provider: "magpie", ...astra },
      { provider: "magpie", ...deepSeek },
      { provider: "antigravity", ...neon },
      { provider: "claude", id: "claude-opus-5-6", label: "Opus 5.6", aliases: ["opus"],
        thinkingOptions: [{ id: "high", label: "High" }] },
    ],
    loading: false,
  };
  assert.deepEqual(plain(result), expected);
  assert.deepEqual(plain(modelCatalogRpc.output.parse(result)), expected);
});

test("models.list returns ready models while enabled providers are idle or loading", async (t) => {
  const model = { id: "gemini-4-neon", label: "Gemini Neon" };
  const ready = { provider: "antigravity", status: "ready", models: [model] };
  for (const status of ["idle", "loading"]) {
    const pending = { provider: "magpie", enabled: true, status };
    const read = modelReader(t, async () => ({ entries: [pending, ready] }));
    assert.deepEqual(plain(await read(host)), { models: [{ provider: "antigravity", ...model }], loading: true });
  }
});

test("disabled providers contribute neither models nor loading state", async (t) => {
  const read = modelReader(t, async () => ({ entries: [
    { provider: "magpie", enabled: false, status: "loading", models: [{ id: "old", label: "Old" }] },
    { provider: "claude", enabled: false, status: "idle" },
  ] }));
  assert.deepEqual(plain(await read(host)), { models: [], loading: false });
});

test("models.list skips the local snapshot for another host", async (t) => {
  let calls = 0;
  const read = modelReader(t, async () => {
    calls++;
    return { entries: [] };
  });
  assert.deepEqual(plain(await read({ hostId: "host-b" })), { models: null, loading: false });
  assert.equal(calls, 0);
});

test("models.list returns a null catalog for older daemons without provider snapshots", async (t) => {
  const read = modelReader(t);
  assert.deepEqual(plain(await read(host)), { models: null, loading: false });
});

test("models.list trims strings and skips malformed snapshot data at each level", async (t) => {
  for (const entries of [undefined, null, {}, "invalid"]) {
    const read = modelReader(t, async () => ({ entries }));
    assert.deepEqual(plain(await read(host)), { models: [], loading: false });
  }

  const model = { id: "id", label: "Name" };
  const read = modelReader(t, async () => ({ entries: [
    null, 42, {}, { models: [model] }, { provider: " ", models: [model] }, { provider: 5, models: [model] },
    { provider: "missing" }, { provider: "bad", models: {} },
    { provider: " claude ", models: [
      null, "bad", {}, { id: 5, label: "bad" }, { id: " ", label: "bad" }, { id: "bad", label: " " },
      { id: "bad", label: false }, { id: "missing" }, { label: "missing" },
      { ...model, aliases: "alias", thinkingOptions: {} },
      { id: "two", label: "Two", aliases: [" ", null], thinkingOptions: [{ id: "only" }] },
      { id: " three ", label: " Three ", aliases: [false, " alias ", " "], thinkingOptions: [
        null, 7, { label: "missing" }, { id: 1, label: "bad" }, { id: "low", label: " " },
        { id: " ", label: "bad" }, { id: " high ", label: " High " },
      ] },
    ] },
  ] }));
  const result = await read(host);
  assert.deepEqual(plain(result), { models: [
    { provider: "claude", ...model },
    { provider: "claude", id: "two", label: "Two" },
    { provider: "claude", id: "three", label: "Three", aliases: ["alias"],
      thinkingOptions: [{ id: "high", label: "High" }] },
  ], loading: false });
  modelCatalogRpc.output.parse(result);
});

test("the server registers the models.list handler", (t) => {
  const handlers = new Map();
  const close = load("index.server.ts").default({
    registerSettings() {},
    handle(rpc, handler) { handlers.set(rpc.name, handler); },
  });
  t.after(close);
  assert.equal(typeof handlers.get("models.list"), "function");
});

const project = ref("project", "host-a", "project");
const workspace = ref("workspace", "host-a", "work");
const parent = ref("agent", "host-a", "main");

const SCREENSHOT_CATALOG = [
  { provider: "magpie", id: "codex/gpt-6.3-astra", label: "GPT-6.3 Astra · ChatGPT", aliases: ["astra"] },
  { provider: "magpie", id: "codex/gpt-6.2-sol", label: "GPT-6.2 Sol · ChatGPT" },
  {
    provider: "magpie",
    id: "nexus-plan/accounts/fireworks/routers/deepseek-v4p1-flash-1214-ultrafast",
    label: "DeepSeek V4.1 Flash 1214 Ultra-fast · Fireworks Nexus",
  },
  { provider: "antigravity", id: "gemini-4-neon", label: "Gemini Neon" },
  {
    provider: "claude",
    id: "claude-opus-5-6",
    label: "Opus 5.6",
    aliases: ["opus"],
    thinkingOptions: [
      { id: "high", label: "High" },
      { id: "persistent", label: "Persistent" },
    ],
  },
];

function catalogHarness({
  mode = "project",
  agents = [],
  providerRows = [],
  models = SCREENSHOT_CATALOG,
  loading = false,
} = {}) {
  const modelQueries = [];
  const harness = makeHarness({
    locale: "en",
    mode,
    workspaceLayout: () => ({ open() {} }),
    projects: [{ ref: project, hostId: project.hostId, displayName: "App", iconRevision: null }],
    workspaces: [{
      ref: workspace, project, hostId: workspace.hostId, title: "Current work", name: "Work",
      projectDisplayName: "App", labels: [], indicator: "running", pinnedAt: null, background: false,
    }],
    agents,
    queryCache: ({ queryKey, enabled }) => {
      if (queryKey?.[0] === "project-groups" && queryKey?.[1] === "models") {
        modelQueries.push({ hostId: queryKey[2], enabled: enabled !== false });
        return { data: enabled !== false ? { models, loading } : undefined };
      }
      if (queryKey?.[0] === "project-groups" && queryKey?.[1] === "provider-subagents") {
        return { data: enabled !== false ? { subagents: providerRows, unread: [] } : undefined };
      }
      return { data: undefined };
    },
  });
  return { harness, modelQueries };
}

test("WorkspaceTabRow shows catalog labels for expanded By project subagents", (t) => {
  const child = (id, title, provider, model, thinkingOptionId) => ({
    ref: ref("agent", "host-a", id),
    workspace,
    parentAgent: parent,
    id,
    hostId: "host-a",
    title,
    status: "running",
    background: false,
    provider,
    model,
    thinkingOptionId,
  });
  const { harness } = catalogHarness({
    mode: "project",
    agents: [
      {
        ref: parent, workspace, parentAgent: null, id: parent.id, hostId: parent.hostId,
        title: "Parent", status: "running", background: false, provider: "magpie",
        model: "codex/gpt-6.3-astra", thinkingOptionId: "xhigh",
      },
      child("c1", "Astra worker", "magpie", "codex/gpt-6.3-astra", "xhigh"),
      child("c2", "Sol worker", "magpie", "codex/gpt-6.2-sol", "xhigh"),
      child("c3", "DeepSeek worker", "magpie", "nexus-plan/accounts/fireworks/routers/deepseek-v4p1-flash-1214-ultrafast", "high"),
      child("c4", "Neon worker", "antigravity", "gemini-4-neon", "high"),
    ],
  });
  const renderer = harness.mount();
  t.after(() => harness.unmount());

  for (const [title, expected] of [
    ["Astra worker", "GPT-6.3 Astra · ChatGPT · Extra High"],
    ["Sol worker", "GPT-6.2 Sol · ChatGPT · Extra High"],
    ["DeepSeek worker", "DeepSeek V4.1 Flash 1214 Ultra-fast · Fireworks Nexus · High"],
    ["Neon worker", "Gemini Neon · High"],
  ]) {
    const row = renderer.root.findByProps({ accessibilityRole: "button", accessibilityLabel: `Open ${title}` });
    assert.ok(textOf(row).includes(expected), `${title}: ${textOf(row)}`);
    assert.ok(row.props.accessibilityHint.includes(expected), `${title} hint: ${row.props.accessibilityHint}`);
  }
});

test("By relation child AgentRow resolves provider id, alias and thinking labels; root AgentRow skips model lookup", (t) => {
  const { harness: rootOnly, modelQueries: rootQueries } = catalogHarness({
    mode: "relation",
    agents: [{
      ref: parent, workspace, parentAgent: null, id: parent.id, hostId: parent.hostId,
      title: "Root lead", status: "running", background: false, provider: "magpie",
      model: "codex/gpt-6.3-astra", thinkingOptionId: "xhigh",
    }],
  });
  const rootRenderer = rootOnly.mount();
  t.after(() => rootOnly.unmount());
  const rootButton = rootRenderer.root.find((node) =>
    node.type === "Pressable" && node.props.dataSet?.pgAgent === parent.key);
  assert.ok(!textOf(rootButton).includes("GPT-6.3 Astra"), `root should hide model: ${textOf(rootButton)}`);
  assert.equal(rootButton.props.accessibilityHint, undefined);
  assert.deepEqual(rootQueries.filter((q) => q.enabled), [], "root AgentRow should not trigger models.list");

  const byId = ref("agent", "host-a", "child-id");
  const byAlias = ref("agent", "host-a", "child-alias");
  const { harness } = catalogHarness({
    mode: "relation",
    agents: [
      {
        ref: parent, workspace, parentAgent: null, id: parent.id, hostId: parent.hostId,
        title: "Root lead", status: "running", background: false, provider: "magpie",
        model: "codex/gpt-6.3-astra", thinkingOptionId: "xhigh",
      },
      {
        ref: byId, workspace, parentAgent: parent, id: byId.id, hostId: "host-a",
        title: "Magpie child", status: "running", background: false, provider: "magpie",
        model: "codex/gpt-6.3-astra", thinkingOptionId: "xhigh",
      },
      {
        ref: byAlias, workspace, parentAgent: parent, id: byAlias.id, hostId: "host-a",
        title: "Claude child", status: "running", background: false, provider: "claude",
        model: "opus", thinkingOptionId: "persistent",
      },
    ],
  });
  const renderer = harness.mount();
  t.after(() => harness.unmount());

  const findAgent = (agentRef) => renderer.root.find((node) =>
    node.type === "Pressable" && node.props.dataSet?.pgAgent === agentRef.key);

  const rootRow = findAgent(parent);
  assert.ok(!textOf(rootRow).includes("GPT-6.3 Astra"));
  assert.equal(rootRow.props.accessibilityHint, undefined);

  const idRow = findAgent(byId);
  assert.ok(textOf(idRow).includes("GPT-6.3 Astra · ChatGPT · Extra High"), textOf(idRow));
  assert.equal(idRow.props.accessibilityHint, "GPT-6.3 Astra · ChatGPT · Extra High");

  const aliasRow = findAgent(byAlias);
  assert.ok(textOf(aliasRow).includes("Opus 5.6 · Persistent"), textOf(aliasRow));
  assert.equal(aliasRow.props.accessibilityHint, "Opus 5.6 · Persistent");
});

test("ProviderRow without provider falls back to cross-provider id and alias lookup", (t) => {
  const providerRows = [
    {
      id: "p1", hostId: "host-a", parentAgentId: parent.id, parentSubagentId: null,
      title: "Scout", description: "Check Astra", status: "running",
      model: "codex/gpt-6.3-astra", thinkingOptionId: "xhigh",
    },
    {
      id: "p2", hostId: "host-a", parentAgentId: parent.id, parentSubagentId: null,
      title: "Reviewer", description: "Check alias", status: "running",
      model: "astra", thinkingOptionId: "high",
    },
  ];
  const { harness } = catalogHarness({
    mode: "project",
    agents: [{
      ref: parent, workspace, parentAgent: null, id: parent.id, hostId: parent.hostId,
      title: "Parent", status: "running", background: false, provider: "magpie",
    }],
    providerRows,
  });
  const renderer = harness.mount();
  t.after(() => harness.unmount());

  for (const modeLabel of ["By project", "By relation"]) {
    act(() => renderer.root.findByProps({ accessibilityLabel: modeLabel }).props.onPress());
    for (const [title, expected] of [
      ["Check Astra", "GPT-6.3 Astra · ChatGPT · Extra High"],
      ["Check alias", "GPT-6.3 Astra · ChatGPT · High"],
    ]) {
      const row = renderer.root.findByProps({ accessibilityRole: "button", accessibilityLabel: `Open ${title}` });
      assert.ok(textOf(row).includes(expected), `${modeLabel} ${title}: ${textOf(row)}`);
      assert.ok(row.props.accessibilityHint.includes(expected));
    }
  }
});

test("provider isolation, raw-id echo preservation, conflict priority and null catalog fallback", (t) => {
  const echoCatalog = [
    // Raw-id echo entry appears first; friendly entry for same id appears later and should win in conflict resolution.
    { provider: "magpie", id: "shared-id", label: "shared-id" },
    { provider: "magpie", id: "shared-id", label: "Friendly Shared" },
    { provider: "magpie", id: "shared-id", label: "Second Friendly" },
    // Entry that only echoes raw id and raw thinking id: must not regress modelName/EFFORT_NAMES formatting.
    {
      provider: "codex",
      id: "gpt-6.2-sol",
      label: "gpt-6.2-sol",
      thinkingOptions: [{ id: "xhigh", label: "xhigh" }],
    },
    // The id again in other letters, as Codex and Pi send it: the format above stays.
    {
      provider: "codex",
      id: "gpt-6.3-astra",
      label: "GPT-6.3-Astra",
      thinkingOptions: [{ id: "xhigh", label: "XHigh" }],
    },
    // An id we have no format for: the label's letters are better than the raw id.
    { provider: "codex", id: "deepseek-v4", label: "DeepSeek-V4" },
    // Different provider owns codex/gpt-6.3-astra; another known provider must not match it.
    { provider: "magpie", id: "codex/gpt-6.3-astra", label: "GPT-6.3 Astra · ChatGPT" },
  ];

  const child = (id, title, provider, model, thinkingOptionId) => ({
    ref: ref("agent", "host-a", id),
    workspace,
    parentAgent: parent,
    id,
    hostId: "host-a",
    title,
    status: "running",
    background: false,
    provider,
    model,
    thinkingOptionId,
  });

  const { harness } = catalogHarness({
    mode: "project",
    models: echoCatalog,
    agents: [
      {
        ref: parent, workspace, parentAgent: null, id: parent.id, hostId: parent.hostId,
        title: "Parent", status: "running", background: false, provider: "magpie",
      },
      child("iso", "Isolated provider", "other", "codex/gpt-6.3-astra", "high"),
      child("iso-fmt", "Isolated fallback", "other", "gpt-6.2-sol", "xhigh"),
      child("echo", "Echo entry", "codex", "gpt-6.2-sol", "xhigh"),
      child("case", "Case echo", "codex", "gpt-6.3-astra", "xhigh"),
      child("case-only", "Case label", "codex", "deepseek-v4", "high"),
      child("conflict", "Conflict winner", "magpie", "shared-id", "high"),
    ],
  });
  const renderer = harness.mount();
  t.after(() => harness.unmount());

  for (const [title, expected] of [
    ["Isolated provider", "codex/gpt-6.3-astra · High"],
    ["Isolated fallback", "GPT-6.2 Sol · Extra High"],
    ["Echo entry", "GPT-6.2 Sol · Extra High"],
    ["Case echo", "GPT-6.3 Astra · Extra High"],
    ["Case label", "DeepSeek-V4 · High"],
    ["Conflict winner", "Friendly Shared · High"],
  ]) {
    const row = renderer.root.findByProps({ accessibilityRole: "button", accessibilityLabel: `Open ${title}` });
    assert.ok(textOf(row).includes(expected), `${title}: ${textOf(row)}`);
    if (title === "Isolated provider") {
      assert.ok(!textOf(row).includes("ChatGPT"), "must not cross-match another provider");
    }
  }

  // Null catalog (remote host or older daemon): safe fallback to modelName / EFFORT_NAMES.
  const { harness: nullHarness } = catalogHarness({
    mode: "project",
    models: null,
    agents: [
      {
        ref: parent, workspace, parentAgent: null, id: parent.id, hostId: parent.hostId,
        title: "Parent", status: "running", background: false, provider: "codex",
      },
      child("n1", "Remote sol", "codex", "gpt-6.2-sol", "xhigh"),
      child("n2", "Remote opus", "claude", "claude-opus-5-6", "ultracode"),
    ],
  });
  const nullRenderer = nullHarness.mount();
  t.after(() => nullHarness.unmount());
  assert.ok(
    textOf(nullRenderer.root.findByProps({ accessibilityRole: "button", accessibilityLabel: "Open Remote sol" }))
      .includes("GPT-6.2 Sol · Extra High"),
  );
  assert.ok(
    textOf(nullRenderer.root.findByProps({ accessibilityRole: "button", accessibilityLabel: "Open Remote opus" }))
      .includes("Opus 5.6 · Ultra Code"),
  );
});

function mountModelCatalog(t) {
  const query = require("@tanstack/react-query");
  const requests = [];
  const loadModels = createLoader({
    "@tanstack/react-query": query,
    "@getpaseo/plugin/client": {
      useRpc: (rpc) => (input) => new Promise((resolve, reject) => {
        requests.push({
          rpc: rpc.name,
          input,
          answer: (models, loading = false) => resolve({ models, loading }),
          fail: () => reject(new Error("No connection")),
        });
      }),
    },
  });
  const { useModelCatalog, lookupModel } = loadModels("client/models.ts");
  const client = new query.QueryClient();
  let current;
  const Probe = ({ hostId }) => {
    current = useModelCatalog(hostId);
    return null;
  };
  const element = (hostId) =>
    React.createElement(query.QueryClientProvider, { client }, React.createElement(Probe, { hostId }));
  let renderer;
  t.after(() => {
    if (renderer) act(() => renderer.unmount());
    client.clear();
  });
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  query.environmentManager.setIsServer(() => false);
  t.after(() => query.environmentManager.setIsServer(() => true));
  const settle = async () => {
    for (let round = 0; round < 3; round++) {
      await new Promise(setImmediate);
      t.mock.timers.tick(0);
    }
  };
  return {
    catalog: () => current,
    lookup: (model, provider) => lookupModel(current, model, provider),
    requests: () => requests,
    show: (hostId) => act(async () => {
      if (renderer) renderer.update(element(hostId));
      else renderer = create(element(hostId));
      await settle();
    }),
    answerNext: (models, loading = false) => act(async () => {
      const next = requests.shift();
      assert.ok(next, "expected a pending models.list request");
      next.answer(models, loading);
      await settle();
    }),
    tick: (ms) => act(async () => {
      t.mock.timers.tick(ms);
      await settle();
    }),
  };
}

test("useModelCatalog polls every 2s while loading and stops as soon as loading becomes false", async (t) => {
  const { show, answerNext, tick, requests, lookup } = mountModelCatalog(t);
  const neon = { provider: "antigravity", id: "gemini-4-neon", label: "Gemini Neon" };
  const astra = { provider: "magpie", id: "codex/gpt-6.3-astra", label: "GPT-6.3 Astra · ChatGPT" };

  await show("host-a");
  assert.equal(requests().length, 1);
  assert.equal(requests()[0].rpc, "models.list");
  assert.deepEqual(plain(requests()[0].input), { hostId: "host-a" });

  await answerNext([neon], true);
  assert.equal(lookup("gemini-4-neon", "antigravity")?.label, "Gemini Neon");
  assert.equal(lookup("codex/gpt-6.3-astra", "magpie"), undefined);

  await tick(1_999);
  assert.equal(requests().length, 0);
  await tick(1);
  assert.equal(requests().length, 1);

  await answerNext([neon, astra], false);
  assert.equal(lookup("codex/gpt-6.3-astra", "magpie")?.label, "GPT-6.3 Astra · ChatGPT");

  await tick(10_000);
  assert.equal(requests().length, 0, "polling stops immediately once loading is false");
});

test("useModelCatalog polls every 10s after 8 updates, until loading becomes false", async (t) => {
  const { show, answerNext, tick, requests, lookup } = mountModelCatalog(t);
  const neon = { provider: "antigravity", id: "gemini-4-neon", label: "Gemini Neon" };

  await show("host-a");
  for (let update = 1; update <= 8; update++) {
    assert.equal(requests().length, 1, `expected request for update ${update}`);
    await answerNext([neon], true);
    if (update < 8) await tick(2_000);
  }
  await tick(9_999);
  assert.equal(requests().length, 0, "polling slows down after 8 updates");
  await tick(1);
  assert.equal(requests().length, 1, "a provider that loads late in a session still gets its names");
  await answerNext([neon, { provider: "magpie", id: "codex/gpt-6.3-astra", label: "GPT-6.3 Astra · ChatGPT" }]);
  assert.equal(lookup("codex/gpt-6.3-astra", "magpie")?.label, "GPT-6.3 Astra · ChatGPT");
  await tick(60_000);
  assert.equal(requests().length, 0, "polling stops once loading is false");
});

test("useModelCatalog does not query when hostId is undefined", async (t) => {
  const { show, tick, requests, catalog, lookup } = mountModelCatalog(t);

  await show(undefined);
  await tick(10_000);
  assert.equal(requests().length, 0);
  assert.equal(catalog().byId.size, 0);
  assert.equal(lookup("gemini-4-neon", "antigravity"), undefined);
});
