const { test, expect } = require('@playwright/test');
const { leafRoutes, excludedRoutes, roles, startEmptyBackend, setupEmptyPage, startEmptyProductionServer } = require('./fixtures/page-layout-empty.cjs');

const routes = leafRoutes();
let server, backend;
test.beforeAll(async () => {
  [server, backend] = await Promise.all([startEmptyProductionServer(), startEmptyBackend()]);
});
test.afterAll(async ({}, info) => {
  try { expect(server?.unhandled || []).toEqual([]); }
  finally {
    await backend?.close();
    await server?.close();
    await info.attach('empty-layout-cleanup', { body: JSON.stringify({ backend_closed: backend?.closed, static_closed: !server?.listening, unhandled: server?.unhandled, routes, exclusions: excludedRoutes, api_calls: backend?.calls, dist_manifest: server?.manifest }), contentType: 'application/json' });
    await info.attach('isolated-api-log', { body: backend?.log.join('') || '', contentType: 'text/plain' });
  }
});

test('自动枚举真实带标题叶路由，业务页均有可用岗位且覆盖全部11种岗位', async () => {
  expect(routes.length).toBeGreaterThan(120);
  expect(routes.every(route => route.role)).toBe(true);
  expect(roles.every(role => routes.some(route => route.role === role))).toBe(true);
  expect(routes.filter(route => excludedRoutes[route.name]).map(route => route.name).sort()).toEqual(Object.keys(excludedRoutes).sort());
});

async function settled(page, state) {
  await expect.poll(() => state.pending, { timeout: 30000 }).toBe(0);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(page.locator('.app-main-container > .app-main-height')).toBeVisible();
  await expect(page.locator('.app-main-container .el-loading-mask:visible')).toHaveCount(0);
}

async function inspectLayout(page, label) {
  const report = await page.evaluate(() => {
    const root = document.querySelector('.app-main-container > .app-main-height');
    const rect = root.getBoundingClientRect();
    const visible = node => !!node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden' && node.getBoundingClientRect().height > 0;
    const visibleTables = [...root.querySelectorAll('.el-table')].filter(visible);
    const mainEmptyTables = visibleTables.filter(table => table.querySelector('.el-table__empty-block') && !table.closest('.el-dialog,.el-drawer,.workspace-sidebar,.tree-panel,.region-panel,.compact-empty,.chart-data,.el-form-item'));
    const boxes = mainEmptyTables.map(table => {
      const box = table.querySelector('.el-table__empty-block').getBoundingClientRect();
      return { width: box.width, height: box.height, text: table.querySelector('.el-table__empty-block').innerText.trim(), table: table.className };
    });
    const overflows = [...root.querySelectorAll('*')].filter(node => {
      if (!visible(node) || node.closest('.el-table__body-wrapper,.el-table__header-wrapper,.el-table__fixed,.el-scrollbar__view,.el-tabs__nav-scroll,.chart-data')) return false;
      const box = node.getBoundingClientRect();
      return box.width > 0 && (box.left < -1 || box.right > innerWidth + 1);
    }).slice(0, 8).map(node => ({ tag: node.tagName, class: node.className, text: node.textContent.trim().slice(0, 70) }));
    return { viewport: { width: innerWidth, height: innerHeight }, root: { top: rect.top, width: rect.width, height: rect.height, bottom: rect.bottom }, document_width: document.documentElement.scrollWidth, empty_tables: boxes, visible_tables: visibleTables.length, overflows };
  });
  expect(report.document_width, `${label}: 文档横向溢出 ${JSON.stringify(report.overflows)}`).toBeLessThanOrEqual(report.viewport.width + 1);
  const minimum = Math.min(600, report.viewport.height - Math.max(report.root.top, 0) - 85);
  expect(report.root.height, `${label}: 主内容过短 ${JSON.stringify(report.root)}`).toBeGreaterThanOrEqual(minimum);
  for (const empty of report.empty_tables) expect(empty.height, `${label}: 主空表过短 ${JSON.stringify(empty)}`).toBeGreaterThanOrEqual(report.viewport.width < 600 ? 195 : 235);
  return report;
}

for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
  test.describe(`${viewport.width}px 全路由空数据布局`, () => {
    test.use({ viewport });
    for (const route of routes.filter(route => !excludedRoutes[route.name])) {
      test(`${route.name} ${route.title} [${route.role}]`, async ({ page }, info) => {
        test.setTimeout(120000);
        const state = await setupEmptyPage(page, server, backend, route.role);
        const reports = [], visited = new Set();
        try {
          await page.goto(server.origin + '/#' + route.path);
          await expect(page).toHaveURL(new RegExp('#' + route.path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'));
          await settled(page, state);
          reports.push({ pane: 'initial', ...await inspectLayout(page, route.title) });
          // Enumerate actual tab controls, including tabs lazily revealed inside
          // another tab. No submit/action button is clicked by this traversal.
          for (let iteration = 0; iteration < 160; iteration++) {
            const tabs = page.locator('.app-main-height [role="tab"]:visible');
            const ids = await tabs.evaluateAll(nodes => nodes.filter(node => node.getAttribute('aria-disabled') !== 'true').map(node => ({ id: node.id, label: node.textContent.trim(), selected: node.getAttribute('aria-selected') === 'true' })));
            const next = ids.find(tab => tab.id && !visited.has(tab.id));
            if (!next) break;
            visited.add(next.id);
            // Element Tabs clips off-screen labels inside its own navigation.
            // Activating its real tab click handler also asks the component to
            // reveal the selected label; it never submits a business action.
            await page.locator('[id="' + next.id + '"]').evaluate(node => node.click());
            await settled(page, state);
            reports.push({ pane: next.label, ...await inspectLayout(page, route.title + '/' + next.label) });
          }
          expect(state.errors, '浏览器未处理异常').toEqual([]);
          expect(state.external, '所有请求必须被隔离').toEqual([]);
          expect(state.writes, '浏览器不能写入临床/管理业务').toEqual([]);
          expect(state.failures, '真实空库 API 必须返回其有效空结构').toEqual([]);
          expect(state.bootstrap.length).toBeGreaterThan(0);
        } catch (error) {
          await info.attach('page-layout-failure', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
          throw error;
        } finally {
          await info.attach('page-layout-measurements', { body: JSON.stringify({ route, reports, state }), contentType: 'application/json' });
        }
      });
    }
  });
}

test('有数据的医生列表保留多列、分页及新增弹窗，390px时表格在内部滚动', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await setupEmptyPage(page, server, backend, 'super_admin');
  const doctors = Array.from({ length: 25 }, (_, index) => ({ id: index + 1, name: '隔离列表医生' + (index + 1), sex: 1, title: '主任医师', education: '博士', phone: '13800138000', permission: 'doctor', department: 1 }));
  await page.route('**/api/doctorManagement/getList*', route => route.fulfill({ json: { code: 200, data: doctors } }));
  await page.goto(server.origin + '/#/admin/doctorManagement');
  await settled(page, state);
  const table = page.locator('.app-main-height .el-table');
  await expect(table.locator('.el-table__body tbody tr')).toHaveCount(10);
  await expect(page.locator('.el-pagination__total')).toContainText('25');
  await page.locator('.el-pagination button.btn-next').click();
  await expect(table).toContainText('隔离列表医生11');
  await expect(table.locator('.el-table__body tbody tr')).toHaveCount(10);
  const horizontal = table.locator('.el-table__body-wrapper .el-scrollbar__wrap');
  const extent = await horizontal.evaluate(node => ({ client: node.clientWidth, scroll: node.scrollWidth }));
  expect(extent.scroll).toBeGreaterThan(extent.client);
  await horizontal.evaluate(node => { node.scrollLeft = node.scrollWidth; });
  await expect(table.getByRole('button', { name: '编辑', exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: '新增医生', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '新增医生', exact: true });
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(state.errors).toEqual([]);
  expect(state.writes).toEqual([]);
  expect(state.failures).toEqual([]);
  await info.attach('nonempty-mobile-list', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
});

test('队列叫号沿用行中真实医生ID，成功后提示并重新读取列表', async ({ page }) => {
  const state = await setupEmptyPage(page, server, backend, 'guide');
  const row = { queue_id: 91, queue_number: 8, patient_name: '隔离队列患者', doctor_id: 73, doctor_name: '隔离队列医生', type: 0, status: 0 };
  let reads = 0;
  const writes = [];
  await page.route('**/api/queue/getList*', route => { reads++; return route.fulfill({ json: { code: 200, data: [{ ...row, status: reads > 1 ? 1 : 0 }] } }); });
  await page.route('**/api/queue/callNext', route => { writes.push({ method: route.request().method(), body: Object.fromEntries(new URLSearchParams(route.request().postData())) }); return route.fulfill({ json: { code: 200, msg: 'success' } }); });
  await page.goto(server.origin + '/#/queue/queueList');
  const item = page.getByRole('row').filter({ hasText: row.patient_name });
  await expect(item).toBeVisible();
  await item.getByRole('button', { name: '叫号', exact: true }).click();
  await expect(page.getByText('叫号成功', { exact: true })).toBeVisible();
  await expect.poll(() => reads).toBe(2);
  await expect(item).toContainText('叫号中');
  expect(writes).toEqual([{ method: 'POST', body: { doctor_id: '73' } }]);
  expect(state.errors).toEqual([]);
  expect(state.writes).toEqual([]);
  expect(state.failures).toEqual([]);
});
