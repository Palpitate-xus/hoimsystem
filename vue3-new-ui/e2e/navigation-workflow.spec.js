const { test, expect } = require('@playwright/test');
const {
  roles, routerInventory, authorizedMenuLeaves, setupNavigationPage, settledNavigation,
  navigationSafety, startEmptyBackend, startEmptyProductionServer,
} = require('./fixtures/navigation-workflow.cjs');

let server, backend;
test.beforeAll(async () => { [server, backend] = await Promise.all([startEmptyProductionServer(), startEmptyBackend()]); });
test.afterEach(async ({ page }, info) => {
  if (info.status !== info.expectedStatus) {
    const filename = info.outputPath('navigation-failure.png');
    await page.screenshot({ path: filename, fullPage: true });
    await info.attach('navigation-failure', { path: filename, contentType: 'image/png' });
  }
});
test.afterAll(async ({}, info) => {
  try { expect(server?.unhandled || []).toEqual([]); }
  finally {
    await backend?.close();
    await server?.close();
    await info.attach('navigation-isolated-cleanup', {
      body: JSON.stringify({ backend_closed: backend?.closed, static_closed: !server?.listening, unhandled: server?.unhandled, api_calls: backend?.calls, dist_manifest: server?.manifest }),
      contentType: 'application/json',
    });
    await info.attach('navigation-actual-api-log', { body: backend?.log.join('') || '', contentType: 'text/plain' });
  }
});

const primaryRoute = {
  patient: 'Appointment', guide: 'TriageDesk', registrar: 'WindowRegistration', cashier: 'ChargeList',
  pharmacist: 'Dispense', lab_technician: 'LabResult', nurse: 'NursingStation', doctor: 'DoctorMedicalRecord',
  director: 'DoctorMedicalRecord', admin: 'WindowRegistration', super_admin: 'Reports',
};
const expectedGroups = {
  patient: ['patient-care', 'patient-records'],
  guide: ['reception'],
  registrar: ['reception'],
  cashier: ['finance', 'reception'],
  pharmacist: ['pharmacy'],
  lab_technician: ['diagnostics'],
  nurse: ['nursing', 'inpatient', 'emergency'],
  doctor: ['clinic', 'inpatient', 'emergency', 'diagnostics', 'nursing', 'records', 'reception'],
  director: ['clinic', 'inpatient', 'records', 'analytics', 'diagnostics', 'pharmacy', 'emergency', 'nursing', 'reception'],
  admin: ['reception', 'finance', 'analytics', 'clinic', 'pharmacy', 'inpatient', 'nursing', 'emergency', 'diagnostics', 'records', 'quality', 'resources', 'platform'],
  super_admin: ['analytics', 'reception', 'finance', 'clinic', 'inpatient', 'nursing', 'emergency', 'diagnostics', 'pharmacy', 'records', 'quality', 'resources', 'platform'],
};

function menu(page) { return page.locator('.side-container .el-menu').first(); }
function expectedLeaves(state) {
  const leaves = authorizedMenuLeaves(state.userInfo);
  const names = new Set(leaves.map(item => item.name));
  // These pairs are the same workflow. Their old routes remain registered.
  const omitted = new Set();
  if (state.userInfo.permissions.includes('patient') && names.has('PatientCharge') && names.has('ChargeList')) omitted.add('ChargeList');
  if (names.has('WindowRegistration') && names.has('RegistrarService')) omitted.add('RegistrarService');
  return leaves.filter(item => !omitted.has(item.name));
}

async function open(page, role, options = {}, pathname = '/index') {
  const state = await setupNavigationPage(page, server, backend, role, options);
  await page.goto(server.origin + '/#' + pathname);
  await expect(page.locator('.app-main-container > .app-main-height')).toBeVisible({ timeout: 30000 });
  await settledNavigation(page, state);
  await expect.poll(() => state.pending).toBe(0);
  return state;
}

async function drawIcons(container) {
  // A uniquely opened group closes the previous inline menu. Let both the
  // entering and leaving subtree finish before measuring their SVG boxes.
  await container.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect.poll(() => container.evaluate(node => node.getAnimations({ subtree: true }).filter(animation => animation.playState === 'running').length), { message: '菜单展开与收起过渡应完成后再测量图标', timeout: 10000 }).toBe(0);
  const result = await container.locator('.vab-fas-icon:visible').evaluateAll(nodes => nodes.map(node => {
    const svg = node.querySelector('svg'), use = svg?.querySelector('use');
    const rect = svg?.getBoundingClientRect(), box = svg?.getBBox();
    return {
      name: svg?.dataset.iconName || use?.getAttribute('href')?.split('#icon-')[1], svg: svg?.namespaceURI === 'http://www.w3.org/2000/svg',
      drawn: !!box?.width && !!box?.height, width: rect?.width, height: rect?.height,
      viewBox: svg?.getAttribute('viewBox'), fill: svg?.getAttribute('fill'), stroke: svg?.getAttribute('stroke'), strokeWidth: svg?.getAttribute('stroke-width'),
      cap: svg?.getAttribute('stroke-linecap'), join: svg?.getAttribute('stroke-linejoin'), paths: svg?.querySelectorAll('path[d]').length,
    };
  }));
  expect(result.length).toBeGreaterThan(0);
  for (const icon of result) {
    expect(icon.svg && icon.drawn, JSON.stringify(icon)).toBe(true);
    expect(icon.name).toMatch(/^Hoim[A-Za-z0-9]+$/);
    expect(icon).toMatchObject({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: '1.75', cap: 'round', join: 'round' });
    expect(icon.paths).toBeGreaterThan(0);
    expect(icon.width).toBeGreaterThanOrEqual(12);
    expect(icon.height).toBeGreaterThanOrEqual(12);
    expect(icon.width).toBeLessThanOrEqual(40);
    expect(icon.height).toBeLessThanOrEqual(40);
  }
}

async function expandGroups(side) {
  // persistent submenus can be inspected after opening once even when another
  // group subsequently closes. Only explicit menu headings are activated.
  const headings = side.locator(':scope > .el-sub-menu > .el-sub-menu__title');
  for (let index = 0; index < await headings.count(); index++) {
    const heading = headings.nth(index);
    if (!await heading.evaluate(node => node.parentElement.classList.contains('is-opened'))) await heading.click();
    await drawIcons(side);
  }
}

function assertSafety(state) {
  expect(navigationSafety(state)).toEqual({ errors: [], console_errors: [], asset_failures: [], external: [], writes: [], failures: [] });
}

test('原有 125 个业务页面及六个工作站均保留，隐藏页与错误页不进入侧栏', () => {
  const all = [];
  const visit = nodes => { for (const node of nodes) { if (node.children?.length) visit(node.children); else if (node.name && node.meta?.title) all.push(node); } };
  visit(routerInventory());
  const stations = ['ImagingStation', 'InpatientStation', 'LaboratoryStation', 'NursingStationApp', 'OutpatientStation', 'PharmacyStation'];
  expect(all.filter(item => !['Error401', 'Error404', ...stations].includes(item.name))).toHaveLength(125);
  expect(all.filter(item => stations.includes(item.name)).map(item => item.name).sort()).toEqual(stations);
  expect(all.filter(item => item.hidden).map(item => item.name).sort()).toEqual(['AIWorkbench', 'Account', 'HtmlEditor', ...stations]);
});

for (const role of roles) {
  test(`${role}：首页置顶、主工作区优先、全部授权入口无遗漏或重复`, async ({ page }, info) => {
    const state = await open(page, role), side = menu(page);
    const entries = side.locator(':scope > .el-menu-item, :scope > .el-sub-menu');
    await expect(entries.first()).toHaveAttribute('data-route-name', 'Index');
    await expect(entries.nth(1).locator(`[data-route-name="${primaryRoute[role]}"]`)).toHaveCount(1);
    const groups = await side.locator(':scope > .el-sub-menu[data-navigation-group]').evaluateAll(nodes => nodes.map(node => ({ id: node.dataset.navigationGroup, title: node.querySelector('.el-sub-menu__title span')?.textContent.trim() })));
    expect(new Set(groups.map(item => item.id)).size).toBe(groups.length);
    expect(groups.map(item => item.id)).toEqual(expectedGroups[role]);
    await expandGroups(side);
    const actual = await side.locator('.el-menu-item[data-route-name]').evaluateAll(nodes => nodes.map(node => ({ name: node.dataset.routeName, path: node.dataset.routePath })));
    const expected = expectedLeaves(state).map(({ name, path }) => ({ name, path }));
    expect(actual.map(item => item.name).sort()).toEqual(expected.map(item => item.name).sort());
    expect(new Set(actual.map(item => item.name)).size).toBe(actual.length);
    expect(new Set(actual.map(item => item.path)).size).toBe(actual.length);
    expect([...actual].sort((a, b) => a.name.localeCompare(b.name))).toEqual([...expected].sort((a, b) => a.name.localeCompare(b.name)));
    expect(actual.some(item => ['Account', 'HtmlEditor', 'Error401', 'Error404'].includes(item.name))).toBe(false);
    for (const group of await side.locator(':scope > .el-sub-menu[data-navigation-group]').all()) expect(await group.locator('.el-menu-item[data-route-name]').count()).toBeGreaterThan(0);
    const overflow = await side.locator('.el-menu-item:visible, .el-sub-menu__title:visible').evaluateAll(nodes => nodes.filter(node => node.scrollWidth > node.clientWidth + 1).map(node => ({ title: node.innerText.trim(), width: node.clientWidth, scroll: node.scrollWidth })));
    expect(overflow, '长名称应在菜单自身宽度内显示或省略，不得撑宽侧栏').toEqual([]);
    assertSafety(state);
    await info.attach('actual-role-navigation', { body: JSON.stringify({ role, permissions: state.userInfo.permissions, denied_route_names: state.userInfo.authorization.denied_route_names, groups, leaves: actual }), contentType: 'application/json' });
  });
}

test('实际撤销门诊病历及整个收费工作区后，入口与空分组同时消失', async ({ page }) => {
  const financeNames = ['ChargeList', 'InpatientChargePage', 'Invoice', 'DailySettlement', 'Insurance', 'InsuranceCatalog', 'ChargeItem', 'ChargeRecords'];
  const state = await open(page, 'admin', { deniedRoutes: ['DoctorMedicalRecord', ...financeNames] });
  const side = menu(page);
  await expandGroups(side);
  expect(state.userInfo.authorization.denied_route_names).toContain('DoctorMedicalRecord');
  for (const name of ['DoctorMedicalRecord', ...financeNames]) await expect(side.locator(`[data-route-name="${name}"]`)).toHaveCount(0);
  const actual = await side.locator('.el-menu-item[data-route-name]').evaluateAll(nodes => nodes.map(node => node.dataset.routeName));
  expect(actual.sort()).toEqual(expectedLeaves(state).map(item => item.name).sort());
  for (const group of await side.locator(':scope > .el-sub-menu[data-navigation-group]').all()) expect(await group.locator('.el-menu-item[data-route-name]').count()).toBeGreaterThan(0);
  assertSafety(state);
});

test('撤销共享挂号读取权限后，两个别名入口均按实际授权隐藏', async ({ page }) => {
  const state = await open(page, 'registrar', { deniedRoutes: ['WindowRegistration'] });
  await expandGroups(menu(page));
  await expect(menu(page).locator('[data-route-name="WindowRegistration"]')).toHaveCount(0);
  // Removing the shared request permission can revoke both identical routes.
  // The projection must follow that actual snapshot rather than fabricate a
  // usable alternate entry merely because the role is still registrar.
  const names = await menu(page).locator('.el-menu-item[data-route-name]').evaluateAll(nodes => nodes.map(node => node.dataset.routeName));
  expect(names.sort()).toEqual(expectedLeaves(state).map(item => item.name).sort());
  assertSafety(state);
});

for (const item of [
  { role: 'registrar', oldPath: '/charge/registrarService', oldName: 'RegistrarService', canonical: 'WindowRegistration', group: '挂号服务' },
  { role: 'patient', oldPath: '/charge/chargeList', oldName: 'ChargeList', canonical: 'PatientCharge', group: '就诊服务' },
]) {
  test(`${item.role}保留旧书签 ${item.oldPath}，合并后的主入口正确高亮`, async ({ page }) => {
    const state = await open(page, item.role, {}, item.oldPath);
    await expect(page).toHaveURL(new RegExp('#' + item.oldPath + '$'));
    await expect(menu(page).locator(`[data-route-name="${item.oldName}"]`)).toHaveCount(0);
    await expect(menu(page).locator(`[data-route-name="${item.canonical}"]`)).toBeVisible();
    await expect(menu(page).locator(`[data-route-name="${item.canonical}"]`)).toHaveClass(/is-active/);
    await expect(page.locator('.breadcrumb-container')).toContainText(item.group);
    assertSafety(state);
  });
}

test('撤权页面的旧URL仍由原路由守卫拒绝，菜单投影不改成404或扩大权限', async ({ page }) => {
  const state = await open(page, 'admin', { deniedRoutes: ['DoctorMedicalRecord'] });
  const before = state.reads.length;
  await page.goto(server.origin + '/#/doctor/medicalRecord');
  await expect(page).toHaveURL(/#\/401$/);
  await settledNavigation(page, state);
  expect(state.reads.slice(before).some(call => call.path === '/api/medicalRecord/getList')).toBe(false);
  assertSafety(state);
});

test('搜索支持短名及原始标题，撤权项不被搜索补回，无结果及Esc清空可用', async ({ page }) => {
  const state = await open(page, 'admin', { deniedRoutes: ['DoctorMedicalRecord'] });
  const search = page.getByRole('textbox', { name: '搜索菜单', exact: true });
  await expect(search).toBeVisible();
  await search.fill('病历');
  await expect(menu(page).locator('.el-menu-item[data-route-name]:visible').first()).toBeVisible();
  await expect(menu(page).locator('[data-route-name="DoctorMedicalRecord"]')).toHaveCount(0);
  await search.fill('审方规则引擎');
  await expect(menu(page).locator('[data-route-name="RxReviewRule"]')).toBeVisible();
  await search.fill('zz_隔离菜单不存在_123');
  await expect(page.getByText('未找到菜单', { exact: true })).toBeVisible();
  await expect(menu(page).locator('.el-menu-item[data-route-name]:visible')).toHaveCount(0);
  await search.press('Escape');
  await expect(search).toHaveValue('');
  await expect(page.getByText('未找到菜单', { exact: true })).toBeHidden();
  await expandGroups(menu(page));
  const restored = await menu(page).locator('.el-menu-item[data-route-name]').evaluateAll(nodes => nodes.map(node => node.dataset.routeName));
  expect(restored.sort()).toEqual(expectedLeaves(state).map(item => item.name).sort());
  assertSafety(state);
});

test('菜单快捷键展开侧栏，方向键选中结果，回车打开页面', async ({ page }) => {
  const state = await open(page, 'doctor', {}, '/doctor/prescription');
  await page.getByRole('button', { name: '收起菜单', exact: true }).click();
  await page.keyboard.press('Control+k');
  const search = page.getByRole('textbox', { name: '搜索菜单', exact: true });
  await expect(search).toBeFocused();
  await search.fill('检查申请');
  const item = menu(page).locator('[data-route-name="LabOrder"]');
  await expect(item).toBeVisible();
  await search.press('ArrowDown');
  await expect(item).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/doctor\/labOrder$/);
  await settledNavigation(page, state);
  assertSafety(state);
});

test('直接进入处方页展开新工作区，点击检查申请保留真实URL、面包屑与高亮', async ({ page }, info) => {
  const state = await open(page, 'doctor', {}, '/doctor/prescription');
  const side = menu(page), current = side.locator('[data-route-name="DoctorPrescription"]');
  const prescriptionTitle = '处方开立';
  await expect(current).toBeVisible();
  await expect(current).toContainText(prescriptionTitle);
  await expect(current).toHaveClass(/is-active/);
  const group = current.locator('xpath=ancestor::li[contains(@class,"el-sub-menu")][1]');
  await expect(group).toHaveClass(/is-opened/);
  const label = await group.locator(':scope > .el-sub-menu__title span').innerText();
  await expect(page.locator('.breadcrumb-container')).toContainText(label);
  const next = side.locator('[data-route-name="LabOrder"]');
  await expect(next).toBeVisible();
  await next.click();
  await expect(page).toHaveURL(/#\/doctor\/labOrder$/);
  await expect(next).toHaveClass(/is-active/);
  await expect(current).not.toHaveClass(/is-active/);
  await expect(page.getByRole('tab', { name: prescriptionTitle, exact: true })).toBeVisible();
  await expect(page.locator('.app-main-height').getByPlaceholder('搜索检查申请', { exact: true })).toBeVisible();
  await settledNavigation(page, state);
  await expect(page.locator('.app-main-height[class*="fade-transform-enter"], .app-main-height[class*="fade-transform-leave"]')).toHaveCount(0);
  await expect(page.locator('.app-main-container .el-loading-mask:visible')).toHaveCount(0);
  assertSafety(state);
  await info.attach('new-menu-prescription-workflow', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
});

test('键盘能收起展开菜单，展开后当前叶项与业务图标仍可辨识', async ({ page }) => {
  const state = await open(page, 'doctor', {}, '/doctor/prescription');
  await page.getByRole('button', { name: '收起菜单', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.side-container')).toHaveClass(/is-collapse/);
  await drawIcons(menu(page));
  await page.getByRole('button', { name: '展开菜单', exact: true }).focus();
  await page.keyboard.press('Space');
  await expect(page.locator('.side-container')).not.toHaveClass(/is-collapse/);
  await expect(menu(page).locator('[data-route-name="DoctorPrescription"]')).toBeVisible();
  await expect(menu(page).locator('[data-route-name="DoctorPrescription"]')).toHaveClass(/is-active/);
  assertSafety(state);
});

test('390px从患者菜单进入缴费后自动收起，页面与菜单均无横向溢出', async ({ page }, info) => {
  const state = await open(page, 'patient', { viewport: { width: 390, height: 844 } });
  const side = page.locator('.side-container');
  await expect(side).toHaveClass(/is-collapse/);
  await expect.poll(() => side.evaluate(node => node.inert)).toBe(true);
  await expect(side).toHaveAttribute('aria-hidden', 'true');
  await page.getByRole('button', { name: '展开菜单', exact: true }).click();
  await expect(side).not.toHaveClass(/is-collapse/);
  await expect.poll(() => side.evaluate(node => node.hasAttribute('inert'))).toBe(false);
  await expect.poll(() => side.getAttribute('aria-hidden')).toBeNull();
  await expandGroups(menu(page));
  const care = menu(page).locator('[data-navigation-group="patient-care"]');
  if (!await care.evaluate(node => node.classList.contains('is-opened'))) await care.locator(':scope > .el-sub-menu__title').click();
  await drawIcons(menu(page));
  const payment = menu(page).locator('[data-route-name="PatientCharge"]');
  await expect(payment).toBeVisible();
  await payment.click();
  await expect(page).toHaveURL(/#\/patient\/charge$/);
  await expect(page.locator('.side-container')).toHaveClass(/is-collapse/);
  await expect(page.locator('.app-main-height').getByPlaceholder('搜索待缴费用', { exact: true })).toBeVisible();
  await settledNavigation(page, state);
  await expect(page.locator('.app-main-container .dashboard-cockpit')).toHaveCount(0);
  await expect.poll(() => side.evaluate(node => node.getBoundingClientRect().width), { message: '手机侧栏收起动画应完全结束' }).toBeLessThanOrEqual(1);
  await expect.poll(() => side.evaluate(node => node.inert)).toBe(true);
  await expect(side).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('.hoim-wrapper .mask')).toHaveCount(0);
  await expect(page.locator('.el-menu--popup:visible')).toHaveCount(0);
  // Reopening restores actual keyboard/pointer access and the selected page.
  await page.getByRole('button', { name: '展开菜单', exact: true }).click();
  await expect.poll(() => side.evaluate(node => node.hasAttribute('inert'))).toBe(false);
  await expect.poll(() => side.getAttribute('aria-hidden')).toBeNull();
  await expect(payment).toBeVisible();
  await expect(payment).toHaveClass(/is-active/);
  const mask = page.locator('.hoim-wrapper .mask');
  await expect(mask).toBeVisible();
  // The drawer covers the top navigation's toggle. Use the reachable backdrop
  // to close it, as a person would on this phone viewport.
  await mask.click({ position: { x: 378, y: 90 } });
  await expect.poll(() => side.evaluate(node => node.getBoundingClientRect().width)).toBeLessThanOrEqual(1);
  await expect.poll(() => side.evaluate(node => node.inert)).toBe(true);
  await expect(side).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('.hoim-wrapper .mask')).toHaveCount(0);
  await expect(page.locator('.el-menu--popup:visible')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  assertSafety(state);
  await info.attach('patient-navigation-mobile', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
});

test('横向布局也提供首页和全部新分组，业务入口不因固定位置样式被隐藏', async ({ page }, info) => {
  const state = await open(page, 'super_admin', { layout: 'horizontal', viewport: { width: 1920, height: 1080 } });
  await expect(page.locator('.side-container')).toHaveCount(0);
  const top = page.locator('.top-container'), horizontal = top.locator('.el-menu').first();
  await expect(horizontal.locator('[data-route-name="Index"]').first()).toBeVisible();
  await drawIcons(top);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1920);
  const groups = await page.locator('[data-navigation-group]').evaluateAll(nodes => nodes.map(node => ({ id: node.dataset.navigationGroup, displayed: getComputedStyle(node).display !== 'none' })));
  expect(groups.length).toBeGreaterThan(5);
  expect(groups.every(item => item.displayed)).toBe(true);
  assertSafety(state);
  await info.attach('horizontal-menu-navigation', { body: JSON.stringify(groups), contentType: 'application/json' });
});
