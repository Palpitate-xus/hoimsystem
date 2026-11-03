const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parse } = require('@vue/compiler-sfc');

const source = parse(fs.readFileSync(path.join(__dirname, '../src/layouts/components/VabTabs/index.vue'), 'utf8')).descriptor.script.content;
const component = vm.runInNewContext(source.replace(/^import[\s\S]*?;\s*/gm, '').replace('export default ', '(').replace(/;\s*$/, ')'), {
  ArrowDown: {}, CircleClose: {}, Back: {}, Right: {}, Remove: {}, mapGetters: () => ({}),
});

function context(visitedRoutes) {
  const calls = [];
  const current = { path: '/ai/workbench', fullPath: '/ai/workbench?feature=outpatient_note&patient_id=12', query: { feature: 'outpatient_note', patient_id: '12' }, name: 'AIWorkbench', meta: {} };
  const home = { path: '/index', fullPath: '/index', name: 'Index', meta: { affix: true } };
  const target = {
    ...component.methods,
    $route: current,
    visitedRoutes: visitedRoutes ?? [home, { ...current }],
    affixtabs: [home],
    $store: { dispatch: async (name, route) => { calls.push({ name, route }); return { visitedRoutes: [home] }; } },
    $router: { push: route => { calls.push({ name: 'router.push', route }); } },
  };
  return { target, calls, current, home };
}

for (const [method, action] of [['closeOtherstabs', 'delOthersRoutes'], ['closeLefttabs', 'delLeftRoutes'], ['closeRighttabs', 'delRightRoutes']]) {
  test(method + ' resolves the current query-bearing page and retains its navigation arguments', async () => {
    const { target, calls } = context();
    const selected = target.visitedRoutes[1];
    await target[method]();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].name, 'tabsBar/' + action);
    assert.strictEqual(calls[0].route, selected);
    assert.deepEqual(calls[0].route.query, { feature: 'outpatient_note', patient_id: '12' });
    assert.equal(calls[0].route.fullPath, '/ai/workbench?feature=outpatient_note&patient_id=12');
  });
}

test('closing all tabs from a query-bearing page navigates to the surviving affixed page', async () => {
  const { target, calls, home } = context();
  await target.closeAlltabs();
  assert.deepEqual(calls.map(call => call.name), ['tabsBar/delAllRoutes', 'router.push']);
  assert.strictEqual(calls[1].route, home);
});

test('closing other tabs before the current route is recorded safely uses the actual current route', async () => {
  const { target, calls, current } = context([]);
  await target.closeOtherstabs();
  assert.strictEqual(calls[0].route, current);
  assert.equal(calls.length, 1);
});
