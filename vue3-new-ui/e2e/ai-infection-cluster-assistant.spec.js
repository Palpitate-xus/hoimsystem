const { test, expect } = require("@playwright/test"),
  { startInfectionHarness } = require("./fixtures/infection-cluster-harness.cjs"),
  { load } = require("./fixtures/load-infection-cluster.cjs");
let harness;
test.beforeAll(async () => (harness = await startInfectionHarness({ mode: "assistant" })));
test.afterAll(async () => harness?.close());
async function open(page, { variant = "success", input = null, featureMutate = null } = {}) {
  const p = load("assistant"),
    packets = p.packets,
    calls = [],
    feature = packets
      .find((p) => p.path === "/api/ai/features")
      .response.data.find((f) => f.key === "infection_cluster"),
    creates = packets.filter((p) => p.path.endsWith("/tasks") && p.method === "POST"),
    target = creates[variant === "cancel" ? 1 : 0],
    refs = { infection_cluster_scenario_id: target.request.infection_cluster_scenario_id };
  let cancelled = false;
  await page.route("**/api/**", async (route) => {
    const q = route.request(),
      u = new URL(q.url());
    calls.push({
      method: q.method(),
      path: u.pathname,
      body: q.postData() ? JSON.parse(q.postData()) : null,
    });
    let frame;
    if (q.method() === "POST" && u.pathname.endsWith("/tasks")) frame = target;
    else {
      const matches = packets.filter(
        (p) => p.method === q.method() && new URL(p.path, "http://fixture").pathname === u.pathname
      );
      frame =
        variant === "cancel" &&
        u.pathname === "/api/ai/infection-cluster/tasks/" + target.response.data.run_id &&
        !cancelled
          ? matches[0]
          : matches.at(-1);
    }
    if (u.pathname.endsWith("/cancel")) cancelled = true;
    if (!frame)
      return route.fulfill({
        status: 404,
        contentType: "application/json",
        body: JSON.stringify({ code: 404, msg: "synthetic fixture not supplied", data: null }),
      });
    await route.fulfill({ status: 200, contentType: "application/json", body: frame.raw_utf8 });
  });
  await page.goto(harness.origin);
  await expect.poll(() => page.evaluate(() => !!window.__infectionProbe)).toBe(true);
  if (featureMutate) featureMutate(feature);
  await page.evaluate(
    ({ feature, input }) => {
      window.__infectionProbe.scope.feature = feature;
      window.__infectionProbe.scope.initialInput = input;
    },
    { feature, input: input === null ? refs : input }
  );
  return { calls, feature, refs, target, packets };
}
async function select(page) {
  await page.getByRole("button", { name: "核对明确统计场景引用", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "明确创建本地统计任务", exact: true })
  ).toBeEnabled();
}
test("actual same-case explicit Scenario→local preview→queued acknowledgement→complete successful three-piece Task uses no Provider", async ({
  page,
}) => {
  const { calls, refs, target } = await open(page);
  expect(calls).toHaveLength(0);
  await expect(
    page.getByRole("button", { name: "明确创建本地统计任务", exact: true })
  ).toBeDisabled();
  await select(page);
  await page.getByRole("button", { name: "预览当前完整统计来源", exact: true }).click();
  await expect(page.getByLabel("已核对本地统计预览")).toContainText("没有创建任务");
  await page.getByRole("button", { name: "明确创建本地统计任务", exact: true }).click();
  await expect(page.getByLabel("当前已核验任务技术状态")).toContainText(
    target.response.data.run_id
  );
  expect(calls.find((c) => c.method === "POST" && c.path.endsWith("/tasks")).body).toEqual({
    ...refs,
    preview: false,
  });
  await expect(page.getByLabel("实际本地任务状态")).toHaveCount(0);
  await page.getByRole("button", { name: "显式读取本任务完整来源和结果", exact: true }).click();
  await page.getByRole("button", { name: "核对并查看本次完整统计", exact: true }).click();
  await expect(page.getByLabel("完整预声明比较族")).toContainText("M=2");
  expect(
    calls.every(
      (c) =>
        !c.path.includes("provider") &&
        !c.path.includes("operational-context") &&
        !c.path.includes("rag")
    )
  ).toBe(true);
});
test("real queued short cancellation ACK is followed by independent current metadata and true unattempted CPU receipt", async ({
  page,
}) => {
  const { calls, target } = await open(page, { variant: "cancel" });
  await select(page);
  await page.getByRole("button", { name: "明确创建本地统计任务", exact: true }).click();
  await expect(page.getByLabel("当前已核验任务技术状态")).toContainText("queued");
  await page.getByRole("button", { name: "仅停止本任务", exact: true }).click();
  await expect(page.getByLabel("当前已核验任务技术状态")).toContainText("cancelled");
  await expect(page.getByLabel("当前已核验任务技术状态")).toContainText("CPU尝试否");
  expect(calls.find((c) => c.path.endsWith("/cancel")).body).toEqual({});
  expect(calls.filter((c) => c.path.endsWith("/parts/task"))).toHaveLength(0);
  expect(
    await page.evaluate(
      () => window.__infectionProbe.events.find((e) => e.type === "task-changed").value.run_id
    )
  ).toBe(target.response.data.run_id);
});
for (const mutation of [
  "foreign_patient",
  "foreign_encounter",
  "foreign_reference",
  "null_reference",
  "wrong_mode",
  "wrong_engine",
])
  test(`native ${mutation} closes the old generic path and reads no body`, async ({ page }) => {
    const input =
      mutation === "foreign_reference"
        ? { surgery_scenario_id: "00000000-0000-0000-0000-000000000001" }
        : mutation === "null_reference"
          ? { infection_cluster_scenario_id: null }
          : null;
    const { calls } = await open(page, {
      input,
      featureMutate: (f) => {
        if (mutation === "wrong_mode") f.input_mode = "operations";
        if (mutation === "wrong_engine") f.engine = "llm";
      },
    });
    if (mutation === "foreign_patient")
      await page.evaluate(() => (window.__infectionProbe.scope.patientId = 1));
    if (mutation === "foreign_encounter")
      await page.evaluate(() => (window.__infectionProbe.scope.encounterRef = "admission:1"));
    await expect(page.getByRole("alert")).toContainText("病例统计配置或引用无效。");
    await expect(
      page.getByRole("button", { name: "明确创建本地统计任务", exact: true })
    ).toHaveCount(0);
    expect(calls).toHaveLength(0);
  });
test("Sup execution intersects configured roles with no role bypass but leaves safe technical directory accessible", async ({
  page,
}) => {
  const { calls } = await open(page, {
    featureMutate: (f) => (f.allowed_roles = ["admin", "director"]),
  });
  await expect(page.getByRole("button", { name: "核对明确统计场景引用", exact: true })).toHaveCount(
    0
  );
  await expect(
    page.getByRole("button", { name: "明确创建本地统计任务", exact: true })
  ).toBeDisabled();
  await page.getByRole("button", { name: "读取本地任务技术目录", exact: true }).click();
  await expect(page.getByLabel("本地任务技术目录")).toBeVisible();
  expect(calls).toHaveLength(1);
  expect(calls[0].path).toMatch(/\/tasks$/);
});
test("purpose withdrawal current-parts 403 clears complete result while retaining only a newly verified safe metadata receipt", async ({
  page,
}) => {
  const { packets } = await open(page);
  await select(page);
  await page.getByRole("button", { name: "明确创建本地统计任务", exact: true }).click();
  await page.getByRole("button", { name: "显式读取本任务完整来源和结果", exact: true }).click();
  await page.getByRole("button", { name: "核对并查看本次完整统计", exact: true }).click();
  await expect(page.getByLabel("完整预声明比较族")).toBeVisible();
  const real = require("./fixtures/load-infection-cluster.cjs")
    .load("task")
    .packets.find((p) => p.status === 403 && p.path.includes("/parts/"));
  await page.route("**/tasks/*/parts/*", (r) =>
    r.fulfill({ status: 403, contentType: "application/json", body: real.raw_utf8 })
  );
  await page.getByRole("button", { name: "显式读取本任务完整来源和结果", exact: true }).click();
  await expect(page.getByLabel("完整预声明比较族")).toHaveCount(0);
  await expect(page.getByLabel("当前已核验任务技术状态")).toContainText("CPU尝试是");
  await expect(page.locator("p[role=alert]")).toContainText("须显式重读");
});
for (const boundary of ["token", "config", "active"])
  test(`held full-task read cannot restore private fields after ${boundary} change`, async ({
    page,
  }) => {
    await open(page);
    await select(page);
    await page.getByRole("button", { name: "明确创建本地统计任务", exact: true }).click();
    let held, release;
    const gate = new Promise((r) => (release = r)),
      frame = load("assistant").packets.find((p) => p.path.endsWith("/parts/task"));
    await page.route("**/tasks/*/parts/task", async (r) => {
      held = true;
      await gate;
      await r.fulfill({ status: 200, contentType: "application/json", body: frame.raw_utf8 });
    });
    await page.getByRole("button", { name: "显式读取本任务完整来源和结果", exact: true }).click();
    await expect.poll(() => held).toBe(true);
    await page.evaluate((b) => {
      const p = window.__infectionProbe;
      if (b === "token") p.store.commit("user/token", "new-current-token");
      if (b === "config")
        p.scope.feature = { ...p.scope.feature, revision: p.scope.feature.revision + 1 };
      if (b === "active") p.scope.active = false;
    }, boundary);
    release();
    await expect(page.getByLabel("实际本地任务状态")).toHaveCount(0);
    await expect(page.getByLabel("当前已核验任务技术状态")).toHaveCount(0);
  });
