const { test, expect } = require("@playwright/test");
const {
  setupEmptyPage,
  startEmptyBackend,
  startEmptyProductionServer,
} = require("./fixtures/page-layout-empty.cjs");
const { expectHealthyState, settledWorkspace } = require("./fixtures/ui-layout-measurements.cjs");

test.describe.configure({ mode: "default" });
test.setTimeout(90000);
let server, backend;
test.beforeAll(async () => {
  [server, backend] = await Promise.all([startEmptyProductionServer(), startEmptyBackend()]);
});
test.afterAll(async () => {
  await Promise.all([server?.close(), backend?.close()]);
  expect(server?.unhandled).toEqual([]);
});

const record = {
  patient_id: 703,
  patient_name: "合成患者",
  uuid: "RX-54",
  registration_uuid: "REG-32",
  admission_id: "ADM-3",
  admission_no: "ZY-101",
  bed_no: "08",
  ward_name: "测试病区",
  check_name: "检验项目",
  id: "LAB-31",
  audit_status: 1,
  imaging_order_id: "IMG-36",
  accession_no: "AC-36",
  modality: "CT",
  body_part: "胸部",
  status: 1,
};
const cases = [
  [
    "outpatient",
    "doctor",
    "medicalRecord/getList",
    26,
    "record_quality",
    "records",
    "核对病历缺项",
    { record_id: record.uuid },
    record.registration_uuid,
  ],
  [
    "inpatient",
    "doctor",
    "admission/getInpatientList",
    24,
    "progress_note",
    "records",
    "起草病程记录",
    { admission_id: record.admission_id },
    record.admission_id,
  ],
  [
    "nursing",
    "nurse",
    "admission/getInpatientList",
    47,
    "handover_summary",
    "inpatient",
    "整理交班重点",
    { admission_id: record.admission_id },
    record.admission_id,
  ],
  [
    "laboratory",
    "lab_technician",
    "labResult/getList",
    31,
    "lab_interpretation",
    "diagnostics",
    "梳理检验结果",
    { lab_result_id: record.id },
  ],
  [
    "pharmacy",
    "pharmacist",
    "pharmacy/dispenseList",
    13,
    "interaction_review",
    "pharmacy",
    "核查相互作用",
    { prescription_id: record.uuid },
  ],
  [
    "imaging",
    "lab_technician",
    "imaging/order/list",
    36,
    "imaging_detection",
    "diagnostics",
    "复核原始影像",
    { imaging_order_id: record.imaging_order_id },
  ],
];

for (const [app, role, source, number, key, category, action, refs, encounter] of cases) {
  test(action + "带入当前记录，不会自动发起生成", async ({ page }) => {
    const state = await setupEmptyPage(page, server, backend, role);
    await page.route("**/api/station/context", (route) =>
      route.fulfill({ json: { code: 200, data: { kinds: {}, tasks: [], events: [] } } })
    );
    const previews = [],
      images = [];
    const payloads = {
      [source]: [record],
      "inpatientOrder/getList": [],
      "inpatientOrder/getExecutionList": [],
      "ai/features": [
        {
          number,
          key,
          category,
          name: action,
          scope: "patient",
          engine: app === "imaging" ? "vision" : "llm",
          enabled: true,
          validation_status: "validated",
          allowed_roles: [role],
          inputs: [],
          deliverables: [],
          source_reference_keys: Object.keys(refs),
        },
      ],
      "ai/patients": [{ patient_id: record.patient_id, label: record.patient_name }],
      "ai/encounters": encounter
        ? [
            {
              encounter_ref: encounter,
              kind: app === "outpatient" ? "outpatient" : "inpatient",
              label: encounter,
            },
          ]
        : [],
      "ai/prescriptions": [{ prescription_id: record.uuid, label: "处方 54" }],
      "ai/image-orders": { items: [record] },
      "ai/image-options": { max_bytes: 67108864, max_pixels: 16777216 },
      "ai/image-assets": { items: [], truncated: false },
    };
    await page.route("**/api/**", (route) => {
      const request = route.request(),
        url = new URL(request.url()),
        path = url.pathname.slice(5);
      if (path === "ai/context" && request.method() === "POST") {
        previews.push(request.postDataJSON());
        return route.fulfill({
          json: {
            code: 200,
            data: {
              context: { scope: "patient", selected_patient: record.patient_id, missing_data: [] },
              evidence: [],
            },
          },
        });
      }
      if (request.method() !== "GET" || !Object.hasOwn(payloads, path)) return route.fallback();
      if (path === "ai/image-assets") images.push(Object.fromEntries(url.searchParams));
      return route.fulfill({ json: { code: 200, data: payloads[path] } });
    });
    await page.goto(server.origin + "/apps/" + app + "/");
    await settledWorkspace(page, state);
    await page.locator(".station-item").click({ timeout: 10000 });
    await page.getByRole("button", { name: action, exact: true }).click({ timeout: 10000 });
    const panel = page.locator(".ai-floating-panel");
    await expect(panel.getByRole("combobox", { name: "患者", exact: true })).toBeDisabled({
      timeout: 10000,
    });
    if (app === "imaging") {
      await expect(panel.getByRole("combobox", { name: "原始影像申请" })).toBeDisabled();
      await expect
        .poll(() => images.at(-1))
        .toMatchObject({ patient_id: "703", imaging_order_id: "IMG-36" });
    } else {
      await expect(panel.getByRole("textbox", { name: "补充资料或问题" })).not.toHaveValue("");
      await panel
        .getByRole("button", { name: "查看本次资料", exact: true })
        .click({ timeout: 10000 });
      await expect
        .poll(() => previews.at(-1))
        .toEqual({
          feature_key: key,
          patient_id: record.patient_id,
          ...(encounter ? { encounter_ref: encounter } : {}),
          source_refs: refs,
        });
    }
    expectHealthyState(state);
  });
}
