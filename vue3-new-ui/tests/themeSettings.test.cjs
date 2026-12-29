const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../src/utils/themeSettings.js'), 'utf8');
const helpers = source.replace(/^export /gm, '');
const { parseThemeSettings } = new Function(helpers + '\nreturn { parseThemeSettings };')();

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
  for (const field of ['name', 'material', 'layout', 'header', 'tabsBar']) {
    for (const value of [0, 1, {}, [], 'unknown']) assert.deepEqual(parseThemeSettings(JSON.stringify({ [field]: value })), {});
  }
  assert.equal({}.polluted, undefined);
});

function settingsModule(storage) {
  const text = fs.readFileSync(path.join(__dirname, '../src/store/modules/settings.js'), 'utf8')
    .replace(/^import .*\n/gm, '').replace('export default ', 'return ');
  return new Function('defaultSettings', 'localStorage', helpers + '\n' + text)(
    { tabsBar: true, layout: 'vertical', header: 'fixed', themeBar: true, logo: 'logo' }, storage,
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

test('legacy settings use glass until a valid solid selection is saved', () => {
  const module = settingsModule({ getItem: () => JSON.stringify(valid) });
  const state = module.state();
  assert.deepEqual(module.getters.savedTheme(state), { ...valid, material: 'glass' });
  assert.deepEqual(parseThemeSettings('{"material":"solid"}'), { material: 'solid' });
  assert.deepEqual(parseThemeSettings('{"material":"glass"}'), { material: 'glass' });
});

test('theme application preserves unrelated body classes on solid and glass surfaces', () => {
  const classes = new Set(['hoim-theme-default', 'custom-host-class', 'keyboard-mode']);
  const classList = {
    [Symbol.iterator]: () => classes.values(),
    remove: value => classes.delete(value),
    add: value => classes.add(value),
    toggle: (key, enable) => enable ? classes.add(key) : classes.delete(key),
  };
  const apply = new Function('document', helpers + '\nreturn applyThemeAppearance;')({ body: { classList } });
  apply({ ...valid, material: 'solid' });
  assert.deepEqual([...classes].sort(), ['custom-host-class', 'hoim-material-solid', 'hoim-theme-green', 'keyboard-mode']);
  apply({ ...valid, name: 'glory', material: 'glass' });
  assert.deepEqual([...classes].sort(), ['custom-host-class', 'hoim-theme-glory', 'keyboard-mode']);
});

test('theme preview can be discarded without mutating the saved settings or remounting the layout', () => {
  const module = settingsModule({ getItem: () => null });
  const state = module.state();
  const currentTheme = () => module.getters.currentTheme(state, { savedTheme: module.getters.savedTheme(state) });
  const initial = currentTheme();
  const draft = { ...valid, material: 'solid' };
  module.mutations.previewTheme(state, draft);
  assert.equal(currentTheme().material, 'solid');
  assert.equal(module.getters.tabsBar(state), false);
  assert.equal(module.getters.header(state), 'noFixed');
  assert.equal(module.getters.layout(state), 'vertical');
  assert.deepEqual(module.getters.savedTheme(state), initial);
  module.mutations.previewTheme(state, null);
  assert.deepEqual(currentTheme(), initial);
  assert.equal(module.getters.tabsBar(state), true);
  assert.equal(module.getters.header(state), 'fixed');
});

test('theme save and cross-tab updates retain a desktop preference while mobile stays vertical', () => {
  let saved;
  const module = settingsModule({
    getItem: () => null,
    setItem(key, value) {
      assert.equal(key, 'hoim-theme');
      saved = value;
    },
  });
  const state = module.state();
  const commit = (name, payload) => module.mutations[name](state, payload);
  const theme = { ...valid, material: 'solid' };
  module.actions.saveTheme({ commit }, { ...theme, unrelated: 'ignore' });
  assert.deepEqual(JSON.parse(saved), theme);
  assert.deepEqual(module.getters.savedTheme(state), theme);
  assert.equal(module.getters.layout(state), 'horizontal');
  commit('toggleDevice', 'mobile');
  commit('previewTheme', { ...theme, name: 'glory' });
  commit('replaceTheme', parseThemeSettings(saved));
  assert.equal(module.getters.layout(state), 'vertical');
  assert.equal(module.getters.preferredLayout(state), 'horizontal');
  assert.equal(state.preview, null);
  commit('replaceTheme', {});
  assert.equal(module.getters.savedTheme(state).material, 'glass');
});

test('a restricted browser can still save an appearance for the session', () => {
  const module = settingsModule({
    getItem() { throw new Error('storage unavailable'); },
    setItem() { throw new Error('storage unavailable'); },
  });
  const state = module.state();
  const commit = (name, payload) => module.mutations[name](state, payload);
  module.actions.saveTheme({ commit }, { ...valid, material: 'solid' });
  assert.equal(module.getters.savedTheme(state).material, 'solid');
});
