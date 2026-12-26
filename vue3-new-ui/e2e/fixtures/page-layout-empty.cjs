const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const readline = require('node:readline');
const { parse } = require('@babel/parser');
const { startSupplyProductionServer } = require('./supply-production-entry.cjs');

const root = path.resolve(__dirname, '../../..');
const roles = ['patient', 'guide', 'registrar', 'cashier', 'pharmacist', 'lab_technician', 'nurse', 'doctor', 'director', 'admin', 'super_admin'];
const aliases = role => role === 'super_admin' ? ['super_admin', 'admin'] : role === 'director' ? ['director', 'doctor'] : [role];
const readOnlyPosts = ['/api/dailySettlement/report', '/api/dailySettlement/byPayDate', '/api/log/getList', '/api/dict/getList'];

function value(node) {
  if (!node) return undefined;
  if (node.type === 'StringLiteral' || node.type === 'BooleanLiteral' || node.type === 'NumericLiteral') return node.value;
  if (node.type === 'ArrayExpression') return node.elements.map(value);
  if (node.type === 'ObjectExpression') return Object.fromEntries(node.properties.filter(property => property.type === 'ObjectProperty').map(property => [property.key.name || property.key.value, value(property.value)]));
  if (node.type === 'ArrowFunctionExpression' && node.body?.type === 'CallExpression' && node.body.callee.type === 'Import') return value(node.body.arguments[0]);
  return undefined;
}

function leafRoutes() {
  const ast = parse(fs.readFileSync(path.join(root, 'vue3-new-ui/src/router/index.js'), 'utf8'), { sourceType: 'module' });
  const declaration = ast.program.body.find(node => node.type === 'ExportNamedDeclaration' && node.declaration?.declarations?.some(item => item.id.name === 'asyncRoutes')).declaration.declarations.find(item => item.id.name === 'asyncRoutes');
  const tree = value(declaration.init), leaves = [];
  const routeRequirements = JSON.parse(fs.readFileSync(path.join(root, 'fastapi_be/app/access_route_map.json'), 'utf8'));
  const endpointRoles = new Map(JSON.parse(fs.readFileSync(path.join(root, 'fastapi_be/rbac_matrix.json'), 'utf8')).map(item => [item.method + ' ' + item.path, item.auth]));
  function walk(routes, prefix = '', permissionGroups = []) {
    for (const route of routes) {
      const pathname = route.path.startsWith('/') ? route.path : `${prefix}/${route.path}`.replace(/\/+/g, '/');
      const groups = route.meta?.permissions ? [...permissionGroups, route.meta.permissions] : permissionGroups;
      if (route.children?.length) walk(route.children, pathname === '/' ? '' : pathname, groups);
      else if (route.name && route.meta?.title && route.component) {
        const frontendRoles = roles.filter(role => groups.every(group => aliases(role).some(alias => group.includes(alias))));
        const requirements = routeRequirements[route.name] || [];
        const allowedRoles = frontendRoles.filter(role => !requirements.length || requirements.some(code => endpointRoles.get(code) === 'ANY' || Array.isArray(endpointRoles.get(code)) && endpointRoles.get(code).includes(role)));
        const preferred = pathname.startsWith('/admin/') || pathname.startsWith('/system/') ? ['super_admin', 'admin', ...roles] : roles;
        leaves.push({ name: route.name, title: route.meta.title, path: pathname, component: route.component, frontendRoles, allowedRoles, role: preferred.find(role => allowedRoles.includes(role)), hidden: !!route.hidden });
      }
    }
  }
  walk(tree);
  return leaves;
}

const excludedRoutes = {
  Error401: '独立的权限错误页使用 EmptyLayout，不是业务内容页。',
  Error404: '独立的未找到页面使用 EmptyLayout，不是业务内容页。',
};

function pythonCommand() {
  const executable = process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python';
  const candidates = [
    process.env.HOIM_E2E_PYTHON && path.resolve(process.env.HOIM_E2E_PYTHON),
    process.env.VIRTUAL_ENV && path.join(process.env.VIRTUAL_ENV, executable),
    path.join(root, '.venv', executable),
    path.join(root, 'fastapi_be/.venv', executable),
  ].filter(Boolean);
  if (process.env.HOIM_E2E_PYTHON && !fs.existsSync(candidates[0])) {
    throw new Error('HOIM_E2E_PYTHON must point to the backend Python executable');
  }
  return candidates.find(candidate => fs.existsSync(candidate)) || (process.platform === 'win32' ? 'python' : 'python3');
}

async function startEmptyBackend() {
  const child = spawn(pythonCommand(), ['-u', path.join(__dirname, 'page-layout-empty-backend.py')], { cwd: path.join(root, 'fastapi_be'), env: { ...process.env, PYTHONUNBUFFERED: '1' }, stdio: ['pipe', 'pipe', 'pipe'] });
  const pending = new Map(), log = [], calls = [];
  let ordinal = 0, closed = false;
  child.stderr.on('data', data => log.push(String(data)));
  readline.createInterface({ input: child.stdout }).on('line', line => {
    let response;
    try { response = JSON.parse(line); } catch { return log.push(`Invalid backend protocol: ${line}`); }
    const receiver = pending.get(response.id);
    if (receiver) { pending.delete(response.id); clearTimeout(receiver.timeout); receiver.resolve(response); }
  });
  child.on('exit', (code, signal) => {
    closed = true;
    for (const receiver of pending.values()) { clearTimeout(receiver.timeout); receiver.reject(new Error(`Empty API exited (${code || signal}): ${log.join('').slice(-6000)}`)); }
    pending.clear();
  });
  child.on('error', error => { for (const receiver of pending.values()) receiver.reject(error); });
  return {
    calls, log,
    request(message) {
      const id = ++ordinal;
      calls.push({ id, ...message });
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`Empty API timed out: ${JSON.stringify(message)}\n${log.join('').slice(-6000)}`)); }, 45000);
        pending.set(id, { resolve, reject, timeout });
        child.stdin.write(JSON.stringify({ id, ...message }) + '\n');
      });
    },
    get closed() { return closed; },
    async close() {
      if (closed) return;
      const exit = new Promise(resolve => child.once('exit', resolve));
      child.stdin.end();
      const timeout = setTimeout(() => child.kill('SIGKILL'), 10000);
      await exit;
      clearTimeout(timeout);
    },
  };
}

async function setupEmptyPage(page, server, backend, role, { deniedRoutes = [], preservePreferences = false, sharedTabs = false } = {}) {
  const state = { errors: [], console_errors: [], asset_failures: [], external: [], writes: [], reads: [], responses: [], failures: [], pending: 0, bootstrap: [] };
  page.on('pageerror', error => state.errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && !/ResizeObserver loop (?:limit exceeded|completed with undelivered notifications)/i.test(message.text())) state.console_errors.push(message.text());
  });
  page.on('response', response => {
    const url = new URL(response.url());
    if (url.origin === server.origin && !url.pathname.startsWith('/api/') && response.status() >= 400) state.asset_failures.push({ path: url.pathname, status: response.status() });
  });
  await backend.request({ action: 'reset', role, denied_routes: deniedRoutes });
  await page.addInitScript(preserve => { if (!preserve) localStorage.clear(); localStorage.setItem('hoim-token', 'isolated-page-layout-identity'); }, preservePreferences);
  await page.context().route('**/*', route => {
    if (new URL(route.request().url()).origin === server.origin) return route.continue();
    state.external.push(route.request().url());
    return route.abort('blockedbyclient');
  });
  await (sharedTabs ? page.context() : page).route('**/api/**', async route => {
    const request = route.request(), url = new URL(request.url()), method = request.method(), pathname = url.pathname;
    if (pathname === '/api/events/stream' && method === 'GET') return route.fulfill({ status: 204, body: '' });
    const bootstrap = method === 'POST' && pathname === '/api/userInfo';
    // These legacy report endpoints use POST but contain only SELECT queries.
    // Keep the whitelist exact; all other business mutations remain blocked.
    const readOnlyReport = method === 'POST' && readOnlyPosts.includes(pathname);
    if (method !== 'GET' && !bootstrap && !readOnlyReport) {
      state.writes.push({ method, path: pathname });
      return route.fulfill({ status: 405, json: { detail: 'Read-only empty-layout test forbids business writes' } });
    }
    const call = { method, path: pathname, query: [...url.searchParams.entries()] };
    if (readOnlyReport) call.body = request.headers()['content-type']?.includes('application/json') ? request.postDataJSON() : Object.fromEntries(new URLSearchParams(request.postData()));
    (bootstrap ? state.bootstrap : state.reads).push(call);
    state.pending++;
    try {
      const response = await backend.request(call);
      const data = response.json?.data;
      state.responses.push({ ...call, status: response.status, shape: Array.isArray(data) ? { type: 'array', length: data.length, item_keys: data.length && typeof data[0] === 'object' && data[0] ? Object.keys(data[0]) : [] } : data && typeof data === 'object' ? { type: 'object', keys: Object.keys(data) } : { type: typeof data } });
      if (response.status >= 400 || response.json?.code && response.json.code !== 200) state.failures.push({ ...call, status: response.status, body: response.json, exception: response.exception });
      await route.fulfill({ status: response.status, json: response.json });
    } finally { state.pending--; }
  });
  return state;
}

module.exports = { leafRoutes, excludedRoutes, roles, startEmptyBackend, setupEmptyPage, startEmptyProductionServer: startSupplyProductionServer };
