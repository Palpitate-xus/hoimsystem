const { test, expect } = require("@playwright/test");
const { openTemplate } = require("./fixtures/template-session.cjs");

test("未关联医生的管理员查看诊断模板时没有新建入口，仍可查阅 ICD 编码", async ({ page }) => {
  await openTemplate(page, "admin", "diagnosisTemplate");
  await expect(page.getByText("请先关联医生档案", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "新建诊断模板", exact: true })).toHaveCount(0);

  await page.goto("/#/inpatient/icd10");
  await expect(page.getByText("诊断编码", { exact: true })).toBeVisible();
  await expect(page.getByText("手术操作编码", { exact: true })).toBeVisible();
  await expect(page.getByPlaceholder("按编码、名称或分类搜索")).toBeVisible();
});

test("已关联医生可以新建个人诊断模板", async ({ page }) => {
  await openTemplate(page, "doctor", "diagnosisTemplate");
  await page.getByRole("button", { name: "新建诊断模板", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "新建诊断模板" })).toBeVisible();
});
