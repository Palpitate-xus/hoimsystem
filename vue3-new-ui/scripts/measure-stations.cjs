// Run against an existing dist. Synthetic HTTP responses keep this independent
// of the database, clinical data, external PACS and any configured AI providers.
const { chromium } = require("@playwright/test");
const { createServer } = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { createHash } = require("node:crypto");
const assert = require("node:assert/strict");

const dist = path.resolve(process.env.UI_PERF_DIST || path.join(__dirname, "../dist"));
const output = path.resolve(
  process.env.UI_PERF_OUT || path.join(__dirname, "../../.local-preview/full-20261226/ui-perf")
);
const count = Number(process.env.UI_PERF_COUNT || 10);
const size = Number(process.env.UI_PERF_ROWS || 2000);
assert(Number.isSafeInteger(count) && count >= 1 && count <= 200);
assert(Number.isSafeInteger(size) && size >= 40 && size <= 10000);
const definitions = [
  ["outpatient", "门诊医师工作站", "doctor", "medicalRecord/getList", true],
  ["inpatient", "住院医师工作站", "doctor", "admission/getInpatientList"],
  ["nursing", "病区护士工作站", "nurse", "admission/getInpatientList"],
  ["imaging", "影像工作站", "lab_technician", "imaging/order/list"],
  ["laboratory", "检验工作站", "lab_technician", "labResult/getList", true],
  ["pharmacy", "药师工作站", "pharmacist", "pharmacy/dispenseList", true],
];
const times = "2026-12-26 09:30:00";
const orders = "inpatientOrder/getList",
  executions = "inpatientOrder/getExecutionList";
const label = (id) => "合成" + String(id).padStart(5, "0");

function list(app) {
  return Array.from({ length: size }, (_, i) => {
    const id = i + 1;
    const patient = { patient_id: id, patient_name: label(id) };
    const author = { doctor_name: "模拟医生", create_time: times };
    switch (app) {
      case "outpatient":
        return {
          ...patient,
          uuid: "OUT-" + id,
          registration_uuid: "REG-" + id,
          consultation_time: times,
          status: i % 2,
          symptom: "合成主诉",
          result: "测试记录",
        };
      case "laboratory":
        return {
          ...patient,
          id: "LAB-" + id,
          check_name: label(id),
          check_time: times,
          technician_name: "模拟技师",
          result: "模拟项目",
          audit_status: i % 2,
        };
      case "pharmacy":
        return {
          ...patient,
          ...author,
          uuid: "RX-" + id,
          status: i % 3,
          phas: [
            { name: "合成药品甲", number: 2 },
            { name: "合成药品乙", number: 1 },
          ],
        };
      case "imaging":
        return {
          ...patient,
          ...author,
          imaging_order_id: "IMG-" + id,
          accession_no: "AC-" + id,
          modality: "CT",
          body_part: "测试部位",
          status: 2,
          status_text: "待报告",
          priority: 0,
        };
      default:
        return {
          ...patient,
          ...author,
          admission_id: "ADM-" + id,
          admission_no: "ZY-" + id,
          bed_no: String((i % 80) + 1),
          ward_name: "病区" + ((i % 20) + 1),
          admission_time: times,
          admission_diagnosis: "合成记录",
        };
    }
  });
}

function readBundle() {
  const digest = createHash("sha256");
  const assets = new Map();
  const files = fs.readdirSync(dist, { recursive: true, withFileTypes: true });
  for (const file of files.filter((entry) => entry.isFile())) {
    const absolute = path.join(file.parentPath, file.name);
    assets.set(
      "/" + path.relative(dist, absolute).split(path.sep).join("/"),
      fs.readFileSync(absolute)
    );
  }
  assert(assets.has("/index.html"), "Run npm run build first.");
  for (const [key, body] of [...assets].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
    digest.update(key).update(body);
  return { assets, digest: digest.digest("hex") };
}

const catalog = definitions.map(([app, title, role, endpoint, paged = false]) => ({
  app,
  title,
  role,
  endpoint,
  paged,
  rows: list(app),
}));
const permissions = [
  ...new Set(
    [...catalog.map((entry) => entry.endpoint), orders, executions].map((p) => "GET /api/" + p)
  ),
];
permissions.push(
  "GET /api/ai/features",
  "POST /api/ai/runs",
  ...[
    "imaging_detection",
    "lab_interpretation",
    "progress_note",
    "handover_summary",
    "record_quality",
    "interaction_review",
  ].map((feature) => "AI " + feature)
);

function serve(assets) {
  let current;
  const types = {
    js: "text/javascript",
    json: "application/json",
    css: "text/css",
    html: "text/html",
    svg: "image/svg+xml",
    png: "image/png",
    woff2: "font/woff2",
    webmanifest: "application/manifest+json",
  };
  const server = createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    const pathname = url.pathname;
    const fail = () => {
      current.errors.push(req.method + " " + pathname);
      res.writeHead(404).end();
    };
    if (!pathname.startsWith("/api/")) {
      const key = pathname.endsWith("/") ? pathname + "index.html" : pathname;
      const body = assets.get(key);
      if (!body || req.method !== "GET") return fail();
      res.writeHead(200, {
        "Content-Type": types[key.split(".").at(-1)] || "application/octet-stream",
        "Content-Length": body.length,
        "Cache-Control": "public,max-age=3600",
        "Content-Security-Policy": "connect-src 'self'",
      });
      return res.end(body);
    }
    const { entry } = current;
    const api = pathname.slice(5);
    const reply = (data, total) => {
      const bytes = Buffer.from(JSON.stringify({ code: 200, data, total }));
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Content-Length": bytes.length,
        "Cache-Control": "no-store",
      });
      res.end(bytes);
    };
    if (api === "userInfo" && req.method === "POST") {
      req.resume();
      return reply({
        username: "压测用户",
        permissions: [entry.role],
        avatar: "",
        authorization: {
          permission_codes: permissions,
          denied_route_names: [],
          version: "perf-v1",
          data_scope: "existing",
        },
      });
    }
    if (req.method !== "GET") return fail();
    if (api === "events/stream") return res.writeHead(204).end();
    if (api === entry.endpoint) {
      current.queueRequests++;
      if (!entry.paged) return reply(entry.rows, entry.rows.length);
      const query = url.searchParams;
      if (query.get("page_size") !== "40" || query.get("page") !== "1") return fail();
      const term = query.get("keyword");
      const rows = term
        ? entry.rows.filter((r) => (r.check_name || r.patient_name).includes(term))
        : entry.rows;
      return reply(rows.slice(0, 40), rows.length);
    }
    if (
      (api === orders || api === executions) &&
      url.searchParams.get("admission_id") === "ADM-" + size
    ) {
      const activity = Array.from({ length: 8 }, (_, i) => ({
        patient_id: size,
        admission_id: "ADM-" + size,
        status: 0,
        status_text: "待处理",
        order_id: "o" + i,
        execution_id: "e" + i,
        create_time: times,
        items: [{ item_name: "医嘱" + i }],
        item_names: "护理操作" + i,
      }));
      return reply(activity, activity.length);
    }
    return fail();
  });
  return {
    server,
    begin(entry) {
      current = { entry, errors: [], queueRequests: 0 };
      return current;
    },
  };
}

// Keep clocks in the page, not in the Node client. Wait for a rendered frame
// after the target state. Includes queue debounce and router transitions.
function instrumentation() {
  if (window !== window.top || location.protocol !== "http:") return;
  localStorage.setItem("hoim-token", "local-synthetic-browser-test");
  if (!location.pathname.startsWith("/apps/")) return;
  const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
  const text = (selector) => document.querySelector(selector)?.textContent.trim();
  async function until(predicate, desc) {
    const deadline = performance.now() + 20000;
    while (!predicate()) {
      if (performance.now() > deadline)
        throw new Error(
          "Timeout " + desc + " " + location.hash + " " + document.body?.innerText.slice(-300)
        );
      await frame();
    }
  }
  async function timed(start, predicate, desc) {
    await until(predicate, desc);
    await frame();
    await frame();
    if (!predicate()) throw new Error("Unstable " + desc);
    if (document.documentElement.scrollWidth > innerWidth + 1) throw new Error("Overflow " + desc);
    return Math.round((performance.now() - start) * 10) / 10;
  }
  const visible = (selector) => document.querySelector(selector)?.getBoundingClientRect().width > 0;
  const listReady = () =>
    visible(".station-item") &&
    document.querySelectorAll(".station-item").length === 40 &&
    !document.querySelector(".station-list.is-loading,.station-desk[class*='-enter-active']");
  const first = timed(0, listReady, "initial queue");
  window.probe = { first, listReady, timed, until, visible, text };
}

async function measureQueue({ target, app, size, cold, launch }) {
  const { timed, visible, text } = window.probe;
  if (text(".station-queue .count") !== String(size)) throw new Error("Wrong initial total");
  const transfer =
    performance.getEntriesByType("resource").reduce((sum, item) => sum + item.encodedBodySize, 0) +
    performance.getEntriesByType("navigation")[0].encodedBodySize;
  const input = document.querySelector(".station-queue input");
  input.focus();
  let start = performance.now();
  input.value = target;
  input.dispatchEvent(
    new InputEvent("input", { bubbles: true, data: target, inputType: "insertText" })
  );
  const search = await timed(
    start,
    () =>
      document.querySelectorAll(".station-item").length === 1 &&
      text(".station-title") === target &&
      text(".station-queue .count") === "1",
    "search"
  );
  start = performance.now();
  document.querySelector(".station-item").click();
  const activity = ["inpatient", "nursing"].includes(app);
  const select = await timed(
    start,
    () =>
      text(".station-detail h2") === target &&
      visible(".station-detail h2") &&
      (!activity || document.querySelectorAll(".activity-row").length === 8),
    "correct chart"
  );
  return { cold, launch, search, select, transfer };
}

async function measureImage() {
  const { timed, until, visible, text } = window.probe;
  function phantom(side) {
    const encoder = new TextEncoder();
    const parts = [new Uint8Array(128), "DICM"];
    function element(tag, vr, value) {
      const data =
        typeof value === "number"
          ? new Uint16Array([value])
          : typeof value === "string"
            ? encoder.encode(value + (value.length % 2 ? (vr === "UI" ? "\0" : " ") : ""))
            : value;
      const header = new Uint8Array(vr === "OW" ? 12 : 8);
      const view = new DataView(header.buffer);
      view.setUint16(0, tag >>> 16, true);
      view.setUint16(2, tag & 65535, true);
      header.set(encoder.encode(vr), 4);
      if (vr === "OW") view.setUint32(8, data.byteLength, true);
      else view.setUint16(6, data.byteLength, true);
      parts.push(header, data);
    }
    const pixels = new Uint16Array(side * side);
    for (let i = 0; i < pixels.length; i++) pixels[i] = i & 4095;
    element(0x00020010, "UI", "1.2.840.10008.1.2.1");
    element(0x00280002, "US", 1);
    element(0x00280004, "CS", "MONOCHROME2");
    element(0x00280010, "US", side);
    element(0x00280011, "US", side);
    element(0x00280100, "US", 16);
    element(0x00280101, "US", 12);
    element(0x00280102, "US", 11);
    element(0x00280103, "US", 0);
    element(0x7fe00010, "OW", pixels);
    return new File(parts, "phantom-" + side + ".dcm", { type: "application/dicom" });
  }
  document.querySelector(".station-back")?.click();
  await until(() => visible(".station-tools button"), "local viewer button");
  const outcome = {};
  const chooser = ".study input[type=file]";
  let start = performance.now();
  document.querySelector(".station-tools button").click();
  outcome.open = await timed(
    start,
    () => visible(".study") && document.querySelector(chooser),
    "local viewer"
  );
  for (const side of [1024, 2048]) {
    const input = document.querySelector(chooser);
    const transfer = new DataTransfer();
    transfer.items.add(phantom(side));
    input.files = transfer.files;
    start = performance.now();
    input.dispatchEvent(new Event("change", { bubbles: true }));
    outcome["decode" + side] = await timed(
      start,
      () => {
        const canvas = document.querySelector(".viewport canvas");
        return canvas?.width === side && canvas.height === side && visible(".viewport canvas");
      },
      "DICOM " + side
    );
    const pixel = () =>
      document.querySelector(".viewport canvas").getContext("2d").getImageData(0, 0, 1, 1).data[0];
    if (pixel() !== 0) throw new Error("First pixel should be black");
    const center = document.querySelector(".study .windows input");
    center.value = "0";
    start = performance.now();
    center.dispatchEvent(new Event("change", { bubbles: true }));
    outcome["window" + side] = await timed(
      start,
      () => document.querySelector(".windows select").value === "manual",
      "windowing"
    );
    if (pixel() !== 128) throw new Error("Expected gray, got " + pixel());
    start = performance.now();
    document
      .querySelector(".viewport")
      .dispatchEvent(new KeyboardEvent("keydown", { key: "=", bubbles: true }));
    outcome["zoom" + side] = await timed(start, () => text(".zoom-bar output") === "125%", "zoom");
  }
  return outcome;
}

function percentile(values, percent) {
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.ceil((percent / 100) * sorted.length) - 1];
}

// Pool raw observations, not the per-viewport percentiles. Image and search
// timings have different sample counts, so retain n for each metric.
function aggregate(samples, splitSearch = true) {
  const paged = new Set(catalog.filter((entry) => entry.paged).map((entry) => entry.app));
  const metrics = Object.create(null);
  for (const { app, width, round, ...measurements } of samples) {
    for (const [name, value] of Object.entries(measurements)) {
      assert(Number.isFinite(value), "Invalid metric " + name);
      const key =
        splitSearch && name === "search" ? (paged.has(app) ? "pagedSearch" : "localSearch") : name;
      (metrics[key] ??= []).push(value);
    }
  }
  const result = Object.create(null);
  for (const [name, values] of Object.entries(metrics)) {
    result[name] = {
      n: values.length,
      min: Math.min(...values),
      p50: percentile(values, 50),
      p95: percentile(values, 95),
      max: Math.max(...values),
    };
  }
  return result;
}

function report(samples) {
  const groups = new Map();
  for (const sample of samples) {
    const key = sample.app + "-" + sample.width;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(sample);
  }
  const rows = [];
  for (const [key, group] of groups) {
    const row = { key, n: group.length };
    for (const [name, stats] of Object.entries(aggregate(group, false)))
      row[name] = [stats.p50, stats.p95];
    rows.push(row);
  }
  return { rows, totals: aggregate(samples) };
}

async function main() {
  if (process.argv[2] === "--aggregate") {
    const lines = fs.readFileSync(process.argv[3], "utf8").trim().split("\n");
    console.log(JSON.stringify(report(lines.map((line) => JSON.parse(line))), null, 2));
    return;
  }
  assert.equal(
    process.argv.length,
    2,
    "Usage: node scripts/measure-stations.cjs [--aggregate samples.jsonl]"
  );
  const { assets, digest } = readBundle();
  const entries = catalog.filter(
    ({ app }) => !process.env.UI_PERF_APPS || process.env.UI_PERF_APPS.split(",").includes(app)
  );
  const widths = (process.env.UI_PERF_WIDTHS || "1440,390").split(",").map(Number);
  assert(entries.length && widths.every((w) => [1440, 390].includes(w)));
  const { server, begin } = serve(assets);
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const metadata = {
    start: new Date().toISOString(),
    digest,
    size,
    count,
    widths,
    apps: entries.map((item) => item.app),
    browser: browser.version(),
    playwright: require("@playwright/test/package.json").version,
    node: process.version,
    cpu: os.cpus()[0].model,
    cpus: os.cpus().length,
    platform: [os.platform(), os.release(), os.arch()],
    memoryGB: Math.round(os.totalmem() / 2 ** 30),
    loadStart: os.loadavg(),
  };
  const samples = [];
  const filename = path.join(output, "samples.jsonl");
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = "http://127.0.0.1:" + server.address().port;
    console.log(metadata);
    fs.writeFileSync(filename, "");
    for (let round = 1; round <= count; round++)
      for (const width of widths)
        for (const entry of entries) {
          const state = begin(entry);
          const context = await browser.newContext({
            viewport: { width, height: width === 390 ? 844 : 900 },
            serviceWorkers: "block",
          });
          try {
            context.on("page", (tab) =>
              tab.on("pageerror", (err) => state.errors.push(err.message))
            );
            await context.addInitScript(instrumentation);
            const { app, title } = entry;
            const siteUrl = origin + "/apps/" + app + "/";
            const portal = await context.newPage();
            await portal.goto(siteUrl, { waitUntil: "domcontentloaded" });
            const cold = await portal.evaluate(() => window.probe.first);
            await portal.goto(origin + "/#/account", { waitUntil: "domcontentloaded" });
            await portal.locator(".stations").click();
            const link = portal.locator(".app-option").filter({ hasText: title });
            await link.waitFor();
            const opened = context.waitForEvent("page", { timeout: 20000 });
            const started = await link.evaluate((element) => {
              const now = performance.timeOrigin + performance.now();
              element.click();
              return now;
            });
            const page = await opened;
            await page.waitForLoadState("domcontentloaded");
            const ready = await page.evaluate(
              async () => performance.timeOrigin + (await window.probe.first)
            );
            assert.equal(page.url(), siteUrl);
            assert.equal(portal.url(), origin + "/#/account");
            const timings = await page.evaluate(measureQueue, {
              app,
              cold,
              launch: Math.round((ready - started) * 10) / 10,
              target: label(size),
              size,
            });
            const images = app === "imaging" ? await page.evaluate(measureImage) : {};
            assert.equal(state.queueRequests, entry.paged ? 3 : 2);
            assert.deepEqual(state.errors, []);
            const sample = { round, width, app, load: os.loadavg()[0], ...timings, ...images };
            console.log(JSON.stringify(sample));
            samples.push(sample);
            fs.appendFileSync(filename, JSON.stringify(sample) + "\n");
          } catch (error) {
            console.error("Sample", round, width, entry.app, state.queueRequests, state.errors);
            throw error;
          } finally {
            await context.close();
          }
        }
    const summary = {
      metadata: { ...metadata, end: new Date().toISOString(), loadEnd: os.loadavg() },
      ...report(samples),
    };
    fs.writeFileSync(path.join(output, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
    console.log(summary.metadata);
  } finally {
    await browser.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
