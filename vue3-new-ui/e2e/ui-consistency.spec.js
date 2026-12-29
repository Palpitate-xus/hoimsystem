const { test, expect } = require('@playwright/test');
const { leafRoutes, startEmptyBackend, setupEmptyPage, startEmptyProductionServer } = require('./fixtures/page-layout-empty.cjs');
const { settledWorkspace, toolbarGeometry, expectAlignedToolbars, formGeometry, expectHealthyState } = require('./fixtures/ui-layout-measurements.cjs');
const { selectManagementTab } = require('./fixtures/ai-management-navigation.cjs');

// A controlling worker can bypass these tests' page.route API fixtures in WebKit.
test.use({ serviceWorkers: 'block' });

const routes = new Map(leafRoutes().map(route => [route.name, route]));
let server, backend;
test.beforeAll(async () => {
  [server, backend] = await Promise.all([startEmptyProductionServer(), startEmptyBackend()]);
});
test.afterAll(async ({}, info) => {
  try { expect(server?.unhandled || []).toEqual([]); }
  finally {
    await backend?.close();
    await server?.close();
    await info.attach('ui-consistency-cleanup', { body: JSON.stringify({ backend_closed: backend?.closed, static_closed: !server?.listening, unhandled: server?.unhandled, dist_manifest: server?.manifest }), contentType: 'application/json' });
    await info.attach('ui-consistency-api-log', { body: backend?.log.join('') || '', contentType: 'text/plain' });
  }
});

async function openRoute(page, name, options) {
  const route = routes.get(name);
  expect(route, `真实路由 ${name}`).toBeTruthy();
  const state = await setupEmptyPage(page, server, backend, route.role, options);
  await page.goto(server.origin + '/#' + route.path);
  await expect(page).toHaveURL(new RegExp('#' + route.path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'));
  await settledWorkspace(page, state);
  return state;
}

async function expectInViewport(locator, width) {
  await expect(locator).toBeVisible();
  // Element's dialog role belongs to the viewport overlay. The painted panel
  // is its child; measuring the overlay would miss real panel overflow.
  const panel = locator.locator('.el-dialog');
  const surface = await panel.count() ? panel : locator;
  const rect = await surface.boundingBox();
  expect(rect.x).toBeGreaterThanOrEqual(-1);
  expect(rect.x + rect.width).toBeLessThanOrEqual(width + 1);
  return rect;
}

for (const width of [1440, 390]) {
  test(`${width}px 跨科室工具栏控件同高对齐，圆角和字体保持一致`, async ({ browser }, info) => {
    test.setTimeout(120000);
    const names = ['DoctorManagement', 'Pharmaceutical', 'ChargeList', 'DoctorSchedule', 'LabResult', 'Reports', 'OperationalAnalytics', 'AIWorkbench'];
    const reports = [], profiles = new Map();
    for (const name of names) {
      const context = await browser.newContext({ viewport: { width, height: 1000 }, serviceWorkers: 'block' });
      const page = await context.newPage();
      try {
        const state = await openRoute(page, name);
        const toolbars = await toolbarGeometry(page);
        expectAlignedToolbars(toolbars, name);
        const controls = toolbars.flatMap(toolbar => toolbar.controls);
        for (const control of controls) {
          const profile = { height: control.height, radius: control.radius, font_size: control.font_size };
          const prior = profiles.get(control.kind);
          if (prior) {
            expect(profile.height, `${name}/${control.label} 与 ${prior.route} 的 ${control.kind} 高度一致`).toBeCloseTo(prior.profile.height, 0);
            expect(profile.radius, `${name}/${control.label} 与 ${prior.route} 的 ${control.kind} 圆角一致`).toBe(prior.profile.radius);
            expect(profile.font_size, `${name}/${control.label} 与 ${prior.route} 的 ${control.kind} 字体一致`).toBe(prior.profile.font_size);
          } else profiles.set(control.kind, { route: name, profile });
        }
        reports.push({ route: name, toolbars });
        expectHealthyState(state);
      } finally { await context.close(); }
    }
    expect(profiles.has('input')).toBe(true);
    expect(profiles.has('select')).toBe(true);
    expect(profiles.has('button')).toBe(true);
    expect(reports.reduce((sum, item) => sum + item.toolbars.flatMap(toolbar => toolbar.controls).length, 0)).toBeGreaterThan(20);
    await info.attach('cross-page-controls', { body: JSON.stringify({ width, profiles: Object.fromEntries(profiles), reports }), contentType: 'application/json' });
  });

  for (const scenario of [
    { route: 'DoctorManagement', button: '新增医生', dialog: '新增医生', fields: 8 },
    { route: 'Pharmaceutical', button: '新增药品', dialog: '新增药品', fields: 6 },
  ]) {
    test(`${width}px ${scenario.dialog}弹窗输入选择数字日期对齐，取消不提交`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 1000 });
      const state = await openRoute(page, scenario.route);
      await page.getByRole('button', { name: scenario.button, exact: true }).click();
      const dialog = page.getByRole('dialog', { name: scenario.dialog, exact: true });
      await expectInViewport(dialog, width);
      const geometry = await formGeometry(dialog.locator('form'));
      expect(geometry.length).toBeGreaterThanOrEqual(scenario.fields);
      expect(Math.max(...geometry.map(item => item.control_left)) - Math.min(...geometry.map(item => item.control_left)), JSON.stringify(geometry)).toBeLessThanOrEqual(2);
      expect(Math.max(...geometry.map(item => item.control_right)) - Math.min(...geometry.map(item => item.control_right)), JSON.stringify(geometry)).toBeLessThanOrEqual(2);
      for (const item of geometry) {
        const stacked = item.control_top >= item.label_bottom - 1;
        if (stacked) expect(Math.abs(item.label_left - item.control_left), item.label + ' 上方标签对齐').toBeLessThanOrEqual(2);
        else expect(Math.abs(item.label_center - item.control_center), item.label + ' 左侧标签垂直居中').toBeLessThanOrEqual(2);
      }
      const footer = dialog.locator('.el-dialog__footer');
      await expect(footer.getByRole('button', { name: '取消', exact: true })).toBeVisible();
      await expect(footer.getByRole('button', { name: '确定', exact: true })).toBeVisible();
      await info.attach('aligned-dialog', { body: await dialog.screenshot(), contentType: 'image/png' });
      await info.attach('aligned-form-measurements', { body: JSON.stringify(geometry), contentType: 'application/json' });
      await footer.getByRole('button', { name: '取消', exact: true }).click();
      await expect(dialog).not.toBeVisible();
      expectHealthyState(state);
    });
  }
}

test('390px 日期范围弹层两个月份完整可用，查询保留选择的日期', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await openRoute(page, 'DispenseStats');
  const start = page.getByPlaceholder('开始日期', { exact: true });
  const end = page.getByPlaceholder('结束日期', { exact: true });
  await start.click();
  const panel = page.locator('.el-date-range-picker:visible');
  await expectInViewport(panel, 390);
  await expect(panel.locator('.el-date-range-picker__content')).toHaveCount(2);
  const months = await panel.locator('.el-date-range-picker__content').evaluateAll(nodes => nodes.map(node => {
    const rect = node.getBoundingClientRect();
    return { x: rect.x, right: rect.right, width: rect.width, calendar_width: node.querySelector('.el-date-table').getBoundingClientRect().width };
  }));
  for (const month of months) {
    expect(month.x).toBeGreaterThanOrEqual(0);
    expect(month.right).toBeLessThanOrEqual(391);
    expect(month.calendar_width).toBeGreaterThanOrEqual(250);
  }
  await page.keyboard.press('Escape');
  await start.fill('2026-10-01');
  await end.fill('2026-10-31');
  await end.press('Enter');
  await end.press('Tab');
  await expect(start).toHaveValue('2026-10-01');
  await expect(end).toHaveValue('2026-10-31');
  await page.getByRole('button', { name: '查询', exact: true }).click();
  await expect.poll(() => Object.fromEntries(state.reads.filter(call => call.path === '/api/pharmacy/dispenseStats').at(-1)?.query || [])).toEqual({ start_date: '2026-10-01', end_date: '2026-10-31' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expectHealthyState(state);
  await info.attach('mobile-calendar-months', { body: JSON.stringify(months), contentType: 'application/json' });
});

test('390px 弹窗下拉保留可选项、选择和键盘关闭，页面不横向溢出', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await openRoute(page, 'DoctorManagement');
  await page.getByRole('button', { name: '新增医生', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '新增医生', exact: true });
  const select = dialog.locator('.el-select').first();
  await select.click();
  const popup = page.locator('.el-select__popper:visible');
  await expectInViewport(popup, 390);
  await page.getByRole('option', { name: '女', exact: true }).click();
  await expect(select).toContainText('女');
  await select.click();
  await page.keyboard.press('Escape');
  await expect(popup).not.toBeVisible();
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expectHealthyState(state);
});

test('390px 开立医嘱的六项分类完整可点击，切换后准确选中且取消不提交', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await setupEmptyPage(page, server, backend, 'admin');
  const patient = { admission_id: 'isolated-mobile-order-admission', patient_id: 901, doctor_id: 73, patient_name: '隔离医嘱布局患者', bed_no: 'A01', admission_no: 'LAYOUT-MOBILE-001', admission_diagnosis: '仅布局回归' };
  await page.route('**/api/admission/getInpatientList*', route => route.fulfill({ json: { code: 200, data: [patient] } }));
  await page.goto(server.origin + '/#/inpatient/inpatientOrder');
  await settledWorkspace(page, state);
  await page.locator('.workspace-sidebar').getByRole('row').filter({ hasText: patient.patient_name }).click();
  await page.locator('.workspace-main').getByRole('button', { name: '开立医嘱', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '开立医嘱', exact: true });
  await expectInViewport(dialog, 390);
  const category = dialog.locator('.el-form-item').filter({ hasText: '医嘱分类' });
  const labels = ['药品', '治疗', '检查', '饮食', '护理', '其他'];
  await expect(category.getByRole('radio')).toHaveCount(labels.length);
  const measurements = [];
  for (const label of labels) {
    const control = category.getByText(label, { exact: true });
    await control.scrollIntoViewIfNeeded();
    const rect = await expectInViewport(control, 390);
    expect(rect.y, label + ' 在可见视口内').toBeGreaterThanOrEqual(0);
    expect(rect.y + rect.height, label + ' 在可见视口内').toBeLessThanOrEqual(845);
    await control.click();
    await expect(category.getByRole('radio', { name: label, exact: true })).toBeChecked();
    await expect(category.locator('input:checked')).toHaveCount(1);
    measurements.push({ label, ...rect });
  }
  const extent = await dialog.locator('.el-dialog').evaluate(node => ({ client: node.clientWidth, scroll: node.scrollWidth }));
  expect(extent.scroll, '医嘱弹窗实际面板不横向溢出').toBeLessThanOrEqual(extent.client + 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await info.attach('mobile-order-category-controls', { body: JSON.stringify(measurements), contentType: 'application/json' });
  await category.screenshot().then(body => info.attach('mobile-order-category', { body, contentType: 'image/png' }));
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  expectHealthyState(state);
});

test('390px 脱敏草稿审核的五个底部操作自然换行，保留禁用条件且关闭不写入', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await openRoute(page, 'AIManagement');
  const draft = { excerpt_id: 'isolated-layout-excerpt', review_id: 1, version: 1, department_id: 1, status: 'draft', revision: 1, source_state: 'current', source_hash: 'a'.repeat(64), redacted_text: '仅用于移动布局回归的脱敏内容。', change_note: '隔离布局记录' };
  await page.route('**/api/ai/admin/review-excerpts?*', route => route.fulfill({ json: { code: 200, data: { items: [draft], total: 1, page: 1 } } }));
  await page.route('**/api/ai/admin/review-excerpts/isolated-layout-excerpt', route => route.fulfill({ json: { code: 200, data: draft } }));
  await selectManagementTab(page, '反馈脱敏审核');
  await page.getByRole('button', { name: '查看并审核', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '脱敏版本审核', exact: true });
  await expectInViewport(dialog, 390);
  const footer = dialog.locator('.el-dialog__footer');
  await footer.scrollIntoViewIfNeeded();
  await expect(footer.getByRole('button')).toHaveCount(5);
  const measurements = await footer.getByRole('button').evaluateAll(nodes => nodes.map(node => {
    const rect = node.getBoundingClientRect();
    return { label: node.textContent.trim(), x: rect.x, right: rect.right, y: rect.y, bottom: rect.bottom, height: rect.height, disabled: node.disabled };
  }));
  for (const button of measurements) {
    expect(button.x, button.label).toBeGreaterThanOrEqual(0);
    expect(button.right, button.label).toBeLessThanOrEqual(391);
    expect(button.y, button.label).toBeGreaterThanOrEqual(0);
    expect(button.bottom, button.label).toBeLessThanOrEqual(845);
  }
  expect(new Set(measurements.map(button => Math.round(button.y))).size).toBeGreaterThan(1);
  expect(measurements.filter(button => button.disabled).map(button => button.label)).toEqual(['驳回稿件', '停用版本', '审核通过并发布']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await info.attach('mobile-review-footer', { body: await footer.screenshot(), contentType: 'image/png' });
  await info.attach('mobile-review-footer-measurements', { body: JSON.stringify(measurements), contentType: 'application/json' });
  await footer.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  expectHealthyState(state);
});

test('主题颜色即时更新可见控件，保存后刷新仍保留选择', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const state = await openRoute(page, 'DoctorManagement', { preservePreferences: true });
  const primary = page.locator('.page-toolbar').getByRole('button', { name: '新增医生', exact: true });
  const original = await primary.evaluate(node => getComputedStyle(node).backgroundColor);
  await page.getByRole('button', { name: '主题配置', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: '主题配置', exact: true });
  await drawer.getByRole('button', { name: '绿色', exact: true }).click();
  await expect.poll(() => primary.evaluate(node => getComputedStyle(node).backgroundColor)).not.toBe(original);
  await primary.evaluate(node => Promise.allSettled(node.getAnimations().map(animation => animation.finished)));
  const selected = await primary.evaluate(node => getComputedStyle(node).backgroundColor);
  await expect(drawer.getByRole('button', { name: '绿色', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await drawer.getByRole('button', { name: '保存设置', exact: true }).click();
  await expect(drawer).not.toBeVisible();
  await page.reload();
  await settledWorkspace(page, state);
  await expect.poll(() => primary.evaluate(node => getComputedStyle(node).backgroundColor)).toBe(selected);
  await page.getByRole('button', { name: '主题配置', exact: true }).click();
  await expect(drawer.getByRole('button', { name: '绿色', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expectHealthyState(state);
});

test('材质与配色只在本页预览，取消和按 Escape 都恢复已保存设置', async ({ page }) => {
  const state = await openRoute(page, 'DoctorManagement', { preservePreferences: true });
  const drawer = page.getByRole('dialog', { name: '主题配置', exact: true });
  const body = page.locator('body');
  const saved = () => page.evaluate(() => localStorage.getItem('hoim-theme'));
  const original = await saved();
  for (const close of ['cancel', 'escape']) {
    await page.getByRole('button', { name: '主题配置', exact: true }).click();
    await expect(drawer.getByRole('radio', { name: '轻透' })).toBeChecked();
    await drawer.getByText('实色', { exact: true }).click();
    await drawer.getByRole('button', { name: '紫色', exact: true }).click();
    await drawer.getByText('横向布局', { exact: true }).click();
    await expect(body).toHaveClass(/hoim-material-solid/);
    await expect(body).toHaveClass(/hoim-theme-glory/);
    expect(await saved()).toBe(original);
    if (close === 'escape') await page.keyboard.press('Escape');
    else await drawer.getByRole('button', { name: '取消', exact: true }).click();
    await expect(drawer).not.toBeVisible();
    await expect(body).toHaveClass(/hoim-theme-default/);
    await expect(body).not.toHaveClass(/hoim-material-solid/);
    await expect(page.locator('.layout-container-vertical')).toBeVisible();
    expect(await saved()).toBe(original);
  }
  expectHealthyState(state);
});

test('保存材质同步到用户中心和工作站，刷新后沿用，恢复轻透无需重新登录', async ({ page, context }) => {
  const state = await openRoute(page, 'DoctorManagement', { preservePreferences: true, sharedTabs: true });
  const drawer = page.getByRole('dialog', { name: '主题配置', exact: true });
  const otherPages = [];
  try {
    for (const path of ['/iam/', '/apps/inpatient/']) {
      const other = await context.newPage();
      otherPages.push(other);
      await other.goto(server.origin + path);
      await expect(other.locator('.site-header')).toBeVisible();
    }
    await page.getByRole('button', { name: '主题配置', exact: true }).click();
    await drawer.getByText('实色', { exact: true }).click();
    await drawer.getByRole('button', { name: '绿色', exact: true }).click();
    for (const other of otherPages) {
      await expect(other.locator('body')).not.toHaveClass(/hoim-material-solid/);
    }
    await drawer.getByRole('button', { name: '保存设置', exact: true }).click();
    for (const other of otherPages) {
      await expect(other.locator('body')).toHaveClass(/hoim-material-solid/);
      await expect(other.locator('body')).toHaveClass(/hoim-theme-green/);
      await other.reload();
      await expect(other.locator('.site-header')).toBeVisible();
      await expect(other.locator('body')).toHaveClass(/hoim-material-solid/);
    }
    await page.getByRole('button', { name: '主题配置', exact: true }).click();
    await expect(drawer.getByRole('radio', { name: '实色' })).toBeChecked();
    await drawer.getByText('轻透', { exact: true }).click();
    await drawer.getByRole('button', { name: '保存设置', exact: true }).click();
    for (const other of otherPages) {
      await expect(other.locator('body')).not.toHaveClass(/hoim-material-solid/);
      await expect(other.locator('.site-header')).toBeVisible();
    }
    expectHealthyState(state);
  } finally {
    await Promise.all(otherPages.map(other => other.close()));
  }
});

test('主站、工作站和用户中心的登录页沿用已保存的材质和配色', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hoim-theme', JSON.stringify({ material: 'solid', name: 'glory' })));
  for (const path of ['/', '/iam/', '/apps/inpatient/']) {
    await page.goto(server.origin + path);
    await expect(page.getByRole('button', { name: '登录', exact: true })).toBeVisible();
    await expect(page.locator('body')).toHaveClass(/hoim-theme-glory/);
    await expect(page.locator('body')).toHaveClass(/hoim-material-solid/);
  }
});

test('手机可用键盘切换材质，回到桌面时恢复横向布局', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem('hoim-theme', JSON.stringify({ layout: 'horizontal' })));
  const state = await openRoute(page, 'DoctorManagement', { preservePreferences: true });
  await expect(page.locator('.layout-container-vertical')).toBeVisible();
  await page.getByRole('button', { name: '主题配置', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: '主题配置', exact: true });
  await drawer.getByRole('radio', { name: '轻透' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(drawer.getByRole('radio', { name: '实色' })).toBeChecked();
  await drawer.getByRole('button', { name: '保存设置', exact: true }).click();
  await expect(drawer).not.toBeVisible();
  await expect(page.locator('body')).toHaveClass(/hoim-material-solid/);
  await expect(page.locator('.layout-container-vertical')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator('.layout-container-horizontal')).toBeVisible();
  await settledWorkspace(page, state);
  expectHealthyState(state);
});

test('横向布局和标签栏切换保留当前业务页，设置控件可继续操作', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const state = await openRoute(page, 'DoctorManagement', { preservePreferences: true });
  await expect(page.locator('#tabs-container')).toBeVisible();
  await page.getByRole('button', { name: '主题配置', exact: true }).click();
  const drawer = page.getByRole('dialog', { name: '主题配置', exact: true });
  await drawer.getByRole('switch', { name: '多标签页', exact: true }).focus();
  await page.keyboard.press('Space');
  await expect(page.locator('#tabs-container')).toHaveCount(0);
  await drawer.getByRole('button', { name: '保存设置', exact: true }).click();
  await page.getByRole('button', { name: '主题配置', exact: true }).click();
  await drawer.getByText('横向布局', { exact: true }).click();
  await expect(page.locator('.layout-container-vertical')).toBeVisible();
  await drawer.getByRole('button', { name: '保存设置', exact: true }).click();
  await expect(page.locator('.layout-container-horizontal')).toBeVisible();
  await settledWorkspace(page, state);
  await expect(page).toHaveURL(/#\/admin\/doctorManagement$/);
  await expect(page.locator('.page-toolbar').getByRole('button', { name: '新增医生', exact: true })).toBeVisible();
  await expect(page.locator('#tabs-container')).toHaveCount(0);
  await page.getByRole('button', { name: '主题配置', exact: true }).click();
  await drawer.getByRole('switch', { name: '多标签页', exact: true }).focus();
  await page.keyboard.press('Space');
  await expect(page.locator('#tabs-container')).toBeVisible();
  await drawer.getByRole('button', { name: '保存设置', exact: true }).click();
  expectHealthyState(state);
});

test('空目录保留搜索和新增入口，隐藏无记录的翻页控件', async ({ page }) => {
  const state = await openRoute(page, 'DoctorManagement');
  const main = page.locator('.app-main-height');
  await expect(main.locator('.el-table__empty-block')).toContainText('暂无记录');
  await expect(main.locator('.el-pagination')).toBeHidden();
  await expect(main.getByRole('textbox', { name: '搜索医生', exact: true })).toBeVisible();
  await expect(main.getByRole('button', { name: '新增医生', exact: true })).toBeEnabled();
  expectHealthyState(state);
});

for (const width of [390, 1440]) {
  for (const [code, title] of [['401', '当前账号没有访问权限'], ['404', '页面不存在']]) {
    test(`${width}px 直接打开 ${code} 错误页只提供可用的返回入口`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      const state = await setupEmptyPage(page, server, backend, 'doctor');
      await page.goto(server.origin + '/#/' + code);
      await expect(page.getByRole('heading', { name: title })).toBeVisible();
      await expect(page.getByRole('button', { name: '返回上一页' })).toHaveCount(0);
      const home = page.getByRole('link', { name: '返回首页' });
      await expect(home).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await home.click();
      await expect(page.locator('.dashboard-cockpit')).toBeVisible();
      await settledWorkspace(page, state);
      expectHealthyState(state);
    });
  }
}

test('设备台账保留各页签搜索，必填项错误时阻止写入', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  const state = await setupEmptyPage(page, server, backend, 'director');
  const data = [
    { asset_no: 'A-01', name: '监护仪', location: '观察室' },
    { asset_no: 'B-02', name: '输液泵', location: '输液室' },
  ];
  await page.route('**/api/equipment/list*', route => route.fulfill({ json: { code: 200, data } }));
  await page.goto(server.origin + '/#' + routes.get('EquipmentIndex').path);
  await settledWorkspace(page, state);
  const main = page.locator('.app-main-height');
  const search = main.getByRole('textbox', { name: '搜索设备台账' });
  await search.fill('a-01 观察');
  await expect(main.getByRole('cell', { name: '监护仪' })).toBeVisible();
  await expect(main.getByRole('cell', { name: '输液泵' })).toHaveCount(0);
  await main.getByRole('tab', { name: '维修记录' }).click();
  await expect(main.getByRole('textbox', { name: '搜索维修记录' })).toHaveValue('');
  await main.getByRole('tab', { name: '设备台账' }).click();
  await expect(search).toHaveValue('a-01 观察');
  await main.getByRole('button', { name: '新增设备' }).click();
  const dialog = page.getByRole('dialog', { name: '新增设备' });
  await dialog.getByRole('button', { name: '保存' }).click();
  await expect(dialog.getByText('请输入资产编号')).toBeVisible();
  await expect(dialog.getByText('请输入设备名称')).toBeVisible();
  await dialog.getByRole('button', { name: '取消' }).click();
  await expect(dialog).toBeHidden();
  expectHealthyState(state);
});

test('药师查阅设备台账时不显示新增设备', async ({ page }) => {
  const state = await setupEmptyPage(page, server, backend, 'pharmacist');
  await page.goto(server.origin + '/#' + routes.get('EquipmentIndex').path);
  await settledWorkspace(page, state);
  await expect(page.getByRole('textbox', { name: '搜索设备台账' })).toBeVisible();
  await expect(page.getByRole('button', { name: '新增设备' })).toHaveCount(0);
  expectHealthyState(state);
});
