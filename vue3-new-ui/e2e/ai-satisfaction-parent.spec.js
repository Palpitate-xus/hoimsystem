const { test, expect } = require("@playwright/test"),
  {
    startSatisfactionIntegrationHarness,
  } = require("./fixtures/satisfaction-integration-harness.cjs"),
  { profile } = require("./fixtures/satisfaction-task-ui.cjs");
let harness;
test.beforeAll(
  async () => (harness = await startSatisfactionIntegrationHarness({ mode: "parent" }))
);
test.afterAll(async () => harness?.close());
async function setup(page, { kind = "chat", input = null, featureMissing = false } = {}) {
  const p = profile(kind),
    calls = [],
    errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("**/api/**", async (route) => {
    const r = route.request(),
      u = new URL(r.url()),
      key = r.method() + " " + u.pathname;
    calls.push({ key, body: r.postData() ? r.postDataJSON() : null });
    let response;
    if (key === "GET /api/ai/features")
      response = featureMissing ? { ...p.features, data: [] } : p.features;
    else if (key === "GET /api/ai/satisfaction-sources/options") response = p.options;
    else if (key === "GET /api/ai/satisfaction-sources/doctors") response = p.doctors;
    else if (key === "GET /api/ai/satisfaction-sources/cases/" + p.input.satisfaction_case_id)
      response = p.source;
    else if (key === "POST /api/ai/runs") response = p.queued;
    else if (key === "GET /api/ai/runs/" + p.full.data.run_id) response = p.full;
    else {
      errors.push("Unexpected parent API " + key);
      await route.fulfill({ status: 599, json: { detail: "No generic fallback" } });
      return;
    }
    await route.fulfill({ json: response });
  });
  await page.goto(harness.origin);
  await page.waitForFunction(() => !!window.__satisfactionIntegrationProbe);
  await page.evaluate(
    (input) => {
      const p = window.__satisfactionIntegrationProbe;
      p.store.commit("user/permissions", ["admin"]);
      Object.assign(p.scope, { initialInput: input, ready: true });
    },
    input === null ? p.input : input
  );
  return { p, calls, errors };
}
for (const kind of ["chat", "responses"])
  test(
    "shared parent uses actual " +
      kind +
      " native feature metadata and unchanged Case/question input",
    async ({ page }) => {
      const s = await setup(page, { kind }),
        button = page.getByRole("button", { name: "提交评价主题核查任务", exact: true });
      await expect(button).toBeEnabled();
      await expect(page.getByRole("button", { name: "生成辅助建议", exact: true })).toHaveCount(0);
      await button.click();
      await expect(page.getByRole("article", { name: "已核对完整评价结果" })).toBeVisible();
      expect(s.calls.filter((c) => c.key === "POST /api/ai/runs").map((c) => c.body)).toEqual([
        { feature_key: "feedback_analysis", input: s.p.input, preview: false },
      ]);
      expect(s.calls.some((c) => /\/ai\/(patients|encounters|service-options)/.test(c.key))).toBe(
        false
      );
      expect(s.errors).toEqual([]);
    }
  );
for (const input of [
  { satisfaction_case_id: null },
  { department_id: 1, date_from: "2026-10-20" },
  { document_original_id: "00000000-0000-0000-0000-000000000000" },
])
  test(
    "parent rejects mixed or old non-native reference " + JSON.stringify(input),
    async ({ page }) => {
      const s = await setup(page, { input });
      await expect(page.getByText("评价来源引用无效，请重新选择。", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "生成辅助建议", exact: true })).toHaveCount(0);
      expect(s.calls.some((c) => c.key === "POST /api/ai/runs")).toBe(false);
      expect(s.errors).toEqual([]);
    }
  );
test("missing native feature cannot reactivate the old clipped operational form", async ({
  page,
}) => {
  const s = await setup(page, { featureMissing: true });
  await expect(page.getByRole("button", { name: "生成辅助建议", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "提交评价主题核查任务", exact: true })).toHaveCount(
    0
  );
  expect(s.calls.some((c) => /\/ai\/(patients|encounters|service-options)/.test(c.key))).toBe(
    false
  );
  expect(s.errors).toEqual([]);
});
