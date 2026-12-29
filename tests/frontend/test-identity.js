// Launched by check_pages.py --identity against a disposable database.
const assert = require("node:assert/strict");
const path = require("node:path");
const { createRequire } = require("node:module");
const frontend = createRequire(
  path.resolve(__dirname, "../../vue3-new-ui/package.json"),
);
const { chromium, expect: baseExpect } = frontend("@playwright/test");
const expect = baseExpect.configure({ timeout: 15000 });
const origin = new URL(process.env.E2E_BASE_URL);
assert.equal(origin.hostname, "127.0.0.1");
const errors = [];
const button = (page, name) => page.getByRole("button", { name, exact: true });

async function open(context, address) {
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(new URL(address, origin).href, {
    waitUntil: "domcontentloaded",
  });
  return page;
}

async function login(page, username, password) {
  await page.locator('input[autocomplete="username"]').fill(username);
  await page.locator('input[type="password"]').fill(password);
  await button(page, "登录").click();
  await expect(page.locator(".hoim-wrapper")).toBeVisible();
  const marker = await page.evaluate(() => localStorage.getItem("hoim-token"));
  assert.match(marker, /^web_[a-f0-9]{32}$/);
  const session = (await page.context().cookies()).find(
    (cookie) => cookie.name === "hoim_session",
  );
  assert.ok(
    session?.httpOnly &&
      session.sameSite === "Strict" &&
      session.path === "/api/",
  );
}

async function call(page, pathname, body) {
  return page.evaluate(
    async ([pathname, body]) => {
      const response = await fetch("/api/" + pathname, {
        headers: {
          accesstoken: localStorage.getItem("hoim-token"),
          "Content-Type": "application/json",
        },
        method: body ? "PUT" : "GET",
        body: JSON.stringify(body),
      });
      return { status: response.status, data: (await response.json()).data };
    },
    [pathname, body],
  );
}

async function userPolicy(admin, username, keep) {
  const users = await call(admin, "user/getList?keyword=" + username);
  const target = users.data.find((row) => row.username === username);
  const address = "access/policies/user/" + target.user_id;
  const { data } = await call(admin, address);
  const changed = await call(admin, address, {
    expected_version: data.version,
    allowed_permissions: data.effective_permissions.filter(keep),
  });
  assert.equal(changed.status, 200);
}

async function createDoctor(admin, username, password) {
  await button(admin, "新增职工账号").click();
  const dialog = admin.getByRole("dialog", { name: "新增职工账号" });
  await dialog.getByLabel("用户名").fill(username);
  await dialog.locator(".el-select__wrapper").click();
  await admin.getByRole("option", { name: "医生", exact: true }).click();
  await dialog.getByLabel("初始密码").fill(password);
  await button(dialog, "新增职工账号").click();
  await expect(dialog).toBeHidden();
  await admin.getByLabel("搜索权限用户").fill(username);
  await button(admin, "搜索").click();
  const row = admin.getByRole("row").filter({ hasText: username }).first();
  await expect(row).toBeVisible();
  return row;
}

async function run(browser) {
  const leadership = await browser.newContext({
    viewport: { width: 1360, height: 930 },
  });
  const admin = await open(leadership, "/iam/");
  await login(admin, "super01", "123456");
  await expect(admin).toHaveURL(/\/iam\/#\/users$/);
  await expect(
    admin.getByText("doctor1", { exact: true }).first(),
  ).toBeVisible();
  await admin.mouse.move(0, 0);
  if (process.env.IAM_SCREENSHOT)
    await admin.screenshot({
      path: process.env.IAM_SCREENSHOT,
      animations: "disabled",
    });
  const portal = await open(leadership, "/");
  await button(portal, "账户菜单").click();
  await expect(portal.getByText("用户与权限", { exact: true })).toBeVisible();
  for (const id of ["nursing", "imaging", "laboratory", "pharmacy"]) {
    const site = await open(leadership, "/apps/" + id + "/");
    await expect(site.locator(".site-header")).toBeVisible();
    await site.close();
  }
  console.log("PASS IAM login, portal menu, four staff sites");
  const username = "ward.demo";
  const password = "LocalDemo-6825";
  const row = await createDoctor(admin, username, password);
  await button(row, "用户权限").click();
  await expect(
    admin.getByRole("dialog", { name: "用户权限：" + username }),
  ).toBeVisible();
  const deepLink = admin.url();
  await admin.reload();
  await expect(
    admin.getByRole("dialog", { name: "用户权限：" + username }),
  ).toBeVisible();
  await admin.keyboard.press("Escape");
  await expect(admin.getByRole("dialog")).toHaveCount(0);
  await admin.getByRole("link", { name: "用户管理", exact: true }).click();
  await admin.getByLabel("搜索权限用户").fill(username);
  await button(admin, "搜索").click();
  console.log("PASS staff creation, search and policy deep link");
  const clinical = await browser.newContext();
  const out = await open(clinical, "/apps/outpatient/");
  await login(out, username, password);
  const ward = await open(clinical, "/apps/inpatient/");
  await expect(ward.locator(".site-header")).toBeVisible();
  const forbidden = await open(clinical, "/iam/");
  await expect(forbidden).toHaveURL(/#\/401$/);
  assert.equal((await call(ward, "user/getList")).status, 403);
  assert.equal(
    (await call(ward, "station/board?station=inpatient")).status,
    200,
  );
  console.log("PASS direct doctor login, second station SSO and denied IAM");
  await userPolicy(admin, username, (code) => code !== "APP inpatient");
  await expect(ward).toHaveURL(/#\/401$/);
  assert.equal(
    (await call(ward, "station/board?station=inpatient")).status,
    403,
  );
  assert.equal(
    (await call(out, "station/board?station=outpatient")).status,
    200,
  );
  await expect(out.locator(".site-header")).toBeVisible();
  console.log("PASS withdrawing one workstation leaves the other available");
  await button(row, "更多").click();
  await admin
    .getByRole("menuitem", { name: "强制退出", exact: true, disabled: false })
    .click();
  await button(admin.getByRole("dialog"), "强制退出").click();
  await expect(out).toHaveURL(/#\/login/);
  await expect(ward).toHaveURL(/#\/login/);
  await expect(forbidden).toHaveURL(/#\/login/);
  console.log("PASS administrator revocation in both open stations");
  await button(row, "停用").click();
  await button(admin.getByRole("dialog"), "停用账号").click();
  await expect(button(row, "启用")).toBeVisible();
  await button(row, "启用").click();
  await button(admin.getByRole("dialog"), "启用账号").click();
  await expect(button(row, "停用")).toBeVisible();
  await login(out, username, password);
  await button(out, username + "，账号菜单").click();
  await out.getByRole("menuitem", { name: "退出登录", exact: true }).click();
  await expect(out).toHaveURL(/#\/login/);
  assert.equal(
    (await clinical.cookies()).some((item) => item.name === "hoim_session"),
    false,
  );
  await clinical.close();
  console.log("PASS disable, enable, sign in and end browser session");
  const delegated = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  await userPolicy(admin, "admin", (code) => code === "GET /api/user/getList");
  const readOnly = await open(delegated, "/iam/");
  await login(readOnly, "admin", "admin123");
  await expect(readOnly.getByLabel("搜索权限用户")).toBeVisible();
  await expect(button(readOnly, "新增职工账号")).toHaveCount(0);
  await expect(readOnly.getByRole("link", { name: "权限分配" })).toHaveCount(0);
  assert.ok(
    await readOnly.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await readOnly.goto(deepLink);
  await expect(readOnly).toHaveURL(/#\/401$/);
  await delegated.close();
  console.log("PASS delegated read-only account and mobile layout");
  await button(admin, "super01，账号菜单").click();
  await admin.getByRole("menuitem", { name: "退出登录", exact: true }).click();
  await expect(portal).toHaveURL(/#\/login/);
  await expect(admin).toHaveURL(/#\/login/);
  await leadership.close();
  assert.deepEqual(errors, []);
  console.log("PASS IAM sign-out returns portal to login");
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    await run(browser);
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
