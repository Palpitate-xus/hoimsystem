const { test, expect } = require("@playwright/test");
const { startCodingProductionServer } = require("./fixtures/coding-production-entry.cjs");

let server;
const baseFeature = {
  engine: "llm",
  scope: "patient",
  enabled: true,
  category: "records",
  allowed_roles: ["doctor", "super_admin"],
  default_roles: ["doctor", "super_admin"],
  inputs: ["明确资料"],
  deliverables: ["待核实事项"],
  source_reference_keys: ["record_id", "admission_id"],
  validation_status: "validated",
  revision: 1,
};
const aiFeatures = [
  { ...baseFeature, key: "patient_summary", number: 1, name: "患者全景摘要", category: "cdss" },
  { ...baseFeature, key: "record_quality", number: 24, name: "病历质量核查" },
  { ...baseFeature, key: "outpatient_note", number: 22, name: "门诊病历草稿" },
  {
    ...baseFeature,
    key: "medication_reconciliation",
    number: 14,
    name: "用药清单核对",
    category: "pharmacy",
  },
];
const patients = [
  { patient_id: 101, label: "当前搜索患者甲" },
  { patient_id: 102, label: "当前搜索患者乙" },
];
const inpatients = patients.map((patient, index) => ({
  patient_id: patient.patient_id,
  patient_name: patient.label,
  admission_id: `search-admission-${index + 1}`,
  admission_no: `IP-2026-${index ? "B102" : "A101"}`,
  bed_no: index ? "S-42" : "N-07",
  doctor_id: 73,
  admission_diagnosis: index ? "原诊断乙" : "原诊断甲",
}));
const roleLabels = {
  super_admin: "超级管理员",
  admin: "管理员",
  doctor: "医生",
  nurse: "护士",
  patient: "患者",
};
const roles = Object.entries(roleLabels).map(([key, label]) => ({
  key,
  label,
  manageable: !["super_admin", "admin"].includes(key),
  scope_options: [{ value: "existing", label: "现有业务范围" }],
}));
const permissions = Array.from({ length: 95 }, (_, index) => ({
  code: `search:${index}`,
  label: `接口原名称${index}`,
  module: index < 80 ? "clinical" : "billing",
  module_label: index < 80 ? "临床病历" : "收费财务",
  method: index % 2 ? "POST" : "GET",
  path: `/search/action${index}`,
  default_roles: ["doctor"],
  action: index % 2 ? "write" : "read",
}));
const users = Array.from({ length: 63 }, (_, index) => ({
  user_id: index + 1,
  username: `search-user-${String(index + 1).padStart(3, "0")}`,
  user_role: index % 2 ? "doctor" : "nurse",
}));
const adminFeatures = Array.from({ length: 37 }, (_, index) => ({
  ...baseFeature,
  key: `search_feature_${index + 1}`,
  number: index + 1,
  name: `完整目录能力${index + 1}`,
  category: index % 2 ? "pharmacy" : "records",
  priority: "P0",
  enabled: false,
  daily_limit: 100,
  prompt_version: 0,
  provider_id: null,
  active_prompt_id: null,
  setup_check: { ready: false, issues: [] },
}));
const providers = [
  {
    provider_id: 7,
    revision: 1,
    name: "门诊文本模型",
    kind: "chat",
    model: "search-model-a",
    enabled: true,
    has_api_key: true,
  },
  {
    provider_id: 73,
    revision: 1,
    name: "院内待启用服务",
    kind: "responses",
    model: "search-model-b",
    enabled: false,
    has_api_key: false,
  },
  {
    provider_id: 91,
    revision: 1,
    name: "原适配器服务",
    kind: "specialist",
    model: "search.*literal",
    enabled: true,
    has_api_key: false,
  },
].map((item) => ({
  ...item,
  api_base: "http://synthetic.invalid/v1",
  allows_patient_data: false,
  timeout_seconds: 30,
  max_output_tokens: 1000,
  max_attempts: 3,
  temperature: 0,
  supported_features: [],
}));

test.beforeAll(async () => {
  server = await startCodingProductionServer();
});
test.afterAll(async ({}, info) => {
  try {
    expect(server.unhandled).toEqual([]);
  } finally {
    await server.close();
    await info.attach("search-production-cleanup", {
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
  const state = page.__searchState;
  if (!state) return;
  for (const release of Object.values(state.releases)) release();
  await info.attach("search-request-evidence", {
    body: JSON.stringify({
      calls: state.calls,
      errors: state.errors,
      console_errors: state.console_errors,
      asset_failures: state.asset_failures,
      external: state.external,
      unexpected: state.unexpected,
      writes: state.writes,
    }),
    contentType: "application/json",
  });
  if (info.status !== info.expectedStatus)
    await info.attach("search-failure", {
      body: await page.screenshot({ fullPage: true }),
      contentType: "image/png",
    });
  for (const field of [
    "errors",
    "console_errors",
    "asset_failures",
    "external",
    "unexpected",
    "writes",
  ])
    expect(state[field], field).toEqual([]);
});

// Serve the production build with synthetic API responses.
// Explicit handlers can accept test submissions. Unexpected writes fail the test.
async function boot(
  page,
  { path = "/doctor/medicalRecord", role = "doctor", width = 1440, authorization, respond } = {}
) {
  const state = {
    calls: [],
    errors: [],
    console_errors: [],
    asset_failures: [],
    external: [],
    unexpected: [],
    writes: [],
    releases: {},
    completed: [],
  };
  page.__searchState = state;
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
    localStorage.setItem("hoim-token", "synthetic-search-session");
  });
  await page.context().route("**/*", (route) => {
    if (new URL(route.request().url()).origin === server.origin) return route.continue();
    state.external.push(route.request().url());
    return route.abort("blockedbyclient");
  });
  await page.route("**/api/**", async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      call = {
        method: request.method(),
        path: url.pathname,
        query: Object.fromEntries(url.searchParams),
        body: request.postData() ? request.postDataJSON() : undefined,
      };
    state.calls.push(call);
    const { method, path, query } = call;
    let data, total;
    const explicit = await respond?.(call, state);
    if (explicit !== undefined) return route.fulfill({ json: explicit });
    if (method === "POST" && path === "/api/userInfo")
      data = {
        username: "搜索回归账号",
        permissions: role === "super_admin" ? ["super_admin", "admin"] : [role],
        avatar: "",
        ...(authorization ? { authorization } : {}),
      };
    else if (method === "GET" && path === "/api/events/stream")
      return route.fulfill({ status: 204, body: "" });
    else if (method === "GET" && path === "/api/medicalRecord/getList")
      data = [
        {
          uuid: "search-record-a",
          registration_uuid: "search-visit-a",
          patient_id: 101,
          patient_name: patients[0].label,
          symptom: "原病历搜索回归",
          result: "原记录",
          status: 0,
        },
      ];
    else if (method === "GET" && path === "/api/patientManagement/getList")
      data = patients.map((item) => ({ id: item.patient_id, name: item.label }));
    else if (method === "GET" && path === "/api/ai/features") data = aiFeatures;
    else if (method === "GET" && path === "/api/ai/patients") data = patients;
    else if (method === "GET" && path === "/api/ai/encounters")
      data = inpatients
        .filter((item) => String(item.patient_id) === query.patient_id)
        .map((item) => ({
          encounter_ref: pathForVisit(query.patient_id, authorization),
          label: `原就诊 · ${item.patient_name}`,
          kind: authorization ? "inpatient" : "outpatient",
        }));
    else if (method === "POST" && path === "/api/ai/context")
      data = {
        context: {
          scope: "patient",
          patient_id: call.body.patient_id,
          selected_sources: call.body.source_refs,
          missing_data: [],
        },
        evidence: [],
      };
    else if (method === "GET" && path === "/api/admission/getInpatientList") data = inpatients;
    else if (
      method === "GET" &&
      [
        "/api/inpatientOrder/getList",
        "/api/structuredMedicalRecord/getList",
        "/api/progressNote/getList",
        "/api/wardRound/getList",
      ].includes(path)
    )
      data = [];
    else if (method === "GET" && path === "/api/ai/admin/features") data = adminFeatures;
    else if (method === "GET" && path === "/api/ai/admin/providers") data = providers;
    else if (
      method === "GET" &&
      ["/api/ai/admin/knowledge", "/api/ai/admin/grants", "/api/ai/admin/audit"].includes(path)
    ) {
      data = [];
      total = 0;
    } else if (method === "GET" && path === "/api/ai/admin/prompts/search_feature_1")
      data = {
        system_prompt: "固定原系统契约",
        versions: [
          { prompt_id: null, version: 0, change_note: "默认版本", task_prompt: "原始默认任务正文" },
          {
            prompt_id: "search-prompt-7",
            version: 7,
            change_note: "增加复核资料范围",
            task_prompt: "历史版本七的原任务正文",
          },
        ],
      };
    else if (method === "GET" && path === "/api/access/catalog")
      data = {
        roles,
        permissions,
        actor: { user_id: 999, role },
        catalog_revision: "search-catalog-v1",
      };
    else if (method === "GET" && path === "/api/user/getList") {
      const filtered = users.filter(
        (item) =>
          (!query.role || item.user_role === query.role) &&
          (!query.keyword || `${item.user_id} ${item.username}`.includes(query.keyword))
      );
      const size = Number(query.page_size || 20),
        start = (Number(query.page || 1) - 1) * size;
      data = filtered.slice(start, start + size);
      total = filtered.length;
    } else if (method === "GET" && /^\/api\/access\/policies\/(role\/doctor|user\/2)$/.test(path)) {
      const kind = path.includes("/user/") ? "user" : "role";
      data = {
        kind,
        key: kind === "user" ? "2" : "doctor",
        role: "doctor",
        label: kind === "user" ? users[1].username : "医生",
        version: 1,
        allowed_permissions: ["search:0"],
        available_permissions:
          kind === "user" ? ["search:0"] : permissions.map((item) => item.code),
        effective_permissions: ["search:0"],
        data_scope: "existing",
        disabled: false,
        editable: true,
      };
    } else {
      state.unexpected.push(call);
      if (method !== "GET") state.writes.push(call);
      return route.fulfill({
        status: 599,
        json: { detail: "No explicit search regression endpoint" },
      });
    }
    await route.fulfill({
      json: {
        code: 200,
        msg: "Synthetic search regression",
        data,
        ...(total === undefined ? {} : { total }),
      },
    });
  });
  await page.goto(server.origin + "/#" + path);
  await page.waitForLoadState("networkidle");
  await expect(page.locator(".app-main-container > .app-main-height")).toHaveCount(1);
  return state;
}
function pathForVisit(id, inpatient) {
  return inpatient
    ? inpatients.find((item) => String(item.patient_id) === String(id)).admission_id
    : "search-visit-a";
}
const panel = (page) => page.locator(".ai-floating-panel");
const question = (root) => root.getByRole("textbox", { name: "补充资料或问题", exact: true });
async function openAssistant(page) {
  await page.getByRole("button", { name: "打开AI助手", exact: true }).click();
  await expect(question(panel(page))).toBeVisible();
  return panel(page);
}
async function selectPatient(page, root) {
  const control = root.getByRole("combobox", { name: "患者", exact: true });
  await control.press("ArrowDown");
  await page.getByRole("option", { name: patients[0].label, exact: true }).click();
  await expect(root.getByRole("combobox", { name: "本次就诊", exact: true })).toBeVisible();
}
async function featureSearch(page, root) {
  await root.getByRole("combobox", { name: "AI 功能", exact: true }).press("ArrowDown");
  const search = page.getByRole("textbox", { name: "搜索AI功能", exact: true });
  await expect(search).toBeVisible();
  await expect(search).toBeFocused();
  return { search, popup: page.locator(".el-select__popper:visible").filter({ has: search }) };
}
async function expectMatches(popup, names) {
  await expect(popup.getByRole("option")).toHaveText(names);
}

for (const width of [1440, 390])
  test(`${width}px visible AI feature search matches names, numbers, normalized keys and business aliases without changing the current scope`, async ({
    page,
  }, info) => {
    const state = await boot(page, { width });
    const root = await openAssistant(page);
    await selectPatient(page, root);
    await question(root).fill("PRIVATE_SEARCH_DRAFT_A");
    await page.waitForLoadState("networkidle");
    // The application may reconnect its event stream independently of search.
    // Compare the exact AI requests so a new clinical read or submission fails.
    const before = state.calls.filter((call) => call.path.startsWith("/api/ai/"));
    const { search, popup } = await featureSearch(page, root);
    const rect = await popup.boundingBox();
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.x + rect.width).toBeLessThanOrEqual(width + 1);
    for (const [query, label] of [
      ["病历质量", "24 · 病历质量核查"],
      ["01", "1 · 患者全景摘要"],
      ["　ＲＥＣＯＲＤ_ＱＵＡＬＩＴＹ　", "24 · 病历质量核查"],
      ["病历 复核", "24 · 病历质量核查"],
      ["病历质控", "24 · 病历质量核查"],
    ]) {
      await search.fill(query);
      await expectMatches(popup, [label]);
      await expect(question(root)).toHaveValue("PRIVATE_SEARCH_DRAFT_A");
    }
    await search.fill(".*literal");
    await expect(popup).toContainText("未找到匹配的AI功能");
    await expect(popup.getByRole("option")).toHaveCount(0);
    await search.press("Escape");
    await expect(popup).toBeHidden();
    await expect(root).toBeVisible();
    await expect(question(root)).toHaveValue("PRIVATE_SEARCH_DRAFT_A");
    expect(state.calls.filter((call) => call.path.startsWith("/api/ai/"))).toEqual(before);
    const preview = root.getByRole("button", { name: "查看本次资料", exact: true });
    await preview.click();
    await expect
      .poll(() => state.calls.filter((call) => call.path === "/api/ai/context").length)
      .toBe(1);
    expect(state.calls.find((call) => call.path === "/api/ai/context").body).toMatchObject({
      feature_key: "record_quality",
      patient_id: 101,
    });
    await info.attach("ai-feature-search", {
      body: await page.screenshot({ fullPage: true }),
      contentType: "image/png",
    });
  });

test("search cannot add a task excluded by the business entry and does not clear its record binding", async ({
  page,
}) => {
  const state = await boot(page);
  await page
    .getByRole("row")
    .filter({ hasText: patients[0].label })
    .getByRole("button", { name: "检查病历", exact: true })
    .click();
  const root = panel(page);
  await expect(question(root)).toBeVisible();
  await question(root).fill("PRIVATE_BOUND_SEARCH_DRAFT");
  const { search, popup } = await featureSearch(page, root);
  await search.fill("medication_reconciliation");
  await expect(popup.getByRole("option")).toHaveCount(0);
  await expect(popup).toContainText("未找到匹配的AI功能");
  await search.fill("");
  await expect(popup.getByRole("option")).toHaveCount(3);
  await search.press("Escape");
  await expect(root.getByRole("combobox", { name: "患者", exact: true })).toBeDisabled();
  await expect(question(root)).toHaveValue("PRIVATE_BOUND_SEARCH_DRAFT");
  await root.getByRole("button", { name: "查看本次资料", exact: true }).click();
  await expect.poll(() => state.calls.some((call) => call.path === "/api/ai/context")).toBe(true);
  expect(state.calls.find((call) => call.path === "/api/ai/context").body).toEqual({
    feature_key: "record_quality",
    patient_id: 101,
    encounter_ref: "search-visit-a",
    source_refs: { record_id: "search-record-a" },
  });
});

test("feature search preserves favorites and grouping, and reopening starts with the complete authorized choices", async ({
  page,
}) => {
  const state = await boot(page);
  const root = await openAssistant(page);
  await root.getByRole("button", { name: "收藏任务", exact: true }).click();
  const favorites = root.getByRole("region", { name: "常用 AI 任务", exact: true });
  await expect(favorites.getByRole("button", { name: "病历质量核查", exact: true })).toBeVisible();
  const { search, popup } = await featureSearch(page, root);
  await search.fill("用药");
  await expectMatches(popup, ["14 · 用药清单核对"]);
  await expect(favorites.getByRole("button", { name: "病历质量核查", exact: true })).toBeVisible();
  await search.press("Escape");
  const reopened = await featureSearch(page, root);
  await expect(reopened.search).toHaveValue("");
  await expect(reopened.popup.getByRole("option")).toHaveCount(4);
  for (const title of ["临床辅助", "病历与文书", "用药与药房"])
    await expect(reopened.popup.getByText(title, { exact: true })).toBeVisible();
  expect(state.calls.every((call) => call.method === "GET" || call.path === "/api/userInfo")).toBe(
    true
  );
});

test("AI capability search covers the complete paginated directory and resets the page before showing matches", async ({
  page,
}) => {
  const state = await boot(page, { role: "super_admin", path: "/ai/manage" });
  const pane = page.locator('.el-tab-pane[aria-labelledby="tab-features"]');
  await expect(pane.getByRole("row").filter({ hasText: "完整目录能力1" }).first()).toBeVisible();
  await pane.locator(".el-pagination .btn-next").click();
  await expect(pane.getByRole("row").filter({ hasText: "完整目录能力16" })).toBeVisible();
  const search = page.getByRole("textbox", { name: "搜索AI能力", exact: true });
  await search.fill("　ＳＥＡＲＣＨ_ＦＥＡＴＵＲＥ_３７　");
  await expect(pane.locator(".el-table__body tbody tr")).toHaveCount(1);
  await expect(pane.getByRole("row").filter({ hasText: "完整目录能力37" })).toBeVisible();
  await search.fill("药房 完整目录能力36");
  await expect(pane.locator(".el-table__body tbody tr")).toHaveCount(1);
  await expect(pane).toContainText("完整目录能力36");
  await search.fill("");
  await expect(pane.locator(".el-pagination .number.is-active")).toHaveText("1");
  await expect(pane).toContainText("完整目录能力1");
  expect(state.calls.filter((call) => call.path === "/api/ai/admin/features")).toHaveLength(1);
});

test("model service search combines visible status and type, matches IDs and treats punctuation literally", async ({
  page,
}) => {
  const state = await boot(page, { role: "super_admin", path: "/ai/manage" });
  await page.getByRole("button", { name: "模型配置", exact: true }).click();
  const pane = page.locator('.el-tab-pane[aria-labelledby="tab-providers"]');
  const search = page.getByRole("textbox", { name: "搜索模型服务", exact: true });
  for (const query of ["Responses 关闭", "　ＳＥＡＲＣＨ-ＭＯＤＥＬ-Ｂ　", "73"]) {
    await search.fill(query);
    await expect(pane.locator(".el-table__body tbody tr")).toHaveCount(1);
    await expect(pane).toContainText("院内待启用服务");
  }
  await search.fill(".*");
  await expect(pane.locator(".el-table__body tbody tr")).toHaveCount(1);
  await expect(pane).toContainText("原适配器服务");
  await search.fill("不存在的服务");
  await expect(pane).toContainText("未找到匹配模型服务");
  await search.fill("");
  await expect(pane.locator(".el-table__body tbody tr")).toHaveCount(3);
  expect(state.calls.filter((call) => call.path === "/api/ai/admin/providers")).toHaveLength(1);
  await page.getByRole("combobox", { name: "查找管理入口", exact: true }).fill("能力与启用");
  await page.getByRole("option", { name: "能力与启用", exact: true }).click();
  await page
    .getByRole("row")
    .filter({ has: page.getByRole("cell", { name: "完整目录能力1", exact: true }) })
    .getByRole("button", { name: "配置", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "完整目录能力1：功能配置", exact: true });
  const model = dialog.getByRole("combobox", { name: "搜索可选模型服务", exact: true });
  await model.focus();
  await model.pressSequentially("Ω");
  await expect(page.getByText("未找到匹配模型服务", { exact: true })).toBeVisible();
  await model.press("Escape");
  await model.fill("不存在的可选模型服务");
  await expect(page.getByText("未找到匹配模型服务", { exact: true })).toBeVisible();
  await model.press("Escape");
  await dialog.getByRole("button", { name: "取消", exact: true }).click();
});

test("filtering historical Prompt versions does not replace the current draft until an option is chosen", async ({
  page,
}) => {
  await boot(page, { role: "super_admin", path: "/ai/manage" });
  await page
    .getByRole("row")
    .filter({ has: page.getByRole("cell", { name: "完整目录能力1", exact: true }) })
    .getByRole("button", { name: "Prompt", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "完整目录能力1：Prompt 版本", exact: true });
  const text = dialog.getByRole("textbox", { name: "任务 Prompt", exact: true });
  await text.fill("PRIVATE_UNSAVED_PROMPT");
  const select = dialog.getByRole("combobox", { name: "搜索Prompt版本", exact: true });
  await select.focus();
  await select.pressSequentially("Ω");
  await expect(page.getByText("未找到匹配版本", { exact: true })).toBeVisible();
  await expect(text).toHaveValue("PRIVATE_UNSAVED_PROMPT");
  await select.press("Escape");
  await select.fill("复核 范围");
  await expect(page.getByRole("option")).toHaveCount(1);
  await expect(
    page.getByRole("option", { name: "v7 · 增加复核资料范围", exact: true })
  ).toBeVisible();
  await expect(text).toHaveValue("PRIVATE_UNSAVED_PROMPT");
  await select.fill("不存在的历史版本");
  await expect(page.getByText("未找到匹配版本", { exact: true })).toBeVisible();
  await expect(text).toHaveValue("PRIVATE_UNSAVED_PROMPT");
  await select.press("Escape");
  await expect(text).toHaveValue("PRIVATE_UNSAVED_PROMPT");
  await select.fill("V7");
  await expect(page.getByRole("option")).toHaveCount(1);
  await page.getByRole("option", { name: "v7 · 增加复核资料范围", exact: true }).click();
  await expect(text).toHaveValue("历史版本七的原任务正文");
  await dialog.locator(".el-dialog__headerbtn").click();
});

async function policyEditor(page, kind = "role") {
  if (kind === "role") {
    await page.getByRole("tab", { name: "角色权限", exact: true }).click();
    await page
      .getByRole("row")
      .filter({ hasText: "doctor" })
      .getByRole("button", { name: "配置权限", exact: true })
      .click();
  } else
    await page
      .getByRole("row")
      .filter({ hasText: users[1].username })
      .getByRole("button", { name: "用户权限", exact: true })
      .click();
  const dialog = page.getByRole("dialog", {
    name: kind === "role" ? "角色权限：医生" : `用户权限：${users[1].username}`,
    exact: true,
  });
  await expect(dialog.getByRole("group", { name: "接口权限", exact: true })).toBeVisible();
  return dialog;
}
test("permission search reaches another module and preserves checked permissions across filtering and pagination", async ({
  page,
}) => {
  const state = await boot(page, { role: "super_admin", path: "/system/permission" });
  const dialog = await policyEditor(page);
  const group = dialog.getByRole("group", { name: "接口权限", exact: true });
  const first = group.getByRole("checkbox", {
    name: "接口原名称0 GET /search/action0",
    exact: true,
  });
  await expect(first).toBeChecked();
  const second = group.getByRole("checkbox", {
    name: "接口原名称1 POST /search/action1",
    exact: true,
  });
  await second.locator("xpath=ancestor::label[1]").click();
  await expect(second).toBeChecked();
  await dialog.locator(".el-pagination .btn-next").click();
  await expect(
    group
      .getByRole("checkbox", { name: "接口原名称40 GET /search/action40", exact: true })
      .locator("xpath=ancestor::label[1]")
  ).toBeVisible();
  const search = dialog.getByRole("textbox", { name: "搜索接口权限", exact: true });
  await search.fill("GET action94");
  const distant = group.getByRole("checkbox", {
    name: "接口原名称94 GET /search/action94",
    exact: true,
  });
  await expect(distant.locator("xpath=ancestor::label[1]")).toBeVisible();
  await expect(group.getByRole("checkbox")).toHaveCount(1);
  await distant.locator("xpath=ancestor::label[1]").click();
  await search.fill("");
  await expect(first).toBeChecked();
  await expect(second).toBeChecked();
  await search.fill("action94");
  await expect(distant).toBeChecked();
  await dialog.getByRole("button", { name: "关闭", exact: true }).click();
  expect(state.calls.filter((call) => call.path.startsWith("/api/access/policies/"))).toHaveLength(
    1
  );
});
test("searching a user policy never enables a permission outside the role grant", async ({
  page,
}) => {
  await boot(page, { role: "super_admin", path: "/system/permission" });
  const dialog = await policyEditor(page, "user");
  await dialog.getByRole("textbox", { name: "搜索接口权限", exact: true }).fill("action94");
  await expect(
    dialog.getByRole("checkbox", { name: "接口原名称94 GET /search/action94", exact: true })
  ).toBeDisabled();
  await dialog.getByRole("button", { name: "关闭", exact: true }).click();
});

test("permission user search queries every server page and clear restores the first page", async ({
  page,
}) => {
  const state = await boot(page, {
    role: "super_admin",
    path: "/system/permission",
    respond(call, state) {
      if (call.method === "GET" && call.path === "/api/user/getList" && state.failUsers)
        return { code: 500, msg: "合成用户查询失败", data: [], total: 0 };
    },
  });
  const pane = page.locator('.el-tab-pane[aria-labelledby="tab-users"]');
  await expect(pane).toContainText("search-user-001");
  await pane.locator(".el-pagination .btn-next").click();
  await expect(pane).toContainText("search-user-021");
  const search = page.getByRole("textbox", { name: "搜索权限用户", exact: true });
  await search.fill("search-user-063");
  await search.press("Enter");
  await expect(pane.locator(".el-table__body tbody tr")).toHaveCount(1);
  await expect(pane).toContainText("search-user-063");
  expect(
    state.calls.filter((call) => call.path === "/api/user/getList").at(-1).query
  ).toMatchObject({ keyword: "search-user-063", page: "1", page_size: "20" });
  await search.hover();
  await search
    .locator('xpath=ancestor::div[contains(@class,"el-input")][1]')
    .locator(".el-input__clear")
    .click();
  await expect(pane).toContainText("search-user-001");
  await expect(pane.locator(".el-pagination .number.is-active")).toHaveText("1");
  state.failUsers = true;
  await search.fill("search-user-063");
  await search.press("Enter");
  await expect(pane).toContainText("用户查询失败，请重新搜索");
  await expect(pane.locator(".el-table__body tbody tr")).toHaveCount(0);
  await expect(pane.getByRole("cell", { name: "search-user-001", exact: true })).toHaveCount(0);
  state.failUsers = false;
  await search.press("Enter");
  await expect(pane.getByRole("cell", { name: "search-user-063", exact: true })).toBeVisible();
  await expect(pane.getByText("用户查询失败，请重新搜索", { exact: true })).toBeHidden();
});

const inpatientAuthorization = {
  version: "search-workflow-v1",
  permission_codes: [
    "GET /api/admission/getInpatientList",
    "GET /api/ai/features",
    "POST /api/ai/runs",
    "POST /api/ai/context",
  ],
  denied_route_names: [],
  data_scope: "existing",
};
for (const path of ["/inpatient/inpatientOrder", "/inpatient/emr"])
  test(`${path} searches bed and admission numbers without replacing the current patient or AI draft`, async ({
    page,
  }) => {
    const state = await boot(page, { path, authorization: inpatientAuthorization });
    const sidebar = page.locator(".workspace-sidebar");
    await sidebar.getByRole("row").filter({ hasText: patients[0].label }).click();
    await expect(page.locator(".workspace-main")).toContainText(patients[0].label);
    const root = await openAssistant(page);
    await question(root).fill("PRIVATE_CURRENT_PATIENT_A");
    await root.getByRole("button", { name: "最小化AI助手", exact: true }).click();
    const search = sidebar.getByRole("textbox", { name: "搜索在院患者", exact: true });
    for (const query of ["s-42", "　ＩＰ-２０２６-Ｂ１０２　"]) {
      await search.fill(query);
      await expect(sidebar.getByRole("row").filter({ hasText: patients[1].label })).toBeVisible();
      await expect(sidebar.getByRole("row").filter({ hasText: patients[0].label })).toHaveCount(0);
      await expect(page.locator(".workspace-main")).toContainText(patients[0].label);
    }
    await search.fill("");
    await page.getByRole("button", { name: "恢复AI助手", exact: true }).click();
    await expect(question(root)).toHaveValue("PRIVATE_CURRENT_PATIENT_A");
    await root.getByRole("button", { name: "查看本次资料", exact: true }).click();
    await expect.poll(() => state.calls.some((call) => call.path === "/api/ai/context")).toBe(true);
    expect(state.calls.find((call) => call.path === "/api/ai/context").body).toMatchObject({
      patient_id: 101,
      encounter_ref: inpatients[0].admission_id,
    });
    expect(
      state.calls.filter((call) => call.path === "/api/admission/getInpatientList")
    ).toHaveLength(1);
  });

const doctorDirectory = Array.from({ length: 33 }, (_, index) => ({
  id: index + 1,
  name: index === 30 ? "主列表医生31" : index === 24 ? "远端主任医生25" : `医生目录${index + 1}`,
  sex: "男",
  permission: "doctor",
  department_id: 1,
  department: "原科室",
}));
const departmentDirectory = Array.from({ length: 33 }, (_, index) => ({
  id: index + 1,
  name: index === 30 ? "主列表科室31" : index === 24 ? "远端科室25" : `科室目录${index + 1}`,
  phone: "",
  location: "",
  campus_id: 1,
  campus_name: "原院区",
  director: "",
  director_id: null,
}));
async function directoryResponse(call) {
  if (call.method !== "GET") return;
  if (call.path === "/api/campusManagement/getList")
    return { code: 200, data: [{ id: 1, name: "原院区" }] };
  const source =
    call.path === "/api/doctorManagement/getList"
      ? doctorDirectory
      : call.path === "/api/departmentManagement/getList"
        ? departmentDirectory
        : null;
  if (!source) return;
  const keyword = String(call.query.keyword || "")
    .normalize("NFKC")
    .toLowerCase()
    .trim();
  const filtered = source.filter((item) => item.name.toLowerCase().includes(keyword));
  const size = Number(call.query.page_size || 20),
    start = (Number(call.query.page || 1) - 1) * size;
  return { code: 200, data: filtered.slice(start, start + size), total: filtered.length };
}
for (const directory of [
  {
    path: "/admin/doctorManagement",
    main: "/api/doctorManagement/getList",
    source: "/api/departmentManagement/getList",
    search: "搜索医生",
    match: "主列表医生31",
    next: "医生目录11",
    dialog: "新增医生",
    selector: "搜索医生科室",
    remote: "远端科室25",
  },
  {
    path: "/admin/departmentManagement",
    main: "/api/departmentManagement/getList",
    source: "/api/doctorManagement/getList",
    search: "搜索科室",
    match: "主列表科室31",
    next: "科室目录11",
    dialog: "新增科室",
    selector: "搜索主任医生",
    remote: "远端主任医生25",
  },
])
  test(`${directory.path} searches every server page and its remote relation uses an independent directory query`, async ({
    page,
  }) => {
    const state = await boot(page, {
      path: directory.path,
      role: "super_admin",
      respond: directoryResponse,
    });
    const main = page.locator(".app-main-height");
    await main.locator(".el-pagination .btn-next").click();
    await expect(
      main
        .getByRole("row")
        .filter({ has: page.getByRole("cell", { name: directory.next, exact: true }) })
    ).toBeVisible();
    const search = main.getByRole("textbox", { name: directory.search, exact: true });
    await search.fill(directory.match);
    await search.press("Enter");
    await expect(main.locator(".el-table__body tbody tr")).toHaveCount(1);
    await expect(main.getByRole("cell", { name: directory.match, exact: true })).toBeVisible();
    const mainCalls = state.calls.filter((call) => call.path === directory.main);
    expect(mainCalls.at(-1).query).toMatchObject({
      keyword: directory.match,
      page: "1",
      page_size: "10",
    });
    await main.getByRole("button", { name: directory.dialog, exact: true }).click();
    const dialog = page.getByRole("dialog", { name: directory.dialog, exact: true });
    const select = dialog.getByRole("combobox", { name: directory.selector, exact: true });
    await select.press("ArrowDown");
    await expect
      .poll(() =>
        state.calls.some(
          (call) =>
            call.path === directory.source && call.query.page_size === "20" && !call.query.keyword
        )
      )
      .toBe(true);
    await select.fill(directory.remote);
    const option = page.getByRole("option", { name: `${directory.remote} · #25`, exact: true });
    await expect(option).toBeVisible();
    await option.click();
    await expect(dialog.getByText(`${directory.remote} · #25`, { exact: true })).toBeVisible();
    expect(state.calls.filter((call) => call.path === directory.source).at(-1).query).toMatchObject(
      { keyword: directory.remote, page: "1", page_size: "20" }
    );
    expect(
      state.calls
        .filter((call) => call.path === directory.source)
        .some((call) => call.query.keyword === directory.match)
    ).toBe(false);
    expect(state.calls.filter((call) => call.path === directory.main)).toHaveLength(
      mainCalls.length
    );
    await dialog.getByRole("button", { name: "取消", exact: true }).click();
  });

const knowledgeDirectory = Array.from({ length: 43 }, (_, index) => ({
  document_id: `search-knowledge-${index + 1}`,
  title: `完整知识版本${index + 1}`,
  version: `v${index + 1}`,
  source_uri: `https://synthetic.invalid/source-${index + 1}`,
  category: "records",
  status: "draft",
  department_id: null,
  feature_keys: ["record_quality"],
  source_kind: null,
}));
const grantDirectory = Array.from({ length: 43 }, (_, index) => ({
  grant_id: index + 1,
  user_id: 1001 + index,
  patient_id: 2001 + index,
  category: "records",
  reason: `原授权用途${index + 1}`,
  expires_at: "2030-01-01T00:00:00",
  revoked: 0,
}));
async function metadataResponse(call) {
  if (call.method !== "GET") return;
  const source =
    call.path === "/api/ai/admin/knowledge"
      ? knowledgeDirectory
      : call.path === "/api/ai/admin/grants"
        ? grantDirectory
        : null;
  if (!source) return;
  const words = String(call.query.keyword || "")
    .normalize("NFKC")
    .toLowerCase()
    .trim()
    .split(/\s+/u)
    .filter(Boolean);
  const filtered = source.filter((item) => {
    const fields = call.path.endsWith("/knowledge")
      ? [
          item.document_id,
          item.title,
          item.version,
          item.source_uri,
          item.category,
          item.status,
          item.department_id,
        ]
      : [item.grant_id, item.user_id, item.patient_id, item.category, item.reason];
    const metadata = fields
      .filter((value) => value != null)
      .join(" ")
      .toLowerCase();
    return words.every((word) => metadata.includes(word));
  });
  const size = Number(call.query.page_size || 20),
    start = (Number(call.query.page || 1) - 1) * size;
  return { code: 200, data: filtered.slice(start, start + size), total: filtered.length };
}
for (const directory of [
  {
    pane: "knowledge",
    label: "知识审核",
    aria: "搜索知识版本",
    endpoint: "/api/ai/admin/knowledge",
    first: "完整知识版本1",
    second: "完整知识版本21",
    query: "v43 source-43",
    result: "完整知识版本43",
    empty: "未找到匹配知识版本",
  },
  {
    pane: "grants",
    label: "患者访问授权",
    aria: "搜索患者授权",
    endpoint: "/api/ai/admin/grants",
    first: "原授权用途1",
    second: "原授权用途21",
    query: "2043 原授权",
    result: "原授权用途43",
    empty: "未找到匹配授权",
  },
])
  test(`AI ${directory.pane} searches all server pages using metadata without loading clinical bodies`, async ({
    page,
  }) => {
    const state = await boot(page, {
      role: "super_admin",
      path: "/ai/manage",
      respond: metadataResponse,
    });
    const entry = page.getByRole("combobox", { name: "查找管理入口", exact: true });
    await entry.fill(directory.label);
    await page.getByRole("option", { name: directory.label, exact: true }).click();
    const pane = page.locator(`.el-tab-pane[aria-labelledby="tab-${directory.pane}"]`);
    await expect(pane.getByRole("cell", { name: directory.first, exact: true })).toBeVisible();
    await pane.locator(".el-pagination .btn-next").click();
    await expect(pane.getByRole("cell", { name: directory.second, exact: true })).toBeVisible();
    const search = pane.getByRole("textbox", { name: directory.aria, exact: true });
    await search.fill(directory.query);
    await search.press("Enter");
    await expect(pane.locator(".el-table__body tbody tr")).toHaveCount(1);
    await expect(pane.getByRole("cell", { name: directory.result, exact: true })).toBeVisible();
    expect(
      state.calls.filter((call) => call.path === directory.endpoint).at(-1).query
    ).toMatchObject({ keyword: directory.query, page: "1", page_size: "20" });
    await search.fill("PRIVATE_CLINICAL_BODY_NOT_METADATA");
    await search.press("Enter");
    await expect(pane).toContainText(directory.empty);
    await expect(
      pane.getByRole("cell", { name: "PRIVATE_CLINICAL_BODY_NOT_METADATA", exact: true })
    ).toHaveCount(0);
    await search.hover();
    await search
      .locator('xpath=ancestor::div[contains(@class,"el-input")][1]')
      .locator(".el-input__clear")
      .click();
    await expect(pane.getByRole("cell", { name: directory.first, exact: true })).toBeVisible();
    await expect(pane.locator(".el-pagination .number.is-active")).toHaveText("1");
    expect(state.calls.some((call) => call.path.startsWith("/api/ai/admin/knowledge/"))).toBe(
      false
    );
    expect(
      state.calls.some((call) =>
        ["/api/ai/patients", "/api/patientManagement/getList", "/api/ai/context"].includes(
          call.path
        )
      )
    ).toBe(false);
  });

const patientListPath = "/api/patientManagement/getList";
const patientUpdatePath = "/api/patientManagement/update";

function patientAccess(...grants) {
  return {
    version: "patient-access-v1",
    permission_codes: [`GET ${patientListPath}`, ...grants],
    denied_route_names: [],
    data_scope: "existing",
  };
}

test("a read-only patient directory does not offer editing", async ({ page }) => {
  await boot(page, {
    path: "/admin/patientManagement",
    role: "admin",
    authorization: patientAccess(),
  });
  const row = page.getByRole("row").filter({ hasText: patients[0].label });
  await expect(row).toBeVisible();
  await expect(row.getByRole("button", { name: "编辑" })).toHaveCount(0);
});

test("editing a patient never submits a masked phone, hidden address or unrelated allergy", async ({
  page,
}) => {
  const patient = {
    id: 41,
    name: "测试患者",
    sex: "女",
    phone: "138****0000",
    address: "",
    allergy_history: "",
  };
  const state = await boot(page, {
    path: "/admin/patientManagement",
    role: "admin",
    authorization: patientAccess(`POST ${patientUpdatePath}`),
    respond({ path, method }) {
      if (path === patientListPath && method === "GET")
        return { code: 200, data: [patient], total: 1 };
      if (path === patientUpdatePath && method === "POST") return { code: 200 };
    },
  });
  await page
    .getByRole("row")
    .filter({ hasText: patient.name })
    .getByRole("button", { name: "编辑" })
    .click();
  const form = page.getByRole("dialog", { name: "编辑患者" });
  await expect(form.getByText("手机号")).toHaveCount(0);
  await expect(form.getByText("地址")).toHaveCount(0);
  await form.getByRole("textbox", { name: "姓名" }).fill("修改姓名");
  await form.getByRole("button", { name: "确定" }).click();
  await expect(form).toBeHidden();
  const writes = state.calls.filter((call) => call.path === patientUpdatePath);
  expect(writes.map((call) => call.body)).toEqual([{ patient_id: 41, name: "修改姓名", sex: 0 }]);
});

for (const [path, endpoint, field, label] of [
  ["/admin/patientManagement", patientListPath, "name", "患者"],
  ["/admin/noticeManagement", "/api/notice/getList", "title", "公告"],
]) {
  test(`${path} reaches the third server page and resets the page on search`, async ({ page }) => {
    const records = Array.from({ length: 23 }, (_, i) => ({ id: i + 1, [field]: label + (i + 1) }));
    const state = await boot(page, {
      path,
      role: "super_admin",
      respond(call) {
        if (call.method !== "GET" || call.path !== endpoint) return;
        const { page = 1, page_size = 20, keyword = "" } = call.query;
        const rows = records.filter((row) => row[field].includes(keyword));
        return {
          code: 200,
          data: rows.slice((page - 1) * page_size, page * page_size),
          total: rows.length,
        };
      },
    });
    const main = page.locator(".app-main-height");
    await main.locator(".el-pager .number").filter({ hasText: /^3$/ }).click();
    await expect(main.getByRole("cell", { name: label + "23", exact: true })).toBeVisible();
    const input = main.getByRole("textbox", { name: "搜索" + label });
    await input.fill(label + "15");
    await input.press("Enter");
    await expect(main.getByRole("cell", { name: label + "15", exact: true })).toBeVisible();
    expect(state.calls.filter((call) => call.path === endpoint).at(-1).query).toMatchObject({
      page: "1",
      page_size: "10",
      keyword: label + "15",
    });
  });
}

test("editing a legacy notice preserves recipients and expiration and excludes read-only fields", async ({
  page,
}) => {
  const fields = {
    title: "交班通知",
    content: "本周排班",
    isemergency: 0,
    expiredtime: "2027-01-15 13:14:15",
  };
  const row = { ...fields, uuid: "notice-1", towho: "['医生', '护士']", writer: "发布人" };
  const state = await boot(page, {
    path: "/admin/noticeManagement",
    role: "super_admin",
    respond({ path, method }) {
      if (path === "/api/notice/getList" && method === "GET")
        return { code: 200, data: [row], total: 1 };
      if (path === "/api/notice/update" && method === "POST") return { code: 200 };
    },
  });
  await page
    .getByRole("row")
    .filter({ hasText: row.title })
    .getByRole("button", { name: "编辑" })
    .click();
  const dialog = page.getByRole("dialog", { name: "编辑通知" });
  for (const name of ["医生", "护士"])
    await expect(dialog.getByRole("checkbox", { name, exact: true })).toBeChecked();
  await dialog.getByText("医技", { exact: true }).click();
  await expect(dialog.getByRole("checkbox", { name: "医技", exact: true })).toBeChecked();
  await dialog.getByRole("button", { name: "确定" }).click();
  await expect(dialog).toBeHidden();
  const writes = state.calls.filter((call) => call.path === "/api/notice/update");
  expect(writes.map((call) => call.body)).toEqual([
    { ...fields, notice_id: row.uuid, towho: ["医生", "护士", "医技"] },
  ]);
});
