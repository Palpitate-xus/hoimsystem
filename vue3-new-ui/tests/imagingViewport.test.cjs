const test = require("node:test");
const assert = require("node:assert/strict");
const { dicom } = require("../e2e/fixtures/viewport-dicom.cjs");

const parser = import("../src/apps/imaging/localDicom.js");
const buffer = (body) => Uint8Array.from(body).buffer;

test("local DICOM strips unused high bits, sign extends and only returns image display fields", async () => {
  const { localDicom } = await parser;
  const { pixels, metadata } = localDicom(buffer(dicom()));
  assert.deepEqual([...pixels], [-2, 0, 2]);
  assert.equal(metadata.rescale_intercept, -10);
  assert.equal(metadata.rescale_slope, 2);
  assert.deepEqual(metadata.window_presets, [
    { center: 0, width: 4 },
    { center: 2, width: 8 },
  ]);
  assert.ok(!JSON.stringify(metadata).includes("SYNTHETIC"));
});

test("native implicit VR and odd byte padding preserve the three actual samples", async () => {
  const { localDicom } = await parser;
  const { pixels } = localDicom(buffer(dicom({ implicit: true, bits: 8 })));
  assert.deepEqual([...pixels], [0, 5, 255]);
});

test("local reader rejects unsupported syntax, duplicate tags, multi-frame, LUTs, short pixels and trailing bytes", async () => {
  const { localDicom } = await parser;
  for (const item of [
    dicom({ frames: 2 }),
    dicom({ extra: [[0x00409096, "SQ", ""]] }),
    dicom({ syntax: "1.2.840.10008.1.2.4.50" }),
    dicom({ extra: [[0x00280010, "US", 1]] }),
    dicom({ extra: [[0x00283010, "SQ", ""]] }),
    dicom({ data: [1, 2] }),
    dicom({ bits: 8, data: [1, 2, 3, 4] }),
    dicom().subarray(0, -1),
    Buffer.concat([dicom(), Buffer.alloc(1)]),
  ]) {
    assert.throws(() => localDicom(buffer(item)));
  }
});

test("PACS and film links require HTTPS and never accept embedded credentials", async () => {
  const { externalViewer } = await import("../src/apps/imaging/sources.js");
  assert.equal(externalViewer("https://pacs.example.org/view/12").host, "pacs.example.org");
  for (const address of [
    "data:text/plain,test",
    "javascript:alert(1)",
    "http://pacs.invalid",
    "//pacs.invalid",
    "https://user:secret@pacs.invalid",
    "https://bad host.invalid",
    "https:///pacs.invalid",
  ]) {
    assert.equal(externalViewer(address), null);
  }
});

test("unusable sources are skipped, wrong patients, wrong orders and path fragments are rejected", async () => {
  const { imagesForOrder } = await import("../src/apps/imaging/sources.js");
  const order = { patient_id: 1, imaging_order_id: "exam_1" };
  const asset = { ...order, status: "withdrawn", asset_id: "i_001" };
  assert.deepEqual(imagesForOrder([asset], order), []);
  for (const invalid of [
    { patient_id: 2 },
    { imaging_order_id: "exam_2" },
    { asset_id: "../../asset" },
  ]) {
    assert.throws(() => imagesForOrder([{ ...asset, ...invalid }], order));
  }
});

test("raster preflight rejects oversized dimensions before decoding", async () => {
  const { rasterPreview } = await import("../src/apps/imaging/sources.js");
  const png = Buffer.alloc(24);
  png.writeUInt32BE(0x89504e47, 0);
  png.writeUInt32BE(0x0d0a1a0a, 4);
  png.writeUInt32BE(0x49484452, 12);
  png.writeUInt32BE(65000, 16);
  png.writeUInt32BE(65000, 20);
  await assert.rejects(rasterPreview(buffer(png)), /尺寸超出/);
});
