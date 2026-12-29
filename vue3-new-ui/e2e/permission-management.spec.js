const { test, expect } = require('@playwright/test');
const { beforeSourceHarness } = require('./fixtures/source-harness-setup.cjs');
const { startPermissionManagementHarness } = require('./fixtures/permission-management-harness.cjs');
let harness;
beforeSourceHarness(test, async () => { harness = await startPermissionManagementHarness(); });
test.afterAll(async () => { await harness?.close(); });
const roleNames = { super_admin: '超级管理员', admin: '管理员', doctor: '医生', director: '科室主任', nurse: '护士', pharmacist: '药师', cashier: '收费员', guide: '导诊员', lab_technician: '检验技师', registrar: '挂号员', patient: '患者' };
const roles = Object.entries(roleNames).map(([key, label]) => ({ key, label, manageable: !['super_admin', 'admin'].includes(key), scope_options: [{ value: 'existing', label: '现有业务范围' }, { value: 'assigned', label: '本人负责患者' }] }));
const permissions = Array.from({ length: 95 }, (_, i) => ({ code: `clinical:${i}`, label: `病历接口 ${i}`, module: 'clinical', module_label: '临床病历', method: i % 2 ? 'POST' : 'GET', path: `/clinical/action${i}`, default_roles: ['doctor'], action: i % 2 ? 'write' : 'read' }));
const mcpGrants = [
  { code: 'MCP list_admissions', label: '查看在院患者', module: 'hospital_agent', module_label: '院内 Agent 工具', method: 'MCP', path: 'list_admissions' },
  { code: 'MCP GET /clinical/action0', label: '查看病历', module: 'clinical', module_label: '临床病历', method: 'MCP', path: 'GET /clinical/action0', api_permission: 'clinical:0' },
  { code: 'MCP POST /clinical/action1', label: '创建病历', module: 'clinical', module_label: '临床病历', method: 'MCP', path: 'POST /clinical/action1', api_permission: 'clinical:1' },
  { code: 'MCP GET /api/version', label: '查看系统版本', module: 'version', module_label: '系统版本', method: 'MCP', path: 'GET /api/version', api_permission: null },
];
const stations = [
  { code: 'APP outpatient', label: '门诊医师工作站', method: 'APP', module: 'station_apps', module_label: '工作站入口', path: 'outpatient', api_permission: 'clinical:0' },
  { code: 'APP inpatient', label: '住院医师工作站', method: 'APP', module: 'station_apps', module_label: '工作站入口', path: 'inpatient', api_permission: 'clinical:1' },
];
const users = [{ user_id: 1, username: 'synthetic-super', user_role: 'super_admin' }, { user_id: 2, username: 'synthetic-doctor', user_role: 'doctor' }, { user_id: 3, username: 'synthetic-other-super', user_role: 'super_admin' }];
async function open(page, { initialRoles = ['super_admin'], conflict = false, auditDetail = { version: 2 }, auditCount = 1 } = {}) {
  const catalog = auditCount > 1 ? Array.from({ length: 650 }, (_, i) => ({ ...permissions[i % permissions.length], code: `clinical:${i}`, label: `病历接口 ${i}`, method: i % 2 ? 'POST' : 'GET', path: `/clinical/action${i}` })) : permissions;
  const state = { calls: [], writes: [], accountWrites: [], errors: [], policies: 0 };
  page.on('pageerror', error => state.errors.push(error.message));
  await page.addInitScript(value => { window.__permissionInitial = { roles: value }; }, initialRoles);
  await page.context().route('**/*', route => new URL(route.request().url()).origin === harness.origin ? route.continue() : route.abort());
  await page.route('**/api/**', async route => {
    const request = route.request(), pathname = new URL(request.url()).pathname;
    state.calls.push({ path: pathname, method: request.method() });
    let data = [];
    if (pathname === '/api/access/catalog') data = { roles, permissions: [...catalog, ...mcpGrants, ...stations], actor: { user_id: 1, role: initialRoles[0] }, catalog_revision: 'synthetic' };
    else if (pathname === '/api/user/getList') data = users;
    else if (pathname === '/api/user/updateRole') state.accountWrites.push(request.postDataJSON());
    else if (pathname === '/api/access/audit') data = { list: Array.from({ length: auditCount }, (_, i) => ({ id: i + 1, actor: 'synthetic-super', subject: 'role:doctor', action: 'policy_update', created_at: '2026-10-29T12:00:00Z', detail: auditDetail })), total: auditCount };
    else if (pathname.startsWith('/api/access/policies/')) {
      const [, kind, key] = pathname.split('/').slice(-3);
      if (request.method() === 'PUT') { state.writes.push(request.postDataJSON()); if (conflict) return route.fulfill({ status: 409, json: { code: 409, detail: 'synthetic concurrent edit' } }); data = {}; }
      else { state.policies++; data = { kind, key, label: kind === 'user' ? 'synthetic-doctor' : roleNames[key], role: 'doctor', version: state.policies, allowed_permissions: null, available_permissions: kind === 'user' ? ['clinical:0', 'clinical:1', 'APP outpatient'] : [...permissions, ...mcpGrants, ...stations].map(item => item.code), effective_permissions: ['clinical:0'], data_scope: 'existing', effective_data_scope: 'assigned', disabled: false, editable: key !== 'super_admin' }; }
    }
    await route.fulfill({ json: { code: 200, data } });
  });
  await page.goto(harness.origin);
  if (initialRoles.some(role => ['admin', 'super_admin'].includes(role))) await expect(page.getByRole('tab', { name: '用户权限', exact: true })).toBeVisible();
  else await expect(page.getByText('当前账号没有权限管理权限', { exact: true })).toBeVisible();
  return state;
}
async function doctorRole(page) { await page.getByRole('tab', { name: '角色权限', exact: true }).click(); await page.getByRole('row').filter({ hasText: 'doctor' }).getByRole('button', { name: '配置权限', exact: true }).click(); await expect(page.getByRole('heading', { name: '角色权限：医生', exact: true })).toBeVisible(); }
async function custom(page) { await page.getByRole('radio', { name: '自定义权限', exact: true }).locator('..').click(); }
test('catalog supplies all 11 roles, protects super admin users and renders one permission page', async ({ page }) => {
  const state = await open(page);
  await expect(page.getByRole('row').filter({ hasText: 'synthetic-super' }).getByRole('button', { name: '用户权限', exact: true })).toBeDisabled();
  await doctorRole(page);
  await expect(page.getByRole('switch', { name: '停用访问', exact: true })).toHaveCount(0);
  await expect(page.getByRole('row')).toHaveCount(12);
  await expect(page.getByRole('group', { name: '接口权限', exact: true }).getByRole('checkbox')).toHaveCount(40);
  await expect(page.getByText('当前匹配 95 项', { exact: false })).toBeVisible();
  await page.getByRole('textbox', { name: '搜索接口权限', exact: true }).fill('/clinical/action94');
  await expect(page.getByRole('group', { name: '接口权限', exact: true }).getByRole('checkbox')).toHaveCount(1);
  expect(state.errors).toEqual([]);
});
test('HIS MCP grants remain separate from duty tools and follow source API selection', async ({ page }) => {
  const state = await open(page);
  await doctorRole(page);
  await custom(page);
  const category = name => page.getByRole('radio', { name, exact: true }).locator('..').click();
  const selectAll = page.getByRole('button', { name: '选中本页', exact: true });
  const search = page.getByRole('textbox', { name: '搜索接口权限', exact: true });
  const grants = page.getByRole('group', { name: '接口权限', exact: true });
  await category('值班 MCP');
  await expect(grants.getByRole('checkbox')).toHaveCount(1);
  await expect(grants.getByText('查看在院患者')).toBeVisible();
  await category('HIS MCP');
  await expect(grants.getByRole('checkbox')).toHaveCount(3);
  await expect(grants.getByRole('checkbox', { name: /创建病历/ })).toBeDisabled();
  await selectAll.click();
  await expect(grants.getByRole('checkbox', { name: /查看系统版本/ })).toBeChecked();
  await expect(grants.getByRole('checkbox', { name: /创建病历/ })).not.toBeChecked();
  await search.fill('/clinical/action0');
  await expect(grants.getByRole('checkbox')).toHaveCount(1);
  await expect(grants.getByRole('checkbox', { name: /查看病历/ })).toBeChecked();
  await category('业务权限');
  await grants.getByRole('checkbox', { name: /病历接口 0/ }).locator('..').click();
  await category('HIS MCP');
  await expect(grants.getByRole('checkbox', { name: /查看病历/ })).toBeDisabled();
  await expect(grants.getByRole('checkbox', { name: /查看病历/ })).not.toBeChecked();
  await page.getByRole('button', { name: '保存权限', exact: true }).click();
  await expect.poll(() => state.writes.length).toBe(1);
  expect(state.writes[0].allowed_permissions).toEqual(['MCP GET /api/version']);
  expect(state.errors).toEqual([]);
});
test('role policy persists explicit API permissions and optimistic version', async ({ page }) => {
  const state = await open(page); await doctorRole(page); await custom(page);
  await page.getByRole('checkbox', { name: '病历接口 0 GET /clinical/action0', exact: true }).locator('..').click();
  await page.getByRole('checkbox', { name: '病历接口 1 POST /clinical/action1', exact: true }).locator('..').click();
  await page.getByRole('button', { name: '保存权限', exact: true }).click();
  await expect.poll(() => state.writes.length).toBe(1);
  expect(state.writes[0]).toEqual({ expected_version: 1, allowed_permissions: ['clinical:1'], data_scope: 'existing', disabled: false });
  expect(state.errors).toEqual([]);
});
test('user policy cannot exceed role permissions and explicit empty selection is preserved', async ({ page }) => {
  const state = await open(page);
  await page.getByRole('row').filter({ hasText: 'synthetic-doctor' }).getByRole('button', { name: '用户权限', exact: true }).click();
  await expect(page.getByRole('heading', { name: '用户权限：synthetic-doctor', exact: true })).toBeVisible();
  await expect(page.getByRole('dialog', { name: '用户权限：synthetic-doctor', exact: true }).getByText('本人负责患者', { exact: true })).toBeVisible(); await custom(page);
  await expect(page.getByRole('checkbox', { name: '病历接口 2 GET /clinical/action2', exact: true })).toBeDisabled();
  await page.getByRole('checkbox', { name: '病历接口 0 GET /clinical/action0', exact: true }).locator('..').click();
  await expect(page.getByText('保存后禁止全部业务接口', { exact: false })).toHaveCount(0);
  await page.getByRole('button', { name: '保存权限', exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: '清空权限', exact: true });
  await expect(confirmation.getByText('将清空“synthetic-doctor”的业务权限，确认保存？', { exact: true })).toBeVisible();
  expect(state.writes).toEqual([]);
  await confirmation.getByRole('button', { name: 'OK', exact: true }).click();
  await expect.poll(() => state.writes.length).toBe(1); expect(state.writes[0].allowed_permissions).toEqual([]);
});
test('conflicting save keeps the draft and requires an explicit reload', async ({ page }) => {
  const state = await open(page, { conflict: true }); await doctorRole(page); await custom(page);
  await page.getByRole('checkbox', { name: '病历接口 1 POST /clinical/action1', exact: true }).locator('..').click();
  await page.getByRole('button', { name: '保存权限', exact: true }).click();
  await expect(page.getByText('权限已被其他管理员修改。请重新加载后保存。', { exact: true })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: '病历接口 1 POST /clinical/action1', exact: true })).toBeChecked();
  await expect(page.getByRole('button', { name: '保存权限', exact: true })).toBeDisabled();
  expect(state.writes).toHaveLength(1);
  await page.getByRole('button', { name: '重新加载', exact: true }).click();
  await expect(page.getByRole('button', { name: '保存权限', exact: true })).toBeEnabled();
});
test('audit is fetched on demand and losing admin identity clears the editor', async ({ page }) => {
  const state = await open(page); expect(state.calls.some(call => call.path === '/api/access/audit')).toBe(false);
  await page.getByRole('tab', { name: '权限审计', exact: true }).click(); await expect(page.getByRole('cell', { name: 'role:doctor', exact: true })).toBeVisible();
  await doctorRole(page);
  await page.evaluate(() => window.__permissionProbe.store.commit('user/permissions', ['doctor']));
  await expect(page.getByText('当前账号没有权限管理权限', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '角色权限：医生', exact: true })).toHaveCount(0);
  expect(state.writes).toEqual([]); expect(state.errors).toEqual([]);
});

test('a non administrator never requests the protected catalog or user directory', async ({ page }) => {
  const state = await open(page, { initialRoles: ['patient'] });
  await expect(page.getByRole('tab', { name: '用户权限', exact: true })).toHaveCount(0);
  expect(state.calls).toEqual([]); expect(state.errors).toEqual([]);
});

test('super admin account operations remain available while immutable policies and self role changes stay protected', async ({ page }) => {
  const state = await open(page), self = page.getByRole('row').filter({ hasText: 'synthetic-super' }), other = page.getByRole('row').filter({ hasText: 'synthetic-other-super' });
  await expect(self.getByRole('button', { name: '修改角色', exact: true })).toBeDisabled();
  await expect(self.getByRole('button', { name: '删除', exact: true })).toBeDisabled();
  await expect(other.getByRole('button', { name: '用户权限', exact: true })).toBeDisabled();
  await expect(other.getByRole('button', { name: '重置密码', exact: true })).toBeEnabled();
  await other.getByRole('button', { name: '重置密码', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '重置密码', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await page.getByRole('row').filter({ hasText: 'synthetic-doctor' }).getByRole('button', { name: '修改角色', exact: true }).click();
  await page.getByRole('combobox', { name: '新角色', exact: true }).press('ArrowDown');
  await page.getByRole('option', { name: '超级管理员', exact: true }).click();
  await page.getByRole('button', { name: '保存角色', exact: true }).click();
  await expect.poll(() => state.accountWrites).toEqual([{ user_id: 2, user_role: 'super_admin' }]);
});
test('ordinary administrators cannot manage super admin accounts or assign the super admin identity', async ({ page }) => {
  await open(page, { initialRoles: ['admin'] });
  const other = page.getByRole('row').filter({ hasText: 'synthetic-other-super' });
  for (const name of ['修改角色', '重置密码', '删除']) await expect(other.getByRole('button', { name, exact: true })).toBeDisabled();
  await page.getByRole('row').filter({ hasText: 'synthetic-doctor' }).getByRole('button', { name: '修改角色', exact: true }).click();
  await page.getByRole('combobox', { name: '新角色', exact: true }).press('ArrowDown');
  await expect(page.getByRole('option', { name: '超级管理员', exact: true })).toHaveCount(0);
});

test('API grant revocation disables account and policy writes while the administrator identity stays unchanged', async ({ page }) => {
  const state = await open(page); await doctorRole(page);
  await page.evaluate(() => window.__permissionProbe.store.commit('user/authorization', { version: 'revoked', permission_codes: [], denied_route_names: [], data_scope: 'existing' }));
  await expect(page.getByRole('button', { name: '保存权限', exact: true })).toBeDisabled();
  await expect(page.getByRole('radio', { name: '自定义权限', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await page.getByRole('tab', { name: '用户权限', exact: true }).click();
  const row = page.getByRole('row').filter({ hasText: 'synthetic-doctor' });
  await expect(row).toHaveCount(0);
  expect(state.writes).toEqual([]); expect(state.accountWrites).toEqual([]);
});

const largeAudit = {
  before: { allowed_permissions: Array.from({ length: 519 }, (_, i) => `clinical:${i}`), data_scope: 'existing', disabled: false },
  after: { allowed_permissions: Array.from({ length: 519 }, (_, i) => `clinical:${i + 100}`), data_scope: 'assigned', disabled: true },
  version: 9,
};
for (const height of [720, 1000]) test(`large permission audits keep compact rows and complete scrollable labeled details at ${height}px`, async ({ page }) => {
  await page.setViewportSize({ width: 1600, height });
  const raw = JSON.stringify(largeAudit), state = await open(page, { auditDetail: raw, auditCount: 20 });
  await page.getByRole('tab', { name: '权限审计', exact: true }).click();
  const table = page.locator('.audit-table');
  await expect(table.getByRole('button', { name: '查看详情', exact: true })).toHaveCount(20);
  const dimensions = await table.evaluate(node => ({ height: node.getBoundingClientRect().height, rows: [...node.querySelectorAll('.el-table__body tr')].map(row => row.getBoundingClientRect().height), page: document.documentElement.scrollHeight, viewport: innerHeight }));
  expect(dimensions.height).toBeLessThanOrEqual(height * 0.6 + 10);
  expect(Math.max(...dimensions.rows)).toBeLessThan(110);
  expect(dimensions.page).toBeLessThan(dimensions.viewport * 1.4);
  await expect(page.locator('.el-tab-pane[aria-labelledby="tab-audit"] .el-pagination')).toBeInViewport();
  await table.getByRole('button', { name: '查看详情', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: '权限变更详情', exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: '新增配置项（100 项）', exact: true })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: '撤销配置项（100 项）', exact: true })).toBeAttached();
  await expect(dialog.getByText('病历接口 519', { exact: true })).toBeVisible();
  await expect(dialog.getByText('POST /clinical/action519', { exact: true })).toBeVisible();
  await expect(dialog.getByText('GET /clinical/action0', { exact: true })).toBeAttached();
  const content = dialog.locator('[aria-label="权限配置变化"]');
  const scroll = await content.evaluate(node => ({ visible: node.clientHeight, full: node.scrollHeight }));
  expect(scroll.visible).toBeLessThanOrEqual(height * 0.5 + 10);
  expect(scroll.full).toBeGreaterThan(scroll.visible * 5);
  await dialog.getByRole('tab', { name: '完整审计原值', exact: true }).click();
  await expect(dialog.locator('.audit-raw')).toBeVisible();
  expect(await dialog.locator('.audit-raw').textContent()).toBe(raw);
  expect(JSON.parse(await dialog.locator('.audit-raw').textContent())).toEqual(largeAudit);
  await expect(dialog.getByRole('button', { name: '关闭详情', exact: true })).toBeInViewport();
  await dialog.getByRole('button', { name: '关闭详情', exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(state.errors).toEqual([]);
});

test('audit comparison distinguishes inheriting permissions from explicitly denying all business access', async ({ page }) => {
  const detail = { before: { allowed_permissions: null, data_scope: 'existing', disabled: false }, after: { allowed_permissions: [], data_scope: 'assigned', disabled: true } };
  const state = await open(page, { auditDetail: detail });
  await page.getByRole('tab', { name: '权限审计', exact: true }).click();
  await expect(page.locator('.audit-summary')).toHaveText('继承 → 禁止全部业务；既有业务范围 → 本人接诊患者；启用 → 停用');
  await page.getByRole('button', { name: '查看详情', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '权限变更详情', exact: true });
  await expect(dialog.getByRole('heading', { name: '变更前：继承', exact: true })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: '变更后：禁止全部业务', exact: true })).toBeVisible();
  await expect(dialog.getByText('撤销配置项', { exact: false })).toHaveCount(0);
  await dialog.getByRole('tab', { name: '完整审计原值', exact: true }).click();
  expect(JSON.parse(await dialog.locator('.audit-raw').textContent())).toEqual(detail);
  await page.evaluate(() => window.__permissionProbe.store.commit('user/permissions', ['doctor']));
  await expect(dialog).toBeHidden();
  expect(state.errors).toEqual([]);
});


test('revoking audit access closes the detail and clears protected records without changing the administrator identity', async ({ page }) => {
  const state = await open(page, { auditDetail: largeAudit });
  await page.getByRole('tab', { name: '权限审计', exact: true }).click();
  await page.getByRole('button', { name: '查看详情', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '权限变更详情', exact: true });
  await expect(dialog).toBeVisible();
  const requests = state.calls.filter(call => call.path === '/api/access/audit').length;
  await page.evaluate(() => window.__permissionProbe.store.commit('user/authorization', { version: 'audit-revoked', permission_codes: ['GET /api/access/catalog'], denied_route_names: [], data_scope: 'existing' }));
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('tab', { name: '权限审计', exact: true })).toHaveCount(0);
  await expect(page.locator('.audit-table')).toHaveCount(0);
  await expect(page.getByRole('tab', { name: '用户权限', exact: true })).toHaveAttribute('aria-selected', 'true');
  expect(state.calls.filter(call => call.path === '/api/access/audit')).toHaveLength(requests);
  expect(state.errors).toEqual([]);
});


test('workstation grants require the source API and follow its removal across tabs', async ({ page }) => {
  const state = await open(page);
  await doctorRole(page);
  await custom(page);
  const category = name => page.getByRole('radio', { name, exact: true }).locator('..').click();
  await category('工作站');
  const outpatient = page.getByRole('checkbox', { name: '门诊医师工作站' });
  const inpatient = page.getByRole('checkbox', { name: '住院医师工作站' });
  await expect(inpatient).toBeDisabled();
  await outpatient.locator('..').click();
  await page.getByRole('button', { name: '去配置病历接口 1' }).click();
  await page.getByRole('checkbox', { name: /病历接口 1 POST/ }).locator('..').click();
  await category('工作站');
  await expect(outpatient).toBeChecked();
  await inpatient.locator('..').click();
  await category('业务权限');
  await page.getByRole('checkbox', { name: /病历接口 0 GET/ }).locator('..').click();
  await category('工作站');
  await expect(outpatient).toBeDisabled();
  await expect(outpatient).not.toBeChecked();
  await page.getByRole('button', { name: '保存权限' }).click();
  await expect.poll(() => state.writes[0]?.allowed_permissions).toEqual(['clinical:1', 'APP inpatient']);
  expect(state.errors).toEqual([]);
});

test('a user can receive only the workstation grants available through their role', async ({ page }) => {
  const state = await open(page);
  await page.getByRole('row').filter({ hasText: 'synthetic-doctor' }).getByRole('button', { name: '用户权限' }).click();
  await custom(page);
  await page.getByRole('radio', { name: '工作站', exact: true }).locator('..').click();
  await expect(page.getByRole('checkbox', { name: '住院医师工作站' })).toBeDisabled();
  await page.getByRole('button', { name: '选中本页' }).click();
  await page.getByRole('button', { name: '保存权限' }).click();
  await expect.poll(() => state.writes[0]?.allowed_permissions).toEqual(['clinical:0', 'APP outpatient']);
  expect(state.errors).toEqual([]);
});

test('previewing inherited station access restores the custom draft on return', async ({ page }) => {
  const state = await open(page);
  await doctorRole(page);
  await custom(page);
  await page.getByRole('radio', { name: '工作站', exact: true }).locator('..').click();
  const outpatient = page.getByRole('checkbox', { name: '门诊医师工作站' });
  await outpatient.locator('..').click();
  await expect(outpatient).toBeChecked();
  await page.getByRole('radio', { name: '继承默认权限' }).locator('..').click();
  await expect(outpatient).toBeDisabled();
  await expect(outpatient).not.toBeChecked();
  await custom(page);
  await expect(outpatient).toBeChecked();
  expect(state.writes).toEqual([]);
});

test('account activity is summarized by role and opens the original event without an empty policy comparison', async ({ page }) => {
  const raw = JSON.stringify({ kind: 'account', action: '调整岗位', role_before: 'doctor', role_after: 'nurse' });
  const state = await open(page, { auditDetail: raw });
  await page.getByRole('tab', { name: '权限审计' }).click();
  await expect(page.locator('.audit-summary')).toHaveText('医生 → 护士');
  await page.getByRole('button', { name: '查看详情' }).click();
  const detail = page.getByRole('dialog', { name: '权限变更详情' });
  await expect(detail.getByRole('tab', { name: '配置变化' })).toHaveCount(0);
  await expect(detail.locator('.audit-raw')).toHaveText(raw);
  expect(state.errors).toEqual([]);
});
