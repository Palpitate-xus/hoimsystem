const { test, expect } = require("@playwright/test");
const {
  setupEmptyPage,
  startEmptyBackend,
  startEmptyProductionServer,
} = require("./fixtures/page-layout-empty.cjs");
const { expectHealthyState, settledWorkspace } = require("./fixtures/ui-layout-measurements.cjs");

test.describe.configure({ mode: "default" });
test.setTimeout(120000);
let server, backend;
test.beforeAll(async () => {
  [server, backend] = await Promise.all([startEmptyProductionServer(), startEmptyBackend()]);
});
test.afterAll(async () => {
  await Promise.all([server?.close(), backend?.close()]);
  expect(server?.unhandled).toEqual([]);
});

const cases = ["甲", "乙"].map((label, i) => ({
  patient_id: 701 + i,
  patient_name: "工作站患者" + label,
  uuid: "11111111-1111-4111-8111-00000000000" + i,
  registration_uuid: "22222222-2222-4222-8222-00000000000" + i,
  consultation_time: "2026-12-26 09:12:00",
  symptom: "主诉" + label,
  result: "待核实",
  admission_id: "33333333-3333-4333-8333-00000000000" + i,
  admission_no: "ZY-10" + i,
  admission_diagnosis: "入院记录" + label,
  bed_no: "C0" + (i + 1),
  ward_name: "测试病区",
  doctor_name: "合成医生",
  order_id: "order-" + i,
  execution_id: "execution-" + i,
  item_names: "执行项目" + label,
  items: [{ item_name: "医嘱项目" + label }],
  category_text: "医嘱" + label,
  record_id: "record-" + i,
  record_type_text: "病历" + label,
  status: 0,
}));

const orderPath = "/api/inpatientOrder/getList";
const populatedLists = [
  orderPath,
  "/api/structuredMedicalRecord/getList",
  "/api/inpatientOrder/getExecutionList",
];
const activityPaths = [
  ...populatedLists,
  "/api/progressNote/getList",
  "/api/wardRound/getList",
  "/api/nursingRecord/getList",
  "/api/temperatureRecord/getList",
];

// Only replace the clinical rows. userInfo, role policy and menu guards come
// from the isolated application. The base fixture blocks unplanned writes.
async function openStation(page, app, { changedVisit = false, delayedOrder } = {}) {
  const state = await setupEmptyPage(page, server, backend, app === "nursing" ? "nurse" : "doctor");
  await page.route("**/api/station/context", (route) =>
    route.fulfill({ json: { code: 200, data: { kinds: {}, tasks: [], events: [] } } })
  );
  const calls = [];
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    const admission = searchParams.get("admission_id");
    const reply = (data) => route.fulfill({ json: { code: 200, data } });
    if (pathname === "/api/medicalRecord/detail" && request.method() === "POST") {
      const id = request.postDataJSON().medical_record_id;
      calls.push({ pathname, id });
      return reply(cases.find((item) => item.uuid === id));
    }
    if (pathname === "/api/ai/context" && request.method() === "POST") {
      const body = request.postDataJSON();
      calls.push({ pathname, body });
      return reply({
        context: { scope: "patient", selected_patient: body.patient_id, missing_data: [] },
        evidence: [],
      });
    }
    if (request.method() !== "GET") return route.fallback();
    calls.push({ pathname, admission });
    if (pathname === "/api/medicalRecord/getList") {
      if (changedVisit && calls.filter((c) => c.pathname === pathname).length > 1) {
        return reply([cases[0], { ...cases[1], patient_id: 999 }]);
      }
      return reply(cases);
    }
    if (pathname === "/api/admission/getInpatientList") return reply(cases);
    if (activityPaths.includes(pathname)) {
      if (delayedOrder && pathname === orderPath && admission === cases[0].admission_id)
        await delayedOrder;
      const rows = cases.filter((item) => item.admission_id === admission);
      return reply(populatedLists.includes(pathname) ? rows : []);
    }
    if (pathname === "/api/ai/features")
      return reply([
        {
          key: "patient_summary",
          number: 1,
          name: "患者全景摘要",
          category: "records",
          scope: "patient",
          engine: "llm",
          enabled: true,
          validation_status: "validated",
          allowed_roles: ["doctor"],
          inputs: ["本次住院"],
          deliverables: ["摘要"],
          source_reference_keys: ["admission_id"],
        },
      ]);
    if (pathname === "/api/ai/patients")
      return reply(
        cases.map((item) => ({ patient_id: item.patient_id, label: item.patient_name }))
      );
    if (pathname === "/api/ai/encounters")
      return reply(
        cases
          .filter((item) => String(item.patient_id) === searchParams.get("patient_id"))
          .map((item) => ({
            encounter_ref: item.admission_id,
            kind: "inpatient",
            label: item.admission_no,
          }))
      );
    return route.fallback();
  });
  await page.goto(server.origin + "/apps/" + app + "/");
  await expect(page.locator(".station-item")).toHaveCount(2);
  return { state, calls };
}

async function selectItem(page, item) {
  await page.locator(".station-item").filter({ hasText: item.patient_name }).click();
  const detail = page.locator(".station-detail");
  await expect(detail).toContainText(item.patient_name);
  return detail;
}

async function checkDestination(page, app, path, state) {
  await expect(page).toHaveURL(server.origin + "/apps/" + app + "/#" + path);
  await settledWorkspace(page, state);
  const history = await page.evaluate(() => JSON.stringify(window.history.state));
  for (const item of cases) {
    for (const value of [
      item.uuid,
      item.registration_uuid,
      item.admission_id,
      item.patient_name,
      item.admission_no,
    ]) {
      expect(history).not.toContain(value);
    }
  }
  expectHealthyState(state);
}

test("门诊工作站打开所选就诊的病历详情", async ({ page }) => {
  const { state, calls } = await openStation(page, "outpatient");
  const detail = await selectItem(page, cases[1]);
  await detail.getByRole("button", { name: "查看病历", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "病历详情" });
  await expect(dialog).toContainText(cases[1].symptom);
  await expect(dialog).toContainText(cases[1].patient_name);
  expect(calls.filter((c) => c.id).map((c) => c.id)).toEqual([cases[1].uuid]);
  await checkDestination(page, "outpatient", "/doctor/medicalRecord", state);
});

test("门诊工作站发现目标记录已变更患者时不读取详情", async ({ page }) => {
  const { state, calls } = await openStation(page, "outpatient", { changedVisit: true });
  const detail = await selectItem(page, cases[1]);
  await detail.getByRole("button", { name: "查看病历", exact: true }).click();
  await expect(page.getByText("所选记录已变化，请重新选择", { exact: true })).toBeVisible();
  await checkDestination(page, "outpatient", "/doctor/medicalRecord", state);
  await expect(page.getByRole("dialog", { name: "病历详情" })).toHaveCount(0);
  expect(calls.filter((c) => c.id)).toEqual([]);
});

for (const [app, action, destination, expected] of [
  ["inpatient", "打开住院病历", "emr", "病历乙"],
  ["inpatient", "查看医嘱", "inpatientOrder", "医嘱乙"],
  ["nursing", "查看执行单与护理记录", "nursingStation", "执行项目乙"],
]) {
  test(action + "时按住院记录定位患者并重新校验授权列表", async ({ page }) => {
    const { state, calls } = await openStation(page, app);
    const detail = await selectItem(page, cases[1]);
    await detail.getByRole("button", { name: action, exact: true }).click();
    await expect(page.locator(".workspace-sidebar .current-row")).toContainText(
      cases[1].patient_name
    );
    await expect(page.locator(".workspace-main")).toContainText(expected);
    await checkDestination(page, app, "/inpatient/" + destination, state);
    const sources = calls.filter((c) => c.pathname === "/api/admission/getInpatientList");
    expect(sources).toHaveLength(2);
    const worklist = calls
      .slice(calls.indexOf(sources[1]) + 1)
      .filter((c) => activityPaths.includes(c.pathname));
    expect(worklist.length).toBeGreaterThan(0);
    expect([...new Set(worklist.map((c) => c.admission))]).toEqual([cases[1].admission_id]);
  });
}

async function checkContext(page, calls, item) {
  const panel = page.locator(".ai-floating-panel");
  await expect(panel.getByRole("combobox", { name: "患者", exact: true })).toBeDisabled();
  await panel.getByRole("button", { name: "查看本次资料", exact: true }).click();
  const preview = page.getByRole("dialog", { name: "本次提供给 AI 的患者资料", exact: true });
  await expect(preview).toBeVisible();
  expect(calls.filter((call) => call.pathname === "/api/ai/context").at(-1).body).toEqual({
    feature_key: "patient_summary",
    patient_id: item.patient_id,
    encounter_ref: item.admission_id,
    source_refs: { admission_id: item.admission_id },
  });
  await preview.locator(".el-dialog__headerbtn").click();
  await expect(preview).toBeHidden();
}

test("住院工作站切换患者清除助手草稿并丢弃迟到医嘱", async ({ page }) => {
  let release;
  const delayedOrder = new Promise((resolve) => {
    release = resolve;
  });
  try {
    const { state, calls } = await openStation(page, "inpatient", { delayedOrder });
    const first = await selectItem(page, cases[0]);
    await expect
      .poll(() =>
        calls.some((c) => c.pathname === orderPath && c.admission === cases[0].admission_id)
      )
      .toBe(true);
    const panel = page.locator(".ai-floating-panel");
    const question = panel.getByRole("textbox", { name: "补充资料或问题", exact: true });
    await first.getByRole("button", { name: "查房前摘要", exact: true }).click();
    await checkContext(page, calls, cases[0]);
    const draft = "PRIVATE_HANDOFF_DRAFT_A";
    await question.fill(draft);
    await panel.getByRole("button", { name: "最小化AI助手" }).click();
    const second = await selectItem(page, cases[1]);
    await expect(panel).toHaveCount(0);
    await expect(second).toContainText("医嘱项目乙");
    const lateOrder = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.pathname === orderPath && url.searchParams.get("admission_id") === cases[0].admission_id
      );
    });
    release();
    expect((await lateOrder).ok()).toBe(true);
    await settledWorkspace(page, state);
    await expect(second).not.toContainText("医嘱项目甲");
    await expect(second).toContainText("医嘱项目乙");
    await second.getByRole("button", { name: "查房前摘要", exact: true }).click();
    await checkContext(page, calls, cases[1]);
    await expect(question).not.toHaveValue(new RegExp(draft));
    expectHealthyState(state);
  } finally {
    release();
  }
});
