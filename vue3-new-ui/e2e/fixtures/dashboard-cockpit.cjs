const fs = require('node:fs');
const path = require('node:path');
const { startSupplyProductionServer: startDashboardProductionServer } = require('./supply-production-entry.cjs');

const token = 'synthetic-dashboard-read-only';
const overviewPath = '/api/dashboard/overview';

function dashboardOverview({ days = 7, ...overrides } = {}) {
  const dates = Array.from({ length: days }, (_, index) => new Date(Date.UTC(2026, 9, 30 - days + index)).toISOString().slice(0, 10));
  return {
    generated_at: '2026-10-29T10:30:00+08:00', today: '2026-10-29', days,
    scope: { kind: 'hospital', label: '全院' },
    metrics: [
      { key: 'registrations', label: '今日挂号', value: 20, previous: 16, unit: '人次', period: 'today' },
      { key: 'appointments', label: '今日预约', value: 10, previous: 8, unit: '人次', period: 'today' },
      { key: 'net_receipts', label: '今日净实收', value: '12345.60', previous: '10000.00', unit: '元', period: 'today' },
      { key: 'inpatients', label: '在院患者', value: 15, previous: null, unit: '人', period: 'current' },
    ],
    trend: { dates, series: [
      { key: 'registrations', name: '挂号', data: dates.map((_, index) => index === dates.length - 1 ? 20 : index + 2) },
      { key: 'appointments', name: '预约', data: dates.map((_, index) => index === dates.length - 1 ? 10 : index + 1) },
    ] },
    departments: [
      { id: 1, name: '合成内科', registrations: 12, appointments: 6, total: 18 },
      { id: 2, name: '合成外科', registrations: 8, appointments: 4, total: 12 },
    ],
    payments: { paid: '12545.60', refunded: '200.00', net: '12345.60', pending: '300.00' },
    beds: { total: 40, occupied: 15, available: 22, unavailable: 3, occupancy_rate: 37.5 },
    todos: [{ key: 'prescription_review', label: '待审核处方', value: 4, unit: '张', tone: 'warning' }],
    notices: { total: 1, items: [{ id: 91, title: '合成驾驶舱公告', content: '仅用于隔离浏览器回归的公告。', sendtime: '2026-10-29T09:00:00', isemergency: false }] },
    ...overrides,
  };
}

function allBusinessRouteNames() {
  return Array.from(fs.readFileSync(path.resolve(__dirname, '../../src/router/index.js'), 'utf8').matchAll(/\bname:\s*["']([^"']+)["']/g), match => match[1]).filter(name => !['Index', 'Account', '401', '404'].includes(name));
}

async function setupDashboard(page, server, { role = 'super_admin', deniedRoutes = [], overview = dashboardOverview(), respond } = {}) {
  const matrix = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../fastapi_be/rbac_matrix.json'), 'utf8'));
  const basePermissions = deniedRoutes.length ? [] : matrix.filter(row => role === 'super_admin' || row.auth === 'ANY' || Array.isArray(row.auth) && row.auth.includes(role)).map(row => row.method + ' ' + row.path);
  const authorization = { version: 'synthetic-dashboard-v1', permission_codes: [...new Set(['GET ' + overviewPath, ...basePermissions])], denied_route_names: deniedRoutes, data_scope: 'existing' };
  const state = { errors: [], unexpected: [], writes: [], reads: [], completed: [], bootstrap: [], respond: respond || (async ({ days }) => ({ ...structuredClone(overview), days })) };
  page.on('pageerror', error => state.errors.push(error.message));
  await page.addInitScript(value => {
    localStorage.clear();
    localStorage.setItem('hoim-token', value);
  }, token);
  await page.context().route('**/*', route => new URL(route.request().url()).origin === server.origin ? route.continue() : route.abort('blockedbyclient'));
  await page.route('**/api/**', async route => {
    const request = route.request(), url = new URL(request.url()), method = request.method(), pathname = url.pathname;
    if (pathname === '/api/userInfo' && method === 'POST') {
      state.bootstrap.push({ method, path: pathname, body: request.postDataJSON() });
      return route.fulfill({ json: { code: 200, data: { username: '合成驾驶舱用户', permissions: role === 'super_admin' ? ['super_admin', 'admin'] : [role], avatar: '', authorization } } });
    }
    if (pathname === '/api/events/stream' && method === 'GET') return route.fulfill({ status: 204, body: '' });
    if (pathname === overviewPath && method === 'GET') {
      const read = { method, path: pathname, query: Object.fromEntries(url.searchParams), ordinal: state.reads.length + 1 };
      state.reads.push(read);
      const response = await state.respond({ ...read, days: Number(url.searchParams.get('days') || 7), route });
      if (request.failure()?.errorText === 'net::ERR_ABORTED') {
        state.completed.push({ ...read, canceled: true });
        return;
      }
      if (response?.status) await route.fulfill({ status: response.status, json: { detail: response.message || '驾驶舱数据暂时无法读取，请稍后刷新。' } });
      else await route.fulfill({ json: { code: 200, data: response } });
      state.completed.push(read);
      return;
    }
    const call = { method, path: pathname };
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) state.writes.push(call);
    state.unexpected.push(call);
    return route.fulfill({ status: 501, json: { detail: 'No synthetic dashboard endpoint registered' } });
  });
  return state;
}

module.exports = { token, overviewPath, dashboardOverview, allBusinessRouteNames, startDashboardProductionServer, setupDashboard };
