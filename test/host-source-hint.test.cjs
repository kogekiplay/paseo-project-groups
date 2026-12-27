const assert = require("node:assert/strict");
const { test } = require("node:test");
const React = require("react");
const { act, create } = require("react-test-renderer");
const { createLoader, textOf, theme } = require("./helpers/loader.cjs");

const ref = (kind, hostId, id) => ({ kind, hostId, id, key: JSON.stringify([hostId, id]) });

function readySettings(revision, values) {
  return {
    status: "ready",
    revision,
    values,
    saving: false,
    saveError: null,
    save: async () => true,
    reset: async () => true,
    reload: async () => {},
  };
}

function mountSidebar(t, { hosts, projects = [], groups = [], projectIdsHandler }) {
  const projectIdsCalls = [];
  const projectMap = new Map(projects.map((project) => [project.ref.key, project]));
  const projectIdsRpc = async (input) => {
    projectIdsCalls.push(input);
    return projectIdsHandler ? projectIdsHandler(input) : { serverId: hosts[0]?.serverId ?? "srv-a", projectIds: [] };
  };
  const fallbackRpc = async () => ({});

  const load = createLoader({
    "@getpaseo/plugin/client": {
      useTranslation: () => ({ locale: "en" }),
      useHosts: () => hosts,
      useProjects: () => projects.map((project) => project.ref),
      useProject: (projectRef, selector) => {
        const snap = projectMap.get(projectRef.key) ?? null;
        return snap && selector ? selector(snap) : snap;
      },
      useWorkspaces: () => [],
      useAgents: () => [],
      useSettings: (doc) => {
        if (doc.id === "groups") return readySettings("g1", { groups, parents: {} });
        if (doc.id === "layout") return readySettings("l1", { collapsed: [], mode: "project" });
        if (doc.id === "decorations") return readySettings("d1", { groups: {}, projects: {}, workspaces: {} });
        if (doc.id === "workspace-order") return readySettings("o1", { projects: {} });
        return readySettings("a1", doc.schema.parse({}));
      },
      useRpc: (definition) => (definition.name === "project.ids" ? projectIdsRpc : fallbackRpc),
    },
  });

  let SidebarComponent = null;
  load("index.client.tsx").default({
    openSettings() {},
    addSettingsScreen: () => () => {},
    addSidebarView(contribution) {
      SidebarComponent = contribution.Component;
      return () => {};
    },
  });
  assert.ok(SidebarComponent, "index.client.tsx should register the sidebar view");

  const createNodeMock = (element) => {
    if (element.type === "ScrollView") return { scrollTo() {} };
    if (element.type === "View") {
      return {
        measureLayout: (_rel, cb) => cb(0, 0, 280, 28),
        measureInWindow: (cb) => cb(0, 0, 280, 600),
        addEventListener() {},
        removeEventListener() {},
        querySelectorAll: () => [],
      };
    }
    return {};
  };

  let renderer;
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

  const mount = async () => {
    await act(async () => {
      renderer = create(React.createElement(SidebarComponent, viewProps), { createNodeMock });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    t.after(() => act(() => renderer.unmount()));
  };

  const texts = () => renderer.root.findAllByType("Text").map(textOf);

  return { mount, texts, projectIdsCalls };
}

function mountSettings(t, { hosts, host }) {
  const load = createLoader({
    "@getpaseo/plugin/client": {
      useTranslation: () => ({ locale: "en" }),
      useHosts: () => hosts,
      useSettings: (doc) => readySettings("r1", doc.schema.parse({})),
    },
  });

  let SettingsComponent = null;
  load("index.client.tsx").default({
    openSettings() {},
    addSidebarView: () => () => {},
    addSettingsScreen(contribution) {
      SettingsComponent = contribution.Component;
      return () => {};
    },
  });
  assert.ok(SettingsComponent, "index.client.tsx should register the settings screen");

  const props = {
    theme,
    layout: { compact: false, platform: "web" },
    ...(host !== undefined ? { host } : {}),
  };

  let renderer;
  act(() => {
    renderer = create(React.createElement(SettingsComponent, props));
  });
  t.after(() => act(() => renderer.unmount()));

  const generalSection = () =>
    renderer.root.find((node) => node.type === "SettingsSection" && node.props.title === "General");
  const generalTexts = () => generalSection().findAllByType("Text").map(textOf);

  return { generalSection, generalTexts };
}

const twoHosts = [
  { serverId: "srv-a", label: "MacBook", status: "online" },
  { serverId: "srv-b", label: "9800x3d", status: "online" },
];
const oneHost = [{ serverId: "srv-a", label: "MacBook", status: "online" }];
const singleHostProject = [
  { ref: ref("project", "srv-a", "prj-alpha"), hostId: "srv-a", displayName: "Alpha", rootPath: "/work/alpha", iconRevision: null },
];

test("sidebar empty state with two connected hosts fetches project.ids once and shows host source even when only one host has projects", async (t) => {
  const sidebar = mountSidebar(t, {
    hosts: twoHosts,
    projects: singleHostProject,
    groups: [],
    projectIdsHandler: async () => ({ serverId: "srv-b", projectIds: [] }),
  });
  await sidebar.mount();

  assert.equal(sidebar.projectIdsCalls.length, 1);
  const lines = sidebar.texts();
  assert.ok(lines.some((line) => line.includes("Create a group with the folder button above.")));
  assert.ok(lines.includes("Groups shown here are saved on 9800x3d."), `unexpected lines: ${JSON.stringify(lines)}`);
});

test("sidebar empty state settles cleanly without looping when project.ids returns an empty object", async (t) => {
  const sidebar = mountSidebar(t, {
    hosts: twoHosts,
    projects: singleHostProject,
    groups: [],
    projectIdsHandler: async () => ({}),
  });
  await sidebar.mount();

  assert.equal(sidebar.projectIdsCalls.length, 1);
  const lines = sidebar.texts();
  assert.ok(lines.some((line) => line.includes("Create a group with the folder button above.")));
  assert.equal(lines.some((line) => line.includes("Groups shown here are saved on")), false);
});

test("sidebar empty state with one host does not show the host hint or call project.ids", async (t) => {
  const sidebar = mountSidebar(t, {
    hosts: oneHost,
    projects: singleHostProject,
    groups: [],
    projectIdsHandler: async () => ({ serverId: "srv-a", projectIds: [] }),
  });
  await sidebar.mount();

  assert.equal(sidebar.projectIdsCalls.length, 0);
  const lines = sidebar.texts();
  assert.ok(lines.some((line) => line.includes("Create a group with the folder button above.")));
  assert.equal(lines.some((line) => line.includes("Groups shown here are saved on")), false);
});

test("sidebar with existing groups shows neither the empty hint nor the host-source line", async (t) => {
  const sidebar = mountSidebar(t, {
    hosts: twoHosts,
    projects: singleHostProject,
    groups: [{ id: "g1", name: "Work", projects: [singleHostProject[0].ref.key] }],
    projectIdsHandler: async () => ({ serverId: "srv-b", projectIds: [] }),
  });
  await sidebar.mount();

  assert.equal(sidebar.projectIdsCalls.length, 0);
  const lines = sidebar.texts();
  assert.equal(lines.some((line) => line.includes("Create a group with the folder button above.")), false);
  assert.equal(lines.some((line) => line.includes("Groups shown here are saved on")), false);
});

test("AppearanceSettings shows the host-source note under General when multiple hosts are connected", (t) => {
  const withLabel = mountSettings(t, {
    hosts: twoHosts,
    host: { id: "srv-b", label: "9800x3d" },
  });
  assert.ok(withLabel.generalTexts().includes("Groups, icons and colors are saved on 9800x3d."));

  const fallbackFromHosts = mountSettings(t, {
    hosts: twoHosts,
    host: { id: "srv-b", label: "" },
  });
  assert.ok(fallbackFromHosts.generalTexts().includes("Groups, icons and colors are saved on 9800x3d."));
});

test("AppearanceSettings omits the host-source note for a single host or when host prop is omitted", (t) => {
  const single = mountSettings(t, {
    hosts: oneHost,
    host: { id: "srv-a", label: "MacBook" },
  });
  assert.equal(single.generalTexts().some((line) => line.includes("Groups, icons and colors are saved on")), false);

  const noHostProp = mountSettings(t, {
    hosts: twoHosts,
    host: undefined,
  });
  assert.equal(noHostProp.generalTexts().some((line) => line.includes("Groups, icons and colors are saved on")), false);
});
