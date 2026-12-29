const { test, expect } = require("@playwright/test");
const {
  setupEmptyPage,
  startEmptyBackend,
  startEmptyProductionServer,
} = require("./fixtures/page-layout-empty.cjs");
const { expectHealthyState, settledWorkspace } = require("./fixtures/ui-layout-measurements.cjs");

// A controlling worker can bypass these tests' page.route API fixtures in WebKit.
test.use({ serviceWorkers: "block" });

test.describe.configure({ mode: "default" });
test.setTimeout(120000);
let server, backend;
test.beforeAll(async () => {
  [server, backend] = await Promise.all([startEmptyProductionServer(), startEmptyBackend()]);
});
test.afterEach(async ({ page }) => {
  // Stop the app's event stream and reconnect timer before Playwright removes API routes.
  if (!page.isClosed()) await page.goto("about:blank");
});
test.afterAll(async () => {
  await Promise.all([server?.close(), backend?.close()]);
  expect(server?.unhandled).toEqual([]);
});

const patient = { patient_id: 502, patient_name: "测试姓名", create_time: "2026-12-26 08:30:00" };
const images = [
  {
    ...patient,
    imaging_order_id: "img-502",
    accession_no: "IMG-502",
    modality: "CT",
    body_part: "胸部",
    status: 2,
    status_text: "待报告",
  },
];
const reports = [
  {
    ...patient,
    id: "lab-502",
    check_name: "测试报告",
    check_time: patient.create_time,
    result: "合成检验结果",
    audit_status: 1,
  },
];
const rx = ["甲", "乙"].map((suffix, index) => ({
  ...patient,
  patient_id: 501 + index,
  patient_name: "测试姓名" + suffix,
  uuid: "rx-" + suffix.charCodeAt(0),
  status: index,
  phas: [{ name: "演示药物" + suffix, number: 1 }],
}));

async function selectApp(page, role, name, extra = {}) {
  const state = await setupEmptyPage(page, server, backend, role, extra);
  await page.route("**/api/station/context", (route) =>
    route.fulfill({ json: { code: 200, data: { kinds: {}, tasks: [], events: [] } } })
  );
  for (const [path, data] of [
    ["imaging/order/list", images],
    ["labResult/getList", reports],
    ["pharmacy/dispenseList", rx],
  ]) {
    await page.route("**/api/" + path + "*", (route) => {
      const query = new URL(route.request().url()).searchParams;
      const matches = data.filter((row) => {
        if (query.has("station_record_id"))
          return (row.uuid || row.id) === query.get("station_record_id");
        if (query.has("station_status") && Number(query.get("station_status")) !== row.status)
          return false;
        return JSON.stringify(row).includes(query.get("keyword") || "");
      });
      return route.fulfill({ json: { code: 200, data: matches, total: matches.length } });
    });
  }
  await page.goto(server.origin + "/#/account");
  await settledWorkspace(page, state);
  const launch = page.getByRole("button", { name: "切换工作站" });
  await launch.focus();
  await launch.press("Enter");
  const entry = page.locator(".app-option").filter({ hasText: name });
  await expect(entry).toHaveAttribute("target", "_blank");
  const url = await entry.getAttribute("href");
  await page.goto(server.origin + url);
  await expect(page.locator(".site-brand")).toHaveText(name);
  await expect(page.locator(".station-desk")).toBeVisible();
  await settledWorkspace(page, state);
  const labels = await page.locator(".station-tools a").allTextContents();
  expect(labels.length).toBeGreaterThan(0);
  expect(labels.every((label) => label.trim().length > 0)).toBe(true);
  return state;
}

test("检验工作站从授权应用切换器进入报告并核对记录", async ({ page }) => {
  const state = await selectApp(page, "lab_technician", "检验工作站");
  await page.locator(".station-item").click();
  await expect(page.locator(".station-detail")).toContainText("合成检验结果");
  await page.getByRole("button", { name: "查看报告", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "检验报告与原始指标" })).toContainText(
    "合成检验结果"
  );
  await expect(page).toHaveURL(/#\/lab\/labResult$/);
  expectHealthyState(state);
});

test("影像工作站自动调阅指定检查，检查号和患者编号不进入地址", async ({ page }) => {
  const state = await selectApp(page, "lab_technician", "影像工作站");
  await page.locator(".station-item").click();
  const reads = [];
  await page.route("**/api/ai/image-assets?*", (route) => {
    const params = new URL(route.request().url()).searchParams;
    reads.push([params.get("patient_id"), params.get("imaging_order_id")]);
    return route.fulfill({ json: { code: 200, data: { items: [], truncated: false } } });
  });
  await page.route("**/api/imaging/viewer/img-502", (route) =>
    route.fulfill({ json: { code: 200, data: { viewer_url: "https://pacs.invalid/study" } } })
  );
  await page.getByRole("button", { name: "调阅影像" }).click();
  await expect(page.getByRole("link", { name: /打开 PACS/ })).toHaveAttribute(
    "href",
    "https://pacs.invalid/study"
  );
  await expect(page.getByRole("dialog", { name: "影像调阅", exact: true })).toBeVisible();
  await expect(page).toHaveURL(/#\/lab\/imaging$/);
  await expect.poll(() => reads).toEqual([["502", "img-502"]]);
  expectHealthyState(state);
});

test("药师在手机上筛选、返回并定位处方，未发生审核或发药", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await selectApp(page, "pharmacist", "药师工作站");
  const search = page.locator(".station-queue input");
  await search.fill("药物乙");
  const row = page.locator(".station-item");
  await expect(row).toHaveCount(1);
  await row.click();
  await expect(page.locator(".station-detail")).toContainText("演示药物乙");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: /返回处方队列/ }).click();
  await expect(search).toHaveValue("药物乙");
  await row.click();
  await page.getByRole("button", { name: "定位处方" }).click();
  await expect(page).toHaveURL(/#\/pharmacy\/dispense$/);
  await expect(page.locator(".el-table__body .el-table__row")).toHaveCount(1);
  await expect(page.locator(".el-table__body")).toContainText("演示药物乙");
  expectHealthyState(state);
});

test("撤销工作站后隐藏入口并拒绝直接进入", async ({ page }) => {
  const state = await setupEmptyPage(page, server, backend, "pharmacist", {
    deniedRoutes: ["PharmacyStation"],
  });
  await page.goto(server.origin + "/#/account");
  await settledWorkspace(page, state);
  await expect(page.getByRole("button", { name: "切换工作站" })).toHaveCount(0);
  await page.goto(server.origin + "/apps/pharmacy/");
  await expect(page).toHaveURL(/#\/401$/);
  expect(state.reads.some((row) => row.path === "/api/pharmacy/dispenseList")).toBe(false);
  expectHealthyState(state);
});

test("收回护士工作站后，住院医师工作站和主系统仍能访问在院列表", async ({ page }) => {
  const state = await setupEmptyPage(page, server, backend, "admin", {
    deniedRoutes: ["NursingStationApp"],
  });
  const worklist = "/api/admission/getInpatientList";
  await page.goto(server.origin + "/#/account");
  await settledWorkspace(page, state);
  await page.getByRole("button", { name: "切换工作站" }).click();
  await expect(page.locator('.app-option[href="/apps/inpatient/"]')).toBeVisible();
  await expect(page.locator('.app-option[href="/apps/nursing/"]')).toHaveCount(0);

  for (const url of ["/apps/nursing/", "/apps/nursing/#/inpatient/nursingStation"]) {
    await page.goto(server.origin + url);
    await expect(page).toHaveURL(/#\/401$/);
    await expect(page.locator(".station-desk")).toHaveCount(0);
  }
  expect(state.reads.some(({ path }) => path === worklist || path === "/api/station/board")).toBe(
    false
  );

  await page.goto(server.origin + "/apps/inpatient/");
  await expect(page.locator(".site-brand")).toHaveText("住院医师工作站");
  await expect(page.locator(".station-desk")).toBeVisible();
  await settledWorkspace(page, state);
  expect(state.reads.some(({ path }) => path === worklist)).toBe(true);

  const previous = state.reads.length;
  await page.goto(server.origin + "/#/inpatient/nursingStation");
  await settledWorkspace(page, state);
  await expect(page.getByRole("textbox", { name: "搜索在院患者" })).toBeVisible();
  expect(state.reads.slice(previous).some(({ path }) => path === worklist)).toBe(true);
  expectHealthyState(state);
});

test("患者无临床应用入口，直达地址不读取临床列表", async ({ page }) => {
  const state = await setupEmptyPage(page, server, backend, "patient");
  await page.goto(server.origin + "/#/account");
  await settledWorkspace(page, state);
  await expect(page.getByRole("button", { name: "切换工作站" })).toHaveCount(0);
  await page.goto(server.origin + "/apps/pharmacy/");
  await expect(page).toHaveURL(/#\/(401|404)$/, { timeout: 10000 });
  expect(state.reads.some((row) => row.path === "/api/pharmacy/dispenseList")).toBe(false);
  expectHealthyState(state);
});

test("影像工作站直接打开本机阅片，不调取登记影像", async ({ page }) => {
  const state = await selectApp(page, "lab_technician", "影像工作站");
  await page.getByRole("button", { name: "本机阅片" }).click();
  await expect(
    page.getByRole("dialog", { name: "本机阅片" }).getByRole("button", { name: "选择本机文件" })
  ).toBeVisible();
  expect(
    state.reads.some(
      (row) => row.path.includes("/image-assets") || row.path.includes("/imaging/viewer")
    )
  ).toBe(false);
  expectHealthyState(state);
});

test("列表刷新失败清除患者，重新加载恢复工作列表", async ({ page }) => {
  const state = await selectApp(page, "pharmacist", "药师工作站");
  await page.locator(".station-item").first().click();
  await expect(page.locator(".station-detail")).toContainText("演示药物甲");
  await page.route(
    "**/api/pharmacy/dispenseList*",
    (route) => route.fulfill({ json: { code: 200, data: null } }),
    { times: 1 }
  );
  await page.getByRole("button", { name: "刷新工作列表" }).click();
  await expect(page.locator(".station-detail")).toHaveCount(0);
  await expect(page.locator(".station-desk")).not.toContainText("演示药物甲");
  await page.getByRole("button", { name: "重新加载", exact: true }).click();
  await expect(page.locator(".station-item")).toHaveCount(2);
  expectHealthyState(state);
});

test("检验工作站翻页后按指定报告号重新取数，不会落回首条", async ({ page }) => {
  const state = await selectApp(page, "lab_technician", "检验工作站");
  const rows = Array.from({ length: 41 }, (_, i) => ({
    ...reports[0],
    id: "lab-" + i,
    check_name: "检查项目 " + i,
    result: "检验原文 " + i,
  }));
  const path = "**/api/labResult/getList*";
  const lookups = [];
  await page.route(path, (route) => {
    const query = new URL(route.request().url()).searchParams;
    const id = query.get("station_record_id");
    if (id) lookups.push(id);
    const start = (Number(query.get("page") || 1) - 1) * 40;
    const data = id ? rows.filter((row) => row.id === id) : rows.slice(start, start + 40);
    return route.fulfill({ json: { code: 200, data, total: rows.length } });
  });
  await page.getByRole("button", { name: "刷新工作列表" }).click();
  await page.getByRole("button", { name: "下一页", exact: true }).click();
  await page.locator(".station-item").filter({ hasText: "检查项目 40" }).click();
  await page.getByRole("button", { name: "查看报告", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "检验报告与原始指标" })).toContainText(
    "检验原文 40"
  );
  expect(lookups).toEqual(["lab-40"]);
  expectHealthyState(state);
});

test("从主系统新开工作站，刷新保持入口，登出后清理另一页", async ({ page, context }) => {
  const state = await setupEmptyPage(page, server, backend, "doctor", { sharedTabs: true });
  await page.goto(server.origin + "/#/account");
  await settledWorkspace(page, state);
  await page.getByRole("button", { name: "切换工作站" }).click();
  const link = page.locator('.app-option[href="/apps/outpatient/"]');
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  const [site] = await Promise.all([
    context.waitForEvent("page", { timeout: 10000 }),
    link.click(),
  ]);
  try {
    const url = server.origin + "/apps/outpatient/";
    await expect(site.locator(".station-desk")).toBeVisible({ timeout: 15000 });
    await expect(site).toHaveURL(url);
    await expect(site).toHaveTitle("门诊医师工作站");
    expect(await site.evaluate(() => window.opener === null)).toBe(true);
    await expect(
      site.locator(".layout-container-vertical,.layout-container-horizontal")
    ).toHaveCount(0);
    await expect(page).toHaveURL(server.origin + "/#/account");
    await site.reload();
    await expect(site.locator(".station-desk")).toBeVisible();
    await expect(site).toHaveURL(url);
    await page.evaluate(() => localStorage.removeItem("hoim-token"));
    await expect(site).toHaveURL(/#\/login/);
    await expect(site.locator(".station-desk")).toHaveCount(0);
    expectHealthyState(state);
  } finally {
    await site.close();
  }
});

test("独立工作站不能借站内链接打开其他工作站业务", async ({ page }) => {
  const state = await setupEmptyPage(page, server, backend, "doctor");
  await page.goto(server.origin + "/apps/outpatient/#/inpatient/emr");
  await expect(page).toHaveURL(/#\/404$/);
  expect(state.reads.some((r) => r.path.includes("getInpatientList"))).toBe(false);
  expectHealthyState(state);
});

test("旧书签进入独立站并去掉额外参数", async ({ page }) => {
  const state = await setupEmptyPage(page, server, backend, "doctor");
  await page.goto(server.origin + "/#/apps/outpatient?from=legacy");
  await expect(page).toHaveURL(server.origin + "/apps/outpatient/", { timeout: 15000 });
  await expect(page.locator(".site-brand")).toHaveText("门诊医师工作站");
  expectHealthyState(state);
});

test("手机从岗位待办打开处方，新增、认领和完成跟进，全程不发药", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await selectApp(page, "pharmacist", "药师工作站");
  const row = rx[0];
  const ref = { station: "pharmacy", patient_id: row.patient_id, record_id: row.uuid };
  const writes = [];
  let tasks = [];
  const reply = (route, data) => route.fulfill({ json: { code: 200, data } });
  await page.route("**/api/station/board*", (route) =>
    reply(route, {
      lane: "0",
      page: 1,
      lanes: [{ id: "0", label: "待审核", count: 1 }],
      items: [{ ...ref, title: row.patient_name }],
    })
  );
  await page.route("**/api/station/context", (route) => {
    expect(route.request().postDataJSON()).toEqual(ref);
    return reply(route, { tasks, events: [], kinds: { stock: "核对备药" } });
  });
  await page.route("**/api/station/task/*", (route) => {
    const body = route.request().postDataJSON();
    writes.push(body);
    const task = {
      title: "核对备药",
      id: "a".repeat(32),
      version: writes.length,
      actions: body.action ? ["finish", "release"] : ["claim"],
    };
    tasks = body.action === "finish" ? [] : [task];
    return reply(route, { id: task.id, version: task.version });
  });
  const click = (name, container = page) =>
    container.getByRole("button", { name, exact: true }).click();
  await click("岗位待办");
  await page.locator(".work-row").click();
  await expect(page.locator(".lines")).toContainText("演示药物甲");
  await click("新增跟进");
  const dialog = page.getByRole("dialog");
  await dialog.locator("textarea").fill("演示跟进");
  await click("新增跟进", dialog);
  await click("认领");
  await click("完成跟进");
  await expect(dialog.getByRole("button", { name: "完成跟进" })).toBeDisabled();
  await dialog.locator("textarea").fill("核对结束");
  await click("完成跟进", dialog);
  await expect(page.locator(".follow article")).toHaveCount(0);
  expect(writes).toEqual([
    { ...ref, kind: "stock", priority: 0, minutes: 60, note: "演示跟进" },
    { ...ref, task_id: "a".repeat(32), version: 1, action: "claim", note: "" },
    { ...ref, task_id: "a".repeat(32), version: 2, action: "finish", note: "核对结束" },
  ]);
  expectHealthyState(state);
});

test("待办刷新后如果患者标识变化则不打开原记录", async ({ page }) => {
  const state = await selectApp(page, "pharmacist", "药师工作站");
  await page.route("**/api/station/board*", (route) =>
    route.fulfill({
      json: {
        code: 200,
        data: {
          lane: "0",
          page: 1,
          lanes: [{ id: "0", label: "待审核", count: 1 }],
          items: [{ record_id: rx[0].uuid, patient_id: 999, title: "变更前记录" }],
        },
      },
    })
  );
  await page.getByRole("button", { name: "刷新岗位待办" }).click();
  await page.locator(".work-row").click();
  await expect(page.getByText("工作单已变化，请刷新待办")).toBeVisible();
  await expect(page.locator(".station-detail")).toHaveCount(0);
  expectHealthyState(state);
});
