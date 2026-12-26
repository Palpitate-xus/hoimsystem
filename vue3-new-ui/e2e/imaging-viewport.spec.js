const { test, expect } = require("@playwright/test");
const { createHash } = require("node:crypto");
const { startSupplyProductionServer } = require("./fixtures/supply-production-entry.cjs");
const { dicom } = require("./fixtures/viewport-dicom.cjs");

const orderId = "55555555-5555-4555-8555-555555555555";
const order = {
  imaging_order_id: orderId,
  patient_id: 12,
  patient_name: "影像测试",
  body_part: "胸部",
  modality: "DR",
  accession_no: "IMG-SYNTH",
  status: 2,
  status_text: "待报告",
};
const assetId = "44444444-4444-4444-8444-444444444444";
const pixels = Buffer.alloc(12);
[-1, 0, 1].forEach((v, i) => pixels.writeInt32LE(v, i * 4));
const metadata = {
  format: "dicom_i32le_v1",
  rows: 1,
  columns: 3,
  frames: 1,
  bits_allocated: 16,
  bits_stored: 12,
  high_bit: 11,
  pixel_representation: 1,
  photometric_interpretation: "MONOCHROME2",
  invert_display: false,
  rescale_slope: 1,
  rescale_intercept: 0,
  window_presets: [],
  voi_lut_function: "LINEAR",
  padding: null,
  valid_min_stored: -1,
  valid_max_stored: 1,
  valid_pixel_count: 3,
};
const asset = {
  patient_id: order.patient_id,
  imaging_order_id: orderId,
  asset_id: assetId,
  image_metadata: metadata,
  status: "ready",
  pixel_hash: createHash("sha256").update(pixels).digest("hex"),
};
let server;
test.beforeAll(async () => {
  server = await startSupplyProductionServer();
});
test.afterAll(async () => {
  await server?.close();
});

async function open(page, { corrupt = false, crossPatient = false, denied = false } = {}) {
  const state = { errors: [], writes: [], external: [], reads: [] };
  page.on("pageerror", (e) => state.errors.push(e.message));
  await page.addInitScript(() =>
    localStorage.setItem("hoim-token", "isolated-image-viewport-test")
  );
  await page.context().route("**/*", (route) => {
    if (new URL(route.request().url()).origin === server.origin) return route.continue();
    state.external.push(route.request().url());
    return route.abort();
  });
  await page.route("**/api/**", (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname;
    let data = [];
    if (path === "/api/userInfo") {
      data = { username: "影像测试", permissions: ["doctor"], avatar: "" };
      if (denied)
        data.authorization = {
          version: "1",
          permission_codes: ["GET /api/imaging/order/list"],
          denied_route_names: [],
          data_scope: "existing",
        };
    } else if (req.method() !== "GET") state.writes.push(path);
    else state.reads.push(path);
    if (path === "/api/events/stream") return route.fulfill({ status: 204, body: "" });
    if (path === "/api/imaging/order/list") data = [order];
    if (path === "/api/imaging/viewer/" + orderId)
      data = { viewer_url: "https://pacs.invalid/view?id=test" };
    if (path === "/api/ai/image-assets") {
      const valid =
        url.searchParams.get("patient_id") === "12" &&
        url.searchParams.get("imaging_order_id") === orderId;
      data = { items: valid ? [crossPatient ? { ...asset, patient_id: 13 } : asset] : [] };
    }
    if (path === "/api/ai/image-assets/" + assetId + "/pixels") {
      return route.fulfill({
        contentType: "application/octet-stream",
        body: corrupt ? Buffer.alloc(12) : pixels,
      });
    }
    if (path === "/api/ai/features")
      data = [
        {
          number: 36,
          key: "imaging_detection",
          name: "医学影像辅助识别",
          scope: "patient",
          engine: "vision",
          category: "diagnostics",
          enabled: true,
          validation_status: "validated",
          inputs: [],
        },
      ];
    if (path === "/api/ai/patients") data = [{ patient_id: 12, label: "影像测试 · #12" }];
    if (path === "/api/ai/image-orders") data = { items: [order] };
    if (path === "/api/ai/image-options") data = { max_bytes: 67108864, max_pixels: 16777216 };
    return route.fulfill({ json: { code: 200, data } });
  });
  await page.goto(server.origin + "/#/lab/imaging");
  await expect(page.getByRole("button", { name: "调阅", exact: true })).toBeVisible();
  return state;
}
function healthy(state) {
  expect(state.errors).toEqual([]);
  expect(state.external).toEqual([]);
  expect(state.writes).toEqual([]);
}

for (const width of [390, 1440])
  test(width + "px 本机 DICOM 预览、调窗和键盘操作不传输文件", async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const state = await open(page);
    await page.getByRole("button", { name: "本机阅片" }).click();
    const dialog = page.getByRole("dialog", { name: "本机阅片" });
    const input = dialog.locator("input[type=file]");
    await input.setInputFiles({ name: "test.dcm", mimeType: "application/dicom", buffer: dicom() });
    const canvas = dialog.getByRole("img", { name: "本机影像" });
    await expect(canvas).toHaveAttribute("width", "3");
    await expect(dialog.getByRole("button", { name: /AI/ })).toHaveCount(0);
    const stage = dialog.getByRole("group", { name: "影像视口" });
    await stage.press("=");
    await expect(dialog.locator("output")).toHaveText("125%");
    await stage.press("ArrowRight");
    await expect(canvas).toHaveAttribute("style", /16px/);
    await stage.press("0");
    await expect(dialog.locator("output")).toHaveText("100%");
    await dialog.getByRole("combobox", { name: "选择灰阶窗" }).selectOption("auto");
    expect(
      await canvas.evaluate((node) =>
        Array.from(node.getContext("2d").getImageData(0, 0, 3, 1).data).filter(
          (value, index) => index % 4 === 0
        )
      )
    ).toEqual([0, 128, 255]);
    await dialog.getByRole("spinbutton", { name: "窗位" }).fill("-14");
    await dialog.getByRole("spinbutton", { name: "窗位" }).press("Tab");
    expect(
      await canvas.evaluate((node) => node.getContext("2d").getImageData(0, 0, 1, 1).data[0])
    ).toEqual(128);
    const dimensions = await dialog
      .locator(".study")
      .evaluate((node) => [node.clientWidth, node.scrollWidth]);
    expect(dimensions[1]).toBeLessThanOrEqual(dimensions[0] + 1);
    const png = await page.evaluate(() => {
      const item = document.createElement("canvas");
      item.width = 32;
      item.height = 24;
      return item.toDataURL().split(",")[1];
    });
    await input.setInputFiles({
      name: "study.png",
      mimeType: "image/png",
      buffer: Buffer.from(png, "base64"),
    });
    await expect(canvas).toHaveAttribute("width", "32");
    await expect(dialog.getByRole("spinbutton", { name: "窗位" })).toHaveCount(0);
    await input.setInputFiles({
      name: "test.dcm",
      mimeType: "application/dicom",
      buffer: dicom({ frames: 2 }),
    });
    await expect(dialog.getByRole("alert")).toContainText("单帧");
    await expect(canvas).toHaveCount(0);
    expect(state.reads.some((path) => path.includes("/image-assets"))).toBe(false);
    healthy(state);
  });

test("已登记原图校验摘要，PACS 手动打开，AI 复核绑定当前申请与原图", async ({ page }) => {
  const state = await open(page);
  await page.getByRole("textbox", { name: "搜索影像申请" }).fill("不匹配");
  await expect(page.getByText("未找到匹配申请")).toBeVisible();
  await page.getByRole("textbox", { name: "搜索影像申请" }).fill("IMG 胸");
  await page.getByRole("button", { name: "调阅", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "影像调阅" });
  await expect(dialog.getByRole("link", { name: /PACS/ })).toHaveAttribute(
    "rel",
    "noopener noreferrer"
  );
  await expect(dialog.getByRole("img", { name: "已登记原图" })).toHaveAttribute("width", "3");
  await expect(dialog.locator("input[type=file]")).toHaveCount(0);
  await dialog.getByRole("button", { name: "AI 复核所选原图" }).click();
  const assistant = page.getByRole("dialog", { name: "影像辅助识别与原像素复核" });
  await expect(assistant).toBeVisible();
  await expect(assistant.getByRole("combobox", { name: "原始影像申请" })).toBeDisabled();
  await expect(assistant).toContainText("原图 44444444");
  healthy(state);
});

for (const [kind, expected] of [
  ["crossPatient", "不一致"],
  ["corrupt", "摘要不符"],
]) {
  test("拒绝显示不匹配的影像 " + kind, async ({ page }) => {
    const state = await open(page, { [kind]: true });
    await page.getByRole("button", { name: "调阅", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "影像调阅" });
    await expect(dialog.getByRole("alert")).toContainText(expected);
    await expect(dialog.locator("canvas")).toHaveCount(0);
    if (kind === "crossPatient")
      expect(state.reads.some((path) => path.endsWith("/pixels"))).toBe(false);
    healthy(state);
  });
}

test("仅有申请列表权限时不发起原图或外链读取", async ({ page }) => {
  const state = await open(page, { denied: true });
  await expect(page.getByRole("button", { name: "AI 原影像复核" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "书写报告" })).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "报告书写" })).toHaveCount(0);
  expect(state.reads.filter((path) => path.startsWith("/api/imaging/"))).toEqual([
    "/api/imaging/order/list",
  ]);
  await page.getByRole("button", { name: "调阅", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "影像调阅" });
  await expect(dialog.getByText("当前没有可调阅的原图")).toBeVisible();
  expect(
    state.reads.some((path) => path.includes("/image-assets") || path.includes("/imaging/viewer"))
  ).toBe(false);
  healthy(state);
});

test("完成检查后可以直接起草首份报告，取消时不写入", async ({ page }) => {
  const state = await open(page);
  await page.getByRole("button", { name: "书写报告", exact: true }).click();
  const report = page.getByRole("dialog", { name: "影像报告书写" });
  await expect(report.getByRole("textbox", { name: "影像所见" })).toHaveValue("");
  await report.getByRole("button", { name: "取消" }).click();
  await expect(report).toBeHidden();
  healthy(state);
});
