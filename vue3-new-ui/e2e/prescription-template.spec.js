const { test, expect } = require("@playwright/test");
const { openTemplate } = require("./fixtures/template-session.cjs");

test("未关联医生的管理员查看处方模板时没有新建入口", async ({ page }) => {
  await openTemplate(page, "admin", "prescriptionTemplate");
  await expect(page.getByText("请先关联医生档案", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "新建模板", exact: true })).toHaveCount(0);
});

test("已关联医生可以新建个人处方模板", async ({ page }) => {
  await openTemplate(page, "doctor", "prescriptionTemplate");
  await page.getByRole("button", { name: "新建模板", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "新建处方模板" })).toBeVisible();
});
