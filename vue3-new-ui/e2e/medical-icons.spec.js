const { test, expect } = require('@playwright/test');
const {
  setupNavigationPage, settledNavigation, navigationSafety,
  startEmptyBackend, startEmptyProductionServer,
} = require('./fixtures/navigation-workflow.cjs');

let server, backend;
test.beforeAll(async () => { [server, backend] = await Promise.all([startEmptyProductionServer(), startEmptyBackend()]); });
test.afterEach(async ({ page }, info) => {
  if (info.status !== info.expectedStatus) await info.attach('medical-icon-failure', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
});
test.afterAll(async ({}, info) => {
  try { expect(server?.unhandled || []).toEqual([]); }
  finally {
    await backend?.close();
    await server?.close();
    await info.attach('medical-icon-cleanup', {
      body: JSON.stringify({ backend_closed: backend?.closed, static_closed: !server?.listening, unhandled: server?.unhandled, api_calls: backend?.calls, dist_manifest: server?.manifest }),
      contentType: 'application/json',
    });
  }
});

async function assertMedical(svg, name) {
  await expect(svg).toBeVisible();
  await expect(svg).toHaveAttribute('data-icon-name', name);
  const result = await svg.evaluate(node => {
    const rect = node.getBoundingClientRect(), shape = node.getBBox();
    const style = getComputedStyle(node);
    return {
      name: node.dataset.iconName, viewBox: node.getAttribute('viewBox'), fill: node.getAttribute('fill'), stroke: node.getAttribute('stroke'),
      width: node.getAttribute('stroke-width'), cap: node.getAttribute('stroke-linecap'), join: node.getAttribute('stroke-linejoin'),
      paths: [...node.querySelectorAll('path')].map(path => path.getAttribute('d')), uses: node.querySelectorAll('use').length,
      drawn: shape.width > 0 && shape.height > 0, bounded: rect.width >= 12 && rect.width <= 40 && rect.height >= 12 && rect.height <= 40,
      renderedFill: style.fill, renderedStroke: style.stroke !== 'none' && parseFloat(style.strokeOpacity) > 0, renderedStrokeWidth: parseFloat(style.strokeWidth),
    };
  });
  expect(result).toEqual({ name, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', width: '1.75', cap: 'round', join: 'round', paths: expect.any(Array), uses: 0, drawn: true, bounded: true, renderedFill: 'none', renderedStroke: true, renderedStrokeWidth: 1.75 });
  expect(result.paths.length).toBeGreaterThan(0);
  expect(result.paths.every(path => typeof path === 'string' && path.trim().length)).toBe(true);
  return result.paths;
}

function checked(state) {
  expect(navigationSafety(state)).toEqual({ errors: [], console_errors: [], asset_failures: [], external: [], writes: [], failures: [] });
}

async function settledLayout(page) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('.side-container, .vab-main')].flatMap(node => node.getAnimations()).filter(animation => animation.playState === 'running').length), { message: '菜单宽度及主区布局过渡应完全结束' }).toBe(0);
}

for (const item of [
  { role: 'doctor', route: 'DoctorPrescription', pathname: '/doctor/prescription', icon: 'HoimPrescription', group: 'clinic', groupIcon: 'HoimStethoscope', placeholder: '搜索处方' },
  { role: 'pharmacist', route: 'Dispense', pathname: '/pharmacy/dispense', icon: 'HoimPharmacy', group: 'pharmacy', groupIcon: 'HoimPharmacy', placeholder: '搜索发药记录' },
  { role: 'lab_technician', route: 'LabResult', pathname: '/lab/labResult', icon: 'HoimLab', group: 'diagnostics', groupIcon: 'HoimLab', placeholder: '搜索待处理申请' },
]) {
  test(`${item.role}的医疗业务图标在首页快捷入口、侧栏与页签保持同一几何`, async ({ page }, info) => {
    const state = await setupNavigationPage(page, server, backend, item.role);
    await page.goto(server.origin + '/#/index');
    await settledNavigation(page, state);
    const quick = page.locator('.quick-grid .quick-action').filter({ has: page.locator(`svg[data-icon-name="${item.icon}"]`) });
    await expect(quick).toHaveCount(1);
    const quickGeometry = await assertMedical(quick.locator('svg'), item.icon);
    await quick.click();
    await expect(page).toHaveURL(new RegExp('#' + item.pathname + '$'));
    await expect(page.locator('.app-main-height').getByPlaceholder(item.placeholder, { exact: true })).toBeVisible();
    await settledNavigation(page, state);
    const side = page.locator('.side-container'), leaf = side.locator(`[data-route-name="${item.route}"]`);
    await expect(leaf).toHaveClass(/is-active/);
    await assertMedical(side.locator(`[data-navigation-group="${item.group}"] > .el-sub-menu__title .vab-fas-icon svg`), item.groupIcon);
    expect(await assertMedical(leaf.locator('svg'), item.icon)).toEqual(quickGeometry);
    const title = await leaf.locator('.menu-label').innerText();
    expect(await assertMedical(page.getByRole('tab', { name: title, exact: true }).locator('.tab-icon svg'), item.icon)).toEqual(quickGeometry);
    await page.getByRole('button', { name: '收起菜单', exact: true }).click();
    await expect(side).toHaveClass(/is-collapse/);
    await assertMedical(side.locator(`[data-navigation-group="${item.group}"] > .el-sub-menu__title .vab-fas-icon svg`), item.groupIcon);
    await page.getByRole('button', { name: '展开菜单', exact: true }).click();
    await expect(side).not.toHaveClass(/is-collapse/);
    await settledLayout(page);
    expect(await assertMedical(leaf.locator('svg'), item.icon)).toEqual(quickGeometry);
    checked(state);
    await info.attach(item.role + '-medical-icons', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
  });
}

test('390px护理菜单使用护理手托十字图形，抽屉反复打开与关闭不产生悬浮菜单', async ({ page }, info) => {
  const state = await setupNavigationPage(page, server, backend, 'nurse', { viewport: { width: 390, height: 844 } });
  await page.goto(server.origin + '/#/inpatient/nursingStation');
  await expect(page.locator('.app-main-height').getByRole('textbox', { name: '搜索在院患者', exact: true })).toBeVisible();
  await settledNavigation(page, state);
  const side = page.locator('.side-container');
  await expect(side).toHaveAttribute('aria-hidden', 'true');
  await page.getByRole('button', { name: '展开菜单', exact: true }).click();
  await expect.poll(() => side.evaluate(node => node.hasAttribute('inert'))).toBe(false);
  await settledLayout(page);
  const group = side.locator('[data-navigation-group="nursing"] > .el-sub-menu__title .vab-fas-icon svg');
  const leaf = side.locator('[data-route-name="NursingStation"]');
  const geometry = await assertMedical(group, 'HoimNursing');
  expect(await assertMedical(leaf.locator('svg'), 'HoimNursing')).toEqual(geometry);
  await expect(leaf).toHaveClass(/is-active/);
  await info.attach('nurse-medical-menu-mobile-open', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
  await leaf.click();
  await expect.poll(() => side.evaluate(node => node.getBoundingClientRect().width)).toBeLessThanOrEqual(1);
  await expect(side).toHaveAttribute('aria-hidden', 'true');
  await expect.poll(() => side.evaluate(node => node.inert)).toBe(true);
  await expect(page.locator('.mask, .el-menu--popup:visible')).toHaveCount(0);
  expect(await assertMedical(page.getByRole('tab', { name: '护士工作站', exact: true }).locator('.tab-icon svg'), 'HoimNursing')).toEqual(geometry);
  await page.getByRole('button', { name: '展开菜单', exact: true }).click();
  expect(await assertMedical(group, 'HoimNursing')).toEqual(geometry);
  await page.locator('.mask').click({ position: { x: 378, y: 90 } });
  await expect.poll(() => side.evaluate(node => node.getBoundingClientRect().width)).toBeLessThanOrEqual(1);
  await expect.poll(() => side.evaluate(node => node.inert)).toBe(true);
  await expect(page.locator('.mask, .el-menu--popup:visible')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  checked(state);
  await info.attach('nurse-medical-menu-mobile-closed', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
});
