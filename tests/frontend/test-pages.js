// Real HTTP, production browser and seeded accounts. A fresh context isolates each role.
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const frontend = createRequire(
  path.resolve(__dirname, "../../vue3-new-ui/package.json"),
);
const { chromium, expect } = frontend("@playwright/test");

const base = new URL(process.env.E2E_BASE_URL || "http://127.0.0.1:8091");
if (!["localhost", "127.0.0.1", "[::1]"].includes(base.hostname)) {
  throw new Error("Set E2E_BASE_URL to the local test service.");
}
const output = path.resolve(process.env.PAGE_REPORT || ".local-preview/roles");
const accounts = [
  ["admin", "admin", "admin123"],
  ["super_admin", "super01"],
  ["doctor", "doctor1", "doctor123"],
  ["director", "director01"],
  ["nurse", "nurse01"],
  ["pharmacist", "pharmacist01"],
  ["patient", "patient1"],
  ["registrar", "registrar01"],
  ["cashier", "cashier01"],
  ["guide", "guide01"],
  ["lab_technician", "lab01"],
];

async function openSession(page, [role, username, password = "123456"]) {
  await page.goto(base.origin + "/#/login", { waitUntil: "domcontentloaded" });
  await page.locator('input[type="text"]').first().fill(username);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole("button", { name: "登录" }).click();
  await expect(page.locator(".hoim-wrapper")).toBeVisible({ timeout: 20000 });
  await expect(page.locator(".app-main-container")).toBeVisible();
  const routes = await page.evaluate((expected) => {
    const { $store, $router } =
      document.querySelector("#hoim").__vue_app__.config.globalProperties;
    if (!$store.state.user.permissions.includes(expected))
      throw Error("Unexpected role");
    const denied = new Set(
      $store.state.user.authorization?.denied_route_names || [],
    );
    return $router
      .getRoutes()
      .filter(
        (route) =>
          !route.redirect &&
          !route.children.length &&
          route.name &&
          route.meta.title,
      )
      .map((route) => ({
        name: route.name,
        denied: $router
          .resolve(route.path)
          .matched.some((record) => denied.has(record.name)),
        path: route.path,
        title: route.meta.title,
      }))
      .sort((a, b) => a.path.localeCompare(b.path));
  }, role);
  if (!routes.length) throw new Error("No business routes for " + role);
  return routes;
}

async function openRoute(page, route, pending) {
  if (route.path.startsWith("/apps/")) {
    const url = new URL(route.path + "/", base);
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(route.denied ? /#\/401$/ : url.href);
    if (!route.denied)
      await expect(page.locator(".site-brand")).toHaveText(route.title);
  } else {
    if (new URL(page.url()).pathname.startsWith("/apps/")) {
      await page.goto(base.origin + "/#/index", {
        waitUntil: "domcontentloaded",
      });
      await expect(page.locator(".hoim-wrapper")).toBeVisible({
        timeout: 15000,
      });
    }
    await page.evaluate(async (target) => {
      const router =
        document.querySelector("#hoim").__vue_app__.config.globalProperties
          .$router;
      await router.push(target.path);
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
      if (target.denied) {
        if (router.currentRoute.value.path !== "/401")
          throw Error("Denied route was not blocked");
      } else if (router.currentRoute.value.name !== target.name) {
        throw Error("Route redirected to " + router.currentRoute.value.name);
      }
    }, route);
  }
  // Wait for the outgoing view to be replaced, including the out-in transition.
  const errorPage =
    route.denied || ["Error401", "Error404"].includes(route.name);
  const main = errorPage
    ? page.locator(".status-page")
    : page.locator(".app-main-container .app-main-height").first();
  if (errorPage)
    await expect(main.locator(".status-code")).toHaveText(
      route.denied ? "401" : route.title,
    );
  await expect(main).toBeVisible({ timeout: 15000 });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const app =
          document.querySelector("#hoim").__vue_app__.config.globalProperties;
        const record = app.$router.currentRoute.value.matched.at(-1);
        return !!record?.instances.default?.$el?.isConnected;
      }),
    )
    .toBe(true);
  // Also wait for requests scheduled after the component has mounted.
  try {
    await expect
      .poll(
        () =>
          pending.active.size === 0 &&
          performance.now() - pending.lastChange >= 150,
        { timeout: 15000 },
      )
      .toBe(true);
  } catch (error) {
    const paths = [...pending.active].map(
      (request) => new URL(request.url()).pathname,
    );
    throw Error("Unfinished requests " + paths.join(", "), { cause: error });
  }
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  await expect(main).not.toBeEmpty();
  await expect(main).toBeVisible();
  const width = await page.evaluate(
    () => document.documentElement.scrollWidth - innerWidth,
  );
  if (width > 1) throw Error("Page overflow: " + width + "px");
}

async function inspect(browser, account) {
  const [role] = account;
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const pending = { active: new Set(), lastChange: performance.now() };
  const finish = (request) => {
    if (pending.active.delete(request)) pending.lastChange = performance.now();
  };
  const issues = [];
  const rows = [];
  page.on("pageerror", (error) => issues.push("pageerror " + error.name));
  page.on("request", (request) => {
    // Chromium can discard in-flight requests without a terminal event on
    // document replacement. Never count the previous site's work on the new page.
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      pending.active.clear();
      pending.lastChange = performance.now();
    }
    if (request.headers().accept === "text/event-stream") return;
    if (new URL(request.url()).pathname.startsWith("/api/")) {
      pending.active.add(request);
      pending.lastChange = performance.now();
    }
  });
  page.on("requestfinished", finish);
  page.on("requestfailed", (request) => {
    finish(request);
    if (request.failure()?.errorText !== "net::ERR_ABORTED") {
      issues.push("network " + new URL(request.url()).pathname);
    }
  });
  page.on("response", (response) => {
    if (response.status() >= 400)
      issues.push(response.status() + " " + new URL(response.url()).pathname);
  });
  try {
    const routes = await openSession(page, account);
    for (const route of routes) {
      const start = performance.now();
      try {
        await openRoute(page, route, pending);
      } catch (error) {
        issues.push(
          error.message
            .split("\n")[0]
            .replace(/\x1b\[\d+m/g, "")
            .slice(0, 160),
        );
      }
      const row = {
        role,
        ...route,
        ms: Math.round(performance.now() - start),
        issues: [...new Set(issues.splice(0))],
      };
      if (row.issues.length) console.error(role, route.name, row.issues);
      if (process.env.PAGE_SCREENSHOTS === "1") {
        await page.screenshot({
          path: path.join(output, role + "-" + route.name + ".png"),
        });
      }
      rows.push(row);
      fs.appendFileSync(
        path.join(output, role + ".jsonl"),
        JSON.stringify(row) + "\n",
      );
    }
    console.log(role, rows.length, "routes");
    return rows;
  } finally {
    await page.close();
  }
}

async function main() {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const selection = process.env.PAGE_ROLES?.split(",");
  const queue = accounts.filter(
    ([role]) => !selection || selection.includes(role),
  );
  if (!queue.length || (selection && queue.length !== selection.length)) {
    await browser.close();
    throw Error("Unknown or repeated role");
  }
  const results = [];
  try {
    async function worker() {
      while (queue.length) {
        const account = queue.shift();
        fs.writeFileSync(path.join(output, account[0] + ".jsonl"), "");
        results.push(...(await inspect(browser, account)));
      }
    }
    await Promise.all([worker(), worker()]);
    results.sort(
      (a, b) => a.role.localeCompare(b.role) || a.path.localeCompare(b.path),
    );
    fs.writeFileSync(
      path.join(output, "test-results.json"),
      JSON.stringify(results, null, 2),
    );
    console.log(
      results.length,
      "role/route combinations,",
      new Set(results.map((row) => row.path)).size,
      "paths",
    );
    if (results.some((result) => result.issues.length)) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
