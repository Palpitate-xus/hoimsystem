const { test, expect } = require("@playwright/test");
const { generateKeyPairSync } = require("node:crypto");
const { beforeSourceHarness } = require("./fixtures/source-harness-setup.cjs");
const {
  startPermissionManagementHarness,
} = require("./fixtures/permission-management-harness.cjs");

let harness;
beforeSourceHarness(test, async () => {
  harness = await startPermissionManagementHarness();
});
test.afterAll(async () => {
  await harness?.close();
});

const publicKey = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  publicKeyEncoding: { type: "spki", format: "der" },
}).publicKey.toString("base64");
const permissions = [
  "GET /api/user/getList",
  "GET /api/access/catalog",
  "GET /api/access/policies/{kind}/{key}",
  "PUT /api/access/policies/{kind}/{key}",
  "POST /api/user/create",
  "POST /api/user/resetPassword",
  "POST /api/user/updateRole",
  "POST /api/user/revokeSessions",
  "POST /api/user/delete",
];
const roles = [
  { key: "admin", label: "管理员", manageable: false },
  { key: "doctor", label: "医生", manageable: true },
];
const account = {
  user_id: 2,
  username: "test.doctor",
  user_role: "doctor",
  enabled: true,
  disabled: false,
  role_disabled: false,
  is_self: false,
};

async function open(page, { codes = permissions, userId, stale = false } = {}) {
  const state = { requests: [], writes: [], errors: [] };
  const users = [
    { ...account, user_id: 1, username: "test.admin", user_role: "admin", is_self: true },
    { ...account },
  ];
  page.on("pageerror", (error) => state.errors.push(error.message));
  await page.addInitScript(
    (initial) => {
      window.__permissionInitial = initial;
    },
    {
      roles: ["admin"],
      directory: userId === undefined,
      props: { iam: true, userId },
      authorization: { version: "test", permission_codes: codes },
    }
  );
  await page
    .context()
    .route("**/*", (route) =>
      new URL(route.request().url()).origin === harness.origin ? route.continue() : route.abort()
    );
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const { pathname: path, searchParams } = new URL(request.url());
    const query = Object.fromEntries(searchParams);
    state.requests.push({ path, query });
    let data = {};
    if (request.method() === "GET") {
      if (path === "/api/user/getList") {
        data = users.filter(
          (user) =>
            (!query.keyword || user.username.includes(query.keyword)) &&
            (!query.role || user.user_role === query.role) &&
            (!query.enabled || String(user.enabled) === query.enabled)
        );
      } else if (path === "/api/publicKey") data = { publicKey };
      else if (path === "/api/access/catalog")
        data = { roles, permissions: [], actor: { user_id: 1, role: "admin" } };
      else if (path === "/api/access/policies/user/2")
        data = {
          kind: "user",
          key: "2",
          label: "test.doctor",
          role: "doctor",
          editable: true,
          version: 9,
          allowed_permissions: ["APP outpatient", "GET /api/visits"],
          available_permissions: ["APP outpatient", "GET /api/visits"],
          effective_permissions: ["APP outpatient", "GET /api/visits"],
          data_scope: "assigned",
          disabled: stale || users[1].disabled,
        };
    } else {
      const payload = request.postDataJSON();
      state.writes.push({ path, payload });
      if (path === "/api/user/create")
        users.push({
          ...account,
          user_id: 3,
          username: payload.username,
          user_role: payload.user_role,
        });
      if (path === "/api/access/policies/user/2") {
        users[1].disabled = payload.disabled;
        users[1].enabled = !payload.disabled;
      }
    }
    await route.fulfill({ json: { code: 200, data } });
  });
  await page.goto(harness.origin);
  return state;
}

const row = (page) => page.getByRole("row").filter({ hasText: "test.doctor" });
const button = (container, name) => container.getByRole("button", { name, exact: true });
const dialog = (page, name) => page.getByRole("dialog", { name, exact: true });

test("directory searches enabled state and sends a selected account to IAM permissions", async ({
  page,
}) => {
  const state = await open(page);
  await expect(row(page)).toBeVisible();
  expect(state.requests).toEqual([
    {
      path: "/api/user/getList",
      query: { page: "1", page_size: "20", include_status: "true" },
    },
  ]);
  const self = page.getByRole("row").filter({ hasText: "test.admin" });
  for (const label of ["用户权限", "修改角色", "停用", "更多"])
    await expect(button(self, label)).toBeDisabled();
  await button(row(page), "用户权限").click();
  expect(await page.evaluate(() => window.__permissionProbe.route)).toEqual({
    path: "/permissions",
    query: { user_id: "2" },
  });
  await page.getByRole("combobox", { name: "筛选状态" }).press("ArrowDown");
  await page.getByRole("option", { name: "停用" }).click();
  await expect(page.getByText("未找到匹配用户")).toBeVisible();
  expect(state.requests.at(-1).query.enabled).toBe("false");
  expect(state.errors).toEqual([]);
});

test("a user permission URL opens the selected policy without loading the directory", async ({
  page,
}) => {
  const state = await open(page, { userId: "2" });
  const drawer = dialog(page, "用户权限：test.doctor");
  await expect(drawer).toBeVisible();
  expect(state.requests.map((call) => call.path)).toEqual([
    "/api/access/catalog",
    "/api/access/policies/user/2",
  ]);
  await button(drawer, "关闭").click();
  await expect
    .poll(() => page.evaluate(() => window.__permissionProbe.route))
    .toEqual({ path: "/permissions" });
  expect(state.errors).toEqual([]);
});

test("creation validates staff details, sends an encrypted password and finds the created account", async ({
  page,
}) => {
  const state = await open(page);
  await button(page, "新增职工账号").click();
  const panel = dialog(page, "新增职工账号");
  await panel.getByRole("textbox", { name: "用户名" }).fill("user.trial");
  await panel.getByRole("combobox", { name: "新角色" }).press("ArrowDown");
  for (const role of ["管理员", "超级管理员", "患者"])
    await expect(page.getByRole("option", { name: role, exact: true })).toHaveCount(0);
  await page.getByRole("option", { name: "医生", exact: true }).click();
  const password = panel.locator('input[type="password"]');
  await password.fill("short");
  await button(panel, "新增职工账号").click();
  await expect(panel.getByText("密码至少 12 位")).toBeVisible();
  expect(state.writes).toEqual([]);
  const value = "synthetic-new-pass";
  await password.fill(value);
  await button(panel, "新增职工账号").click();
  await expect(page.getByRole("cell", { name: "user.trial" })).toBeVisible();
  expect(state.writes).toEqual([
    {
      path: "/api/user/create",
      payload: {
        username: "user.trial",
        user_role: "doctor",
        password: expect.stringMatching(/^RSA1:/),
      },
    },
  ]);
  expect(JSON.stringify(state.writes)).not.toContain(value);
  expect(state.requests.at(-1).query.keyword).toBe("user.trial");
  expect(state.errors).toEqual([]);
});

test("disabling and enabling preserve explicit policies and require confirmation", async ({
  page,
}) => {
  const state = await open(page);
  for (const [action, disabled] of [
    ["停用", true],
    ["启用", false],
  ]) {
    await button(row(page), action).click();
    const panel = dialog(page, action + "账号");
    if (disabled) {
      await button(panel, "取消").click();
      expect(state.writes).toEqual([]);
      await button(row(page), action).click();
    }
    await button(panel, action + "账号").click();
    await expect(button(row(page), disabled ? "启用" : "停用")).toBeVisible();
    expect(state.writes.at(-1)).toEqual({
      path: "/api/access/policies/user/2",
      payload: {
        disabled,
        expected_version: 9,
        data_scope: "assigned",
        allowed_permissions: ["APP outpatient", "GET /api/visits"],
      },
    });
  }
  expect(state.errors).toEqual([]);
});

test("a status change is not replayed when another administrator has already changed the account", async ({
  page,
}) => {
  const state = await open(page, { stale: true });
  await button(row(page), "停用").click();
  await button(dialog(page, "停用账号"), "停用账号").click();
  await expect(page.getByText("账号或权限已变更，请核对后重试")).toBeVisible();
  expect(state.writes).toEqual([]);
  expect(state.errors).toEqual([]);
});

test("force sign-out targets one user and permission loss closes an unfinished password reset", async ({
  page,
}) => {
  const state = await open(page);
  await button(row(page), "更多").click();
  await page.getByRole("menuitem", { name: "强制退出" }).click();
  await button(dialog(page, "强制退出"), "强制退出").click();
  await expect
    .poll(() => state.writes)
    .toEqual([{ path: "/api/user/revokeSessions", payload: { user_id: 2 } }]);
  await button(row(page), "更多").click();
  await page.getByRole("menuitem", { name: "重置密码" }).click();
  await dialog(page, "重置密码").locator('input[type="password"]').fill("test-fake-value");
  await page.evaluate(() =>
    window.__permissionProbe.store.commit("user/authorization", {
      version: "limited",
      permission_codes: ["GET /api/user/getList"],
    })
  );
  await expect(dialog(page, "重置密码")).toBeHidden();
  await expect(button(row(page), "更多")).toBeDisabled();
  await expect(button(page, "新增职工账号")).toHaveCount(0);
  expect(state.writes).toHaveLength(1);
  expect(state.errors).toEqual([]);
});
