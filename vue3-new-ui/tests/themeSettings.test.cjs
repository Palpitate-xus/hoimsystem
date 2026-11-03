const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../src/utils/themeSettings.js'), 'utf8');
const { parseThemeSettings } = new Function(source.replace('export function ', 'function ') + '\nreturn { parseThemeSettings };')();

const valid = { name: 'green', layout: 'horizontal', header: 'noFixed', tabsBar: false };
test('appearance settings retain valid values and boolean false through JSON round trips', () => {
  assert.deepEqual(parseThemeSettings(JSON.stringify(valid)), valid);
  assert.deepEqual(parseThemeSettings(JSON.stringify(parseThemeSettings(JSON.stringify(valid)))), valid);
});

test('legacy tab switches accept padded true/false strings and normalize them to booleans', () => {
  for (const [input, expected] of [['true', true], [' true ', true], ['false', false], [' false ', false]]) {
    assert.deepEqual(parseThemeSettings(JSON.stringify({ tabsBar: input })), { tabsBar: expected });
  }
});

test('corrupt storage, primitive values and arrays produce no appearance overrides', () => {
  for (const raw of [undefined, null, '', '{', 'null', '0', 'true', '"theme"', '[]', '[{"name":"green"}]']) {
    assert.deepEqual(parseThemeSettings(raw), {});
  }
});

test('only supported appearance values survive and unrelated or prototype keys are discarded', () => {
  assert.deepEqual(parseThemeSettings('{"name":"green","layout":"stacked","header":"absolute","tabsBar":0,"token":"secret","__proto__":{"polluted":true}}'), { name: 'green' });
  for (const field of ['name', 'layout', 'header', 'tabsBar']) {
    for (const value of [0, 1, {}, [], 'unknown']) assert.deepEqual(parseThemeSettings(JSON.stringify({ [field]: value })), {});
  }
  assert.equal({}.polluted, undefined);
});

function settingsModule(storage) {
  const text = fs.readFileSync(path.join(__dirname, '../src/store/modules/settings.js'), 'utf8')
    .replace(/^import .*\n/gm, '').replace('export default ', 'return ');
  return new Function('defaultSettings', 'parseThemeSettings', 'localStorage', text)(
    { tabsBar: true, layout: 'vertical', header: 'fixed', themeBar: true, logo: 'logo' }, parseThemeSettings, storage,
  );
}

test('the settings store starts with malformed or inaccessible storage and retains a saved disabled tabs setting', () => {
  for (const storage of [{ getItem: () => '{' }, { getItem() { throw new Error('storage unavailable'); } }]) {
    assert.equal(settingsModule(storage).state().tabsBar, true);
  }
  const module = settingsModule({ getItem: () => JSON.stringify(valid) });
  const state = module.state();
  assert.equal(state.tabsBar, false);
  assert.equal(state.layout, 'horizontal');
  module.mutations.changeTabsBar(state, true);
  assert.equal(state.tabsBar, true);
  module.mutations.changeTabsBar(state, false);
  assert.equal(state.tabsBar, false);
  module.mutations.changeTabsBar(state, 'true');
  assert.equal(state.tabsBar, true);
  module.mutations.changeTabsBar(state, 'false');
  assert.equal(state.tabsBar, false);
});

test('theme application preserves unrelated body classes and forces vertical layout on mobile', () => {
  const { parse } = require('@vue/compiler-sfc');
  const component = parse(fs.readFileSync(path.join(__dirname, '../src/layouts/components/VabTheme/index.vue'), 'utf8')).descriptor.script.content;
  const classes = new Set(['hoim-theme-default', 'custom-host-class', 'keyboard-mode']);
  const classList = { [Symbol.iterator]: () => classes.values(), remove: value => classes.delete(value), add: value => classes.add(value) };
  const context = { Brush: {}, parseThemeSettings, mapActions: () => ({}), mapGetters: () => ({}), document: { body: { classList } }, window: { innerWidth: 390 } };
  const options = vm.runInNewContext(component.replace(/^import .*\n/gm, '').replace('export default ', '(').replace(/;\s*$/, ')'), context);
  const applied = {};
  const target = { theme: valid, handleIsMobile: options.methods.handleIsMobile, changeLayout: value => { applied.layout = value; }, changeHeader: value => { applied.header = value; }, changeTabsBar: value => { applied.tabsBar = value; } };
  options.methods.applyTheme.call(target);
  assert.deepEqual([...classes].sort(), ['custom-host-class', 'hoim-theme-green', 'keyboard-mode']);
  assert.equal(applied.layout, 'vertical');
  assert.equal(applied.tabsBar, false);
  context.window.innerWidth = 1440;
  options.methods.applyTheme.call(target);
  assert.equal(applied.layout, 'horizontal');
});
