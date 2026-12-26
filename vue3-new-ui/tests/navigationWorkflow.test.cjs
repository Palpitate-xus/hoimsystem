const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parse } = require('@babel/parser');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'src/navigation/index.js'), 'utf8');
const navigation = import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

// Read the actual router as data. Lazy page imports and the router/store never run.
function routeValue(node) {
  if (node.type === 'ArrayExpression') return node.elements.map(routeValue);
  if (node.type === 'ObjectExpression') return Object.fromEntries(node.properties
    .filter(item => item.type === 'ObjectProperty' && (item.key.name || item.key.value) !== 'component')
    .map(item => [item.key.name || item.key.value, routeValue(item.value)]));
  if (['StringLiteral', 'BooleanLiteral', 'NumericLiteral'].includes(node.type)) return node.value;
  if (node.type === 'NullLiteral') return null;
  throw new Error(`Unsupported route metadata: ${node.type}`);
}
const ast = parse(fs.readFileSync(path.join(root, 'src/router/index.js'), 'utf8'), { sourceType: 'module' });
const routeDeclaration = ast.program.body.flatMap(statement => {
  const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
  return declaration?.type === 'VariableDeclaration' ? declaration.declarations : [];
}).find(item => item.id.name === 'asyncRoutes');
const routes = routeValue(routeDeclaration.init);

const identities = {
  super_admin: ['super_admin', 'admin'], admin: ['admin'], director: ['director', 'doctor'],
  doctor: ['doctor'], nurse: ['nurse'], pharmacist: ['pharmacist'],
  lab_technician: ['lab_technician'], cashier: ['cashier'], registrar: ['registrar'],
  guide: ['guide'], patient: ['patient'],
};
const clone = value => JSON.parse(JSON.stringify(value));
const sortedNames = rows => rows.map(row => row.name).sort();
function leaves(rows) { return rows.flatMap(row => row.children ? leaves(row.children) : [row]); }
function freeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

// Independent authorization oracle: preserve all original ancestor constraints,
// then apply only the two deliberately merged entry pairs.
function permittedLeaves(rows, roles, deniedNames = [], parent = '/') {
  const denied = new Set(deniedNames), result = [];
  for (const row of rows) {
    if (row.hidden || denied.has(row.name)) continue;
    if (row.meta?.permissions && !row.meta.permissions.some(role => roles.includes(role))) continue;
    const fullPath = row.path.startsWith('/') ? row.path : path.posix.resolve(parent, row.path);
    if (row.children) result.push(...permittedLeaves(row.children, roles, deniedNames, fullPath));
    else if (row.meta?.title && !row.redirect) result.push({ ...row, path: fullPath });
  }
  return result;
}
function expectedVisible(rows, roles, deniedNames = [], primary) {
  const entries = permittedLeaves(rows, roles, deniedNames);
  const names = new Set(entries.map(row => row.name));
  return entries.filter(row => !(row.name === 'RegistrarService' && names.has('WindowRegistration'))
    && !(primary === 'patient' && row.name === 'ChargeList' && names.has('PatientCharge')));
}

for (const [identity, roles] of Object.entries(identities)) {
  test(`${identity}: workflow preserves exactly the authorized real leaves and original route metadata`, async () => {
    const { buildNavigation } = await navigation;
    const input = freeze(clone(routes));
    const before = JSON.stringify(input);
    const menu = buildNavigation(input, roles);
    const actual = leaves(menu), expected = expectedVisible(input, roles, [], identity);
    assert.deepEqual(sortedNames(actual), sortedNames(expected));
    assert.equal(actual.length, new Set(actual.map(row => row.name)).size, 'no duplicate destinations');
    assert.equal(menu[0].name, 'Index', 'home must precede every business group');
    for (const entry of actual) {
      const original = expected.find(row => row.name === entry.name);
      assert.equal(entry.path, original.path, entry.name);
      assert.deepEqual(entry.meta.permissions, original.meta.permissions, entry.name);
      assert.equal(entry.meta.icon, original.meta.icon, entry.name);
      assert.equal(entry.meta.affix, original.meta.affix, entry.name);
      assert.equal(entry.meta.noKeepAlive, original.meta.noKeepAlive, entry.name);
      assert.ok(entry.path.startsWith('/'));
      assert.ok(!['Account', 'HtmlEditor', 'Error401', 'Error404'].includes(entry.name));
    }
    assert.equal(JSON.stringify(input), before, 'sorting and grouping cannot mutate registered routes');
    for (const node of menu.filter(row => row.children)) assert.ok(node.children.length > 1, 'single-entry groups collapse');
  });
}

test('workstation order follows clinical, operational and registration workflows rather than source order', async () => {
  const { buildNavigation, primaryRole } = await navigation;
  for (const [roles, entry] of [
    [['doctor'], 'DoctorMedicalRecord'], [['director', 'doctor'], 'DoctorMedicalRecord'],
    [['super_admin', 'admin'], 'Reports'], [['admin'], 'WindowRegistration'],
    [['nurse'], 'NursingStation'], [['pharmacist'], 'Dispense'],
    [['lab_technician'], 'LabResult'], [['cashier'], 'ChargeList'],
    [['registrar'], 'WindowRegistration'], [['guide'], 'TriageDesk'],
    [['patient'], 'Appointment'],
  ]) {
    const menu = buildNavigation(routes, roles);
    assert.ok(leaves([menu[1]]).some(row => row.name === entry), `${primaryRole(roles)}: first business entry contains ${entry}`);
    assert.ok(menu.findIndex(row => leaves([row]).some(leaf => leaf.name === 'AIWorkbench')) !== 1, 'AI does not displace the primary workflow');
  }
  assert.equal(primaryRole(['admin', 'super_admin']), 'super_admin');
  assert.equal(primaryRole(['doctor', 'director']), 'director');
  assert.equal(primaryRole(['patient', 'doctor']), 'doctor');
  assert.equal(primaryRole(['unknown']), '');
  assert.equal(primaryRole(), '');
});

test('denied real parents and exact children remain denied after moving destinations into new groups', async () => {
  const { buildNavigation } = await navigation;
  const roles = identities.super_admin;
  for (const denied of [['Doctor'], ['Charge'], ['System'], ['AIPlatform'], ['Index'], ['DoctorMedicalRecord', 'Reports', 'WindowRegistration'], ['Queue', 'Inpatient']]) {
    const actual = leaves(buildNavigation(routes, roles, denied));
    assert.deepEqual(sortedNames(actual), sortedNames(expectedVisible(routes, roles, denied, 'super_admin')), denied.join(','));
    assert.ok(actual.every(row => !denied.includes(row.name)));
  }
  const narrowed = routes.filter(row => row.name !== 'Doctor');
  assert.ok(!leaves(buildNavigation(narrowed, roles)).some(row => row.name === 'DoctorMedicalRecord'), 'projection cannot recreate omitted routes from its workflow catalog');
});

test('every real named-route revocation preserves ancestor restrictions for all eleven identities', async () => {
  const { buildNavigation } = await navigation;
  const namedRoutes = rows => rows.flatMap(row => [row.name, ...namedRoutes(row.children || [])]).filter(Boolean);
  for (const [identity, roles] of Object.entries(identities)) {
    for (const name of namedRoutes(routes)) {
      assert.deepEqual(sortedNames(leaves(buildNavigation(routes, roles, [name]))),
        sortedNames(expectedVisible(routes, roles, [name], identity)), `${identity} denied ${name}`);
    }
  }
});

test('ancestor role restrictions, hidden branches, empty permission sets and emptied groups fail closed', async () => {
  const { buildNavigation } = await navigation;
  const rows = [
    { path: '/staff', name: 'StaffOnly', meta: { title: '员工', permissions: ['admin'] }, children: [{ path: 'patient', name: 'LooksPatient', meta: { title: '患者子页', permissions: ['patient'] } }] },
    { path: '/hidden', name: 'HiddenParent', hidden: true, children: [{ path: 'child', name: 'HiddenChild', meta: { title: '隐藏子页' } }] },
    { path: '/empty-permissions', name: 'NoRoles', meta: { title: '空权限', permissions: [] } },
    { path: '/empty', name: 'EmptyParent', meta: { title: '空分组' }, children: [] },
  ];
  assert.deepEqual(buildNavigation(rows, ['patient']), []);
  assert.deepEqual(buildNavigation(rows, ['admin']), []);
});

test('entry deduplication retains each backup when its canonical destination is unavailable', async () => {
  const { buildNavigation, findNavigationTrail, activeNavigationPath } = await navigation;
  const regular = buildNavigation(routes, identities.admin);
  assert.equal(leaves(regular).filter(row => ['WindowRegistration', 'RegistrarService'].includes(row.name)).length, 1);
  assert.ok(leaves(regular).some(row => row.name === 'WindowRegistration'));
  const backup = buildNavigation(routes, identities.admin, ['WindowRegistration']);
  assert.ok(leaves(backup).some(row => row.name === 'RegistrarService'));
  const canonical = leaves(regular).find(row => row.name === 'WindowRegistration');
  const oldRoute = { name: 'RegistrarService', path: '/charge/registrarService', meta: {} };
  assert.equal(findNavigationTrail(regular, oldRoute).at(-1).name, canonical.name);
  assert.equal(activeNavigationPath(regular, oldRoute), canonical.path);
  const revokedAlias = buildNavigation(routes, identities.admin, ['RegistrarService']);
  assert.deepEqual(findNavigationTrail(revokedAlias, oldRoute), [], 'merged aliases cannot outlive their own permission');

  const patient = buildNavigation(routes, identities.patient);
  assert.ok(leaves(patient).some(row => row.name === 'PatientCharge'));
  assert.ok(!leaves(patient).some(row => row.name === 'ChargeList'));
  assert.ok(leaves(buildNavigation(routes, identities.patient, ['PatientCharge'])).some(row => row.name === 'ChargeList'));
  const mixed = leaves(buildNavigation(routes, ['patient', 'cashier']));
  assert.ok(mixed.some(row => row.name === 'PatientCharge'));
  assert.ok(mixed.some(row => row.name === 'ChargeList'), 'staff workflows retain the separate cashier and personal payment views');
  assert.ok(leaves(regular).some(row => row.name === 'ChargeRecords'), 'historical charge query remains a distinct destination');
});

test('unknown server-defined leaves retain their original grouping, paths, titles and permissions', async () => {
  const { buildNavigation, filterNavigation } = await navigation;
  const rows = [{ path: '/server', name: 'RemoteGroup', meta: { title: '远程业务', icon: 'Folder', permissions: ['doctor'] }, children: [
    { path: 'new-screen', name: 'RemoteScreen', meta: { title: '后端新业务', icon: 'Document', permissions: ['doctor'] } },
    { path: 'constructor', name: 'constructor', meta: { title: '后端特殊名称', icon: 'Memo' } },
    { path: 'private', name: 'AdminScreen', meta: { title: '后台专用', permissions: ['admin'] } },
  ] }];
  const menu = buildNavigation(freeze(rows), ['doctor']);
  assert.equal(menu.length, 1);
  assert.equal(menu[0].meta.title, '远程业务');
  assert.deepEqual(sortedNames(leaves(menu)), ['RemoteScreen', 'constructor']);
  assert.equal(leaves(menu).find(row => row.name === 'RemoteScreen').path, '/server/new-screen');
  assert.equal(leaves(menu).find(row => row.name === 'constructor').meta.title, '后端特殊名称');
  assert.deepEqual(sortedNames(leaves(filterNavigation(menu, '特殊名称'))), ['constructor']);
  const single = buildNavigation(rows, ['doctor'], ['constructor']);
  assert.equal(single[0].name, 'RemoteScreen');
  assert.equal(single[0].children, undefined);
});

test('relative, absolute, nested and external paths resolve without inheriting virtual menu group paths', async () => {
  const { resolveNavigationPath, buildNavigation } = await navigation;
  for (const [parent, child, expected] of [
    ['/parent', 'child', '/parent/child'], ['/parent', '/absolute', '/absolute'],
    ['/parent/deep', '../sibling', '/parent/sibling'], ['/', './index', '/index'],
    ['/parent', '', '/parent'], ['/parent//deep', './child', '/parent/deep/child'],
    ['/parent', 'https://example.test/path?q=1', 'https://example.test/path?q=1'],
    ['/parent', 'mailto:help@example.test', 'mailto:help@example.test'],
    ['/parent', 'tel:12345', 'tel:12345'],
  ]) assert.equal(resolveNavigationPath(parent, child), expected, `${parent} + ${child}`);
  const rows = [{ path: '/origin', name: 'Origin', meta: { title: '来源' }, children: [
    { path: 'nested', name: 'Nested', meta: { title: '二级' }, children: [{ path: '../screen', name: 'CustomScreen', meta: { title: '自定义' } }] },
    { path: 'https://example.test/manual', name: 'ExternalManual', meta: { title: '使用手册', target: '_blank' } },
  ] }];
  const result = leaves(buildNavigation(rows, ['doctor']));
  assert.equal(result.find(row => row.name === 'CustomScreen').path, '/origin/screen');
  assert.equal(result.find(row => row.name === 'ExternalManual').path, 'https://example.test/manual');
  assert.equal(result.find(row => row.name === 'ExternalManual').meta.target, '_blank');
});

test('search uses only the current authorized tree and supports displayed and original Chinese titles', async () => {
  const { buildNavigation, filterNavigation } = await navigation;
  const menu = freeze(buildNavigation(routes, identities.doctor));
  const original = JSON.stringify(menu);
  for (const query of ['门诊病历', '病历管理']) {
    assert.ok(leaves(filterNavigation(menu, query)).some(row => row.name === 'DoctorMedicalRecord'), query);
  }
  assert.deepEqual(sortedNames(leaves(filterNavigation(menu, 'ICD'))), ['HomeIcdWorkbench', 'Icd10']);
  assert.deepEqual(sortedNames(leaves(filterNavigation(menu, 'icd'))), ['HomeIcdWorkbench', 'Icd10']);
  assert.deepEqual(filterNavigation(menu, '权限分配'), [], 'search cannot reveal admin-only pages');
  assert.deepEqual(filterNavigation(buildNavigation(routes, identities.doctor, ['DoctorMedicalRecord']), '门诊病历'), []);
  for (const query of ['检查申请', '检验申请', '开化验']) {
    assert.deepEqual(sortedNames(leaves(filterNavigation(menu, query))), ['LabOrder']);
    assert.deepEqual(filterNavigation(buildNavigation(routes, identities.doctor, ['LabOrder']), query), []);
  }
  assert.deepEqual(filterNavigation(menu, '模型配置'), []);
  assert.deepEqual(filterNavigation(menu, '   '), menu);
  assert.equal(JSON.stringify(menu), original);
  const allowed = new Set(leaves(menu).map(row => row.name));
  for (const query of ['门诊', '病历', 'ICD', 'AI', '配置', '药品']) {
    for (const row of leaves(filterNavigation(menu, query))) assert.ok(allowed.has(row.name));
  }
});

test('active destination and breadcrumb trail follow canonical, alias and explicit activeMenu destinations', async () => {
  const { buildNavigation, findNavigationTrail, activeNavigationPath } = await navigation;
  const rows = [{ path: '/clinic', name: 'Clinical', meta: { title: '原临床组' }, children: [
    { path: 'record', alias: '/old-record', name: 'DoctorMedicalRecord', meta: { title: '病历管理', icon: 'Document' } },
    { path: 'prescription', name: 'DoctorPrescription', meta: { title: '处方管理', icon: 'EditPen' } },
    { path: 'hidden', name: 'HiddenDetail', hidden: true, meta: { title: '隐藏详情' } },
  ] }];
  const menu = buildNavigation(rows, ['doctor']);
  for (const route of [
    { path: '/clinic/record', name: 'DoctorMedicalRecord', meta: {} },
    { path: '/old-record', name: 'DoctorMedicalRecord', meta: {} },
    { path: '/detail/123', name: 'HiddenDetail', meta: { activeMenu: '/clinic/record' } },
  ]) {
    const trail = findNavigationTrail(menu, route);
    assert.equal(trail[0].meta.title, '门诊诊疗');
    assert.equal(trail.at(-1).meta.title, '门诊病历');
    assert.equal(activeNavigationPath(menu, route), '/clinic/record');
    assert.ok(!trail.some(item => item.meta.title === '原临床组'));
  }
  const revoked = buildNavigation(rows, ['doctor'], ['DoctorMedicalRecord']);
  const unavailable = { path: '/detail/123', name: 'HiddenDetail', meta: { activeMenu: '/clinic/record' } };
  assert.deepEqual(findNavigationTrail(revoked, unavailable), []);
  assert.equal(activeNavigationPath(revoked, unavailable), '');
  assert.deepEqual(findNavigationTrail(menu, { path: '/not-authorized', name: 'Other', meta: {} }), []);
  assert.equal(activeNavigationPath(menu, { path: '/not-authorized', name: 'Other', meta: {} }), '');
});
