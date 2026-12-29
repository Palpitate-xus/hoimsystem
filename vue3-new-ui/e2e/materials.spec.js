const { test, expect } = require("@playwright/test");
const { startDashboardProductionServer, setupDashboard } = require("./fixtures/dashboard-cockpit.cjs");

// A controlling worker can bypass these tests' page.route API fixtures in WebKit.
test.use({ serviceWorkers: "block" });

let server;
test.beforeAll(async () => {
  server = await startDashboardProductionServer();
});
test.afterAll(async () => {
  await server.close();
  expect(server.unhandled).toEqual([]);
});

async function cockpit(page, width = 1366) {
  await page.setViewportSize({ width, height: 768 });
  const state = await setupDashboard(page, server);
  await page.goto(server.origin + "/#/index");
  await expect(page.locator(".stat-card").first()).toBeVisible();
  return state;
}

test("滚动时导航保留玻璃材质，业务数据始终为实底", async ({ page }) => {
  const state = await cockpit(page);
  const bar = page.locator(".workspace-header");
  const side = page.locator(".side-container");
  for (const layer of [side, bar, page.locator(".quick-section"), page.locator(".ai-floating-launcher")]) {
    await expect(layer).toHaveCSS("backdrop-filter", /blur\(/);
  }
  const top = (await bar.boundingBox()).y;
  await page.evaluate(() => window.scrollTo(0, 360));
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await expect.poll(async () => (await bar.boundingBox()).y).toBeCloseTo(top, 0);
  const cards = await page.locator(".stat-card").evaluateAll((items) =>
    items.map((item) => {
      const style = getComputedStyle(item);
      return [style.backgroundColor, style.backdropFilter];
    })
  );
  for (const [background, filter] of cards) {
    expect(background).toBe("rgb(255, 255, 255)");
    expect(filter).toBe("none");
  }
  expect(state.errors).toEqual([]);
  expect(state.writes).toEqual([]);
});

for (const [name, value] of [
  ["prefers-reduced-transparency", "reduce"],
  ["prefers-contrast", "more"],
  ["forced-colors", "active"],
]) {
  test(name + " 使用实色并在偏好恢复后切回轻透", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "此用例使用 Chromium DevTools 协议模拟系统偏好");
    await cockpit(page);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setEmulatedMedia", { features: [{ name, value }] });
    const layers = page.locator(".ui-glass");
    expect(await layers.count()).toBeGreaterThanOrEqual(3);
    for (const layer of await layers.all()) {
      await expect(layer).toHaveCSS("backdrop-filter", "none");
      await expect(layer).toHaveCSS("background-image", "none");
    }
    await cdp.send("Emulation.setEmulatedMedia", { features: [] });
    await expect(page.locator(".workspace-header")).toHaveCSS("backdrop-filter", /blur\(/);
  });
}

test("减少动态效果下切换菜单无需等待动画", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await cockpit(page);
  const side = page.locator(".side-container");
  await expect(side).toHaveCSS("transition-duration", "0s");
  await page.getByRole("button", { name: "收起菜单" }).click();
  await expect(side).toHaveClass(/is-collapse/);
  await expect(page.locator(".workspace-header")).toHaveCSS("transition-duration", "0s");
  await page.getByRole("button", { name: "展开菜单" }).click();
  await expect(side).not.toHaveClass(/is-collapse/);
});

test("小屏触控工具和账号菜单保留各自点击区域", async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, serviceWorkers: "block" });
  try {
    const page = await context.newPage();
    await cockpit(page, 320);
    for (const width of [320, 375, 390, 768]) {
      await page.setViewportSize({ width, height: 812 });
      const rects = await page.locator(".nav-container button:visible").evaluateAll((buttons) =>
        buttons.map((button) => button.getBoundingClientRect().toJSON())
      );
      expect(rects.length).toBeGreaterThanOrEqual(5);
      let right = 0;
      for (const rect of rects) {
        expect(rect.left).toBeGreaterThanOrEqual(right);
        expect(rect.right).toBeLessThanOrEqual(width);
        expect(rect.height).toBeGreaterThanOrEqual(32);
        right = rect.right;
      }
    }
  } finally {
    await context.close();
  }
});
