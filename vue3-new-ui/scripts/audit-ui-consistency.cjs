const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { parse: parseSfc } = require('@vue/compiler-sfc');
const { parse: parseScript } = require('@babel/parser');
const traverse = require('@babel/traverse').default;

const frontend = path.resolve(__dirname, '..');
const repository = path.dirname(frontend);

function filesUnder(directory, extension) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const filename = path.join(directory, entry.name);
    return entry.isDirectory() ? filesUnder(filename, extension) : filename.endsWith(extension) ? [filename] : [];
  }).sort();
}

function inspectView(filename, source = fs.readFileSync(filename, 'utf8')) {
  const { descriptor, errors } = parseSfc(source, { filename });
  const inline = [], deprecated = [], imports = [];
  let toolbarCount = 0;
  function walk(node) {
    if (node.type === 1) {
      for (const prop of node.props) {
        if (prop.type === 6 && prop.name === 'style') inline.push({ kind: 'static', value: prop.value?.content || '', line: prop.loc.start.line });
        if (prop.type === 7 && prop.name === 'bind' && prop.arg?.isStatic && ['style', 'body-style'].includes(prop.arg.content)) inline.push({ kind: 'dynamic', value: prop.exp?.content || '', line: prop.loc.start.line });
        if (prop.type === 6 && prop.name === 'class' && prop.value?.content.split(/\s+/).includes('page-toolbar')) toolbarCount++;
        if (node.tag === 'el-button' && prop.type === 6 && prop.name === 'type' && prop.value?.content === 'text') deprecated.push({ tag: node.tag, attribute: 'type="text"', line: prop.loc.start.line });
      }
    }
    for (const child of node.children || []) walk(child);
  }
  if (descriptor.template?.ast) walk(descriptor.template.ast);
  for (const script of [descriptor.script, descriptor.scriptSetup].filter(Boolean)) {
    const ast = parseScript(script.content, { sourceType: 'module', plugins: script.lang === 'ts' ? ['typescript'] : [] });
    traverse(ast, {
      ImportDeclaration(importPath) {
        for (const specifier of importPath.node.specifiers) {
          const local = specifier.local.name;
          const binding = importPath.scope.getBinding(local);
          const kebab = local.replace(/[A-Z]/g, value => '-' + value.toLowerCase()).replace(/^-/, '');
          const template = descriptor.template?.content || '';
          const inTemplate = new RegExp('\\b' + local + '\\b').test(template) || template.includes('<' + kebab);
          // Candidates are deliberately reported, never automatically removed:
          // options API registrations and runtime macros still need review.
          if (!binding?.referenced && !inTemplate) imports.push({ local, source: importPath.node.source.value, line: script.loc.start.line + specifier.loc.start.line - 1 });
        }
      },
    });
  }
  const scoped = descriptor.styles.filter(style => style.scoped);
  return {
    file: path.relative(frontend, filename),
    syntax_errors: errors.map(error => String(error)),
    script_style: descriptor.scriptSetup ? 'setup' : descriptor.script ? 'options' : 'none',
    scoped_blocks: scoped.length,
    toolbar_count: toolbarCount,
    inline_static: inline.filter(item => item.kind === 'static').length,
    inline_dynamic: inline.filter(item => item.kind === 'dynamic').length,
    inline,
    deprecated_controls: deprecated,
    unused_import_candidates: imports,
  };
}

function audit({ ref } = {}) {
  const relative = filename => path.relative(repository, filename).split(path.sep).join('/');
  const read = filename => ref ? execFileSync('git', ['show', ref + ':' + relative(filename)], { cwd: repository, encoding: 'utf8' }) : fs.readFileSync(filename, 'utf8');
  const files = (directory, extension) => ref ? execFileSync('git', ['ls-tree', '-r', '--name-only', ref, '--', relative(directory)], { cwd: repository, encoding: 'utf8' }).trim().split('\n').filter(filename => filename.endsWith(extension)).map(filename => path.join(repository, filename)).sort() : filesUnder(directory, extension);
  const views = files(path.join(frontend, 'src/views'), '.vue').map(filename => inspectView(filename, read(filename)));
  const totals = {
    views: views.length,
    syntax_errors: views.reduce((count, view) => count + view.syntax_errors.length, 0),
    inline_files: views.filter(view => view.inline.length).length,
    inline_static: views.reduce((count, view) => count + view.inline_static, 0),
    inline_dynamic: views.reduce((count, view) => count + view.inline_dynamic, 0),
    scoped_files: views.filter(view => view.scoped_blocks).length,
    toolbars: views.reduce((count, view) => count + view.toolbar_count, 0),
    deprecated_controls: views.reduce((count, view) => count + view.deprecated_controls.length, 0),
    unused_import_candidates: views.reduce((count, view) => count + view.unused_import_candidates.length, 0),
    script_styles: Object.fromEntries(['setup', 'options', 'none'].map(style => [style, views.filter(view => view.script_style === style).length])),
  };
  const sharedSelectors = ['.page-toolbar', '.pagination-wrapper', '.dialog-form', '.el-table', '.el-card__body'];
  const shared_rules = files(path.join(frontend, 'src/styles'), '.scss').flatMap(filename => {
    const source = read(filename);
    return sharedSelectors.flatMap(selector => {
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return [...source.matchAll(new RegExp(escaped + '(?=[\\s,{:.])', 'g'))].map(match => ({ selector, file: path.relative(frontend, filename), line: source.slice(0, match.index).split('\n').length }));
    });
  });
  return { source: ref || 'working-tree', totals, shared_rules, views };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const ref = args[0] === '--ref' ? args.splice(0, 2)[1] : undefined;
  const report = audit({ ref });
  const output = args[0];
  if (output) {
    const filename = path.resolve(repository, output);
    fs.mkdirSync(path.dirname(filename), { recursive: true });
    fs.writeFileSync(filename, JSON.stringify(report, null, 2) + '\n');
  }
  process.stdout.write(JSON.stringify(report.totals, null, 2) + '\n');
  if (report.totals.syntax_errors) process.exitCode = 1;
}

module.exports = { audit, inspectView };
