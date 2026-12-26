const { test, expect } = require('@playwright/test');
const { token, overviewPath, dashboardOverview, allBusinessRouteNames, startDashboardProductionServer, setupDashboard } = require('./fixtures/dashboard-cockpit.cjs');

let server;
test.beforeAll(async () => { server = await startDashboardProductionServer(); });
test.afterAll(async ({}, info) => {
  try { expect(server.unhandled).toEqual([]); }
  finally {
    await server.close();
    await info.attach('dashboard-production-cleanup', { body: JSON.stringify({ closed: !server.listening, origin: server.origin, unhandled: server.unhandled, dist_manifest: server.manifest }), contentType: 'application/json' });
  }
});

const cockpit = page => page.locator('.index-container.dashboard-cockpit');
const card = (page, label) => cockpit(page).locator('.stat-card').filter({ hasText: label });
async function open(page, options) {
  const state = await setupDashboard(page, server, options);
  await page.goto(server.origin + '/#/index');
  await expect(cockpit(page)).toBeVisible();
  await expect.poll(() => state.completed.length).toBe(1);
  return state;
}
function checked(state) {
  expect(state.errors).toEqual([]);
  expect(state.unexpected).toEqual([]);
  expect(state.writes).toEqual([]);
  expect(state.bootstrap).toEqual([{ method: 'POST', path: '/api/userInfo', body: { accesstoken: token } }]);
  expect(state.reads.every(read => read.path === overviewPath && ['7', '30'].includes(read.query.days))).toBe(true);
}
async function drawn(chart) {
  await expect(chart).toBeVisible();
  await expect.poll(() => chart.locator('canvas').evaluateAll(canvases => canvases.some(canvas => {
    if (!canvas.width || !canvas.height) return false;
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    for (let index = 3; index < pixels.length; index += 4) if (pixels[index]) return true;
    return false;
  }))).toBe(true);
}
function registrations(value, days = 7) {
  const data = dashboardOverview({ days });
  data.metrics[0].value = value;
  return data;
}

test('生产驾驶舱显示真实口径、金额精度与昨日对比，并实际绘制运营图表', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  const state = await open(page);
  await expect(page.getByRole('heading', { name: '运营驾驶舱', exact: true })).toBeVisible();
  await expect(cockpit(page)).toContainText('全院');
  await expect(cockpit(page).locator('.stat-card')).toHaveCount(4);
  await expect(card(page, '今日挂号').locator('.stat-value')).toHaveText('20');
  await expect(card(page, '今日净实收').locator('.stat-value')).toHaveText('¥12,345.60');
  await expect(card(page, '今日挂号')).toContainText(/昨日/);
  await expect(card(page, '今日挂号')).toContainText(/\+\s*(?:4|25)/);
  await drawn(page.getByRole('img', { name: '门诊业务趋势', exact: true }));
  await drawn(page.getByRole('img', { name: '床位使用情况', exact: true }));
  await page.getByText('查看趋势数据', { exact: true }).click();
  const trend = dashboardOverview().trend;
  expect(await cockpit(page).locator('.chart-data tbody tr').evaluateAll(rows => rows.map(row => Array.from(row.querySelectorAll('td'), cell => cell.textContent.trim())))).toEqual(trend.dates.map((date, index) => [date, ...trend.series.map(series => String(series.data[index]))]));
  await expect(cockpit(page).locator('.bed-center strong')).toHaveText('37.5%');
  await expect(cockpit(page).locator('.bed-legend dd')).toHaveText(['15张', '22张', '3张']);
  const departments = cockpit(page).locator('.department-list li');
  await expect(departments).toHaveCount(2);
  await expect(departments.first()).toContainText('合成内科');
  await expect(departments.first()).toContainText('18');
  const widths = await cockpit(page).locator('.department-bar > span').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().width));
  expect(widths[0]).toBeGreaterThan(widths[1]);
  expect(widths[1]).toBeGreaterThan(0);
  await expect(page.getByRole('region', { name: '待办事项', exact: true })).toContainText('待审核处方');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  checked(state);
});

test('真实零值保留为零，空趋势和空待办不生成演示数据', async ({ page }) => {
  const empty = dashboardOverview({ trend: { dates: [], series: [] }, departments: [], payments: null, beds: null, todos: [], notices: { total: 0, items: [] } });
  empty.metrics = empty.metrics.slice(0, 2).map(metric => ({ ...metric, value: 0, previous: 0 }));
  const state = await open(page, { overview: empty });
  for (const value of await cockpit(page).locator('.stat-value').allTextContents()) expect(value.trim()).toBe('0');
  await expect(cockpit(page).locator('.stat-card')).toHaveCount(2);
  await expect(page.getByRole('region', { name: '待办事项', exact: true })).toContainText(/暂无|无需|没有/);
  await expect(cockpit(page)).toContainText('暂无通知公告');
  await expect(cockpit(page).locator('.dashboard-chart canvas')).toHaveCount(0);
  checked(state);
});

test('患者驾驶舱只显示本人范围和已返回模块，不露出全院财务床位与科室', async ({ page }) => {
  const own = dashboardOverview({ scope: { kind: 'patient', label: '本人及家庭' }, departments: [], payments: null, beds: null, todos: [] });
  own.metrics = own.metrics.slice(0, 2);
  const state = await open(page, { role: 'patient', overview: own });
  await expect(page.getByRole('heading', { name: '就诊驾驶舱', exact: true })).toBeVisible();
  await expect(cockpit(page)).toContainText('本人及家庭');
  await expect(cockpit(page).locator('.stat-card')).toHaveCount(2);
  await expect(card(page, '今日净实收')).toHaveCount(0);
  await expect(cockpit(page).locator('.department-list')).toHaveCount(0);
  await expect(page.getByRole('img', { name: '床位使用情况', exact: true })).toHaveCount(0);
  const shortcuts = page.getByRole('region', { name: '快捷入口', exact: true });
  await expect(shortcuts).toContainText('预约');
  await expect(shortcuts).not.toContainText(/权限管理|模型配置|处方审核/);
  checked(state);
});

test('即使角色仍为管理员，细粒度撤销后的菜单页面也不会成为快捷入口', async ({ page }) => {
  const state = await open(page, { role: 'admin', deniedRoutes: allBusinessRouteNames() });
  const shortcuts = page.getByRole('region', { name: '快捷入口', exact: true });
  await expect(shortcuts.locator('a[href],button')).toHaveCount(0);
  await expect(shortcuts).toContainText(/暂无|没有/);
  await expect(page).toHaveURL(/#\/index$/);
  checked(state);
});

test('切换7与30天后迟到的旧响应不能覆盖当前周期和指标', async ({ page }) => {
  // Some transports cannot cancel a request already in flight. Deliver its
  // actual late HTTP response to verify the application's ordering guard.
  await page.addInitScript(() => {
    const NativeAbortController = window.AbortController;
    window.AbortController = class extends NativeAbortController { abort() {} };
  });
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const state = await open(page, { respond: async ({ days, ordinal }) => {
    if (days === 30) { await held; return registrations(3000, 30); }
    return registrations(ordinal === 1 ? 20 : 71);
  } });
  const period = page.getByRole('radiogroup', { name: '统计周期', exact: true });
  await period.getByRole('radio', { name: '近30天', exact: true }).locator('..').click();
  await expect.poll(() => state.reads.map(read => read.query.days)).toEqual(['7', '30']);
  await period.getByRole('radio', { name: '近7天', exact: true }).locator('..').click();
  await expect(card(page, '今日挂号').locator('.stat-value')).toHaveText('71');
  const lateResponse = page.waitForResponse(response => {
    const url = new URL(response.url());
    return url.pathname === overviewPath && url.searchParams.get('days') === '30';
  });
  release();
  await (await lateResponse).finished();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect.poll(() => state.completed.length).toBe(3);
  expect(state.completed.find(read => read.query.days === '30').canceled).toBeUndefined();
  await expect(period.getByRole('radio', { name: '近7天', exact: true })).toBeChecked();
  await expect(card(page, '今日挂号').locator('.stat-value')).toHaveText('71');
  checked(state);
});

test('刷新失败保留已读取数值并提示失败，随后明确刷新可以恢复', async ({ page }) => {
  const state = await open(page);
  state.respond = async () => ({ status: 503 });
  await page.getByRole('button', { name: '刷新数据', exact: true }).click();
  await expect.poll(() => state.completed.length).toBe(2);
  await expect(card(page, '今日挂号').locator('.stat-value')).toHaveText('20');
  await expect(cockpit(page).getByRole('alert')).toContainText(/失败|无法|重试/);
  state.respond = async () => registrations(44);
  await page.getByRole('button', { name: '刷新数据', exact: true }).click();
  await expect(card(page, '今日挂号').locator('.stat-value')).toHaveText('44');
  await expect(cockpit(page).getByRole('alert')).toHaveCount(0);
  checked(state);
});

test('公告标题与正文中的HTML始终按文本显示，打开公告不额外读取业务接口', async ({ page }) => {
  const title = '<svg onload="window.__noticeExecuted=true">公告</svg>';
  const content = '<img src=x onerror="window.__noticeExecuted=true"><script>window.__noticeExecuted=true</script>';
  const state = await open(page, { overview: dashboardOverview({ notices: { total: 1, items: [{ id: 93, title, content, sendtime: '2026-10-29T09:00:00', isemergency: true }] } }) });
  await page.getByText(title, { exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '公告详情', exact: true });
  await expect(dialog).toContainText(title);
  await expect(dialog).toContainText(content);
  await expect(dialog.locator('img[src="x"],script,svg[onload]')).toHaveCount(0);
  expect(await page.evaluate(() => window.__noticeExecuted)).toBeUndefined();
  expect(state.reads).toHaveLength(1);
  checked(state);
});

test('390px手机的指标为两列、图表单列，公告弹窗和整页均不横向溢出', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await open(page);
  const boxes = await cockpit(page).locator('.stat-card').evaluateAll(nodes => nodes.map(node => { const box = node.getBoundingClientRect(); return { x: box.x, y: box.y, width: box.width }; }));
  expect(Math.abs(boxes[0].y - boxes[1].y)).toBeLessThan(2);
  expect(boxes[2].y).toBeGreaterThan(boxes[0].y);
  expect(boxes.every(box => box.x >= 0 && box.x + box.width <= 390)).toBe(true);
  await drawn(page.getByRole('img', { name: '门诊业务趋势', exact: true }));
  const panels = await cockpit(page).locator('.trend-panel,.bed-panel,.finance-panel').evaluateAll(nodes => nodes.map(node => { const box = node.getBoundingClientRect(); return { x: box.x, y: box.y, bottom: box.bottom }; }));
  expect(panels).toHaveLength(3);
  for (let index = 1; index < panels.length; index++) {
    expect(Math.abs(panels[index].x - panels[0].x)).toBeLessThan(2);
    expect(panels[index].y).toBeGreaterThanOrEqual(panels[index - 1].bottom);
  }
  await page.getByText('合成驾驶舱公告', { exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '公告详情', exact: true });
  await expect(dialog).toBeVisible();
  expect((await dialog.boundingBox()).width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  checked(state);
});

test('图表跟随侧栏尺寸变化并在离开首页后销毁，返回首页重新绘制', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  const state = await open(page);
  const trend = page.getByRole('img', { name: '门诊业务趋势', exact: true });
  await drawn(trend);
  const before = (await trend.boundingBox()).width;
  await page.getByRole('button', { name: '收起菜单', exact: true }).click();
  await expect.poll(async () => (await trend.boundingBox()).width).toBeGreaterThan(before);
  await expect.poll(async () => {
    const container = await trend.boundingBox(), canvas = await trend.locator('canvas').first().boundingBox();
    return Math.abs(container.width - canvas.width);
  }).toBeLessThanOrEqual(2);
  await page.evaluate(() => { window.__retiredDashboardCharts = Array.from(document.querySelectorAll('.dashboard-chart[_echarts_instance_]')); location.hash = '/account'; });
  await expect(page).toHaveURL(/#\/account$/);
  await expect.poll(() => page.evaluate(() => window.__retiredDashboardCharts.length > 0 && window.__retiredDashboardCharts.every(node => !node.getAttribute('_echarts_instance_')))).toBe(true);
  await page.evaluate(() => { location.hash = '/index'; });
  await drawn(page.getByRole('img', { name: '门诊业务趋势', exact: true }));
  checked(state);
});

test('1366px 侧栏展开时四个指标排成一行，首屏能看到趋势图', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const state = await open(page, { role: 'super_admin' });
  const metrics = cockpit(page).locator('.stat-card');
  await expect(metrics).toHaveCount(4);
  const tops = await metrics.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().top));
  expect(new Set(tops).size).toBe(1);
  await expect(cockpit(page).locator('.trend-panel canvas').first()).toBeInViewport();
  checked(state);
});
