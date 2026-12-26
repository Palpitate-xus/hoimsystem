const { expect } = require("@playwright/test");

const accounts = {
  admin: ["admin", "admin123"],
  doctor: ["doctor1", "doctor123"],
};

async function openTemplate(page, role, template) {
  const [username, password] = accounts[role];
  await page.goto("/#/login", { waitUntil: "domcontentloaded" });
  await page.locator('input[type="text"]').first().fill(username);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.locator(".hoim-wrapper")).toBeVisible({ timeout: 20000 });
  await page.goto("/#/doctor/" + template);
  await expect(page).toHaveURL(new RegExp("#/doctor/" + template + "$"));
}

module.exports = { openTemplate };
