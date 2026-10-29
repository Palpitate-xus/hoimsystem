const fs = require('node:fs');
const path = require('node:path');
const { parse } = require('@babel/parser');
const { expect } = require('@playwright/test');
const { setupEmptyPage, startEmptyBackend, startEmptyProductionServer, roles } = require('./page-layout-empty.cjs');

// Read the original router inventory independently of the menu projection.
// Inherited role checks, hidden ancestors and actual userInfo denials all apply.
function literal(node) {
  if (!node) return undefined;
  if (['StringLiteral', 'BooleanLiteral', 'NumericLiteral'].includes(node.type)) return node.value;
  if (node.type === 'ArrayExpression') return node.elements.map(literal);
  if (node.type === 'ObjectExpression') return Object.fromEntries(node.properties.filter(item => item.type === 'ObjectProperty').map(item => [item.key.name || item.key.value, literal(item.value)]));
  return undefined;
}

function routerInventory() {
  const filename = path.resolve(__dirname, '../../src/router/index.js');
  const ast = parse(fs.readFileSync(filename, 'utf8'), { sourceType: 'module' });
  const declaration = ast.program.body.find(node => node.type === 'ExportNamedDeclaration' && node.declaration?.declarations?.some(item => item.id.name === 'asyncRoutes'));
  if (!declaration) throw new Error('Original asyncRoutes inventory was not found');
  return literal(declaration.declaration.declarations.find(item => item.id.name === 'asyncRoutes').init);
}

function authorizedMenuLeaves(userInfo) {
  const roles = userInfo.permissions || [], denied = new Set(userInfo.authorization?.denied_route_names || []), leaves = [];
  function visit(nodes, prefix = '') {
    for (const node of nodes) {
      if (node.hidden || denied.has(node.name) || node.meta?.permissions && !node.meta.permissions.some(role => roles.includes(role))) continue;
      const pathname = node.path.startsWith('/') ? node.path : `${prefix}/${node.path}`.replace(/\/+/g, '/');
      if (node.children?.length) visit(node.children, pathname === '/' ? '' : pathname);
      else if (node.name && node.meta?.title) leaves.push({ name: node.name, title: node.meta.title, path: pathname });
    }
  }
  visit(routerInventory());
  return leaves;
}

async function setupNavigationPage(page, server, backend, role, { viewport = { width: 1440, height: 1000 }, layout, deniedRoutes = [] } = {}) {
  const state = await setupEmptyPage(page, server, backend, role, { deniedRoutes });
  await page.setViewportSize(viewport);
  if (layout) await page.addInitScript(value => localStorage.setItem('hoim-theme', JSON.stringify({ layout: value })), layout);
  // Bootstrap remains an actual ASGI request. Capture its returned permission
  // snapshot so the expected menu never assumes broad role-based access.
  await page.route('**/api/userInfo', async route => {
    const request = route.request(), call = { method: request.method(), path: '/api/userInfo' };
    state.bootstrap.push(call);
    state.pending++;
    try {
      const result = await backend.request(call);
      if (result.status !== 200 || result.json?.code !== 200) throw new Error('Actual navigation identity bootstrap failed');
      state.userInfo = result.json.data;
      await route.fulfill({ status: result.status, json: result.json });
    } finally { state.pending--; }
  });
  return state;
}

async function settledNavigation(page, state) {
  await page.waitForLoadState('networkidle');
  if (!state.userInfo) throw new Error('Navigation must use the actual backend authorization snapshot');
  // A same-document navigation may still be in out-in transition after the
  // previous page reached networkidle. Wait for the real API bridge and the
  // rendered view together, including requests started by the entering page.
  await expect.poll(async () => ({
    pending: state.pending,
    ...await page.evaluate(() => {
      const root = document.querySelector('.app-main-container');
      const transition = !!root?.querySelector('[class*="fade-transform-enter"], [class*="fade-transform-leave"]');
      const loading = [...(root?.querySelectorAll('.el-loading-mask') || [])].some(node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden' && getComputedStyle(node).display !== 'none');
      return { transition, loading, mounted: !root || !!root.querySelector(':scope > .app-main-height') };
    }),
  }), { message: '导航目标页须完成 API、挂载、out-in 过渡和加载状态', timeout: 30000 }).toEqual({ pending: 0, transition: false, loading: false, mounted: true });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect.poll(() => state.pending, { message: '进入页面后的实际请求应已完成' }).toBe(0);
}

function navigationSafety(state) {
  return {
    errors: state.errors,
    console_errors: state.console_errors,
    asset_failures: state.asset_failures,
    external: state.external,
    writes: state.writes,
    failures: state.failures,
  };
}

module.exports = { roles, routerInventory, authorizedMenuLeaves, setupNavigationPage, settledNavigation, navigationSafety, startEmptyBackend, startEmptyProductionServer };
