const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const qs = require('qs');
const { leafRoutes, excludedRoutes, roles, startEmptyBackend, setupEmptyPage, startEmptyProductionServer } = require('./fixtures/page-layout-empty.cjs');
const { settledWorkspace, toolbarGeometry, expectAlignedToolbars } = require('./fixtures/ui-layout-measurements.cjs');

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
  // A few legacy views have no loading indicator around their first read.
  // Wait for their actual requests/chunks to finish before measuring a pane.
  await settledWorkspace(page, state);
}

async function inspectLayout(page, label) {
  const report = await page.evaluate(() => {
    const root = document.querySelector('.app-main-container > .app-main-height');
    const rect = root.getBoundingClientRect();
    const visible = node => !!node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden' && node.getBoundingClientRect().height > 0;
    const visibleTables = [...root.querySelectorAll('.el-table')].filter(visible);
    const mainEmptyTables = visibleTables.filter(table => table.querySelector('.el-table__empty-block') && !table.closest('.el-dialog,.el-drawer,.workspace-sidebar,.tree-panel,.region-panel,.compact-empty,.compact-table,.chart-data,.el-form-item'));
    const boxes = mainEmptyTables.map(table => {
      const box = table.querySelector('.el-table__empty-block').getBoundingClientRect();
      return { width: box.width, height: box.height, text: table.querySelector('.el-table__empty-block').innerText.trim(), image: getComputedStyle(table.querySelector('.el-table__empty-block'), '::before').backgroundImage, table: table.className };
    });
    const workspaceEmpty = [...root.querySelectorAll('.workspace-empty')].filter(visible).map(node => ({ height: node.getBoundingClientRect().height, text: node.textContent.trim() }));
    const sidebarFilters = [...root.querySelectorAll('.workspace-sidebar .page-filter-row')].filter(visible).map(node => {
      const rect = node.getBoundingClientRect(), style = getComputedStyle(node);
      const controls = [...node.querySelectorAll('.el-input,.el-select,.el-input-number,.el-range-editor,.el-button')].filter(visible).map(control => {
        const box = control.getBoundingClientRect();
        return { top: box.top, bottom: box.bottom, height: box.height, label: control.querySelector('input')?.placeholder || control.textContent.trim() };
      });
      return { height: rect.height, padding: (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0), controls, occupied: controls.length ? Math.max(...controls.map(control => control.bottom)) - Math.min(...controls.map(control => control.top)) : 0 };
    });
    const children = [...root.children].filter(visible), last = children.at(-1);
    const trailingCard = last?.matches('.el-card') ? { bottom: last.getBoundingClientRect().bottom, root_padding_bottom: parseFloat(getComputedStyle(root).paddingBottom) || 0 } : null;
    const overflows = [...root.querySelectorAll('*')].filter(node => {
      if (!visible(node) || node.closest('.el-table__body-wrapper,.el-table__header-wrapper,.el-table__fixed,.el-scrollbar__view,.el-tabs__nav-scroll,.chart-data')) return false;
      const box = node.getBoundingClientRect();
      return box.width > 0 && (box.left < -1 || box.right > innerWidth + 1);
    }).slice(0, 8).map(node => ({ tag: node.tagName, class: node.className, text: node.textContent.trim().slice(0, 70) }));
    return { viewport: { width: innerWidth, height: innerHeight }, root: { top: rect.top, width: rect.width, height: rect.height, bottom: rect.bottom }, document_width: document.documentElement.scrollWidth, empty_tables: boxes, workspace_empty: workspaceEmpty, sidebar_filters: sidebarFilters, trailing_card: trailingCard, visible_tables: visibleTables.length, overflows };
  });
  expect(report.document_width, `${label}: 文档横向溢出 ${JSON.stringify(report.overflows)}`).toBeLessThanOrEqual(report.viewport.width + 1);
  const minimum = Math.min(600, report.viewport.height - Math.max(report.root.top, 0) - 85);
  expect(report.root.height, `${label}: 主内容过短 ${JSON.stringify(report.root)}`).toBeGreaterThanOrEqual(minimum);
  for (const empty of report.empty_tables) {
    expect(empty.height, `${label}: 主空表过短 ${JSON.stringify(empty)}`).toBeGreaterThanOrEqual(report.viewport.width < 600 ? 195 : 235);
    expect(empty.image, `${label}: 空表应显示已加载的公共空态图`).not.toBe('none');
  }
  for (const empty of report.workspace_empty) expect(empty.height, `${label}: 工作站空态过短 ${JSON.stringify(empty)}`).toBeGreaterThanOrEqual(report.viewport.width < 600 ? 225 : 255);
  for (const filter of report.sidebar_filters.filter(filter => filter.controls.length)) {
    expect(filter.height, `${label}: 侧栏筛选行应包住控件，不分走卡片剩余高度 ${JSON.stringify(filter)}`).toBeLessThanOrEqual(filter.occupied + filter.padding + 4);
    for (const control of filter.controls) expect(control.height, `${label}: 筛选输入不应被拉成面板高度 ${JSON.stringify(control)}`).toBeLessThanOrEqual(48);
  }
  if (report.trailing_card) expect(report.trailing_card.bottom, `${label}: 卡片底部应延伸到页面内容区`).toBeGreaterThanOrEqual(report.root.bottom - report.trailing_card.root_padding_bottom - 3);
  const toolbars = await toolbarGeometry(page);
  expectAlignedToolbars(toolbars, label);
  return { ...report, toolbars };
}

async function tabInventory(page) {
  return page.locator('.app-main-height [role="tab"]:visible').evaluateAll(nodes => nodes.map((node, index) => {
    const panels = [];
    let depth = 0;
    for (let parent = node.parentElement; parent && !parent.classList.contains('app-main-height'); parent = parent.parentElement) {
      if (parent.matches('.el-tabs')) depth++;
      if (parent.getAttribute('role') === 'tabpanel') panels.unshift(parent.id);
    }
    return { index, id: node.id, key: panels.join('/') + '/' + node.id, depth, label: node.textContent.trim(), disabled: node.getAttribute('aria-disabled') === 'true' };
  }).filter(node => !node.disabled));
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
          const url = route.path.startsWith('/apps/') ? route.path + '/' : '/#' + route.path;
          await page.goto(server.origin + url);
          await expect(page).toHaveURL(server.origin + url);
          await settled(page, state);
          reports.push({ pane: 'initial', ...await inspectLayout(page, route.title) });
          // Enumerate actual tab controls, including tabs lazily revealed inside
          // another tab. No submit/action button is clicked by this traversal.
          for (let iteration = 0; iteration < 400; iteration++) {
            const ids = await tabInventory(page);
            // Visit nested tabs before leaving their owning parent pane.
            const next = ids.filter(tab => tab.id && !visited.has(tab.key)).sort((a, b) => b.depth - a.depth)[0];
            if (!next) break;
            visited.add(next.key);
            // Element Tabs clips off-screen labels inside its own navigation.
            // Activating its real tab click handler also asks the component to
            // reveal the selected label; it never submits a business action.
            await page.locator('.app-main-height [role="tab"]:visible').nth(next.index).evaluate(node => node.click());
            await settled(page, state);
            reports.push({ pane: next.label, ...await inspectLayout(page, route.title + '/' + next.label) });
          }
          expect((await tabInventory(page)).filter(tab => tab.id && !visited.has(tab.key)), '所有当前可访页签均已遍历').toEqual([]);
          expect(state.errors, '浏览器未处理异常').toEqual([]);
          expect(state.console_errors, 'Vue处理过的渲染异常也必须被检出').toEqual([]);
          expect(state.asset_failures, '静态图标/图片/分包应能加载').toEqual([]);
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

test('390px 医生列表卡片显示字段和操作，保留分页、表格横向滚动及新增弹窗', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await setupEmptyPage(page, server, backend, 'super_admin');
  const doctors = Array.from({ length: 25 }, (_, index) => ({ id: index + 1, name: '隔离列表医生' + (index + 1), sex: 1, title: '主任医师', education: '博士', phone: '13800138000', permission: 'doctor', department: 1 }));
  await page.route('**/api/doctorManagement/getList*', route => {
    const params = new URL(route.request().url()).searchParams;
    const size = Number(params.get('page_size'));
    const start = (Number(params.get('page')) - 1) * size;
    return route.fulfill({ json: { code: 200, total: doctors.length, data: doctors.slice(start, start + size) } });
  });
  await page.goto(server.origin + '/#/admin/doctorManagement');
  await settled(page, state);
  const table = page.locator('.app-main-height .el-table');
  await expect(table.locator('.el-table__body tbody tr')).toHaveCount(10);
  await expect(page.locator('.el-pagination__total')).toContainText('25');
  await page.locator('.el-pagination button.btn-next').click();
  await expect(table).toContainText('隔离列表医生11');
  await expect(table.locator('.el-table__body tbody tr')).toHaveCount(10);
  const horizontal = table.locator('.el-table__body-wrapper .el-scrollbar__wrap');
  const first = table.locator('.el-table__body tbody tr').first();
  await expect(first).toContainText('隔离列表医生11');
  await expect(first.locator('td').nth(6)).toHaveText('医生');
  await expect(first).toBeInViewport();
  expect(await first.locator('td').first().evaluate(node => getComputedStyle(node, '::before').content)).toContain('姓名');
  const width = await horizontal.evaluate(node => node.clientWidth);
  expect(await horizontal.evaluate(node => node.scrollWidth)).toBeLessThanOrEqual(width + 1);
  expect((await first.boundingBox()).width).toBeGreaterThanOrEqual(width - 2);
  const edit = await first.getByRole('button', { name: '编辑', exact: true }).boundingBox();
  expect(edit.x + edit.width).toBeLessThanOrEqual(390);
  await page.getByRole('button', { name: '表格', exact: true }).click();
  const extent = await horizontal.evaluate(node => ({ client: node.clientWidth, scroll: node.scrollWidth }));
  expect(extent.scroll).toBeGreaterThan(extent.client);
  await horizontal.evaluate(node => { node.scrollLeft = node.scrollWidth; });
  await expect(table.getByRole('button', { name: '编辑', exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: '卡片', exact: true }).click();
  await expect.poll(() => horizontal.evaluate(node => node.scrollLeft)).toBe(0);
  await page.getByRole('button', { name: '新增医生', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '新增医生', exact: true });
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(state.errors).toEqual([]);
  expect(state.console_errors).toEqual([]);
  expect(state.asset_failures).toEqual([]);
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
  await page.route('**/api/queue/callNext', route => { const request = route.request(); writes.push({ method: request.method(), body: request.headers()['content-type']?.includes('application/json') ? request.postDataJSON() : qs.parse(request.postData()) }); return route.fulfill({ json: { code: 200, msg: 'success' } }); });
  await page.goto(server.origin + '/#/queue/queueList');
  const item = page.getByRole('row').filter({ hasText: row.patient_name });
  await expect(item).toBeVisible();
  await item.getByRole('button', { name: '叫号', exact: true }).click();
  await expect(page.getByText('叫号成功', { exact: true })).toBeVisible();
  await expect.poll(() => reads).toBe(2);
  await expect(item).toContainText('叫号中');
  expect(writes).toEqual([{ method: 'POST', body: { doctor_id: 73 } }]);
  expect(state.errors).toEqual([]);
  expect(state.console_errors).toEqual([]);
  expect(state.asset_failures).toEqual([]);
  expect(state.writes).toEqual([]);
  expect(state.failures).toEqual([]);
});

test('科研真实空库表目录可读取，选择和日期准确传递，CSV与ZIP下载字节完整且释放对象URL', async ({ page }) => {
  const state = await setupEmptyPage(page, server, backend, 'super_admin');
  await page.addInitScript(() => {
    const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
    window.__researchBlobs = []; window.__researchRevoked = [];
    URL.createObjectURL = blob => { const url = create(blob); window.__researchBlobs.push({ url, size: blob.size, type: blob.type }); return url; };
    URL.revokeObjectURL = url => { window.__researchRevoked.push(url); revoke(url); };
  });
  const csv = Buffer.from('\ufeffrecord_id,result\r\n', 'utf8');
  const zip = Buffer.from([0x50, 0x4b, 0x05, 0x06, ...Array(18).fill(0)]);
  const exports = [];
  for (const [pathname, bytes, type] of [['/api/research/export', csv, 'text/csv; charset=utf-8'], ['/api/research/export/package', zip, 'application/zip']]) {
    await page.route('**' + pathname, async route => {
      const request = route.request();
      exports.push({ method: request.method(), path: new URL(request.url()).pathname, body: request.headers()['content-type']?.includes('application/json') ? request.postDataJSON() : qs.parse(request.postData()) });
      await route.fulfill({ status: 200, headers: { 'Content-Type': type, 'Content-Disposition': 'attachment; filename="isolated-empty-export"' }, body: bytes });
    });
  }
  await page.goto(server.origin + '/#/system/research');
  await settled(page, state);
  const rows = page.locator('.research-container .el-table__body tbody tr');
  const tables = await rows.evaluateAll(nodes => nodes.map(node => node.querySelectorAll('td')[1].textContent.trim()));
  expect(tables).toContain('lab_results');
  expect(tables.length).toBeGreaterThan(3);
  const label = await rows.filter({ hasText: 'lab_results' }).locator('td').first().innerText();
  await page.locator('.research-container .el-select').first().click();
  await page.getByRole('option', { name: label, exact: true }).click();
  await page.getByPlaceholder('开始日期', { exact: true }).fill('2026-10-01');
  await page.getByPlaceholder('结束日期', { exact: true }).fill('2026-10-29');
  await page.getByPlaceholder('结束日期', { exact: true }).press('Enter');
  await page.getByPlaceholder('结束日期', { exact: true }).press('Tab');
  const csvEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出数据', exact: true }).click();
  const csvDownload = await csvEvent;
  expect(csvDownload.suggestedFilename()).toMatch(/^research_lab_results_\d{4}-\d{2}-\d{2}\.csv$/);
  expect(await fs.readFile(await csvDownload.path())).toEqual(csv);
  await expect(page.getByText('导出成功', { exact: true })).toBeVisible();
  const zipEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出全量数据包(ZIP)', exact: true }).click();
  const zipDownload = await zipEvent;
  expect(zipDownload.suggestedFilename()).toMatch(/^research_package_\d{4}-\d{2}-\d{2}\.zip$/);
  expect(await fs.readFile(await zipDownload.path())).toEqual(zip);
  await expect(page.getByText('数据包导出成功', { exact: true })).toBeVisible();
  expect(exports).toEqual([
    { method: 'POST', path: '/api/research/export', body: { table: 'lab_results', anonymize: true, format: 'csv', from: '2026-10-01', to: '2026-10-29' } },
    { method: 'POST', path: '/api/research/export/package', body: { anonymize: true, tables, from: '2026-10-01', to: '2026-10-29' } },
  ]);
  const blobs = await page.evaluate(() => ({ created: window.__researchBlobs, revoked: window.__researchRevoked }));
  expect(blobs.created.map(blob => blob.size)).toEqual([csv.length, zip.length]);
  expect(blobs.revoked).toEqual(blobs.created.map(blob => blob.url));
  expect(state.reads.map(call => call.path)).toEqual(['/api/research/export/tables']);
  expect(state.errors).toEqual([]);
  expect(state.console_errors).toEqual([]);
  expect(state.asset_failures).toEqual([]);
  expect(state.writes).toEqual([]);
  expect(state.failures).toEqual([]);
});

test('住院医嘱展开的一条明细保持紧凑，外层工作台正常容纳业务表格', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const state = await setupEmptyPage(page, server, backend, 'admin');
  const patient = { admission_id: 'isolated-layout-admission', patient_id: 901, doctor_id: 73, patient_name: '隔离展开布局', bed_no: 'A01', admission_no: 'LAYOUT-001', admission_diagnosis: '仅布局回归' };
  const order = { admission_id: patient.admission_id, patient_id: patient.patient_id, order_id: 'isolated-layout-order', order_type: 0, category_text: '治疗', priority_text: '常规', start_time: '2026-10-29 09:00:00', status: 1, status_text: '已审核', note: '仅布局回归', items: [{ item_name: '隔离布局明细', dose: '1', frequency: 'qd', route: '口服', days: 1, total_price: '0.00' }] };
  const reads = [];
  await page.route('**/api/admission/getInpatientList*', route => { reads.push(new URL(route.request().url()).pathname); return route.fulfill({ json: { code: 200, data: [patient] } }); });
  await page.route('**/api/inpatientOrder/getList*', route => { const url = new URL(route.request().url()); reads.push(url.pathname); expect(url.searchParams.get('admission_id')).toBe(patient.admission_id); return route.fulfill({ json: { code: 200, data: [order] } }); });
  await page.goto(server.origin + '/#/inpatient/inpatientOrder');
  await page.locator('.workspace-sidebar').getByRole('row').filter({ hasText: patient.patient_name }).click();
  const main = page.locator('.workspace-main');
  await expect(main).toContainText('仅布局回归');
  await main.locator('.el-table__expand-icon').first().click();
  const nested = main.locator('.el-table__expanded-cell .el-table');
  await expect(nested).toBeVisible();
  await expect(nested).toContainText('隔离布局明细');
  const box = await nested.boundingBox();
  expect(box.height, '单条展开明细不能套用主业务表的最小高度').toBeLessThan(160);
  expect(box.height).toBeGreaterThan(40);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
  expect(reads).toEqual(['/api/admission/getInpatientList', '/api/inpatientOrder/getList']);
  expect(state.errors).toEqual([]);
  expect(state.console_errors).toEqual([]);
  expect(state.asset_failures).toEqual([]);
  expect(state.writes).toEqual([]);
  expect(state.failures).toEqual([]);
  await info.attach('compact-expanded-order', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
});
