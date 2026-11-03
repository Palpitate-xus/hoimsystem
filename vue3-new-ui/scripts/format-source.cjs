const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const prettier = require('prettier');
const { parse } = require('@babel/parser');
const { parse: parseSfc } = require('@vue/compiler-sfc');

const root = path.resolve(__dirname, '..');
const check = process.argv.includes('--check');
const metadata = new Set(['start', 'end', 'loc', 'extra', 'tokens', 'comments', 'leadingComments', 'innerComments', 'trailingComments']);

function codeTree(source) {
  function normalize(value) {
    if (Array.isArray(value)) return value.map(normalize);
    if (!value || typeof value !== 'object') return value;
    const node = Object.fromEntries(Object.entries(value).filter(([key]) => !metadata.has(key)).map(([key, item]) => [key, normalize(item)]));
    // Prettier removes redundant grouping of the same short-circuit operator.
    // Flatten only these associative operators, preserving evaluation order.
    if (node.type === 'LogicalExpression') {
      const terms = item => item.type === 'LogicalSequence' && item.operator === node.operator ? item.terms : [item];
      return { type: 'LogicalSequence', operator: node.operator, terms: [...terms(node.left), ...terms(node.right)] };
    }
    return node;
  }
  return normalize(parse(source, {
    sourceType: 'unambiguous',
    plugins: ['jsx', 'typescript', 'decorators-legacy'],
  }));
}

function verifyScript(before, after, filename) {
  if (/\.(?:c?js)$/.test(filename)) {
    assert.deepEqual(codeTree(after), codeTree(before), `${filename}: formatting changed JavaScript`);
  } else if (filename.endsWith('.vue')) {
    const original = parseSfc(before, { filename });
    const formatted = parseSfc(after, { filename });
    assert.equal(formatted.errors.length, 0, filename);
    assert.equal(original.errors.length, 0, filename);
    for (const name of ['script', 'scriptSetup']) {
      assert.deepEqual(codeTree(formatted.descriptor[name]?.content || ''), codeTree(original.descriptor[name]?.content || ''), `${filename}: formatting changed ${name}`);
    }
  }
}

function sourceFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const filename = path.join(directory, entry.name);
    return entry.isDirectory() ? sourceFiles(filename) : /\.(?:vue|c?js|scss)$/.test(filename) ? [filename] : [];
  });
}

async function main() {
  const changed = [], inspected = [];
  for (const filename of [...sourceFiles(path.join(root, 'src')), ...sourceFiles(path.join(root, 'layouts'))].sort()) {
    const info = await prettier.getFileInfo(filename, { ignorePath: path.join(root, '.prettierignore') });
    if (info.ignored) continue;
    const before = fs.readFileSync(filename, 'utf8');
    const after = await prettier.format(before, { ...await prettier.resolveConfig(filename), filepath: filename });
    inspected.push(path.relative(root, filename));
    if (before === after) continue;
    verifyScript(before, after, filename);
    changed.push(path.relative(root, filename));
    if (!check) fs.writeFileSync(filename, after);
  }
  const report = { check, inspected: inspected.length, changed: changed.length, semantic_script_checks: 'passed', files: changed };
  const outputIndex = process.argv.indexOf('--report');
  if (outputIndex >= 0) fs.writeFileSync(process.argv[outputIndex + 1], JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ check, inspected: inspected.length, changed: changed.length, semantic_script_checks: 'passed' }));
  if (check && changed.length) process.exitCode = 1;
}

main().catch(error => { console.error(error); process.exitCode = 1; });
