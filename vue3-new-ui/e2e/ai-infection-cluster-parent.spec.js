const { test, expect } = require("@playwright/test"),
  { startInfectionParentHarness } = require("./fixtures/infection-cluster-parent-harness.cjs"),
  { openInfectionParent } = require("./fixtures/infection-cluster-parent-ui.cjs");
test.describe.configure({ mode: "default" });
let harness;
test.beforeAll(async () => (harness = await startInfectionParentHarness({ mode: "parent" })));
test.afterAll(async () => harness?.close());
async function ready(page) {
  await page.getByRole("button", { name: "核对明确统计场景引用", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "明确创建本地统计任务", exact: true })
  ).toBeEnabled();
}
test("real shared Parent uses actual feature/Scenario and local Task with no generic operational/model entry", async ({
  page,
}) => {
  const s = await openInfectionParent(page, harness);
  await ready(page);
  await expect(page.getByRole("button", { name: "生成辅助建议", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "明确创建本地统计任务", exact: true }).click();
  await page.getByRole("button", { name: "显式读取本任务完整来源和结果", exact: true }).click();
  await page.getByRole("button", { name: "核对并查看本次完整统计", exact: true }).click();
  await expect(page.getByLabel("完整预声明比较族")).toContainText("M=2");
  expect(s.calls.filter((c) => c.method === "POST").map((c) => c.body)).toEqual([
    { ...s.refs, preview: false },
  ]);
  expect(s.calls.some((c) => /operational|patients|provider/.test(c.path))).toBe(false);
  expect(s.errors).toEqual([]);
});
for (const input of [null, { infection_cluster_scenario_id: null }, { patient_id: 1 }, []])
  test(
    "shared Parent retains raw invalid/null input safely: " + JSON.stringify(input),
    async ({ page }) => {
      const s = await openInfectionParent(page, harness, { input });
      await expect(page.getByLabel("本地有限病例关联统计助手")).toBeVisible();
      if (input !== null)
        await expect(page.getByRole("alert")).toContainText("病例统计配置或引用无效。");
      await expect(page.getByRole("button", { name: "生成辅助建议", exact: true })).toHaveCount(0);
      expect(s.calls.filter((c) => c.path !== "/api/ai/features")).toEqual([]);
      expect(s.errors).toEqual([]);
    }
  );
test("once native or explicit null pointer is bound, changing feature never downgrades to generic fields", async ({
  page,
}) => {
  const s = await openInfectionParent(page, harness, {
    input: { infection_cluster_scenario_id: null },
  });
  await page.locator(".el-select__wrapper").first().click();
  await page.getByRole("option", { name: "1 · 患者全景摘要", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("病例统计配置或引用无效。");
  await expect(page.getByRole("button", { name: "生成辅助建议", exact: true })).toHaveCount(0);
  expect(s.calls.filter((c) => c.path !== "/api/ai/features")).toEqual([]);
  expect(s.errors).toEqual([]);
});
for (const boundary of ["patient", "encounter", "sku", "config"])
  test(
    "shared Parent " +
      boundary +
      " change invalidates native selection without an external fallback",
    async ({ page }) => {
      const s = await openInfectionParent(page, harness);
      await ready(page);
      await page.evaluate((b) => {
        const x = window.__infectionParentProbe;
        if (b === "patient") x.scope.patientId = 1;
        if (b === "encounter") x.scope.encounterRef = "admission:1";
        if (b === "sku") x.scope.pharmaceuticalId = 1;
        if (b === "config")
          x.target.$.setupState.features = x.target.$.setupState.features.map((f) =>
            f.key === "infection_cluster" ? { ...f, input_mode: "operations" } : f
          );
      }, boundary);
      await expect(page.getByLabel("已选择完整统计场景")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "生成辅助建议", exact: true })).toHaveCount(0);
      await expect(page.getByRole("alert")).toContainText("病例统计配置或引用无效。");
      expect(s.errors).toEqual([]);
    }
  );
