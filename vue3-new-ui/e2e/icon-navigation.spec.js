const { test, expect } = require('@playwright/test');
const { startSupplyProductionServer } = require('./fixtures/supply-production-entry.cjs');
const { dashboardOverview, overviewPath } = require('./fixtures/dashboard-cockpit.cjs');

let server;
const token = 'synthetic-icon-navigation-read-only';
const topIcons = {
  '首页': 'HoimHome',
  '运营分析': 'HoimChart',
  '门诊运行': 'HoimReception',
  '收费财务': 'HoimWallet',
  '门诊诊疗': 'HoimStethoscope',
  '住院诊疗': 'HoimHospital',
  '护理病区': 'HoimNursing',
  '急诊': 'HoimEmergency',
  '医技检查': 'HoimLab',
  '药事管理': 'HoimPharmacy',
  '病案科研': 'HoimRecords',
  '医疗质量': 'HoimShield',
  '基础资料': 'HoimResources',
  '消息中心': 'HoimMessage',
  '系统设置': 'HoimSettings',
};
const overview = dashboardOverview();
overview.metrics.find(metric => metric.key === 'net_receipts').value = '12.50';
const homeData = { [overviewPath]: overview };

test.beforeAll(async () => { server = await startSupplyProductionServer(); });
test.afterAll(async ({}, info) => {
  try { expect(server.unhandled).toEqual([]); }
  finally {
    await server.close();
    await info.attach('production-icon-server-cleanup', {
      body: JSON.stringify({ origin: server.origin, closed: !server.listening, unhandled: server.unhandled, dist_manifest: server.manifest }),
      contentType: 'application/json',
    });
  }
});

async function openHome(page, { layout } = {}) {
  const state = { errors: [], console_errors: [], asset_failures: [], external: [], unexpected: [], bootstrap: [], reads: [] };
  page.on('pageerror', error => state.errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && !/ResizeObserver loop (?:limit exceeded|completed with undelivered notifications)/i.test(message.text())) state.console_errors.push(message.text());
  });
  page.on('response', response => {
    const url = new URL(response.url());
    if (url.origin === server.origin && !url.pathname.startsWith('/api/') && response.status() >= 400) state.asset_failures.push({ path: url.pathname, status: response.status() });
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.addInitScript(({ value, layout }) => {
    localStorage.clear();
    localStorage.setItem('hoim-token', value);
    if (layout) localStorage.setItem('hoim-theme', JSON.stringify({ layout }));
  }, { value: token, layout });
  await page.context().route('**/*', route => {
    if (new URL(route.request().url()).origin === server.origin) return route.continue();
    state.external.push(route.request().url());
    return route.abort('blockedbyclient');
  });
  await page.route('**/api/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname, method = request.method();
    if (path === '/api/userInfo' && method === 'POST') {
      state.bootstrap.push({ method, path, body: request.postDataJSON() });
      return route.fulfill({ json: { code: 200, data: { username: '合成图标只读管理员', permissions: ['super_admin', 'admin'], avatar: '' } } });
    }
    if (path === '/api/events/stream' && method === 'GET') return route.fulfill({ status: 204, body: '' });
    if (method === 'GET' && Object.hasOwn(homeData, path)) {
      state.reads.push(path);
      return route.fulfill({ json: { code: 200, data: homeData[path] } });
    }
    state.unexpected.push({ method, path });
    return route.abort('blockedbyclient');
  });
  await page.goto(server.origin + '/#/index');
  await expect(page.locator('.index-container .stat-card')).toHaveCount(4);
  await expect(page.locator('.index-container')).toContainText('12.50');
  await expect.poll(() => state.reads.length).toBe(1);
  expect(state.reads).toEqual([overviewPath]);
  return state;
}

function checked(state) {
  expect(state.errors).toEqual([]);
  expect(state.console_errors).toEqual([]);
  expect(state.asset_failures).toEqual([]);
  expect(state.external).toEqual([]);
  expect(state.unexpected).toEqual([]);
  expect(state.bootstrap).toEqual([{ method: 'POST', path: '/api/userInfo', body: { accesstoken: token } }]);
}

async function assertDrawn(svg, { minimum = 10, maximum = 40 } = {}) {
  await expect(svg).toBeVisible();
  await expect.poll(() => svg.evaluate(element => {
    const rect = element.getBoundingClientRect(), shape = element.getBBox();
    return { namespace: element.namespaceURI, width: rect.width, height: rect.height, drawn: shape.width > 0 && shape.height > 0 };
  })).toEqual({ namespace: 'http://www.w3.org/2000/svg', width: expect.any(Number), height: expect.any(Number), drawn: true });
  const size = await svg.boundingBox();
  expect(size.width).toBeGreaterThanOrEqual(minimum);
  expect(size.height).toBeGreaterThanOrEqual(minimum);
  expect(size.width).toBeLessThanOrEqual(maximum);
  expect(size.height).toBeLessThanOrEqual(maximum);
  const medical = await svg.evaluate(node => ({
    name: node.dataset.iconName, viewBox: node.getAttribute('viewBox'), fill: node.getAttribute('fill'),
    stroke: node.getAttribute('stroke'), width: node.getAttribute('stroke-width'), cap: node.getAttribute('stroke-linecap'), join: node.getAttribute('stroke-linejoin'),
    paths: node.querySelectorAll('path[d]').length, uses: node.querySelectorAll('use').length,
  }));
  if (medical.name?.startsWith('Hoim')) {
    expect(medical).toEqual({ name: medical.name, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', width: '1.75', cap: 'round', join: 'round', paths: expect.any(Number), uses: 0 });
    expect(medical.paths).toBeGreaterThan(0);
  }
}

async function resolvedName(svg) {
  return await svg.getAttribute('data-icon-name') || (await svg.locator('use').getAttribute('href'))?.split('#icon-')[1];
}

async function expectIcon(svg, name) {
  if (name.startsWith('Hoim')) await expect(svg).toHaveAttribute('data-icon-name', name);
  else await expect(svg.locator('use')).toHaveAttribute('href', new RegExp('#icon-' + name + '$'));
}

async function assertNoUnresolvedIcons(page) {
  const invalid = await page.locator('.el-icon:visible').evaluateAll(icons => icons.flatMap(icon => {
    const child = icon.firstElementChild;
    return child?.namespaceURI === 'http://www.w3.org/2000/svg' && child.localName === 'svg' ? [] : [icon.outerHTML];
  }));
  expect(invalid).toEqual([]);
}

test('生产超级管理员侧栏逐项显示业务图标，展开后的叶子项和首页卡片均绘制真实 SVG', async ({ page }) => {
  const state = await openHome(page);
  const menu = page.locator('.side-container .el-menu').first();
  const entries = menu.locator(':scope > .el-menu-item, :scope > .el-sub-menu > .el-sub-menu__title');
  await expect(entries).toHaveCount(Object.keys(topIcons).length);
  const actual = await entries.evaluateAll(nodes => nodes.map(node => ({
    title: node.querySelector('span')?.textContent.trim(),
    icon: node.querySelector('.vab-fas-icon svg')?.dataset.iconName || node.querySelector('.vab-fas-icon svg use')?.getAttribute('href')?.split('#icon-')[1],
  })));
  expect(actual.map(item => item.title).sort()).toEqual(Object.keys(topIcons).sort());
  for (const item of actual) expect(item.icon).toBe(topIcons[item.title]);
  expect(new Set(actual.map(item => item.icon)).size).toBe(actual.length);
  expect(actual.some(item => /^(?:More|MoreFilled|QuestionFilled)$/.test(item.icon))).toBe(false);
  for (let index = 0; index < await entries.count(); index++) {
    await assertDrawn(entries.nth(index).locator('.vab-fas-icon svg'));
  }
  const groups = menu.locator(':scope > .el-sub-menu > .el-sub-menu__title');
  let leafCount = 0;
  for (let index = 0; index < await groups.count(); index++) {
    const title = groups.nth(index);
    if (!await title.evaluate(node => node.parentElement.classList.contains('is-opened'))) await title.click();
    const groupLeafIcons = title.locator('xpath=..').locator('.el-menu-item .vab-fas-icon svg');
    leafCount += await groupLeafIcons.count();
    for (let leaf = 0; leaf < await groupLeafIcons.count(); leaf++) {
      await assertDrawn(groupLeafIcons.nth(leaf));
      expect(await resolvedName(groupLeafIcons.nth(leaf))).toMatch(/^Hoim[A-Za-z0-9]+$/);
    }
  }
  expect(leafCount).toBeGreaterThan(90);
  const cards = page.locator('.index-container .stat-card');
  for (const [index, name] of ['HoimRegistration', 'HoimCalendar', 'HoimWallet', 'HoimHospital'].entries()) {
    const svg = cards.nth(index).locator('.stat-icon svg');
    await assertDrawn(svg, { minimum: 26, maximum: 30 });
    await expectIcon(svg, name);
  }
  await assertNoUnresolvedIcons(page);
  checked(state);
});

test('生产侧栏支持键盘收起展开，收起后首页图标保留且与页签图标一致', async ({ page }) => {
  const state = await openHome(page);
  const home = page.locator(".side-container .el-menu").first().locator(':scope > .el-menu-item[data-route-name="Index"]');
  await expect(page.locator('#tabs-container')).toBeHidden();
  await page.getByRole('button', { name: '账户菜单', exact: true }).click();
  await page.getByRole('menuitem', { name: '个人中心', exact: true }).click();
  await expect(page).toHaveURL(/#\/account$/);
  const tab = page.getByRole('tab', { name: '首页', exact: true });
  await assertDrawn(home.locator('.vab-fas-icon svg'));
  await assertDrawn(tab.locator('.tab-icon svg'));
  const iconName = await resolvedName(home.locator('svg'));
  expect(iconName).toBe('HoimHome');
  await expectIcon(tab.locator('.tab-icon svg'), iconName);
  const collapse = page.getByRole('button', { name: '收起菜单', exact: true });
  await expect(collapse).toHaveAttribute('aria-expanded', 'true');
  await expect(collapse.locator('svg use')).toHaveAttribute('href', /#icon-DArrowLeft$/);
  await collapse.focus();
  await page.keyboard.press('Enter');
  const expand = page.getByRole('button', { name: '展开菜单', exact: true });
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.side-container')).toHaveClass(/is-collapse/);
  await expect(expand.locator('svg use')).toHaveAttribute('href', /#icon-DArrowRight$/);
  await assertDrawn(expand.locator('svg'), { minimum: 18, maximum: 24 });
  await assertDrawn(home.locator('.vab-fas-icon svg'));
  await expectIcon(home.locator('svg'), iconName);
  await expand.focus();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: '收起菜单', exact: true })).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('.side-container')).not.toHaveClass(/is-collapse/);
  await assertDrawn(home.locator('.vab-fas-icon svg'));
  await assertNoUnresolvedIcons(page);
  checked(state);
});

test('生产导航工具保留约 20px 的真实图标，键盘可打开主题和全屏并刷新首页', async ({ page }) => {
  const state = await openHome(page);
  const tools = { '收起菜单': 'DArrowLeft', '刷新页面': 'Refresh', '主题配置': 'Brush', '进入全屏': 'FullScreen' };
  for (const [label, name] of Object.entries(tools)) {
    const button = page.getByRole('button', { name: label, exact: true });
    await assertDrawn(button.locator('svg'), { minimum: 18, maximum: 24 });
    await expect(button.locator('svg use')).toHaveAttribute('href', new RegExp('#icon-' + name + '$'));
  }
  await page.getByRole('button', { name: '主题配置', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: '主题配置', exact: true })).toBeVisible();
  await assertNoUnresolvedIcons(page);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '主题配置', exact: true })).toBeHidden();
  await page.getByRole('button', { name: '进入全屏', exact: true }).focus();
  await page.keyboard.press('Enter');
  const leave = page.getByRole('button', { name: '退出全屏', exact: true });
  await expect(leave).toBeVisible();
  await expect(leave.locator('svg use')).toHaveAttribute('href', /#icon-ScaleToOriginal$/);
  await assertDrawn(leave.locator('svg'), { minimum: 18, maximum: 24 });
  await leave.focus();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: '进入全屏', exact: true })).toBeVisible();
  const beforeRefresh = state.reads.filter(path => path === overviewPath).length;
  await page.getByRole('button', { name: '刷新页面', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => state.reads.filter(path => path === overviewPath).length).toBeGreaterThan(beforeRefresh);
  await expect(page.locator('.index-container')).toContainText('12.50');
  await assertNoUnresolvedIcons(page);
  checked(state);
});

test('生产横向布局菜单与工具图标实际绘制，20px 工具在玻璃导航上保持清楚可见', async ({ page }) => {
  const state = await openHome(page, { layout: 'horizontal' });
  const top = page.locator('.top-container');
  await expect(top).toBeVisible();
  await expect(page.locator('.side-container')).toHaveCount(0);
  const menuIcons = top.locator('.el-menu .vab-fas-icon svg:visible');
  expect(await menuIcons.count()).toBeGreaterThan(0);
  for (let index = 0; index < await menuIcons.count(); index++) {
    const svg = menuIcons.nth(index);
    await assertDrawn(svg);
    expect(await resolvedName(svg)).toMatch(/^Hoim[A-Za-z0-9]+$/);
  }
  for (const [label, name] of Object.entries({ '进入全屏': 'FullScreen', '主题配置': 'Brush', '刷新页面': 'Refresh' })) {
    const button = top.getByRole('button', { name: label, exact: true });
    await expect(button).toHaveClass(/nav-icon/);
    const svg = button.locator('svg');
    await assertDrawn(svg, { minimum: 18, maximum: 24 });
    await expect(svg.locator('use')).toHaveAttribute('href', new RegExp('#icon-' + name + '$'));
    const contrast = await svg.evaluate(element => {
      const read = color => color.match(/[\d.]+/g).map(Number);
      const foreground = read(getComputedStyle(element).color);
      // Test the minimum contrast over black, ignoring the extra white highlights.
      const base = read(getComputedStyle(element.closest('.workspace-header')).backgroundColor);
      const background = base.slice(0, 3).map(channel => channel * (base[3] ?? 1));
      const alpha = foreground[3] ?? 1;
      const composite = foreground.slice(0, 3).map((value, index) => value * alpha + background[index] * (1 - alpha));
      const luminance = values => values.slice(0, 3).map(value => {
        const channel = value / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
      const light = luminance(composite), dark = luminance(background);
      return { ratio: (Math.max(light, dark) + 0.05) / (Math.min(light, dark) + 0.05), background: background.slice(0, 3) };
    });
    expect(contrast.background.every(channel => channel > 145)).toBe(true);
    expect(contrast.ratio).toBeGreaterThanOrEqual(4.5);
  }
  await assertNoUnresolvedIcons(page);
  checked(state);
});
