// Native textarea.value displays CRLF as LF; the exact outgoing JSON assertion below still requires the unchanged original CRLF.
const { test, expect } = require("@playwright/test"),
  { startSatisfactionTaskHarness } = require("./fixtures/satisfaction-task-harness.cjs"),
  { setupSatisfactionTask } = require("./fixtures/satisfaction-task-ui.cjs");
let harness;
test.beforeAll(async () => (harness = await startSatisfactionTaskHarness({ mode: "assistant" })));
test.afterAll(async () => harness?.close());
const checked = (s) => {
    expect(s.errors).toEqual([]);
    expect(s.unhandled).toEqual([]);
  },
  full = (page) => page.getByRole("article", { name: "已核对完整评价结果" }),
  submit = (page) => page.getByRole("button", { name: "提交评价主题核查任务", exact: true });
for (const kind of ["chat", "responses"])
  test(
    "actual " +
      kind +
      " original submits unchanged question and only then shows complete statistics and explicit feedback",
    async ({ page }) => {
      const s = await setupSatisfactionTask(page, harness, { kind, component: true });
      await expect(submit(page)).toBeEnabled();
      await expect(page.getByLabel("评价分析可选问题")).toHaveValue(
        s.value.input.question.replace(/\r\n?/g, "\n")
      );
      await submit(page).click();
      await expect(full(page)).toBeVisible();
      expect(s.calls.filter((c) => c.key === "POST /api/ai/runs").map((c) => c.body)).toEqual([
        { feature_key: "feedback_analysis", input: s.value.input, preview: false },
      ]);
      await expect(page.getByLabel("评价任务实际用量")).toContainText(
        "输入token：13；输出token：7；已尝试调用"
      );
      await page.getByRole("button", { name: "明确保存本次评价人工反馈", exact: true }).click();
      await expect(page.getByRole("status")).toContainText("人工反馈已明确保存");
      expect(s.calls.filter((c) => c.key.endsWith("/feedback")).map((c) => c.body)).toEqual([
        { outcome: "accepted", comment: "" },
      ]);
      checked(s);
    }
  );
test("explicit source history is native-only and opens a full current task from its real Case", async ({
  page,
}) => {
  const s = await setupSatisfactionTask(page, harness, { component: true });
  await expect(submit(page)).toBeEnabled();
  await page.getByRole("button", { name: "读取本件原件最近任务", exact: true }).click();
  const list = page.getByLabel("本件评价原件最近任务");
  await expect(list).toBeVisible();
  await list
    .getByRole("button", { name: "打开原评价任务 " + s.value.full.data.run_id, exact: true })
    .click();
  await expect(full(page)).toBeVisible();
  expect(s.calls.find((c) => c.key === "GET /api/ai/runs").query).toEqual({
    feature_key: "feedback_analysis",
    satisfaction_case_id: s.value.input.satisfaction_case_id,
    satisfaction_native_only: "true",
    limit: "30",
  });
  expect(s.calls.some((c) => c.key === "POST /api/ai/runs")).toBe(false);
  checked(s);
});
for (const change of ["token", "role", "username", "active", "keepalive", "mode", "config"])
  test("a late actual full task cannot restore data after " + change, async ({ page }) => {
    const s = await setupSatisfactionTask(page, harness, { component: true });
    await expect(submit(page)).toBeEnabled();
    const gate = s.hold("GET /api/ai/runs/" + s.value.full.data.run_id);
    await submit(page).click();
    await expect.poll(() => gate.started).toBe(true);
    await page.evaluate((change) => {
      const p = window.__satisfactionTaskProbe;
      if (change === "token") p.store.commit("user/token", "different-token");
      if (change === "role") p.store.commit("user/permissions", ["patient"]);
      if (change === "username") p.store.commit("user/username", "different-user");
      if (change === "active") p.scope.active = false;
      if (change === "keepalive") p.scope.mounted = false;
      if (change === "mode") p.scope.feature = { ...p.scope.feature, input_mode: "operations" };
      if (change === "config") p.scope.feature = { ...p.scope.feature, revision: 2 };
    }, change);
    gate.release();
    await expect(full(page)).toHaveCount(0);
    if (change === "active")
      await page.evaluate(() => (window.__satisfactionTaskProbe.scope.active = true));
    if (change === "keepalive")
      await page.evaluate(() => (window.__satisfactionTaskProbe.scope.mounted = true));
    await expect(full(page)).toHaveCount(0);
    checked(s);
  });
for (const phase of ["HTTP", "SHA"])
  test("closing preview during " + phase + " discards late safety data", async ({ page }) => {
    const s = await setupSatisfactionTask(page, harness, { component: true });
    await expect(submit(page)).toBeEnabled();
    let gate;
    if (phase === "HTTP") gate = s.hold("POST /api/ai/operational-context");
    else
      await page.evaluate(() => {
        const p = window.__satisfactionTaskProbe,
          original = crypto.subtle.digest.bind(crypto.subtle);
        p.started = false;
        crypto.subtle.digest = async (...args) => {
          if (!p.started) {
            p.started = true;
            await new Promise((r) => (p.release = r));
          }
          return original(...args);
        };
      });
    await page.getByRole("button", { name: "预览完整安全评价资料", exact: true }).click();
    if (gate) await expect.poll(() => gate.started).toBe(true);
    else
      await expect
        .poll(() => page.evaluate(() => window.__satisfactionTaskProbe.started))
        .toBe(true);
    const dialog = page.getByRole("dialog", { name: "本次完整安全评价资料", exact: true });
    await dialog.locator(".el-dialog__headerbtn").click();
    if (gate) gate.release();
    else await page.evaluate(() => window.__satisfactionTaskProbe.release());
    await expect(dialog).toBeHidden();
    await expect(full(page)).toHaveCount(0);
    expect(s.calls.some((c) => c.key === "POST /api/ai/runs")).toBe(false);
    checked(s);
  });
for (const status of [403, 409])
  test(
    "current " +
      status +
      " removes a displayed task and disables further submission until source reread",
    async ({ page }) => {
      const s = await setupSatisfactionTask(page, harness, { component: true });
      await expect(submit(page)).toBeEnabled();
      await submit(page).click();
      await expect(full(page)).toBeVisible();
      s.denied.set("GET /api/ai/runs/" + s.value.full.data.run_id, status);
      await page.getByRole("button", { name: "重新核对当前评价任务", exact: true }).click();
      await expect(full(page)).toHaveCount(0);
      await expect(submit(page)).toBeDisabled();
      checked(s);
    }
  );
test("foreign refs patient context and missing configuration cannot enter the generic workflow", async ({
  page,
}) => {
  const s = await setupSatisfactionTask(page, harness, { component: true, initial: false });
  await expect(submit(page)).toBeDisabled();
  await page.evaluate(() => (window.__satisfactionTaskProbe.scope.patientId = 1));
  await expect(page.getByText("评价来源引用无效，请重新选择。")).toBeVisible();
  await page.evaluate((id) => {
    const p = window.__satisfactionTaskProbe;
    p.scope.patientId = null;
    p.scope.initialInput = { satisfaction_case_id: id, charge_case_id: id };
  }, s.value.input.satisfaction_case_id);
  await expect(submit(page)).toHaveCount(0);
  await page.evaluate(() => (window.__satisfactionTaskProbe.scope.feature = null));
  await expect(page.getByText("请由超级管理员配置完整评价证据分析模式。")).toBeVisible();
  expect(s.calls.some((c) => c.key === "POST /api/ai/runs")).toBe(false);
  checked(s);
});
