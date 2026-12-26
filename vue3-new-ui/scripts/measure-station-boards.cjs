// Local disposable demonstration only. Keep tokens and patient fields out of the report.
const { chromium, expect } = require("@playwright/test");
const assert = require("node:assert/strict");
const origin = "http://127.0.0.1:51891";
const accounts = [
  ["doctor1", "doctor123", ["outpatient", "inpatient"]],
  ["nurse01", "123456", ["nursing"]],
  ["lab01", "123456", ["imaging", "laboratory"]],
  ["pharmacist01", "123456", ["pharmacy"]],
];
const concurrency = 12;
const rounds = 40;

async function main() {
  assert.equal(
    process.argv[2],
    "--local-preview",
    "Run with --local-preview against the seeded local demo."
  );
  const browser = await chromium.launch({ args: ["--no-proxy-server"] });
  try {
    const sites = [];
    for (const [username, password, stations] of accounts) {
      const page = await browser.newPage({ serviceWorkers: "block" });
      await page.route("**/*", (route) =>
        new URL(route.request().url()).origin === origin ? route.continue() : route.abort()
      );
      await page.goto(origin + "/#/login");
      await page.locator("input[type=text]").first().fill(username);
      await page.locator("input[type=password]").first().fill(password);
      await page.getByRole("button", { name: "登录", exact: true }).click();
      await expect(page.locator(".hoim-wrapper")).toBeVisible({ timeout: 20000 });
      const token = await page.evaluate(() => localStorage.getItem("hoim-token"));
      assert.ok(token);
      await page.close();
      for (const site of stations) sites.push({ site, token });
    }
    const samples = [];
    async function read({ site, token }, lane) {
      const start = performance.now();
      const response = await fetch(
        origin + "/api/station/board?station=" + site + "&lane=" + lane,
        {
          headers: { accesstoken: token },
          redirect: "error",
          signal: AbortSignal.timeout(15000),
        }
      );
      assert.equal(response.status, 200, site + " HTTP " + response.status);
      const { data } = await response.json();
      assert.ok(Array.isArray(data.items) && data.lanes.some((item) => item.id === data.lane));
      return performance.now() - start;
    }
    for (const site of sites) await read(site, "auto");
    const start = performance.now();
    const count = rounds * sites.length;
    let index = 0;
    await Promise.all(
      Array.from({ length: concurrency }, async () => {
        while (index < count) {
          const n = index++;
          const lane = ["auto", "open", "mine", "late"][Math.floor(n / sites.length) % 4];
          samples.push(await read(sites[n % sites.length], lane));
        }
      })
    );
    const elapsed = performance.now() - start;
    samples.sort((a, b) => a - b);
    const percentile = (q) => +samples[Math.ceil(samples.length * q) - 1].toFixed(1);
    console.log(
      JSON.stringify({
        count: samples.length,
        concurrency,
        requestsPerSecond: +((samples.length * 1000) / elapsed).toFixed(1),
        p50Ms: percentile(0.5),
        p95Ms: percentile(0.95),
        maxMs: percentile(1),
      })
    );
  } finally {
    await browser.close();
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
