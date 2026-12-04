const assert = require("node:assert/strict");
const { test } = require("node:test");
const React = require("react");
const { act, create } = require("react-test-renderer");
const { createLoader, flattenStyle, plain, theme } = require("./helpers/loader.cjs");

test("DisplayMenu wide dropdown wraps items in ScrollView and exposes accessibilityState.checked", async (t) => {
  const load = createLoader({
    "@getpaseo/plugin/client": {
      useSettings: (doc) => ({
        status: "ready",
        revision: "r1",
        values: { ...doc.schema.parse({}), showBackground: false, showBranch: true },
        saving: false,
        saveError: null,
        save: async () => true,
        reset: async () => true,
        reload: async () => {},
      }),
    },
    "client/i18n.ts": { useT: () => (key) => key },
  });
  const { DisplayMenuButton } = load("client/display-menu.tsx");

  let renderer;
  await act(() => {
    renderer = create(
      React.createElement(DisplayMenuButton, {
        view: { theme, layout: { compact: false, platform: "web" } },
      }),
      { createNodeMock: () => ({ measureInWindow: (cb) => cb(400, 100, 24, 24) }) },
    );
  });
  t.after(() => act(() => renderer.unmount()));

  const findButton = (label) =>
    renderer.root.find((node) => node.type === "Pressable" && node.props.accessibilityLabel === label);

  await act(() => findButton("display.trigger").props.onPress());

  // Wide dropdown contains a ScrollView inside its maxHeight surface container.
  const scrollViews = renderer.root.findAllByType("ScrollView");
  assert.equal(scrollViews.length, 1, "Dropdown wraps menu items in ScrollView for short windows");
  const surface = scrollViews[0].parent;
  assert.equal(flattenStyle(surface.props.style).width, 232);
  assert.ok(flattenStyle(surface.props.style).maxHeight > 0);

  // Checkbox items carry both aria-checked and RN accessibilityState.checked.
  const bgItem = findButton("display.showBackground");
  assert.equal(bgItem.props["aria-checked"], false);
  assert.deepEqual(plain(bgItem.props.accessibilityState), { checked: false });

  await act(() => bgItem.props.onPress());
  const bgItemAfter = findButton("display.showBackground");
  assert.equal(bgItemAfter.props["aria-checked"], true);
  assert.deepEqual(plain(bgItemAfter.props.accessibilityState), { checked: true });

  // Non-checkbox items omit accessibilityState.checked.
  const sortItem = findButton("display.sort");
  assert.equal(sortItem.props.accessibilityState, undefined);
});
