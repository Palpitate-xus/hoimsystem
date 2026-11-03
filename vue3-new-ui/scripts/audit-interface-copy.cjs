const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { parse } = require('@vue/compiler-sfc');
const { parse: parseTemplate } = require('@vue/compiler-dom');

const repository = path.resolve(__dirname, '../..');
const directories = ['src/views', 'src/components', 'src/layouts'];
const flags = process.argv.slice(2);
const refIndex = flags.indexOf('--ref');
const ref = refIndex >= 0 ? flags.splice(refIndex, 2)[1] : null;
const output = flags[0];
const git = args => execFileSync('git', args, { cwd: repository, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
const files = ref
  ? git(['ls-tree', '-r', '--name-only', ref, '--', ...directories.map(name => `vue3-new-ui/${name}`)]).trim().split('\n')
  : directories.flatMap(directory => fs.readdirSync(path.join(repository, 'vue3-new-ui', directory), { recursive: true }).map(name => `vue3-new-ui/${directory}/${name}`));

function literalText(node) {
  if (node.type === 2) return node.content;
  if (node.type !== 1) return null;
  const parts = (node.children || []).map(literalText);
  return parts.some(part => part === null) ? null : parts.join('');
}

const notices = [], errors = [];
for (const filename of files.filter(name => name.endsWith('.vue')).sort()) {
  const source = ref ? git(['show', `${ref}:${filename}`]) : fs.readFileSync(path.join(repository, filename), 'utf8');
  const sfc = parse(source, { filename });
  if (sfc.errors.length) { errors.push({ file: filename, errors: sfc.errors.map(String) }); continue; }
  if (!sfc.descriptor.template) continue;
  function visit(node, inheritedCondition = '') {
    if (node.type !== 1 && node.type !== 0) return;
    const props = node.props || [];
    const attr = name => props.find(item => item.type === 6 && item.name === name)?.value?.content;
    const branch = props.find(item => item.type === 7 && ['if', 'else-if', 'else'].includes(item.name));
    const condition = branch ? branch.exp?.content || 'else' : inheritedCondition;
    const text = literalText(node)?.replace(/\s+/g, ' ').trim();
    const explanatoryClass = /(?:help|hint|intro|subtitle|description|notice|tip|note)(?:\s|-|$)/.test(attr('class') || '');
    const alert = node.tag === 'el-alert' && ['info', 'warning'].includes(attr('type') || 'info');
    const copy = alert ? [attr('title'), attr('description'), text].filter(Boolean).join(' ') : text;
    if (copy && (alert || explanatoryClass || node.tag === 'p' && copy.length >= 10)) {
      notices.push({ file: filename, line: (sfc.descriptor.template.loc.start.line || 1) + node.loc.start.line - 1, tag: node.tag, kind: alert ? 'static_alert' : explanatoryClass ? 'secondary_copy' : 'paragraph', condition, text: copy });
    }
    for (const child of node.children || []) visit(child, condition);
  }
  try { visit(parseTemplate(sfc.descriptor.template.content)); }
  catch (error) { errors.push({ file: filename, errors: [error.message] }); }
}
const result = { source: ref || 'working-tree', files: files.filter(name => name.endsWith('.vue')).length, candidates: notices.length, unconditioned: notices.filter(item => !item.condition).length, static_alerts: notices.filter(item => item.kind === 'static_alert').length, errors, notices };
if (output) fs.writeFileSync(path.resolve(repository, output), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ source: result.source, files: result.files, candidates: result.candidates, unconditioned: result.unconditioned, static_alerts: result.static_alerts, errors: errors.length }));
if (errors.length) process.exitCode = 1;
