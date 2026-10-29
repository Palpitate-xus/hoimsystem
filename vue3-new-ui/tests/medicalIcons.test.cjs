const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const babel = require('@babel/core');
const { parse } = require('@babel/parser');
const vue = require('vue');
const { renderToString } = require('@vue/server-renderer');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'src/components/medicalIcons.js'), 'utf8');
const compiled = babel.transformSync(source, { configFile: false, babelrc: false, presets: [[require.resolve('@babel/preset-env'), { targets: { node: 'current' }, modules: 'commonjs' }]] }).code;
const moduleValue = { exports: {} };
vm.runInNewContext(compiled, { module: moduleValue, exports: moduleValue.exports, require(name) { assert.equal(name, 'vue'); return vue; } });
const icons = moduleValue.exports;
const groupIcons = {
  'patient-care': 'HoimGuide', 'patient-records': 'HoimHealth', clinic: 'HoimStethoscope',
  reception: 'HoimReception', emergency: 'HoimEmergency', inpatient: 'HoimHospital',
  nursing: 'HoimNursing', diagnostics: 'HoimLab', pharmacy: 'HoimPharmacy', finance: 'HoimWallet',
  records: 'HoimRecords', quality: 'HoimShield', analytics: 'HoimChart', resources: 'HoimResources', platform: 'HoimSettings',
};
const coreIcons = [...Object.values(groupIcons), 'HoimHome', 'HoimAssistant', 'HoimMessage'];
const render = (name, attrs = {}) => renderToString(vue.createSSRApp({ render: () => vue.h(icons[name], attrs) }));

test('local medical SVGs use one outline system and draw distinct workflow geometry', async () => {
  const coreGeometry = new Map();
  for (const name of Object.keys(icons).filter(name => name.startsWith('Hoim'))) {
    const markup = await render(name);
    assert.match(markup, /^<svg\b/, name);
    assert.match(markup, /viewBox="0 0 24 24"/, name);
    assert.match(markup, /fill="none"/, name);
    assert.match(markup, /stroke="currentColor"/, name);
    assert.match(markup, /stroke-width="1\.75"/, name);
    assert.match(markup, /stroke-linecap="round"/, name);
    assert.match(markup, /stroke-linejoin="round"/, name);
    assert.match(markup, new RegExp(`data-icon-name="${name}"`), name);
    assert.match(markup, /<path\b[^>]*\bd="[^\"]+"/, `${name} has local inline geometry`);
    assert.doesNotMatch(markup, /<use\b/, `${name} is self-contained`);
    const geometry = markup.replace(/^<svg\b[^>]*>/, '').replace(/<\/svg>$/, '');
    if (coreIcons.includes(name)) coreGeometry.set(name, geometry);
  }
  assert.equal(coreGeometry.size, coreIcons.length, 'all agreed workflow glyphs are exported');
  assert.equal(new Set(coreGeometry.values()).size, coreIcons.length, 'distinct medical workflows cannot reuse one generic glyph');
});

test('medical components forward visible and accessible caller attributes once', async () => {
  for (const name of coreIcons) {
    const markup = await render(name, { class: 'medical-attribute-test', 'aria-label': '受检图标', style: { color: 'rgb(1, 2, 3)' }, 'data-verification': name });
    assert.equal(markup.match(/medical-attribute-test/g)?.length, 1, name);
    assert.match(markup, /aria-label="受检图标"/, name);
    assert.match(markup, /style="color:rgb\(1, 2, 3\);"/, name);
    assert.match(markup, new RegExp(`data-verification="${name}"`), name);
    assert.match(markup, /viewBox="0 0 24 24"/, name);
  }
});

test('the fifteen workflow groups use the agreed medical symbols', () => {
  const ast = parse(fs.readFileSync(path.join(root, 'src/navigation/index.js'), 'utf8'), { sourceType: 'module' });
  const declaration = ast.program.body.find(node => node.type === 'VariableDeclaration' && node.declarations.some(item => item.id.name === 'groups'));
  const init = declaration.declarations.find(item => item.id.name === 'groups').init;
  const array = init.type === 'ArrayExpression' ? init : init.callee?.object;
  assert.equal(array?.type, 'ArrayExpression', 'workflow groups remain an explicit reviewed data table');
  const actual = Object.fromEntries(array.elements.map(item => [item.elements[0].value, item.elements[2].value]));
  assert.deepEqual(actual, groupIcons);
  for (const name of Object.values(actual)) assert.equal(icons[name]?.name, name);
});
