const assert = require("node:assert/strict");
const { test } = require("node:test");
const React = require("react");
const { act, create } = require("react-test-renderer");
const { createLoader, flattenStyle, makeHarness, ref, textOf, theme } = require("./helpers/loader.cjs");

function buildFixture() {
  const pAlpha = ref("project", "host-a", "prj-alpha");
  const pBeta = ref("project", "host-a", "prj-beta");

  const wPinnedPlain = ref("workspace", "host-a", "w-pinned-plain");
  const wPinnedRelated = ref("workspace", "host-a", "w-pinned-related");
  const wPinnedNoBranch = ref("workspace", "host-a", "w-pinned-no-branch");
  const wRegularAlpha = ref("workspace", "host-a", "w-regular-alpha");
  const wChildBeta = ref("workspace", "host-a", "w-child-beta");

  const aPinnedRelated = ref("agent", "host-a", "a-pinned-related");
  const aPinnedPlain = ref("agent", "host-a", "a-pinned-plain");
  const aRegularAlpha = ref("agent", "host-a", "a-regular-alpha");
  const aChildBeta = ref("agent", "host-a", "a-child-beta");

  const projects = [
    { ref: pAlpha, hostId: "host-a", displayName: "Alpha Core", rootPath: "/alpha", iconRevision: null },
    { ref: pBeta, hostId: "host-a", displayName: "Beta Web", rootPath: "/beta", iconRevision: null },
  ];

  const workspaces = [
    {
      ref: wPinnedPlain,
      hostId: "host-a",
      project: pAlpha,
      pinnedAt: "2026-01-01T10:00:00Z",
      labels: ["urgent"],
      background: false,
      branch: "feat/pinned-plain",
      createdAt: "2026-01-01T10:00:00Z",
      lastPromptAt: null,
      parentAgent: null,
      indicator: "done",
      indicatorLabel: null,
      id: "w-pinned-plain",
      projectId: "prj-alpha",
      projectDisplayName: "Alpha Core",
      name: "Pinned Plain",
      title: "Pinned Plain",
      status: "done",
      statusEnteredAt: null,
      archivingAt: null,
      diffStat: null,
    },
    {
      ref: wPinnedRelated,
      hostId: "host-a",
      project: pAlpha,
      pinnedAt: "2026-01-02T10:00:00Z",
      labels: ["backend"],
      background: false,
      branch: "feat/pinned-related",
      createdAt: "2026-01-02T10:00:00Z",
      lastPromptAt: null,
      parentAgent: null,
      indicator: "done",
      indicatorLabel: null,
      id: "w-pinned-related",
      projectId: "prj-alpha",
      projectDisplayName: "Alpha Core",
      name: "Pinned Related",
      title: "Pinned Related",
      status: "done",
      statusEnteredAt: null,
      archivingAt: null,
      diffStat: null,
    },
    {
      ref: wPinnedNoBranch,
      hostId: "host-a",
      project: pBeta,
      pinnedAt: "2026-01-03T10:00:00Z",
      labels: ["docs"],
      background: false,
      branch: null,
      createdAt: "2026-01-03T10:00:00Z",
      lastPromptAt: null,
      parentAgent: null,
      indicator: "done",
      indicatorLabel: null,
      id: "w-pinned-no-branch",
      projectId: "prj-beta",
      projectDisplayName: "Beta Web",
      name: "Pinned No Branch",
      title: "Pinned No Branch",
      status: "done",
      statusEnteredAt: null,
      archivingAt: null,
      diffStat: null,
    },
    {
      ref: wRegularAlpha,
      hostId: "host-a",
      project: pAlpha,
      pinnedAt: null,
      labels: ["frontend"],
      background: false,
      branch: "fix/regular-alpha",
      createdAt: "2026-01-04T10:00:00Z",
      lastPromptAt: null,
      parentAgent: null,
      indicator: "done",
      indicatorLabel: null,
      id: "w-regular-alpha",
      projectId: "prj-alpha",
      projectDisplayName: "Alpha Core",
      name: "Regular Alpha",
      title: "Regular Alpha",
      status: "done",
      statusEnteredAt: null,
      archivingAt: null,
      diffStat: null,
    },
    {
      ref: wChildBeta,
      hostId: "host-a",
      project: pBeta,
      pinnedAt: null,
      labels: ["qa"],
      background: false,
      branch: "feat/child-beta",
      createdAt: "2026-01-05T10:00:00Z",
      lastPromptAt: null,
      parentAgent: aPinnedRelated,
      indicator: "done",
      indicatorLabel: null,
      id: "w-child-beta",
      projectId: "prj-beta",
      projectDisplayName: "Beta Web",
      name: "Child Beta",
      title: "Child Beta",
      status: "done",
      statusEnteredAt: null,
      archivingAt: null,
      diffStat: null,
    },
  ];

  const agents = [
    {
      ref: aPinnedPlain,
      hostId: "host-a",
      workspace: wPinnedPlain,
      parentAgent: null,
      id: "a-pinned-plain",
      workspaceId: "w-pinned-plain",
      status: "idle",
      background: false,
      createdAt: "2026-01-01T10:00:00Z",
      title: "Pinned Plain",
      requiresAttention: false,
    },
    {
      ref: aPinnedRelated,
      hostId: "host-a",
      workspace: wPinnedRelated,
      parentAgent: null,
      id: "a-pinned-related",
      workspaceId: "w-pinned-related",
      status: "idle",
      background: false,
      createdAt: "2026-01-02T10:00:00Z",
      title: "Pinned Related",
      requiresAttention: false,
    },
    {
      ref: aRegularAlpha,
      hostId: "host-a",
      workspace: wRegularAlpha,
      parentAgent: null,
      id: "a-regular-alpha",
      workspaceId: "w-regular-alpha",
      status: "idle",
      background: false,
      createdAt: "2026-01-04T10:00:00Z",
      title: "Regular Alpha",
      requiresAttention: false,
    },
    {
      ref: aChildBeta,
      hostId: "host-a",
      workspace: wChildBeta,
      parentAgent: aPinnedRelated,
      id: "a-child-beta",
      workspaceId: "w-child-beta",
      status: "idle",
      background: false,
      createdAt: "2026-01-05T10:00:00Z",
      title: "Child Beta",
      requiresAttention: false,
    },
  ];

  const groups = [{ id: "g1", name: "Work", projects: [pAlpha.key, pBeta.key] }];
  return {
    refs: {
      pAlpha,
      pBeta,
      wPinnedPlain,
      wPinnedRelated,
      wPinnedNoBranch,
      wRegularAlpha,
      wChildBeta,
      aPinnedRelated,
      aChildBeta,
    },
    projects,
    workspaces,
    agents,
    groups,
  };
}

function findRow(renderer, title) {
  return renderer.root.findByProps({ accessibilityLabel: `Open ${title}`, accessibilityRole: "button" });
}

function metaLineOf(row, load) {
  const { MetaLine } = load("client/rows.tsx");
  const lines = row.findAllByType(MetaLine);
  return lines[0] ?? null;
}

/** Flatten MetaLine's direct child items into a readable ordered token list for exact order assertions. */
function metaTokens(metaNode) {
  const container = metaNode.findByType("View");
  const tokens = [];
  for (const child of container.children) {
    if (!child || typeof child === "string") continue;
    if (child.type === "Text") {
      tokens.push({ kind: "text", value: textOf(child) });
    } else if (child.type === "View") {
      const icons = child.findAllByType("Icon");
      const text = textOf(child);
      tokens.push({ kind: "item", icon: icons[0]?.props.name ?? null, text });
    } else {
      // MetaLabelChips renders Fragment -> LabelChip -> View -> Text
      const texts = child.findAllByType("Text").map((node) => textOf(node));
      for (const value of texts) tokens.push({ kind: "label", text: value });
    }
  }
  return tokens;
}

function mountSidebar(t, appearance = {}, extra = {}) {
  const data = buildFixture();
  const harness = makeHarness({
    locale: "en",
    projects: data.projects,
    workspaces: extra.workspaces ?? data.workspaces,
    agents: extra.agents ?? data.agents,
    groups: data.groups,
    appearance,
    syncRect: extra.syncRect ?? false,
  });
  const renderer = harness.mount();
  t.after(() => harness.unmount());
  return { data, harness, renderer };
}

// --- Plain WorkspaceRow path (showRelations: false) ---

test("plain WorkspaceRow: pinned row shows Folder + project name even when showBranch and showLabels are false", (t) => {
  const { harness, renderer } = mountSidebar(t, {
    showRelations: false,
    showBranch: false,
    showLabels: false,
  });

  const row = findRow(renderer, "Pinned Plain");
  assert.equal(flattenStyle(row.props.style).paddingLeft, 18, "pinned row keeps indent = 18");
  const meta = metaLineOf(row, harness.load);
  assert.ok(meta, "pinned row renders MetaLine even when showBranch and showLabels are off");
  assert.deepEqual(metaTokens(meta), [{ kind: "item", icon: "Folder", text: "Alpha Core" }]);

  // Verify the content container gets paddingVertical: 3 when MetaLine is shown.
  const contentContainer = meta.parent;
  assert.equal(flattenStyle(contentContainer.props.style).paddingVertical, 3);
});

test("plain WorkspaceRow: pinned row renders project · branch when showBranch is true and showLabels is false", (t) => {
  const { harness, renderer } = mountSidebar(t, {
    showRelations: false,
    showBranch: true,
    showLabels: false,
  });

  const row = findRow(renderer, "Pinned Plain");
  const meta = metaLineOf(row, harness.load);
  assert.ok(meta);
  assert.deepEqual(metaTokens(meta), [
    { kind: "item", icon: "Folder", text: "Alpha Core" },
    { kind: "text", value: "·" },
    { kind: "item", icon: "GitBranch", text: "feat/pinned-plain" },
  ]);
});

test("plain WorkspaceRow: pinned row renders project · branch · labels in one MetaLine", (t) => {
  const { harness, renderer } = mountSidebar(t, {
    showRelations: false,
    showBranch: true,
    showLabels: true,
  });

  const row = findRow(renderer, "Pinned Plain");
  const meta = metaLineOf(row, harness.load);
  assert.ok(meta);
  assert.deepEqual(metaTokens(meta), [
    { kind: "item", icon: "Folder", text: "Alpha Core" },
    { kind: "text", value: "·" },
    { kind: "item", icon: "GitBranch", text: "feat/pinned-plain" },
    { kind: "text", value: "·" },
    { kind: "label", text: "urgent" },
  ]);
});

test("plain WorkspaceRow: pinned row with project and labels (no branch) renders project · label without extra dot", (t) => {
  const { harness, renderer } = mountSidebar(t, {
    showRelations: false,
    showBranch: true,
    showLabels: true,
  });

  const row = findRow(renderer, "Pinned No Branch");
  const meta = metaLineOf(row, harness.load);
  assert.ok(meta);
  assert.deepEqual(metaTokens(meta), [
    { kind: "item", icon: "Folder", text: "Beta Web" },
    { kind: "text", value: "·" },
    { kind: "label", text: "docs" },
  ]);
});

// --- RelationshipWorkspace path (showRelations: true) ---

test("RelationshipWorkspace: both related and unrelated pinned rows show Folder + project as first MetaLine item", (t) => {
  const { harness, renderer } = mountSidebar(t, {
    showRelations: true,
    showBranch: false,
    showLabels: false,
  });

  // Related pinned row (goes through RelatedWorkspaceRow -> WorkspaceRow)
  const relatedRow = findRow(renderer, "Pinned Related");
  const relatedMeta = metaLineOf(relatedRow, harness.load);
  assert.ok(relatedMeta, "related pinned row renders MetaLine when showBranch/showLabels are off");
  assert.deepEqual(metaTokens(relatedMeta), [{ kind: "item", icon: "Folder", text: "Alpha Core" }]);

  // Unrelated pinned row (goes through RelationshipWorkspace fallback -> WorkspaceRow)
  const unrelatedRow = findRow(renderer, "Pinned Plain");
  const unrelatedMeta = metaLineOf(unrelatedRow, harness.load);
  assert.ok(unrelatedMeta, "unrelated pinned row renders MetaLine when showBranch/showLabels are off");
  assert.deepEqual(metaTokens(unrelatedMeta), [{ kind: "item", icon: "Folder", text: "Alpha Core" }]);

  // Also verify with branch and labels enabled under showRelations: true.
  const full = mountSidebar(t, {
    showRelations: true,
    showBranch: true,
    showLabels: true,
  });
  const fullRelatedMeta = metaLineOf(findRow(full.renderer, "Pinned Related"), full.harness.load);
  assert.ok(fullRelatedMeta);
  assert.deepEqual(metaTokens(fullRelatedMeta), [
    { kind: "item", icon: "Folder", text: "Alpha Core" },
    { kind: "text", value: "·" },
    { kind: "item", icon: "GitBranch", text: "feat/pinned-related" },
    { kind: "text", value: "·" },
    { kind: "label", text: "backend" },
  ]);
});

test("RelationshipWorkspace: rail re-measures synchronously when textSize changes pinned row height under spacious density", (t) => {
  const data = buildFixture();
  const projectMap = new Map(data.projects.map((p) => [p.ref.key, p]));
  const workspaceMap = new Map(data.workspaces.map((w) => [w.ref.key, w]));
  const agentMap = new Map(data.agents.map((a) => [a.ref.key, a]));

  // density: "spacious" clamps look.row to 34 for both textSize 12 and 14, while look.line/smallLine
  // grow the two-line pinned row from 37px to 43px. railLayoutKey must reflect that change.
  let currentAppearance = {
    density: "spacious",
    textSize: 12,
    showRelations: true,
    showBranch: false,
    showLabels: false,
    showPinned: true,
  };
  let pinnedRowHeight = 38;
  let childRowTop = 200;

  function queryItems(list, query = {}) {
    let filtered = query.where ? list.filter(query.where) : [...list];
    if (query.orderBy) {
      if (typeof query.orderBy === "function") filtered.sort(query.orderBy);
      else if (Array.isArray(query.orderBy)) {
        const [field, dir] = query.orderBy;
        filtered.sort((a, b) => {
          const cmp = String(a[field] ?? "").localeCompare(String(b[field] ?? ""));
          return dir === "desc" ? -cmp : cmp;
        });
      } else {
        const field = query.orderBy;
        filtered.sort((a, b) => String(a[field] ?? "").localeCompare(String(b[field] ?? "")));
      }
    }
    if (!query.groupBy) return filtered.map((item) => item.ref);
    const grouped = new Map();
    for (const item of filtered) {
      const raw = query.groupBy(item);
      const keys = Array.isArray(raw) ? raw : [raw];
      for (const entry of keys) {
        const key = typeof entry === "string" ? entry : entry.key;
        if (!grouped.has(key)) grouped.set(key, []);
        grouped.get(key).push(item.ref);
      }
    }
    return [...grouped.entries()].map(([key, items]) => ({ key, title: null, color: null, items }));
  }

  let revision = 1;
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

  // Match real Paseo SDK hooks: keep references stable when underlying store data has not changed,
  // so only the appearance settings document updates when textSize changes.
  const groupsSettings = ready("g1", { groups: data.groups, parents: {} });
  const layoutSettings = ready("l1", { collapsed: [] });
  const decorationsSettings = ready("d1", { groups: {}, projects: {}, workspaces: {} });
  const hostsList = [{ serverId: "host-a", label: "MacBook", status: "online" }];
  const projectsList = queryItems(data.projects, { orderBy: "displayName" });
  const pinnedList = queryItems(data.workspaces, {
    where: (item) => !!item.pinnedAt && !item.background && !item.archivingAt,
    orderBy: "pinnedAt",
  });
  const visibleWorkspacesByProject = queryItems(data.workspaces, {
    where: (item) => !item.background && !item.archivingAt,
    groupBy: (item) => item.project.key,
  });
  const agentsGrouped = queryItems(data.agents, {
    where: (agent) => !agent.background,
    orderBy: ["createdAt", "asc"],
    groupBy: (agent) =>
      agent.parentAgent ? [`w:${agent.workspace.key}`, `a:${agent.parentAgent.key}`] : `w:${agent.workspace.key}`,
  });
  const workspaceByProjectCache = new Map();
  const getProjectWorkspaces = (q) => {
    const result = queryItems(data.workspaces, q);
    const sig = result.map((r) => r.key).join(",");
    const cached = workspaceByProjectCache.get(sig);
    if (cached) return cached;
    workspaceByProjectCache.set(sig, result);
    return result;
  };
  let appearanceSnapshot = null;

  const load = createLoader({
    "react-native": { Platform: { OS: "web" } },
    "@getpaseo/plugin/client": {
      useTranslation: () => ({ locale: "en" }),
      useSettings: (doc) => {
        if (doc.id === "groups") return groupsSettings;
        if (doc.id === "layout") return layoutSettings;
        if (doc.id === "decorations") return decorationsSettings;
        if (!appearanceSnapshot || appearanceSnapshot.revision !== `a${revision}`) {
          appearanceSnapshot = ready(`a${revision}`, doc.schema.parse(currentAppearance));
        }
        return appearanceSnapshot;
      },
      useHosts: () => hostsList,
      useProjects: () => projectsList,
      useWorkspaces: (q) => {
        if (q?.orderBy === "pinnedAt") return pinnedList;
        if (q?.groupBy) return visibleWorkspacesByProject;
        return getProjectWorkspaces(q);
      },
      useAgents: () => agentsGrouped,
      useProject: (r, sel) => {
        const snap = projectMap.get(r.key) ?? null;
        return snap && sel ? sel(snap) : snap;
      },
      useWorkspace: (r, sel) => {
        const snap = workspaceMap.get(r.key) ?? null;
        return snap && sel ? sel(snap) : snap;
      },
      useAgent: (r, sel) => {
        const snap = agentMap.get(r.key) ?? null;
        return snap && sel ? sel(snap) : snap;
      },
      useRpc: () => async () => ({ serverId: "host-a", projectIds: [] }),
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

  // Assign deterministic DOM rects to content container and the two RelationAnchor views.
  let viewOrdinal = 0;
  const createNodeMock = (element) => {
    if (element.type === "ScrollView") return { scrollTo() {} };
    if (element.type !== "View") return {};
    const props = element.props ?? {};
    const children = props.children;
    const isContent = props.collapsable === false && Array.isArray(children);
    const isAnchor = props.collapsable === false && !Array.isArray(children);
    if (isContent) {
      return {
        getBoundingClientRect: () => ({ top: 100, height: 400, width: 280 }),
        addEventListener() {},
        removeEventListener() {},
        querySelectorAll: () => [],
      };
    }
    if (isAnchor) {
      const idx = viewOrdinal++;
      // First anchor mounted is Pinned Related (parent), second is Child Beta (child).
      const role = idx === 0 ? "parent" : "child";
      return {
        getBoundingClientRect: () =>
          role === "parent"
            ? { top: 100, height: pinnedRowHeight, width: 280 }
            : { top: childRowTop, height: 34, width: 280 },
      };
    }
    return {
      addEventListener() {},
      removeEventListener() {},
      querySelectorAll: () => [],
    };
  };

  const viewProps = {
    theme,
    layout: { compact: false, platform: "web" },
    active: { workspace: null, agent: null },
    navigation: {
      openWorkspace() {},
      openAgent() {},
      openTerminal() {},
      openProject() {},
    },
    dismiss() {},
  };

  let renderer;
  act(() => {
    renderer = create(React.createElement(SidebarComponent, viewProps), { createNodeMock });
  });
  t.after(() => act(() => renderer.unmount()));

  const railBefore = renderer.root.findByType(RelationshipRail).props.rails;
  assert.equal(railBefore.length, 1);
  assert.equal(railBefore[0].parent, 19, "initial parent center reflects 38px pinned row");
  assert.equal(railBefore[0].children[0].y, 117, "initial child center");

  // Bump textSize 12 -> 14 under spacious density (look.row remains 34, look.line/smallLine increase)
  // and reflect the taller pinned row in DOM rects without firing synthetic onLayout callbacks.
  pinnedRowHeight = 44;
  childRowTop = 206;
  currentAppearance = { ...currentAppearance, textSize: 14 };
  revision += 1;

  act(() => {
    renderer.update(React.createElement(SidebarComponent, viewProps));
  });

  const railAfter = renderer.root.findByType(RelationshipRail).props.rails;
  assert.equal(railAfter.length, 1);
  assert.equal(railAfter[0].parent, 22, "rail re-measured synchronously for taller pinned row");
  assert.equal(railAfter[0].children[0].y, 123, "rail child y updated synchronously");
});

// --- Negative controls: rows outside Pinned must never change ---

test("non-pinned rows never show Folder icon or project name in MetaLine across all flag combinations", (t) => {
  for (const showRelations of [false, true]) {
    // 1) showBranch: false, showLabels: false -> no MetaLine at all
    const minimal = mountSidebar(t, {
      showRelations,
      showBranch: false,
      showLabels: false,
    });
    for (const title of ["Regular Alpha", "Child Beta"]) {
      const row = findRow(minimal.renderer, title);
      assert.equal(
        metaLineOf(row, minimal.harness.load),
        null,
        `unpinned "${title}" (showRelations=${showRelations}) has no MetaLine when branch/labels off`,
      );
      const folderIcons = row.findAll((node) => node.type === "Icon" && node.props.name === "Folder");
      assert.equal(folderIcons.length, 0);
    }

    // 2) showBranch: true, showLabels: true -> MetaLine has branch · label only, no Folder or project name
    const full = mountSidebar(t, {
      showRelations,
      showBranch: true,
      showLabels: true,
    });

    const regularMeta = metaLineOf(findRow(full.renderer, "Regular Alpha"), full.harness.load);
    assert.ok(regularMeta);
    assert.deepEqual(metaTokens(regularMeta), [
      { kind: "item", icon: "GitBranch", text: "fix/regular-alpha" },
      { kind: "text", value: "·" },
      { kind: "label", text: "frontend" },
    ]);

    const childMeta = metaLineOf(findRow(full.renderer, "Child Beta"), full.harness.load);
    assert.ok(childMeta);
    assert.deepEqual(metaTokens(childMeta), [
      { kind: "item", icon: "GitBranch", text: "feat/child-beta" },
      { kind: "text", value: "·" },
      { kind: "label", text: "qa" },
    ]);
  }
});

test("when showPinned is false, pinned workspaces render under their project without project name in MetaLine", (t) => {
  const { harness, renderer } = mountSidebar(t, {
    showPinned: false,
    showRelations: false,
    showBranch: false,
    showLabels: false,
  });

  const row = findRow(renderer, "Pinned Plain");
  assert.equal(metaLineOf(row, harness.load), null, "workspace under ProjectBlock has no MetaLine when branch/labels off");
  const folderIcons = row.findAll((node) => node.type === "Icon" && node.props.name === "Folder");
  assert.equal(folderIcons.length, 0);
});

// --- Multi-host HostTag on Pinned rows (#222) ---

function buildMultiHostFixture() {
  const hosts = [
    { serverId: "host-mac", label: "MacBook Pro", status: "online" },
    { serverId: "host-pc", label: "9800x3d", status: "online" },
  ];
  const projectRef = (hostId, id) => ({ kind: "project", hostId, id, key: JSON.stringify([hostId, id]) });
  const pDownloads = projectRef("host-mac", "prj-downloads");
  const pBlender = projectRef("host-pc", "prj-blender");
  const pUngroupedMac = projectRef("host-mac", "prj-notes");

  const wPinnedDownloads = ref("workspace", "host-mac", "w-pinned-downloads");
  const wPinnedBlender = ref("workspace", "host-pc", "w-pinned-blender");
  const wPinnedNoProject = ref("workspace", "host-pc", "w-pinned-no-project");
  const wRegularDownloads = ref("workspace", "host-mac", "w-regular-downloads");
  const wRegularBlender = ref("workspace", "host-pc", "w-regular-blender");
  const wUngroupedMac = ref("workspace", "host-mac", "w-ungrouped-mac");

  const aPinnedBlender = ref("agent", "host-pc", "a-pinned-blender");
  const aRegularBlender = ref("agent", "host-pc", "a-regular-blender");
  const aPinnedDownloads = ref("agent", "host-mac", "a-pinned-downloads");

  const projects = [
    { ref: pDownloads, hostId: "host-mac", displayName: "Downloads", rootPath: "/Users/me/Downloads", iconRevision: null },
    { ref: pBlender, hostId: "host-pc", displayName: "blender", rootPath: "/work/blender", iconRevision: null },
    { ref: pUngroupedMac, hostId: "host-mac", displayName: "Notes", rootPath: "/Users/me/Notes", iconRevision: null },
  ];

  const makeWs = (wsRef, hostId, project, projectDisplayName, title, extra = {}) => ({
    ref: wsRef,
    hostId,
    project,
    projectDisplayName,
    pinnedAt: null,
    labels: [],
    background: false,
    branch: null,
    createdAt: "2026-01-01T10:00:00Z",
    lastPromptAt: null,
    parentAgent: null,
    indicator: "done",
    indicatorLabel: null,
    id: wsRef.id,
    projectId: project?.id ?? null,
    name: title,
    title,
    status: "done",
    statusEnteredAt: null,
    archivingAt: null,
    diffStat: null,
    ...extra,
  });

  const workspaces = [
    makeWs(wPinnedBlender, "host-pc", pBlender, "blender", "Render pass", {
      pinnedAt: "2026-01-01T10:00:00Z",
      branch: "feat/cycles",
      labels: ["gpu"],
    }),
    makeWs(wPinnedDownloads, "host-mac", pDownloads, "Downloads", "Sort invoices", {
      pinnedAt: "2026-01-02T10:00:00Z",
      branch: "chore/invoices",
      labels: ["admin"],
    }),
    makeWs(wPinnedNoProject, "host-pc", null, null, "Scratchpad", {
      pinnedAt: "2026-01-03T10:00:00Z",
      branch: "tmp/scratch",
      labels: ["misc"],
    }),
    makeWs(wRegularBlender, "host-pc", pBlender, "blender", "Shader cleanup", {
      branch: "fix/shader",
      labels: ["fx"],
      parentAgent: aPinnedBlender,
    }),
    makeWs(wRegularDownloads, "host-mac", pDownloads, "Downloads", "Archive receipts", {
      branch: "chore/receipts",
      labels: ["ops"],
    }),
    makeWs(wUngroupedMac, "host-mac", pUngroupedMac, "Notes", "Daily log", {
      branch: "docs/daily",
      labels: ["notes"],
    }),
  ];

  const agents = [
    {
      ref: aPinnedBlender,
      hostId: "host-pc",
      workspace: wPinnedBlender,
      parentAgent: null,
      id: "a-pinned-blender",
      workspaceId: "w-pinned-blender",
      status: "idle",
      background: false,
      createdAt: "2026-01-01T10:00:00Z",
      title: "Render pass",
      requiresAttention: false,
    },
    {
      ref: aRegularBlender,
      hostId: "host-pc",
      workspace: wRegularBlender,
      parentAgent: aPinnedBlender,
      id: "a-regular-blender",
      workspaceId: "w-regular-blender",
      status: "idle",
      background: false,
      createdAt: "2026-01-02T10:00:00Z",
      title: "Shader cleanup",
      requiresAttention: false,
    },
    {
      ref: aPinnedDownloads,
      hostId: "host-mac",
      workspace: wPinnedDownloads,
      parentAgent: null,
      id: "a-pinned-downloads",
      workspaceId: "w-pinned-downloads",
      status: "idle",
      background: false,
      createdAt: "2026-01-03T10:00:00Z",
      title: "Sort invoices",
      requiresAttention: false,
    },
  ];

  const groups = [{ id: "g1", name: "Work", projects: [pDownloads.key, pBlender.key] }];
  return { hosts, projects, workspaces, agents, groups };
}

function metaItems(metaNode, load) {
  const { HostTag, PullRequestDetails } = load("client/rows.tsx");
  const container = metaNode.findByType("View");
  const parseChild = (child) => {
    if (!child || typeof child === "string") return [];
    if (child.type === HostTag) {
      assert.equal(textOf(child), child.props.label);
      return [{ kind: "host", text: child.props.label }];
    }
    if (child.type === PullRequestDetails) {
      return [{ kind: "pr", number: child.props.pr.number, text: textOf(child) }];
    }
    if (child.type === "Text") {
      return [{ kind: "text", value: textOf(child) }];
    }
    if (child.type === "View") {
      const hasHost = child.children.some((nested) => nested && typeof nested !== "string" && nested.type === HostTag);
      if (hasHost) {
        return [{ kind: "origin", items: child.children.flatMap(parseChild) }];
      }
      const icons = child.findAllByType("Icon");
      return [{ kind: "item", icon: icons[0]?.props.name ?? null, text: textOf(child) }];
    }
    const texts = child.findAllByType("Text").map((node) => textOf(node));
    return texts.map((text) => ({ kind: "label", text }));
  };
  return container.children.flatMap(parseChild);
}

function mountMultiHost(t, { appearance = {}, mode = "project", queryCache } = {}) {
  const data = buildMultiHostFixture();
  const harness = makeHarness({
    locale: "en",
    mode,
    projects: data.projects,
    workspaces: data.workspaces,
    agents: data.agents,
    groups: data.groups,
    appearance,
    queryCache,
    client: { useHosts: () => data.hosts },
  });
  const renderer = harness.mount();
  t.after(() => harness.unmount());
  return { data, harness, renderer };
}

test("multi-host Pinned rows show HostTag beside project name (and standalone when projectless) across By project/By status and showRelations", (t) => {
  for (const mode of ["project", "status"]) {
    for (const showRelations of [false, true]) {
      const { harness, renderer } = mountMultiHost(t, {
        mode,
        appearance: {
          showHostTags: true,
          showRelations,
          showBranch: false,
          showLabels: false,
        },
      });
      const { HostTag } = harness.load("client/rows.tsx");

      // Related pinned row on 9800x3d (goes through RelatedWorkspaceRow when showRelations is true).
      const blenderMeta = metaLineOf(findRow(renderer, "Render pass"), harness.load);
      assert.ok(blenderMeta, `${mode} showRelations=${showRelations}: pinned blender renders MetaLine`);
      assert.deepEqual(metaItems(blenderMeta, harness.load), [
        {
          kind: "origin",
          items: [
            { kind: "item", icon: "Folder", text: "blender" },
            { kind: "host", text: "9800x3d" },
          ],
        },
      ]);

      // Unrelated pinned row on MacBook Pro.
      const downloadsMeta = metaLineOf(findRow(renderer, "Sort invoices"), harness.load);
      assert.ok(downloadsMeta, `${mode} showRelations=${showRelations}: pinned Downloads renders MetaLine`);
      assert.deepEqual(metaItems(downloadsMeta, harness.load), [
        {
          kind: "origin",
          items: [
            { kind: "item", icon: "Folder", text: "Downloads" },
            { kind: "host", text: "MacBook Pro" },
          ],
        },
      ]);

      // Projectless pinned row on 9800x3d renders standalone HostTag in MetaLine.
      const scratchMeta = metaLineOf(findRow(renderer, "Scratchpad"), harness.load);
      assert.ok(scratchMeta, `${mode} showRelations=${showRelations}: projectless pinned row renders MetaLine`);
      assert.deepEqual(metaItems(scratchMeta, harness.load), [{ kind: "host", text: "9800x3d" }]);

      // Regular project-child workspace rows must NOT render a duplicate HostTag.
      for (const title of ["Shader cleanup", "Archive receipts", "Daily log"]) {
        const row = findRow(renderer, title);
        assert.equal(
          row.findAllByType(HostTag).length,
          0,
          `${mode} showRelations=${showRelations}: project child "${title}" has no duplicate HostTag`,
        );
      }

      // Parent project rows still show their own HostTag (grouped in By project; all in By status).
      const blenderProject = renderer.root.findByProps({ accessibilityLabel: "Collapse blender", accessibilityRole: "button" });
      assert.deepEqual(
        blenderProject.findAllByType(HostTag).map((node) => node.props.label),
        ["9800x3d"],
      );
      const downloadsProject = renderer.root.findByProps({ accessibilityLabel: "Collapse Downloads", accessibilityRole: "button" });
      assert.deepEqual(
        downloadsProject.findAllByType(HostTag).map((node) => node.props.label),
        ["MacBook Pro"],
      );
    }
  }
});

test("multi-host Pinned rows pair project + HostTag cleanly alongside branch, labels, and PR with no stray separator", (t) => {
  // 1) Branch + labels (no PR)
  const { harness, renderer } = mountMultiHost(t, {
    appearance: {
      showHostTags: true,
      showRelations: true,
      showBranch: true,
      showLabels: true,
    },
  });
  const blenderMeta = metaLineOf(findRow(renderer, "Render pass"), harness.load);
  assert.ok(blenderMeta);
  assert.deepEqual(metaItems(blenderMeta, harness.load), [
    {
      kind: "origin",
      items: [
        { kind: "item", icon: "Folder", text: "blender" },
        { kind: "host", text: "9800x3d" },
      ],
    },
    { kind: "text", value: "·" },
    { kind: "item", icon: "GitBranch", text: "feat/cycles" },
    { kind: "text", value: "·" },
    { kind: "label", text: "gpu" },
  ]);

  // Projectless pinned row with branch + labels renders HostTag · branch · label.
  const scratchMeta = metaLineOf(findRow(renderer, "Scratchpad"), harness.load);
  assert.ok(scratchMeta);
  assert.deepEqual(metaItems(scratchMeta, harness.load), [
    { kind: "host", text: "9800x3d" },
    { kind: "text", value: "·" },
    { kind: "item", icon: "GitBranch", text: "tmp/scratch" },
    { kind: "text", value: "·" },
    { kind: "label", text: "misc" },
  ]);

  // 2) With PR enabled: branch, [Folder + project + HostTag], PullRequestDetails, labels.
  const withPr = mountMultiHost(t, {
    appearance: {
      showHostTags: true,
      showBranch: true,
      showLabels: true,
      showPullRequests: true,
    },
    queryCache: ({ queryKey }) => {
      if (queryKey[1] !== "pull-requests") return { data: undefined };
      if (queryKey[2] !== "host-pc") return { data: {} };
      return {
        data: {
          [JSON.stringify(["host-pc", "w-pinned-blender", "feat/cycles"])]: {
            number: 88,
            state: "open",
            url: "https://github.com/org/blender/pull/88",
          },
        },
      };
    },
  });
  const prMeta = metaLineOf(findRow(withPr.renderer, "Render pass"), withPr.harness.load);
  assert.ok(prMeta);
  assert.deepEqual(metaItems(prMeta, withPr.harness.load), [
    { kind: "item", icon: "GitBranch", text: "feat/cycles" },
    {
      kind: "origin",
      items: [
        { kind: "item", icon: "Folder", text: "blender" },
        { kind: "host", text: "9800x3d" },
      ],
    },
    { kind: "pr", number: 88, text: "88" },
    { kind: "label", text: "gpu" },
  ]);
});

test("multi-host Pinned rows hide HostTag when showHostTags is false while keeping project name", (t) => {
  for (const mode of ["project", "status"]) {
    const { harness, renderer } = mountMultiHost(t, {
      mode,
      appearance: {
        showHostTags: false,
        showRelations: true,
        showBranch: false,
        showLabels: false,
      },
    });
    const { HostTag } = harness.load("client/rows.tsx");
    assert.equal(renderer.root.findAllByType(HostTag).length, 0, `${mode}: showHostTags=false hides all HostTags`);

    const blenderMeta = metaLineOf(findRow(renderer, "Render pass"), harness.load);
    assert.ok(blenderMeta);
    assert.deepEqual(metaTokens(blenderMeta), [{ kind: "item", icon: "Folder", text: "blender" }]);

    // Projectless pinned row drops MetaLine when host tag, branch, labels and PR are all absent.
    assert.equal(metaLineOf(findRow(renderer, "Scratchpad"), harness.load), null);
  }
});

test("single-host Pinned rows do not render HostTag even when showHostTags is true", (t) => {
  const { harness, renderer } = mountSidebar(t, {
    showHostTags: true,
    showRelations: true,
    showBranch: false,
    showLabels: false,
  });
  const { HostTag } = harness.load("client/rows.tsx");
  assert.equal(renderer.root.findAllByType(HostTag).length, 0);
  const meta = metaLineOf(findRow(renderer, "Pinned Plain"), harness.load);
  assert.ok(meta);
  assert.deepEqual(metaTokens(meta), [{ kind: "item", icon: "Folder", text: "Alpha Core" }]);
});
