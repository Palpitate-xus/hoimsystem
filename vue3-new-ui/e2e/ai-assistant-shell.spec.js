const { test, expect } = require("@playwright/test");
const {
  startCodingProductionServer,
  actual: coding,
} = require("./fixtures/coding-production-entry.cjs");
const { dashboardOverview, overviewPath } = require("./fixtures/dashboard-cockpit.cjs");

let server;
const recordPath = "/doctor/medicalRecord";
const patients = [
  { patient_id: 901, label: "浮窗病例甲" },
  { patient_id: 902, label: "浮窗病例乙" },
];
const records = patients.map((patient, index) => ({
  uuid: `11111111-1111-4111-8111-00000000000${index + 1}`,
  registration_uuid: `22222222-2222-4222-8222-00000000000${index + 1}`,
  patient_id: patient.patient_id,
  patient_name: patient.label,
  consultation_time: "2026-11-03 09:00:00",
  symptom: `原病历资料${index + 1}`,
  result: "原记录待复核",
  status: 0,
}));
const inpatients = patients.map((patient, index) => ({
  patient_id: patient.patient_id,
  patient_name: patient.label,
  admission_id: `44444444-4444-4444-8444-00000000000${index + 1}`,
  doctor_id: 73,
  bed_no: `A0${index + 1}`,
  admission_no: `SHELL-${index + 1}`,
  admission_diagnosis: `原住院资料${index + 1}`,
}));
const features = ["patient_summary", "record_quality"].map((key, index) => ({
  key,
  number: index + 1,
  name: index ? "病历质量核查" : "患者全景摘要",
  category: "records",
  scope: "patient",
  engine: "llm",
  enabled: true,
  inputs: ["明确所选记录"],
  deliverables: ["复核草稿"],
  source_reference_keys: ["record_id"],
  allowed_roles: ["doctor", "super_admin"],
  validation_status: "validated",
}));

test.beforeAll(async () => {
  server = await startCodingProductionServer();
});
test.afterAll(async ({}, info) => {
  try {
    expect(server.unhandled).toEqual([]);
  } finally {
    await server.close();
    await info.attach("assistant-shell-cleanup", {
      body: JSON.stringify({
        static_closed: !server.listening,
        unhandled: server.unhandled,
        dist_manifest: server.manifest,
      }),
      contentType: "application/json",
    });
  }
});
test.afterEach(async ({ page }, info) => {
  const state = page.__assistantShellState;
  if (!state) return;
  for (const release of Object.values(state.releases)) release();
  if (info.status !== info.expectedStatus) {
    await info.attach("assistant-shell-diagnostic", {
      body: JSON.stringify({
        ...state,
        releases: Object.keys(state.releases),
        text: await page
          .locator("body")
          .innerText()
          .catch(() => ""),
      }),
      contentType: "application/json",
    });
    await info.attach("assistant-shell", {
      body: await page.screenshot({ fullPage: true }),
      contentType: "image/png",
    });
  }
  expect(state.errors).toEqual([]);
  expect(state.console_errors).toEqual([]);
  expect(state.asset_failures).toEqual([]);
  expect(state.external).toEqual([]);
  expect(state.unexpected).toEqual([]);
  expect(state.business_writes).toEqual([]);
});

// The UI and assets are the canonical production build. Only the explicit API
// packets below are synthetic; every other request fails the test.
async function session(
  page,
  { role = "doctor", authorization, path = recordPath, width = 1440, workflow = false } = {}
) {
  const state = {
    calls: [],
    errors: [],
    console_errors: [],
    asset_failures: [],
    external: [],
    unexpected: [],
    business_writes: [],
    releases: {},
    completed: [],
    runs: {},
    sequence: 0,
  };
  page.__assistantShellState = state;
  page.on("pageerror", (error) => state.errors.push(error.message));
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      !/ResizeObserver loop (?:limit exceeded|completed with undelivered notifications)/i.test(
        message.text()
      )
    )
      state.console_errors.push(message.text());
  });
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (
      url.origin === server.origin &&
      !url.pathname.startsWith("/api/") &&
      response.status() >= 400
    )
      state.asset_failures.push({ path: url.pathname, status: response.status() });
  });
  await page.setViewportSize({ width, height: width < 768 ? 844 : 1000 });
  await page.addInitScript(() => {
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem("hoim-token", "synthetic-assistant-shell-session");
  });
  await page.context().route("**/*", (route) => {
    if (new URL(route.request().url()).origin === server.origin) return route.continue();
    state.external.push(route.request().url());
    return route.abort("blockedbyclient");
  });
  await page.route("**/api/**", async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      pathname = url.pathname,
      method = request.method();
    const call = {
      method,
      path: pathname,
      query: Object.fromEntries(url.searchParams),
      body: request.postData() ? request.postDataJSON() : undefined,
    };
    state.calls.push(call);
    let data;
    if (pathname === "/api/userInfo" && method === "POST")
      data = {
        username: "浮窗合成医生",
        permissions: role === "super_admin" ? ["super_admin", "admin"] : [role],
        avatar: "",
        ...(authorization ? { authorization } : {}),
      };
    else if (pathname === "/api/events/stream" && method === "GET")
      return route.fulfill({ status: 204, body: "" });
    else if (pathname === overviewPath && method === "GET") data = dashboardOverview();
    else if (pathname === "/api/medicalRecord/getList" && method === "GET")
      data = structuredClone(records);
    else if (pathname === "/api/medicalRecord/detail" && method === "POST") {
      data = structuredClone(records.find((item) => item.uuid === call.body.medical_record_id));
      delete data.registration_uuid;
    } else if (pathname === "/api/patientManagement/getList" && method === "GET")
      data = patients.map((item) => ({ id: item.patient_id, name: item.label }));
    else if (pathname === "/api/doctorScheduleManagement/getList" && method === "GET") data = [];
    else if (pathname === "/api/admission/getInpatientList" && method === "GET" && workflow)
      data = structuredClone(inpatients);
    else if (
      [
        "/api/inpatientOrder/getList",
        "/api/structuredMedicalRecord/getList",
        "/api/progressNote/getList",
        "/api/wardRound/getList",
      ].includes(pathname) &&
      method === "GET" &&
      workflow
    )
      data = [];
    else if (pathname === "/api/ai/features" && method === "GET")
      data = workflow
        ? [
            ...features,
            { ...features[0], key: "clinical_consistency", name: "临床一致性复核", number: 3 },
          ].map((item) => ({ ...item, source_reference_keys: ["record_id", "admission_id"] }))
        : structuredClone(features);
    else if (pathname === "/api/ai/patients" && method === "GET") data = structuredClone(patients);
    else if (pathname === "/api/ai/encounters" && method === "GET")
      data = (
        workflow
          ? inpatients.map((item) => ({ ...item, registration_uuid: item.admission_id }))
          : records
      )
        .filter((item) => String(item.patient_id) === call.query.patient_id)
        .map((item) => ({
          encounter_ref: item.registration_uuid,
          label: `门诊 · ${item.patient_name}`,
          kind: "outpatient",
        }));
    else if (pathname === "/api/ai/context" && method === "POST")
      data = {
        context: { scope: "patient", selected_patient: call.body.patient_id, missing_data: [] },
        evidence: [],
      };
    else if (pathname === "/api/ai/runs" && method === "POST") {
      const run_id = `33333333-3333-4333-8333-${String(++state.sequence).padStart(12, "0")}`;
      data = {
        run_id,
        feature_key: call.body.feature_key,
        feature_name: "浮窗合成任务",
        patient_id: call.body.patient_id,
        encounter_ref: call.body.encounter_ref,
        status: "queued",
      };
      state.runs[run_id] = {
        ...data,
        status: "succeeded",
        prompt_version: 1,
        provider_revision: 1,
        result: {
          summary: `仅患者${call.body.patient_id}的合成结果`,
          sections: [
            { title: "原记录", content: `PRIVATE_RESULT_${call.body.patient_id}`, source_ids: [] },
          ],
          warnings: [],
          missing_data: state.missingData || [],
        },
        evidence: [],
      };
    } else if (pathname === "/api/ai/runs" && method === "GET") data = [];
    else if (
      pathname.startsWith("/api/ai/runs/") &&
      method === "GET" &&
      state.runs[pathname.split("/").at(-1)]
    )
      data = state.runs[pathname.split("/").at(-1)];
    else if (pathname === "/api/ai/admin/features" && method === "GET")
      data = coding.admin_features.data;
    else if (pathname === "/api/ai/admin/providers" && method === "GET")
      data = coding.providers.data;
    else if (
      ["/api/ai/admin/knowledge", "/api/ai/admin/grants", "/api/ai/admin/audit"].includes(
        pathname
      ) &&
      method === "GET"
    )
      data = [];
    else {
      state.unexpected.push(call);
      if (method !== "GET" && !pathname.startsWith("/api/ai/")) state.business_writes.push(call);
      return route.fulfill({
        status: 599,
        json: { detail: "No explicit assistant-shell fixture endpoint" },
      });
    }
    const held = state.hold?.(call);
    if (held)
      await new Promise((resolve) => {
        state.releases[held] = resolve;
      });
    try {
      await route.fulfill({ json: { code: 200, msg: "Synthetic assistant-shell fixture", data } });
    } finally {
      if (held) state.completed.push(held);
    }
  });
  await page.goto(server.origin + "/#" + path);
  await page.waitForLoadState("networkidle");
  await expect.poll(() => state.calls.some((call) => call.path === "/api/userInfo")).toBe(true);
  if (!(path === "/ai/manage" && role !== "super_admin"))
    await expect(page.locator(".app-main-container > .app-main-height")).toHaveCount(1);
  return state;
}

const launcher = (page) => page.getByRole("button", { name: "打开AI助手", exact: true });
const panel = (page) => page.locator(".ai-floating-panel");
const question = (root) => root.getByRole("textbox", { name: "补充资料或问题", exact: true });
const generate = (root) => root.getByRole("button", { name: "生成辅助建议", exact: true });
const aiCalls = (state) => state.calls.filter((call) => call.path.startsWith("/api/ai/"));
const submissions = (state) =>
  state.calls.filter((call) => call.path === "/api/ai/runs" && call.method === "POST");
async function open(page) {
  await launcher(page).click();
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).getByRole("combobox", { name: "AI 功能", exact: true })).toBeVisible();
  await expect(panel(page).locator(".el-loading-mask:visible")).toHaveCount(0);
  return panel(page);
}
async function openRecord(page, index = 0) {
  // The nonmodal window may cover a row's rightmost actions. Minimize through
  // its real control so the next record is selected exactly as a user would.
  if (await panel(page).isVisible())
    await panel(page).getByRole("button", { name: "最小化AI助手", exact: true }).click();
  const button = page
    .getByRole("row")
    .filter({ hasText: records[index].patient_name })
    .getByRole("button", { name: "检查病历", exact: true });
  await button.click();
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).getByRole("combobox", { name: "患者", exact: true })).toBeDisabled();
  await expect(question(panel(page))).toBeVisible();
  await expect(generate(panel(page))).toBeEnabled();
  return { root: panel(page), button };
}
async function choosePatient(page, root, index) {
  const select = root.getByRole("combobox", { name: "患者", exact: true });
  await select.press("ArrowDown");
  const options = page.locator('[id="' + (await select.getAttribute("aria-controls")) + '"]');
  await options.getByRole("option", { name: patients[index].label, exact: true }).click();
}
async function expectInsideViewport(root, width, height) {
  const box = await root.boundingBox();
  expect(box).not.toBeNull();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(height + 1);
  expect(await root.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
}
async function noPersistedContext(page, sentinels) {
  const stored = await page.evaluate(() =>
    JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } })
  );
  for (const value of sentinels) expect(stored).not.toContain(String(value));
}

for (const width of [1440, 390]) {
  test(`${width}px closed global assistant is lazy; one real launcher opens an in-viewport nonmodal panel`, async ({
    page,
  }, info) => {
    const state = await session(page, { width });
    await expect(launcher(page)).toHaveCount(1);
    await expect(panel(page)).toHaveCount(0);
    await expect(page.locator(".ai-assistant")).toHaveCount(0);
    expect(aiCalls(state)).toEqual([]);
    const icon = launcher(page).locator("svg");
    await expect(icon).toBeVisible();
    expect(
      await icon.evaluate((node) => node.getBBox().width > 0 && node.getBBox().height > 0)
    ).toBe(true);
    await expectInsideViewport(launcher(page), width, width < 768 ? 844 : 1000);
    const root = await open(page);
    await expect(root).toHaveAttribute("role", "dialog");
    await expect(root).toHaveAttribute("aria-label", "AI助手");
    await expect(root).toHaveAttribute("aria-modal", "false");
    await expect(page.locator(".ai-assistant")).toHaveCount(1);
    await expect(page.locator(".el-drawer:visible")).toHaveCount(0);
    await expectInsideViewport(root, width, width < 768 ? 844 : 1000);
    expect(aiCalls(state).every((call) => call.method === "GET")).toBe(true);
    await info.attach("assistant-shell-open", {
      body: await page.screenshot({ fullPage: true }),
      contentType: "image/png",
    });
  });

  test(`${width}px assistant minimizes without losing the draft; close destroys it and expansion stays in the viewport`, async ({
    page,
  }) => {
    const state = await session(page, { width });
    const root = await open(page);
    await question(root).fill("PRIVATE_MINIMIZED_DRAFT_901");
    const count = aiCalls(state).length;
    await root.getByRole("button", { name: "最小化AI助手", exact: true }).click();
    await expect(root).toBeHidden();
    await expect(page.locator(".ai-assistant")).toHaveCount(1);
    await page.getByRole("button", { name: "恢复AI助手", exact: true }).click();
    await expect(root).toBeVisible();
    await expect(question(root)).toHaveValue("PRIVATE_MINIMIZED_DRAFT_901");
    expect(aiCalls(state)).toHaveLength(count);
    const expand = root.getByRole("button", { name: "展开AI助手", exact: true });
    if (width >= 768) {
      await expand.click();
      await expect(root.getByRole("button", { name: "收起AI助手", exact: true })).toBeVisible();
    } else await expect(expand).toBeHidden();
    await expectInsideViewport(root, width, width < 768 ? 844 : 1000);
    await root.getByRole("button", { name: "关闭AI助手", exact: true }).click();
    await expect(root).toHaveCount(0);
    await expect(page.locator(".ai-assistant")).toHaveCount(0);
    await open(page);
    await expect(question(panel(page))).toHaveValue("");
    await noPersistedContext(page, ["PRIVATE_MINIMIZED_DRAFT_901"]);
    expect(submissions(state)).toEqual([]);
  });
}

test("native launcher supports keyboard opening; Escape is local to the nonmodal panel and restores opener focus", async ({
  page,
}) => {
  const state = await session(page);
  await launcher(page).focus();
  await page.keyboard.press("Enter");
  await expect(panel(page)).toBeVisible();
  await expect
    .poll(() => panel(page).evaluate((node) => node.contains(document.activeElement)))
    .toBe(true);
  const search = page.getByPlaceholder("搜索患者姓名", { exact: true });
  await search.focus();
  await page.keyboard.press("Escape");
  await expect(panel(page)).toBeVisible();
  await question(panel(page)).focus();
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(launcher(page)).toBeFocused();
  await page.keyboard.press("Space");
  await expect(panel(page)).toBeVisible();
  expect(submissions(state)).toEqual([]);
});

test("business record buttons replace the same assistant with an exact fresh patient, encounter and source snapshot", async ({
  page,
}) => {
  const state = await session(page);
  const first = await openRecord(page, 0);
  await question(first.root).fill("PRIVATE_OLD_QUESTION_901");
  await generate(first.root).click();
  await expect(first.root.getByLabel("AI任务结果", { exact: true })).toContainText(
    "PRIVATE_RESULT_901"
  );
  expect(submissions(state)[0].body).toEqual({
    feature_key: "record_quality",
    patient_id: 901,
    encounter_ref: records[0].registration_uuid,
    input: { record_id: records[0].uuid, question: "PRIVATE_OLD_QUESTION_901" },
    preview: false,
  });
  const second = await openRecord(page, 1);
  await expect(panel(page)).toHaveCount(1);
  await expect(page.locator(".ai-assistant")).toHaveCount(1);
  await expect(question(second.root)).toHaveValue("");
  await expect(second.root.getByLabel("AI任务结果", { exact: true })).toHaveCount(0);
  await expect(second.root).not.toContainText("PRIVATE_RESULT_901");
  await generate(second.root).click();
  await expect(second.root.getByLabel("AI任务结果", { exact: true })).toContainText(
    "PRIVATE_RESULT_902"
  );
  expect(submissions(state)[1].body).toEqual({
    feature_key: "record_quality",
    patient_id: 902,
    encounter_ref: records[1].registration_uuid,
    input: { record_id: records[1].uuid, question: "" },
    preview: false,
  });
  await noPersistedContext(page, [
    "PRIVATE_OLD_QUESTION_901",
    "PRIVATE_RESULT_901",
    "PRIVATE_RESULT_902",
    records[0].uuid,
    records[1].uuid,
  ]);
});

test("a business entry replaces an already open generic assistant instead of creating a second drawer", async ({
  page,
}) => {
  const state = await session(page);
  const generic = await open(page);
  await question(generic).fill("PRIVATE_GENERIC_INPUT");
  const { root } = await openRecord(page, 1);
  await expect(root).toHaveAttribute("aria-label", "病历核查与诊疗参考");
  await expect(question(root)).toHaveValue("");
  await expect(page.locator(".ai-assistant")).toHaveCount(1);
  await expect(page.locator(".el-drawer:visible")).toHaveCount(0);
  await generate(root).click();
  await expect.poll(() => submissions(state).length).toBe(1);
  expect(submissions(state)[0].body).toMatchObject({
    patient_id: 902,
    encounter_ref: records[1].registration_uuid,
    input: { record_id: records[1].uuid, question: "" },
  });
});

test("changing a patient in the generic assistant clears the previous question and result before submission", async ({
  page,
}) => {
  const state = await session(page);
  const root = await open(page);
  await choosePatient(page, root, 0);
  await question(root).fill("PRIVATE_GENERIC_PATIENT_901");
  await generate(root).click();
  await expect(root.getByLabel("AI任务结果", { exact: true })).toContainText("PRIVATE_RESULT_901");
  await choosePatient(page, root, 1);
  await expect(question(root)).toHaveValue("");
  await expect(root.getByLabel("AI任务结果", { exact: true })).toHaveCount(0);
  await generate(root).click();
  await expect.poll(() => submissions(state).length).toBe(2);
  expect(submissions(state)[1].body).toMatchObject({
    feature_key: "record_quality",
    patient_id: 902,
    input: { question: "" },
  });
  expect(JSON.stringify(submissions(state)[1].body)).not.toContain("PRIVATE_GENERIC_PATIENT_901");
  await noPersistedContext(page, ["PRIVATE_GENERIC_PATIENT_901", "PRIVATE_RESULT_901"]);
});

test("changing a business route destroys patient scope and opening the generic assistant does not restore it", async ({
  page,
}) => {
  const state = await session(page);
  const { root } = await openRecord(page);
  await question(root).fill("PRIVATE_ROUTE_PATIENT_901");
  await page.evaluate(() => {
    location.hash = "/doctor/schedule";
  });
  await expect(page).toHaveURL(/#\/doctor\/schedule$/);
  await expect(panel(page)).toHaveCount(0);
  await expect(page.locator(".ai-assistant")).toHaveCount(0);
  const fresh = await open(page);
  await expect(question(fresh)).toHaveValue("");
  const select = fresh.getByRole("combobox", { name: "患者", exact: true });
  await expect(select).toBeEnabled();
  await expect(select).toHaveValue("");
  expect(submissions(state)).toEqual([]);
  await noPersistedContext(page, ["PRIVATE_ROUTE_PATIENT_901", records[0].uuid]);
});

test("a late submission receipt from the previous business record cannot appear or start polling after scope replacement", async ({
  page,
}) => {
  const state = await session(page);
  state.hold = (call) =>
    call.method === "POST" && call.path === "/api/ai/runs" ? "old-submission" : null;
  const { root } = await openRecord(page);
  await generate(root).click();
  await expect.poll(() => !!state.releases["old-submission"]).toBe(true);
  await openRecord(page, 1);
  state.releases["old-submission"]();
  await expect.poll(() => state.completed.includes("old-submission")).toBe(true);
  await expect(question(panel(page))).toHaveValue("");
  await expect(panel(page).getByLabel("AI任务结果", { exact: true })).toHaveCount(0);
  await expect(generate(panel(page))).toBeEnabled();
  expect(
    state.calls.filter((call) => call.method === "GET" && call.path.startsWith("/api/ai/runs/"))
  ).toEqual([]);
  expect(submissions(state)).toHaveLength(1);
});

test("closing the assistant prevents a delayed preview response from reopening its patient context", async ({
  page,
}) => {
  const state = await session(page);
  state.hold = (call) =>
    call.method === "POST" && call.path === "/api/ai/context" ? "old-preview" : null;
  const { root } = await openRecord(page);
  await root.getByRole("button", { name: "查看本次资料", exact: true }).click();
  await expect.poll(() => !!state.releases["old-preview"]).toBe(true);
  await root.getByRole("button", { name: "关闭AI助手", exact: true }).click();
  state.releases["old-preview"]();
  await expect.poll(() => state.completed.includes("old-preview")).toBe(true);
  await expect(panel(page)).toHaveCount(0);
  await expect(
    page.getByRole("dialog", { name: "本次提供给 AI 的患者资料", exact: true })
  ).toHaveCount(0);
  expect(submissions(state)).toEqual([]);
});

for (const identity of ["token", "username", "role", "authorization"]) {
  test(`${identity} changes synchronously destroy private assistant content and nested views`, async ({
    page,
  }) => {
    const state = await session(page);
    const { root } = await openRecord(page);
    await question(root).fill("PRIVATE_IDENTITY_DRAFT");
    await generate(root).click();
    await expect(root.getByLabel("AI任务结果", { exact: true })).toContainText(
      "PRIVATE_RESULT_901"
    );
    const immediate = await page.evaluate((identity) => {
      const store = document.querySelector("#hoim").__vue_app__.config.globalProperties.$store;
      if (identity === "token")
        store.commit("user/setAccessToken", "another-synthetic-assistant-session");
      if (identity === "username") store.commit("user/setUsername", "another-synthetic-doctor");
      if (identity === "role") store.commit("user/setPermissions", ["patient"]);
      if (identity === "authorization")
        store.commit("user/setAuthorization", {
          version: "synthetic-revoked",
          permission_codes: [],
          denied_route_names: ["AIWorkbench"],
          data_scope: "existing",
        });
      return store.state.user.accessToken;
    }, identity);
    expect(immediate).toBeTruthy();
    await expect(panel(page)).toHaveCount(0);
    await expect(page.locator(".ai-assistant")).toHaveCount(0);
    await expect(page.getByText("PRIVATE_RESULT_901", { exact: true })).toHaveCount(0);
    await noPersistedContext(page, ["PRIVATE_IDENTITY_DRAFT", "PRIVATE_RESULT_901"]);
    expect(submissions(state)).toHaveLength(1);
  });
}

for (const denied of ["role", "catalog-read", "task-write", "route-policy"]) {
  test(`an identity denied by ${denied} has no global launcher and makes no AI reads`, async ({
    page,
  }) => {
    const state = await session(
      page,
      denied === "role"
        ? { role: "registrar", path: "/index" }
        : {
            path: "/index",
            authorization: {
              version: "synthetic-no-ai",
              permission_codes:
                denied === "catalog-read"
                  ? ["POST /api/ai/runs"]
                  : denied === "task-write"
                    ? ["GET /api/ai/features"]
                    : ["GET /api/ai/features", "POST /api/ai/runs"],
              denied_route_names: denied === "route-policy" ? ["AIWorkbench"] : [],
              data_scope: "existing",
            },
          }
    );
    await expect(launcher(page)).toHaveCount(0);
    await expect(panel(page)).toHaveCount(0);
    expect(aiCalls(state)).toEqual([]);
  });
}

test("legacy workbench URLs retain explicit feature, patient and encounter bindings while the menu hides the old destination", async ({
  page,
}) => {
  const state = await session(page, {
    path: `/ai/workbench?feature=record_quality&patient_id=902&encounter_ref=${records[1].registration_uuid}`,
  });
  const assistant = page.locator(".ai-assistant");
  await expect(assistant).toHaveCount(1);
  await expect(assistant.getByRole("combobox", { name: "患者", exact: true })).toBeDisabled();
  await expect(assistant.getByRole("combobox", { name: "本次就诊", exact: true })).toBeDisabled();
  await expect(page.locator(".side-container .el-menu").first()).not.toContainText("AI 业务助手");
  await generate(assistant).click();
  await expect.poll(() => submissions(state).length).toBe(1);
  expect(submissions(state)[0].body).toMatchObject({
    feature_key: "record_quality",
    patient_id: 902,
    encounter_ref: records[1].registration_uuid,
  });
});

test("super administrator model management remains reachable from the actual menu without opening the assistant", async ({
  page,
}) => {
  const state = await session(page, { role: "super_admin", path: "/index" });
  expect(aiCalls(state)).toEqual([]);
  const menu = page.locator(".side-container .el-menu").first();
  const settings = menu.locator(".el-sub-menu__title").filter({ hasText: "系统设置" });
  if (await settings.count()) await settings.click();
  await menu.getByRole("menuitem", { name: "AI 管理中心", exact: true }).click();
  await expect(page).toHaveURL(/#\/ai\/manage$/);
  await page.getByRole("button", { name: "模型配置", exact: true }).click();
  await expect(page.getByRole("button", { name: "新增模型服务", exact: true })).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
  expect(aiCalls(state).every((call) => call.method === "GET")).toBe(true);
});

test("ordinary administrators still cannot read model management through its direct URL", async ({
  page,
}) => {
  const state = await session(page, { role: "admin", path: "/ai/manage" });
  await expect(page).toHaveURL(/#\/404/);
  expect(state.calls.some((call) => call.path.startsWith("/api/ai/admin/"))).toBe(false);
});

const inpatientAuthorization = {
  version: "synthetic-inpatient-workflow",
  permission_codes: [
    "GET /api/ai/features",
    "POST /api/ai/runs",
    "POST /api/ai/context",
    "GET /api/admission/getInpatientList",
  ],
  denied_route_names: [],
  data_scope: "existing",
};
const contextCalls = (state) =>
  state.calls.filter((call) => call.path === "/api/ai/context" && call.method === "POST");
async function previewPatient(page, state, index, feature) {
  const count = contextCalls(state).length;
  await panel(page).getByRole("button", { name: "查看本次资料", exact: true }).click();
  const preview = page.getByRole("dialog", { name: "本次提供给 AI 的患者资料", exact: true });
  await expect(preview).toBeVisible();
  await expect.poll(() => contextCalls(state).length).toBe(count + 1);
  expect(contextCalls(state).at(-1).body).toEqual({
    feature_key: feature,
    patient_id: inpatients[index].patient_id,
    encounter_ref: inpatients[index].admission_id,
    source_refs: { admission_id: inpatients[index].admission_id },
  });
  await preview.locator(".el-dialog__headerbtn").click();
  await expect(preview).toBeHidden();
}
async function selectInpatient(page, index) {
  await page
    .locator(".workspace-sidebar")
    .getByRole("row")
    .filter({ hasText: inpatients[index].patient_name })
    .click();
  await expect(page.locator(".workspace-main .el-card__header")).toContainText(
    inpatients[index].patient_name
  );
}
async function moveWorkflow(page, path) {
  await page.evaluate((path) => {
    location.hash = path;
  }, path);
  await page.waitForLoadState("networkidle");
  await expect(page.locator(".workspace-main")).toContainText(
    path.endsWith("/inpatientOrder") ? /选择患者后查看医嘱|医嘱列表/ : /选择患者后查看病历|书写病历/
  );
  await expect(page.locator('.app-main-container [class*="fade-transform-"]:visible')).toHaveCount(
    0
  );
}

for (const workflow of [
  {
    path: "/inpatient/inpatientOrder",
    other: "/inpatient/emr",
    feature: "clinical_consistency",
    title: "住院医嘱",
  },
  {
    path: "/inpatient/emr",
    other: "/inpatient/inpatientOrder",
    feature: "record_quality",
    title: "住院病历",
  },
])
  test(`selected inpatient workflow ${workflow.path} binds only the clicked admission and isolates another page`, async ({
    page,
  }, info) => {
    const state = await session(page, {
      path: workflow.path,
      workflow: true,
      authorization: inpatientAuthorization,
    });
    await expect(
      page.locator(".workspace-sidebar").getByRole("row").filter({ hasText: patients[0].label })
    ).toBeVisible();
    expect(aiCalls(state)).toEqual([]);
    const unbound = await open(page);
    await expect(unbound.getByRole("combobox", { name: "患者", exact: true })).toBeEnabled();
    await expect(unbound.getByRole("combobox", { name: "患者", exact: true })).toHaveValue("");
    await expect(generate(unbound)).toBeDisabled();
    await unbound.getByRole("button", { name: "关闭AI助手", exact: true }).click();
    await selectInpatient(page, 0);
    let root = await open(page);
    await expect(root).toHaveAttribute("aria-label", workflow.title);
    await expect(root.getByRole("combobox", { name: "患者", exact: true })).toBeDisabled();
    await question(root).fill("PRIVATE_INPATIENT_A_DRAFT");
    await previewPatient(page, state, 0, workflow.feature);
    await root.getByRole("button", { name: "最小化AI助手", exact: true }).click();
    await selectInpatient(page, 1);
    await expect(panel(page)).toHaveCount(0);
    await expect(page.locator(".ai-assistant")).toHaveCount(0);
    root = await open(page);
    await expect(question(root)).toHaveValue("");
    await previewPatient(page, state, 1, workflow.feature);
    await moveWorkflow(page, workflow.other);
    await expect(panel(page)).toHaveCount(0);
    await selectInpatient(page, 0);
    await open(page);
    await expect(panel(page).getByRole("combobox", { name: "患者", exact: true })).toBeDisabled();
    await moveWorkflow(page, workflow.path);
    await expect(panel(page)).toHaveCount(0);
    root = await open(page);
    const patient = root.getByRole("combobox", { name: "患者", exact: true });
    if (await patient.isDisabled()) {
      await expect(patient).toHaveValue(patients[1].label);
      await previewPatient(page, state, 1, workflow.feature);
    } else {
      await expect(patient).toHaveValue("");
      await expect(generate(root)).toBeDisabled();
    }
    expect(submissions(state)).toEqual([]);
    await noPersistedContext(page, [
      "PRIVATE_INPATIENT_A_DRAFT",
      inpatients[0].admission_id,
      inpatients[1].admission_id,
    ]);
    await info.attach("inpatient-workflow-requests", {
      body: JSON.stringify(state.calls),
      contentType: "application/json",
    });
  });

test("nested assistant feature select consumes Escape before the nonmodal window does", async ({
  page,
}) => {
  const state = await session(page);
  const root = await open(page);
  const feature = root.getByRole("combobox", { name: "AI 功能", exact: true });
  await feature.press("ArrowDown");
  const options = page.locator('[id="' + (await feature.getAttribute("aria-controls")) + '"]');
  await expect(options).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(options).toBeHidden();
  await expect(root).toBeVisible();
  await question(root).focus();
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  expect(submissions(state)).toEqual([]);
});

test("a starter fills the draft and Enter sends only after explicit input confirmation", async ({
  page,
}) => {
  const state = await session(page);
  const { root } = await openRecord(page);
  const starter = root.getByRole("button", { name: /这份病历有哪些缺项/ });
  await starter.click();
  await expect(question(root)).toHaveValue(/病历有哪些缺项/);
  await expect(question(root)).toBeFocused();
  await question(root).dispatchEvent("keydown", { key: "Enter", isComposing: true });
  await question(root).press("Shift+Enter");
  expect(submissions(state)).toHaveLength(0);
  await question(root).press("Enter");
  await expect(root.getByText("PRIVATE_RESULT_901")).toBeVisible();
  expect(submissions(state)).toHaveLength(1);
  await expect(question(root)).toHaveValue("");
  expect(submissions(state)[0].body.input.record_id).toBe(records[0].uuid);
  await expect(root.locator(".sent-message")).toContainText("病历有哪些缺项");
});

test("a scoped suggestion rechecks the encounter and keeps the draft until explicit send", async ({
  page,
}) => {
  const state = await session(page);
  const { root } = await openRecord(page);
  const text = "帮我梳理一下病程，列出就诊时间线";
  await question(root).fill(text);
  await root.getByRole("button", { name: "切换到患者全景摘要" }).click();
  await expect(root.locator(".feature-picker")).toContainText("患者全景摘要");
  await expect(question(root)).toHaveValue(text);
  expect(submissions(state)).toHaveLength(0);
  await generate(root).click();
  await expect.poll(() => submissions(state).length).toBe(1);
  expect(submissions(state)[0].body).toEqual({
    feature_key: "patient_summary",
    patient_id: 901,
    encounter_ref: records[0].registration_uuid,
    input: { record_id: records[0].uuid, question: text },
    preview: false,
  });
});

test("an explicitly quoted section carries into a single follow-up and clears on new conversation", async ({
  page,
}) => {
  const state = await session(page);
  const { root } = await openRecord(page);
  await question(root).fill("检查病历缺项");
  await generate(root).click();
  const attach = root.getByRole("button", { name: "追问此段" });
  await attach.click();
  await expect(generate(root)).toBeDisabled();
  await root.getByRole("button", { name: "取消引用" }).click();
  await expect(root.locator(".quoted")).toHaveCount(0);
  await attach.click();
  await question(root).fill("请核对发生时间");
  await generate(root).click();
  await expect(root.locator(".past-turn")).toContainText("检查病历缺项");
  await expect(attach).toBeVisible();
  const post = submissions(state)[1].body;
  expect(post.input.question).toContain("PRIVATE_RESULT_901");
  expect(post.input.question).toContain("请核对发生时间");
  expect(post.input.question).not.toContain("合成结果");
  expect(post.input.record_id).toBe(records[0].uuid);
  expect(post.encounter_ref).toBe(records[0].registration_uuid);
  await root.getByRole("button", { name: "新对话" }).click();
  await expect(root.locator(".past-turn,.sent-message,.quoted")).toHaveCount(0);
  await expect(root).not.toContainText("PRIVATE_RESULT_901");
  await noPersistedContext(page, ["PRIVATE_RESULT_901", "请核对发生时间", "检查病历缺项"]);
});

test("minimized assistant signals completion and the next patient sees no previous quote", async ({
  page,
}) => {
  const state = await session(page, { width: 390 });
  const root = await open(page);
  await choosePatient(page, root, 0);
  await generate(root).click();
  await expect(root.getByRole("button", { name: "取消接收结果" })).toBeVisible();
  await root.getByRole("button", { name: "最小化AI助手" }).click();
  const restore = page.getByRole("button", { name: "恢复AI助手" });
  await expect(restore).toContainText("查看结果");
  await restore.click();
  await root.getByRole("button", { name: "追问此段" }).click();
  await question(root).fill("PRIVATE_FOLLOWUP_901");
  await choosePatient(page, root, 1);
  await expect(root.locator(".quoted,.sent-message,.past-turn")).toHaveCount(0);
  await expect(question(root)).toHaveValue("");
  await expect(root).not.toContainText("PRIVATE_RESULT_901");
  expect(submissions(state)).toHaveLength(1);
});

test("selecting one record passage prepares a scoped draft before any submission", async ({
  page,
}) => {
  const state = await session(page);
  const record = records[0];
  await page
    .getByRole("row")
    .filter({ hasText: record.patient_name })
    .getByRole("button", { name: "详情", exact: true })
    .click();
  const detail = page.getByRole("dialog", { name: "病历详情" });
  await expect(detail.getByRole("button", { name: "梳理病程" })).toBeVisible();
  await detail.getByText(record.symptom, { exact: true }).evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  });
  await detail.getByRole("button", { name: "核对选中内容" }).click();
  const root = panel(page);
  await expect(detail).toBeHidden();
  await expect(question(root)).toHaveValue(/原病历资料1/);
  await root.getByRole("button", { name: /标出缺少依据/ }).click();
  await expect(question(root)).toHaveValue(/原病历资料1\n标出缺少依据/);
  expect(submissions(state)).toHaveLength(0);
  await generate(root).click();
  await expect(root.getByText("PRIVATE_RESULT_901")).toBeVisible();
  const post = submissions(state)[0].body;
  expect(post).toMatchObject({
    feature_key: "record_quality",
    patient_id: record.patient_id,
    encounter_ref: record.registration_uuid,
    input: { record_id: record.uuid },
  });
  expect(post.input.question).toContain(record.symptom);
  expect(post.input.question).not.toContain(record.result);
  await noPersistedContext(page, [record.symptom, record.uuid]);
});

test("changing a draft during a delayed scope check invalidates the proposed switch", async ({
  page,
}) => {
  const state = await session(page);
  const { root } = await openRecord(page);
  state.hold = (call) =>
    call.path === "/api/ai/encounters" && call.query.feature_key === "patient_summary"
      ? "held"
      : null;
  await question(root).fill("帮我梳理一下病程");
  await root.getByRole("button", { name: "切换到患者全景摘要" }).click();
  await expect.poll(() => !!state.releases.held).toBe(true);
  const newDraft = "检查病历缺项";
  await question(root).fill(newDraft);
  state.releases.held();
  await expect.poll(() => state.completed.includes("held")).toBe(true);
  await expect(generate(root)).toBeEnabled();
  await expect(root.locator(".feature-picker")).toContainText("病历质量核查");
  await expect(question(root)).toHaveValue(newDraft);
  expect(submissions(state)).toHaveLength(0);
});

test("a reply for a different encounter is hidden and cannot be quoted", async ({ page }) => {
  const state = await session(page);
  const { root } = await openRecord(page);
  state.hold = (call) => (call.path === "/api/ai/runs" && call.method === "POST" ? "post" : null);
  await generate(root).click();
  await expect.poll(() => !!state.releases.post).toBe(true);
  Object.values(state.runs)[0].encounter_ref = records[1].registration_uuid;
  state.releases.post();
  await expect(root.getByRole("alert").filter({ hasText: "任务与当前患者" })).toBeVisible();
  await expect(root.getByText("PRIVATE_RESULT_901")).toHaveCount(0);
  await expect(root.getByRole("button", { name: "追问此段" })).toHaveCount(0);
});

test("a missing item can be supplemented without forwarding the remaining reply", async ({
  page,
}) => {
  const state = await session(page);
  state.missingData = ["待核对的起始时间", "待核对的地点"];
  const { root } = await openRecord(page);
  await generate(root).click();
  await root
    .getByRole("listitem")
    .filter({ hasText: state.missingData[0] })
    .getByRole("button", { name: "补充", exact: true })
    .click();
  await expect(question(root)).toBeFocused();
  await expect(generate(root)).toBeDisabled();
  await question(root).fill("字".repeat(11995));
  await expect(root.getByRole("alert").filter({ hasText: "引用和问题合计过长" })).toBeVisible();
  await expect(generate(root)).toBeDisabled();
  await question(root).fill("已核实为昨天上午");
  await generate(root).click();
  await expect.poll(() => submissions(state).length).toBe(2);
  const prompt = submissions(state)[1].body.input.question;
  expect(prompt).toContain(state.missingData[0]);
  expect(prompt).toContain("已核实为昨天上午");
  expect(prompt).not.toContain(state.missingData[1]);
  expect(prompt).not.toContain("PRIVATE_RESULT_901");
});

test("timeline action uses only the chosen record and waits for confirmation", async ({ page }) => {
  const state = await session(page, { width: 390 });
  const record = records[1];
  await page
    .getByRole("row")
    .filter({ hasText: record.patient_name })
    .getByRole("button", { name: "详情", exact: true })
    .click();
  await page
    .getByRole("dialog", { name: "病历详情" })
    .getByRole("button", { name: "梳理病程" })
    .click();
  const root = panel(page);
  await expect(question(root)).toHaveValue(/按时间梳理病程/);
  await expect(generate(root)).toBeEnabled();
  expect(submissions(state)).toHaveLength(0);
  await generate(root).click();
  await expect.poll(() => submissions(state).length).toBe(1);
  expect(submissions(state)[0].body).toMatchObject({
    feature_key: "patient_summary",
    patient_id: record.patient_id,
    encounter_ref: record.registration_uuid,
    input: { record_id: record.uuid },
  });
});
