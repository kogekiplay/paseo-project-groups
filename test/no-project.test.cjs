const assert = require("node:assert/strict");
const { test } = require("node:test");
const React = require("react");
const { act, create } = require("react-test-renderer");
const { createLoader, makeHarness, ref, textOf, theme } = require("./helpers/loader.cjs");

// Paseo 0.22 lists workspaces without a project: their `project` and `projectDisplayName` are null.
const pAlpha = ref("project", "host-a", "prj-alpha");

function workspace(id, title, project, createdAt, extra = {}) {
  return {
    ref: ref("workspace", "host-a", id),
    hostId: "host-a",
    project,
    projectDisplayName: project ? "Alpha" : null,
    pinnedAt: null,
    labels: [],
    background: false,
    branch: null,
    createdAt,
    lastPromptAt: null,
    parentAgent: null,
    indicator: "done",
    indicatorLabel: null,
    id,
    name: title,
    title,
    status: "done",
    statusEnteredAt: null,
    archivingAt: null,
    diffStat: null,
    ...extra,
  };
}

function agent(id, title, owner, parentAgent = null) {
  return {
    ref: ref("agent", "host-a", id),
    hostId: "host-a",
    workspace: owner.ref,
    workspaceId: owner.id,
    parentAgent,
    id,
    title,
    status: "running",
    background: false,
    createdAt: "2026-01-01T10:00:00Z",
    requiresAttention: false,
    attentionReason: null,
  };
}

const inAlpha = workspace("w-alpha", "In Alpha", pAlpha, "2026-01-01T10:00:00Z");
const older = workspace("w-older", "Older", null, "2026-01-02T10:00:00Z");
const newer = workspace("w-newer", "Newer", null, "2026-01-03T10:00:00Z");

function mount(t, options) {
  const harness = makeHarness({
    locale: "en",
    projects: [{ ref: pAlpha, hostId: "host-a", displayName: "Alpha", rootPath: "/alpha", iconRevision: null }],
    ...options,
  });
  const renderer = harness.mount();
  t.after(() => harness.unmount());
  return renderer;
}

/** Section headings and workspace rows, top to bottom. */
function lines(renderer) {
  return renderer.root
    .findAll(
      (node) =>
        (node.type === "Text" && node.props.accessibilityRole === "header") ||
        (node.type === "Pressable" && String(node.props.accessibilityLabel ?? "").startsWith("Open ")),
    )
    .map((node) => node.props.accessibilityLabel ?? textOf(node));
}

test("By project lists workspaces without a project under No project, after the projects (#98)", (t) => {
  const renderer = mount(t, {
    workspaces: [older, inAlpha, newer],
    appearance: { workspaceSort: "created" },
  });
  assert.deepEqual(lines(renderer), ["Open In Alpha", "No project", "Open Newer", "Open Older"]);
});

test("No project follows the Manual order", (t) => {
  const renderer = mount(t, {
    workspaces: [older, inAlpha, newer],
    appearance: { workspaceSort: "manual" },
    workspaceOrder: { "no-project": [older.ref.key, newer.ref.key] },
  });
  assert.deepEqual(lines(renderer), ["Open In Alpha", "No project", "Open Older", "Open Newer"]);
});

test("the No project heading needs a workspace that is listed there", (t) => {
  const pinned = { ...older, pinnedAt: "2026-01-04T10:00:00Z" };
  const hidden = { ...newer, background: true };
  assert.deepEqual(lines(mount(t, { workspaces: [inAlpha] })), ["Open In Alpha"]);
  assert.deepEqual(lines(mount(t, { workspaces: [inAlpha, pinned, hidden] })), ["Pinned", "Open Older", "Open In Alpha"]);
});

test("By relation lists the agents of workspaces without a project", (t) => {
  const renderer = mount(t, { workspaces: [older, inAlpha], agents: [agent("a1", "Solo", older)] });
  const toggle = renderer.root.findByProps({ accessibilityLabel: "By relation", accessibilityRole: "button" });
  act(() => toggle.props.onPress());
  assert.deepEqual(lines(renderer), ["Open Solo"]);
});

test("a family of workspaces without a project reserves room for its relationship line", (t) => {
  const parent = agent("a1", "Parent", older);
  const renderer = mount(t, {
    workspaces: [older, newer],
    agents: [parent, agent("a2", "Child", newer, parent.ref)],
    appearance: { showRelations: true },
  });
  const rail = renderer.root.findAll((node) => node.props.laneCount !== undefined && node.props.sidebar)[0];
  assert.equal(rail.props.laneCount, 1);
});

// --- Multi-host HostTag on No project and By status projectless rows (#222) ---

function hostWorkspace(hostId, id, title, project, createdAt, extra = {}) {
  return {
    ref: ref("workspace", hostId, id),
    hostId,
    project,
    projectDisplayName: project ? "Alpha" : null,
    pinnedAt: null,
    labels: [],
    background: false,
    branch: null,
    createdAt,
    lastPromptAt: null,
    parentAgent: null,
    indicator: "done",
    indicatorLabel: null,
    id,
    name: title,
    title,
    status: "done",
    statusEnteredAt: "2026-01-01T10:00:00Z",
    archivingAt: null,
    diffStat: null,
    ...extra,
  };
}

function hostAgent(hostId, id, title, owner, parentAgent = null) {
  return {
    ref: ref("agent", hostId, id),
    hostId,
    workspace: owner.ref,
    workspaceId: owner.id,
    parentAgent,
    id,
    title,
    status: "idle",
    background: false,
    createdAt: "2026-01-01T10:00:00Z",
    requiresAttention: false,
    attentionReason: null,
  };
}

function findOpenRow(renderer, title) {
  return renderer.root.findByProps({ accessibilityLabel: `Open ${title}`, accessibilityRole: "button" });
}

test("multi-host projectless rows show HostTag in No project and By status even when one host has only projectless workspaces (#222)", (t) => {
  const hosts = [
    { serverId: "host-mac", label: "MacBook Pro", status: "online" },
    { serverId: "host-pc", label: "9800x3d", status: "online" },
  ];
  // Only MacBook Pro has a project; 9800x3d has ONLY projectless workspaces (so project-only multiHost is false).
  const macProject = { kind: "project", hostId: "host-mac", id: "prj-alpha", key: JSON.stringify(["host-mac", "prj-alpha"]) };
  const wAlpha = hostWorkspace("host-mac", "w-alpha", "In Alpha", macProject, "2026-01-01T10:00:00Z");
  const wMacSolo = hostWorkspace("host-mac", "w-mac-solo", "Mac Loose", null, "2026-01-02T10:00:00Z", {
    branch: "feat/mac-loose",
    labels: ["local"],
  });
  const wPcSolo = hostWorkspace("host-pc", "w-pc-solo", "PC Loose", null, "2026-01-03T10:00:00Z");
  const aPcParent = hostAgent("host-pc", "a-pc-parent", "PC Loose", wPcSolo);
  const wPcChild = hostWorkspace("host-pc", "w-pc-child", "PC Child", null, "2026-01-04T10:00:00Z", {
    parentAgent: aPcParent.ref,
  });
  const aPcChild = hostAgent("host-pc", "a-pc-child", "PC Child", wPcChild, aPcParent.ref);

  for (const mode of ["project", "status"]) {
    for (const showRelations of [false, true]) {
      const harness = makeHarness({
        locale: "en",
        mode,
        projects: [{ ref: macProject, hostId: "host-mac", displayName: "Alpha", rootPath: "/alpha", iconRevision: null }],
        workspaces: [wAlpha, wMacSolo, wPcSolo, wPcChild],
        agents: [aPcParent, aPcChild],
        appearance: {
          showHostTags: true,
          showRelations,
          showBranch: false,
          showLabels: false,
          workspaceSort: "created",
        },
        client: { useHosts: () => hosts },
      });
      const renderer = harness.mount();
      t.after(() => harness.unmount());
      const { HostTag, MetaLine } = harness.load("client/rows.tsx");

      const macRow = findOpenRow(renderer, "Mac Loose");
      const macMeta = macRow.findAllByType(MetaLine)[0];
      assert.ok(macMeta, `${mode} showRelations=${showRelations}: Mac Loose renders MetaLine`);
      assert.deepEqual(
        macMeta.findAllByType(HostTag).map((node) => node.props.label),
        ["MacBook Pro"],
      );

      for (const title of ["PC Loose", "PC Child"]) {
        const pcRow = findOpenRow(renderer, title);
        const pcMeta = pcRow.findAllByType(MetaLine)[0];
        assert.ok(pcMeta, `${mode} showRelations=${showRelations}: ${title} renders MetaLine`);
        assert.deepEqual(
          pcMeta.findAllByType(HostTag).map((node) => node.props.label),
          ["9800x3d"],
        );
      }

      // Project child row under Alpha still omits HostTag.
      assert.equal(
        findOpenRow(renderer, "In Alpha").findAllByType(HostTag).length,
        0,
        `${mode} showRelations=${showRelations}: regular project child row has no HostTag`,
      );
    }
  }

  // With branch and labels enabled, MetaLine places HostTag · branch · label cleanly.
  const fullHarness = makeHarness({
    locale: "en",
    mode: "project",
    projects: [{ ref: macProject, hostId: "host-mac", displayName: "Alpha", rootPath: "/alpha", iconRevision: null }],
    workspaces: [wAlpha, wMacSolo, wPcSolo],
    appearance: {
      showHostTags: true,
      showBranch: true,
      showLabels: true,
    },
    client: { useHosts: () => hosts },
  });
  const fullRenderer = fullHarness.mount();
  t.after(() => fullHarness.unmount());
  const { HostTag, MetaLine } = fullHarness.load("client/rows.tsx");
  const macMeta = findOpenRow(fullRenderer, "Mac Loose").findAllByType(MetaLine)[0];
  assert.ok(macMeta);
  assert.deepEqual(
    macMeta.findAllByType(HostTag).map((node) => node.props.label),
    ["MacBook Pro"],
  );
  assert.equal(textOf(macMeta), "MacBook Pro·feat/mac-loose·local");

  // NoProjectSection overflow rows also carry HostTag when expanded.
  const overflowHarness = makeHarness({
    locale: "en",
    mode: "project",
    projects: [],
    workspaces: [wMacSolo, wPcSolo, wPcChild],
    appearance: {
      showHostTags: true,
      showBranch: false,
      showLabels: false,
      workspaceLimit: "2",
      workspaceSort: "created",
    },
    client: { useHosts: () => hosts },
  });
  const overflowRenderer = overflowHarness.mount();
  t.after(() => overflowHarness.unmount());
  const showMore = overflowRenderer.root.findByProps({ accessibilityLabel: "Show 1 more", accessibilityRole: "button" });
  act(() => showMore.props.onPress());
  const { HostTag: OverflowHostTag } = overflowHarness.load("client/rows.tsx");
  assert.deepEqual(
    findOpenRow(overflowRenderer, "Mac Loose").findAllByType(OverflowHostTag).map((node) => node.props.label),
    ["MacBook Pro"],
  );
});

test("multi-host projectless rows omit HostTag when showHostTags is false, and single-host rows never show HostTag (#222)", (t) => {
  const hosts = [
    { serverId: "host-mac", label: "MacBook Pro", status: "online" },
    { serverId: "host-pc", label: "9800x3d", status: "online" },
  ];
  const wMac = hostWorkspace("host-mac", "w-mac", "Mac Loose", null, "2026-01-02T10:00:00Z");
  const wPc = hostWorkspace("host-pc", "w-pc", "PC Loose", null, "2026-01-03T10:00:00Z");

  // 1) Multi-host with showHostTags: false -> no HostTag and no MetaLine when branch/labels off.
  for (const mode of ["project", "status"]) {
    const harness = makeHarness({
      locale: "en",
      mode,
      projects: [],
      workspaces: [wMac, wPc],
      appearance: {
        showHostTags: false,
        showBranch: false,
        showLabels: false,
      },
      client: { useHosts: () => hosts },
    });
    const renderer = harness.mount();
    t.after(() => harness.unmount());
    const { HostTag, MetaLine } = harness.load("client/rows.tsx");
    assert.equal(renderer.root.findAllByType(HostTag).length, 0, `${mode}: showHostTags=false hides HostTag`);
    assert.equal(findOpenRow(renderer, "Mac Loose").findAllByType(MetaLine).length, 0);
    assert.equal(findOpenRow(renderer, "PC Loose").findAllByType(MetaLine).length, 0);
  }

  // 2) Single-host with showHostTags: true -> no HostTag (even when useHosts lists 2 hosts, only 1 has workspaces/projects).
  for (const mode of ["project", "status"]) {
    const harness = makeHarness({
      locale: "en",
      mode,
      projects: [{ ref: pAlpha, hostId: "host-a", displayName: "Alpha", rootPath: "/alpha", iconRevision: null }],
      workspaces: [inAlpha, older, newer],
      appearance: {
        showHostTags: true,
        showBranch: false,
        showLabels: false,
      },
    });
    const renderer = harness.mount();
    t.after(() => harness.unmount());
    const { HostTag, MetaLine } = harness.load("client/rows.tsx");
    assert.equal(renderer.root.findAllByType(HostTag).length, 0, `${mode}: single-host has no HostTag`);
    assert.equal(findOpenRow(renderer, "Older").findAllByType(MetaLine).length, 0);
    assert.equal(findOpenRow(renderer, "Newer").findAllByType(MetaLine).length, 0);
  }
});

test("toggling showHostTags re-measures relationship rails synchronously for projectless rows (#222)", (t) => {
  const hostsList = [
    { serverId: "host-mac", label: "MacBook Pro", status: "online" },
    { serverId: "host-pc", label: "9800x3d", status: "online" },
  ];
  const wParent = hostWorkspace("host-mac", "w-parent", "Mac Parent", null, "2026-01-03T10:00:00Z");
  const aParent = hostAgent("host-mac", "a-parent", "Mac Parent", wParent);
  const wChild = hostWorkspace("host-pc", "w-child", "PC Child", null, "2026-01-02T10:00:00Z", {
    parentAgent: aParent.ref,
  });
  const aChild = hostAgent("host-pc", "a-child", "PC Child", wChild, aParent.ref);

  const workspaces = [wParent, wChild];
  const agents = [aParent, aChild];
  const workspaceMap = new Map(workspaces.map((w) => [w.ref.key, w]));
  const agentMap = new Map(agents.map((a) => [a.ref.key, a]));

  let currentAppearance = {
    showHostTags: true,
    showRelations: true,
    showBranch: false,
    showLabels: false,
    workspaceSort: "created",
  };
  let revision = 1;
  let parentRowHeight = 42;
  let childRowTop = 180;

  const ready = (rev, values) => ({
    status: "ready",
    revision: rev,
    values,
    saving: false,
    saveError: null,
    save: async () => true,
    reset: async () => true,
    reload: async () => {},
  });

  const groupsSettings = ready("g1", { groups: [{ id: "g1", name: "Work", projects: [] }], parents: {} });
  const layoutSettings = ready("l1", { collapsed: [], mode: "project" });
  const decorationsSettings = ready("d1", { groups: {}, projects: {}, workspaces: {} });
  const orderSettings = ready("o1", { projects: {} });
  const emptyList = [];
  const noProjectGrouped = [{ key: "l:no-project", title: null, color: null, items: [wParent.ref, wChild.ref] }];
  const allGrouped = [{ key: "no-project", title: null, color: null, items: [wParent.ref, wChild.ref] }];
  const agentsGrouped = [
    { key: `w:${wParent.ref.key}`, title: null, color: null, items: [aParent.ref] },
    { key: `w:${wChild.ref.key}`, title: null, color: null, items: [aChild.ref] },
    { key: `a:${aParent.ref.key}`, title: null, color: null, items: [aChild.ref] },
  ];
  const rpcCall = async () => ({ serverId: "host-mac", projectIds: [] });
  let appearanceSnapshot = null;

  const load = createLoader({
    "react-native": { Platform: { OS: "web" } },
    // Match real @tanstack/react-query structural sharing so unrelated renders keep providerRows stable.
    "@tanstack/react-query": { useQueries: () => emptyList },
    "@getpaseo/plugin/client": {
      useTranslation: () => ({ locale: "en" }),
      useSettings: (doc) => {
        if (doc.id === "groups") return groupsSettings;
        if (doc.id === "layout") return layoutSettings;
        if (doc.id === "decorations") return decorationsSettings;
        if (doc.id === "workspace-order") return orderSettings;
        if (!appearanceSnapshot || appearanceSnapshot.revision !== `a${revision}`) {
          appearanceSnapshot = ready(`a${revision}`, doc.schema.parse(currentAppearance));
        }
        return appearanceSnapshot;
      },
      useHosts: () => hostsList,
      useProjects: () => emptyList,
      useWorkspaces: (q) => {
        if (q?.orderBy === "pinnedAt") return emptyList;
        if (q?.groupBy) {
          // Visible workspaces query groups with prefix buckets ("l:..."), allWorkspaces groups by projectKeyOf ("no-project").
          const probe = q.groupBy(wParent);
          return typeof probe === "string" && probe.startsWith("l:") ? noProjectGrouped : allGrouped;
        }
        return emptyList;
      },
      useAgents: () => agentsGrouped,
      useProject: () => null,
      useWorkspace: (r, sel) => {
        const snap = workspaceMap.get(r.key) ?? null;
        return snap && sel ? sel(snap) : snap;
      },
      useAgent: (r, sel) => {
        const snap = agentMap.get(r.key) ?? null;
        return snap && sel ? sel(snap) : snap;
      },
      useRpc: () => rpcCall,
      usePaseo: () => ({}),
    },
  });

  const entry = load("index.client.tsx").default;
  let SidebarComponent = null;
  entry({
    openSettings() {},
    addSettingsScreen: () => () => {},
    addSidebarView(contribution) {
      SidebarComponent = contribution.Component;
      return () => {};
    },
  });
  const { RelationshipRail } = load("client/relationship-rail.tsx");

  const createNodeMock = (element) => {
    if (element.type === "ScrollView") return { scrollTo() {} };
    if (element.type !== "View") return {};
    const props = element.props ?? {};
    const isContent = props.collapsable === false && Array.isArray(props.children);
    const wsKey = props.collapsable === false ? props.children?.props?.reference?.key : undefined;
    if (isContent) {
      return {
        getBoundingClientRect: () => ({ top: 100, height: 400, width: 280 }),
        addEventListener() {},
        removeEventListener() {},
        querySelectorAll: () => [],
      };
    }
    if (wsKey === wParent.ref.key) {
      return { getBoundingClientRect: () => ({ top: 100, height: parentRowHeight, width: 280 }) };
    }
    if (wsKey === wChild.ref.key) {
      return { getBoundingClientRect: () => ({ top: childRowTop, height: 32, width: 280 }) };
    }
    return { addEventListener() {}, removeEventListener() {}, querySelectorAll: () => [] };
  };

  const viewProps = {
    theme,
    layout: { compact: false, platform: "web" },
    active: { workspace: null, agent: null },
    navigation: { openWorkspace() {}, openAgent() {}, openTerminal() {}, openProject() {} },
    dismiss() {},
  };

  let renderer;
  act(() => {
    renderer = create(React.createElement(SidebarComponent, viewProps), { createNodeMock });
  });
  t.after(() => act(() => renderer.unmount()));

  const railBefore = renderer.root.findByType(RelationshipRail).props.rails;
  assert.equal(railBefore.length, 1);
  assert.equal(railBefore[0].parent, 21, "initial parent center reflects 42px row with HostTag");
  assert.equal(railBefore[0].children[0].y, 96, "initial child center");

  // Toggle showHostTags off: projectless row drops MetaLine and shrinks without synthetic onLayout callbacks.
  parentRowHeight = 32;
  childRowTop = 170;
  currentAppearance = { ...currentAppearance, showHostTags: false };
  revision += 1;

  act(() => {
    renderer.update(React.createElement(SidebarComponent, viewProps));
  });

  const railAfter = renderer.root.findByType(RelationshipRail).props.rails;
  assert.equal(railAfter.length, 1);
  assert.equal(railAfter[0].parent, 16, "rail re-measured synchronously when showHostTags toggled off");
  assert.equal(railAfter[0].children[0].y, 86, "rail child y updated synchronously");
});
