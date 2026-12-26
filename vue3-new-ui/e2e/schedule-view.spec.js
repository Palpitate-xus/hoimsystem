const { test, expect } = require("@playwright/test");

const BASE = process.env.E2E_BASE_URL || "http://localhost:8091";

test("admin sees readable doctor schedule slots", async ({ page }) => {
  await page.goto(`${BASE}/#/login`, { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.clear());
  await page.goto(`${BASE}/#/login`, { waitUntil: "networkidle" });
  await page.fill('input[type="text"]', "admin");
  await page.fill('input[type="password"]', "admin123");
  await page.click('button:has-text("登录")');
  await page.waitForURL("**/index");
  await page.goto(`${BASE}/#/doctor/schedule`, { waitUntil: "networkidle" });
  await expect(page.getByText("医生排班").first()).toBeVisible({ timeout: 5000 });
  await page.getByRole("button", { name: "设置排班", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "设置排班" });
  const monday = dialog.getByRole("checkbox", { name: "周一上午", exact: true });
  await expect(monday).toBeEnabled();
  await expect(dialog.getByRole("checkbox", { name: "周一下午", exact: true })).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
