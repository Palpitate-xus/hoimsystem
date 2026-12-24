const { pasteOriginalText } = require("./fixtures/paste-original-text.cjs");
const { test, expect } = require("@playwright/test"),
  fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
const F = require("./fixtures/research-cohort-sources/registry-ui-actual.json"),
  manifest = require("./fixtures/research-cohort-sources/registry-ui-manifest.json");
const { startResearchRegistryHarness } = require("./fixtures/research-cohort-registry-harness.cjs");
let harness;
test.beforeAll(async () => {
  const raw = fs.readFileSync(
    path.join(__dirname, "fixtures/research-cohort-sources/registry-ui-actual.json")
  );
  expect(raw.length).toBe(manifest.source.bytes);
  expect(crypto.createHash("sha256").update(raw).digest("hex")).toBe(manifest.source.sha256);
  harness = await startResearchRegistryHarness();
});
test.afterAll(async () => {
  await harness?.close();
});
const names = { scope: "研究项目", acl: "项目成员权限", authorization: "逐患者研究授权" },
  paths = { scope: "scopes", acl: "project-acls", authorization: "patient-authorizations" },
  dirNames = {
    scope: "scope_directory_super",
    acl: "acl_directory_super",
    authorization: "patient_authorization_directory_super",
  },
  requests = {
    scope: "scope_create_request",
    acl: "acl_create_request",
    authorization: "patient_authorization_create_request",
  },
  draftNames = {
    scope: "scope_draft",
    acl: "acl_draft",
    authorization: "patient_authorization_draft",
  },
  manualNames = {
    scope: "scope_recorded_review",
    authorization: "patient_authorization_recorded_review",
  },
  publishedNames = {
    scope: "scope_published",
    acl: "acl_published",
    authorization: "patient_authorization_published",
  };
// Draft/manual/empty directory phases are explicit synthetic projections of the
// captured complete phase, using the actual directory's closed metadata keys.
// They are never presented as captured Main HTTP or captured directory bytes.
function directory(kind, phase) {
  if (phase === "published") return F[dirNames[kind]];
  const base = structuredClone(F[dirNames[kind]]);
  if (phase === "empty") {
    base.items = [];
    base.total = 0;
    return base;
  }
  const row = F.registry_current_views[kind][phase].current,
    template = base.items[0];
  for (const key of Object.keys(template)) {
    if (["detail_required", "candidate_reference_only"].includes(key)) continue;
    template[key] = ["acl_id", "authorization_id"].includes(key)
      ? row.source_record_id
      : key.startsWith("authorization_review") && kind !== "scope"
        ? row.authorization_review[key]
        : row[key];
  }
  return base;
}
async function open(
  page,
  {
    kind = "scope",
    phase = "published",
    auditOnly = false,
    roles = ["super_admin"],
    token = "synthetic-research-registry-session",
    active = true,
    hold = null,
    mutate = null,
  } = {}
) {
  const errors = [],
    calls = [],
    unexpected = [],
    state = { phase, hold, release: null, posts: [], actor: "creator" };
  page.on("pageerror", (e) => errors.push(e.message));
  await page
    .context()
    .route("**/*", (r) =>
      new URL(r.request().url()).origin === harness.origin ? r.continue() : r.abort()
    );
  await page.addInitScript(
    (initial) => {
      window.__researchRegistryInitial = initial;
    },
    {
      kind,
      scopeId: kind === "scope" ? null : F.scope_published.scope_id,
      auditOnly,
      roles,
      token,
      active,
    }
  );
  await page.route("**/api/**", async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      p = url.pathname.replace("/api/ai/research-cohort/", ""),
      record = {
        method: req.method(),
        path: p,
        query: Object.fromEntries(url.searchParams),
        body: req.method() === "POST" ? req.postDataJSON() : null,
      };
    calls.push(record);
    let data;
    if (req.method() === "GET" && p === paths[kind]) {
      data = directory(kind, state.phase);
      expect(record.query).toEqual({
        page: "1",
        size: "100",
        ...(kind === "scope" ? {} : { scope_id: F.scope_published.scope_id }),
      });
    } else if (
      req.method() === "GET" &&
      p === "scopes/" + F.scope_published.scope_id &&
      kind !== "scope"
    ) {
      data = F.registry_current_views.scope.published.current;
      expect(record.query).toEqual({ audit_only: "false" });
    } else if (
      req.method() === "GET" &&
      p === paths[kind] + "/" + F[draftNames[kind]].source_record_id
    ) {
      const variant = record.query.audit_only === "true" ? "audit" : "current";
      data =
        state.actor === "independent" && state.phase === "draft"
          ? F.registry_current_views[kind].draft.independent_reviewer_current
          : F.registry_current_views[kind][state.phase][variant];
      if (state.hold === "get") {
        await new Promise((resolve) => {
          state.release = resolve;
        });
        state.hold = null;
      }
      if (mutate) data = mutate(structuredClone(data));
    } else if (req.method() === "POST" && p === paths[kind]) {
      expect(record.body).toEqual(F[requests[kind]]);
      state.posts.push(record);
      state.phase = "draft";
      data = F[draftNames[kind]];
    } else if (
      req.method() === "POST" &&
      p === paths[kind] + "/" + F[draftNames[kind]].source_record_id + "/review"
    ) {
      expect(record.body).toEqual(F.case_review_request);
      state.posts.push(record);
      state.phase = "published";
      data = F[publishedNames[kind]];
    } else if (
      req.method() === "POST" &&
      p === paths[kind] + "/" + F[draftNames[kind]].source_record_id + "/authorization-review"
    ) {
      expect(record.body).toEqual(
        F[
          kind === "scope"
            ? "scope_authorization_review_request"
            : "patient_authorization_review_request"
        ]
      );
      state.posts.push(record);
      state.phase = "recorded_review";
      data = F[manualNames[kind]];
    } else {
      unexpected.push(record);
      return route.fulfill({ status: 503, json: { detail: "unexpected isolated registry route" } });
    }
    return route.fulfill({ json: { code: 200, msg: "success", data } });
  });
  await page.goto(harness.origin);
  await page.waitForFunction(() => !!window.__researchRegistryProbe);
  return { errors, calls, unexpected, state };
}
async function select(page, label, value) {
  const box = page.getByRole("combobox", { name: label, exact: true });
  await expect(box).toBeEnabled();
  await box.press("ArrowDown");
  await page.getByRole("option", { name: value, exact: true }).click();
}
async function inspect(page) {
  await page.getByRole("button", { name: "读取本件完整依据", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
}
for (const kind of Object.keys(names))
  test(
    "actual current " + kind + " complete record is read explicitly with no automatic selection",
    async ({ page }) => {
      const p = await open(page, { kind });
      await expect(
        page.getByRole("button", { name: "读取本件完整依据", exact: true })
      ).toBeVisible();
      expect(
        p.calls.filter((v) => v.path.includes(F[draftNames[kind]].source_record_id))
      ).toHaveLength(0);
      await inspect(page);
      await page.getByRole("button", { name: "显式展开完整登记原文", exact: true }).click();
      const text = page.getByLabel("完整登记原文", { exact: true });
      await expect(text).toBeVisible();
      if (kind === "scope") await expect(text).toContainText(F.scope_create_request.purpose);
      if (kind === "authorization")
        await expect(text).toContainText(
          F.patient_authorization_create_request.original_authority_text
        );
      if (kind === "acl") await expect(text).toContainText(F.acl_create_request.basis_note);
      expect(p.errors).toEqual([]);
      expect(p.unexpected).toEqual([]);
    }
  );
for (const kind of Object.keys(names))
  test(
    "explicit frozen " + kind + " view has no write or collection authority",
    async ({ page }) => {
      const p = await open(page, { kind, auditOnly: true });
      await inspect(page);
      await expect(
        page.getByRole("button", { name: "登记" + names[kind] + "原件", exact: true })
      ).toHaveCount(0);
      await expect(page.getByRole("button", { name: "撤销本件", exact: true })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "提交技术审核", exact: true })).toHaveCount(0);
      expect(p.calls.some((v) => v.method === "POST")).toBe(false);
      expect(p.errors).toEqual([]);
      expect(p.unexpected).toEqual([]);
    }
  );
for (const kind of Object.keys(names))
  test(
    "actual " + kind + " creation uses complete typed form and fresh current readback",
    async ({ page }) => {
      const p = await open(page, { kind, phase: "empty" }),
        body = F[requests[kind]];
      await page.getByRole("button", { name: "登记" + names[kind] + "原件", exact: true }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      if (kind === "scope") {
        for (const [label, key] of [
          ["项目编号", "protocol_key"],
          ["项目标题", "title"],
          ["完整项目目的", "purpose"],
          ["记录起始日期", "date_from"],
          ["记录结束日期", "date_to"],
          ["外部模型处理完整依据", "external_model_use_basis"],
          ["完整授权声明依据", "authorization_basis"],
        ])
          await page
            .getByLabel(label, { exact: true })
            .fill(["date_from", "date_to"].includes(key) ? body.record_window[key] : body[key]);
        await page.getByLabel("完整患者ID集合", { exact: true }).fill(body.patient_ids.join(","));
        await page
          .getByLabel("完整用户ID集合", { exact: true })
          .fill(body.proposed_user_ids.join(","));
        const fs = {
            medical_records: "门诊病历",
            patient_demographics: "有限人口学字段",
            registrations: "挂号记录",
          },
          us = { cohort_criteria_review: "科研队列条件复核" };
        for (const v of body.data_families) await page.getByText(fs[v], { exact: true }).click();
        for (const v of body.permitted_uses) await page.getByText(us[v], { exact: true }).click();
        await select(page, "外部模型处理授权", "未知，不能发送至外部模型");
      }
      if (kind === "acl") {
        await page
          .getByRole("spinbutton", { name: "明确用户ID", exact: true })
          .fill(String(body.user_id));
        await select(page, "明确项目权限", "项目读取与新捕获");
        await page.getByLabel("完整登记依据", { exact: true }).fill(body.basis_note);
      }
      if (kind === "authorization") {
        await page
          .getByRole("spinbutton", { name: "明确患者ID", exact: true })
          .fill(String(body.patient_id));
        await select(page, "明确患者授权类型", "已记录授权");
        await select(page, "明确访问依据", "明确项目成员权限");
        await page.getByText("明确填写有效期", { exact: true }).click();
        await pasteOriginalText(
          page.getByLabel("完整提供授权原文", { exact: true }),
          body.original_authority_text
        );
        await page.getByLabel("授权材料引用", { exact: true }).fill(body.authority_reference);
        await page.getByLabel("完整登记依据", { exact: true }).fill(body.basis_note);
      }
      await page.getByLabel("明确有效起始UTC", { exact: true }).fill(body.valid_from);
      await page.getByLabel("明确有效结束UTC", { exact: true }).fill(body.valid_until);
      await page.getByRole("button", { name: "提交完整原件登记", exact: true }).click();
      await expect(
        page.getByText("原件登记已完成；独立人工核查、技术发布和实际研究读取资格分别核对。", {
          exact: true,
        })
      ).toBeVisible();
      expect(p.state.posts).toHaveLength(1);
      expect(
        p.calls
          .filter((v) => v.path === paths[kind] + "/" + F[draftNames[kind]].source_record_id)
          .at(-1).query
      ).toEqual({ audit_only: "false" });
      expect(p.errors).toEqual([]);
      expect(p.unexpected).toEqual([]);
    }
  );
for (const kind of Object.keys(names))
  test(
    "actual " + kind + " technical publish keeps exact revision and submitted basis",
    async ({ page }) => {
      const p = await open(page, { kind, phase: kind === "acl" ? "draft" : "recorded_review" });
      await inspect(page);
      await select(page, "本次治理决定", "技术发布本件");
      await page
        .getByLabel("本次治理完整依据", { exact: true })
        .fill(F.case_review_request.basis_note);
      await page.getByRole("button", { name: "提交技术审核", exact: true }).click();
      await expect(
        page.getByText("本次治理回执与提交依据一致，已重新读取当前状态。", { exact: true })
      ).toBeVisible();
      expect(p.state.posts).toHaveLength(1);
      expect(p.errors).toEqual([]);
      expect(p.unexpected).toEqual([]);
    }
  );
for (const kind of ["scope", "authorization"])
  test(
    "actual independent " + kind + " reviewer must choose a separate material-review decision",
    async ({ page }) => {
      const p = await open(page, { kind, phase: "draft" });
      p.state.actor = "independent";
      await inspect(page);
      const button = page.getByRole("button", { name: "提交独立授权材料核查", exact: true });
      await expect(button).toBeDisabled();
      await select(page, "本次治理决定", "已独立核查所提供授权材料");
      await page
        .getByLabel("本次治理完整依据", { exact: true })
        .fill(F.scope_authorization_review_request.basis_note);
      await button.click();
      await expect(
        page.getByText("本次治理回执与提交依据一致，已重新读取当前状态。", { exact: true })
      ).toBeVisible();
      expect(p.state.posts).toHaveLength(1);
      expect(p.state.posts[0].path).toContain("/authorization-review");
      expect(p.errors).toEqual([]);
      expect(p.unexpected).toEqual([]);
    }
  );
for (const key of ["token", "roles", "username", "active", "keepalive", "kind", "scope", "close"])
  test("held actual full record cannot restore private body after " + key, async ({ page }) => {
    const p = await open(page, { hold: "get" });
    await page.getByRole("button", { name: "读取本件完整依据", exact: true }).click();
    await expect.poll(() => !!p.state.release).toBe(true);
    await page.evaluate((key) => {
      const p = window.__researchRegistryProbe;
      if (key === "token") p.store.commit("user/token", "next-session");
      if (key === "roles") p.store.commit("user/permissions", ["nurse"]);
      if (key === "username") p.store.commit("user/username", "next-user");
      if (key === "active") p.scope.active = false;
      if (key === "keepalive") p.scope.mounted = false;
      if (key === "kind") p.scope.kind = "acl";
      if (key === "scope") p.scope.scopeId = "00000000-0000-0000-0000-000000000000";
      if (key === "close") p.component.clear();
    }, key);
    p.state.release();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByLabel("完整登记原文", { exact: true })).toHaveCount(0);
    expect(p.errors).toEqual([]);
    expect(p.unexpected).toEqual([]);
  });
for (const bad of ["body", "governance", "audit"])
  test("tampered " + bad + " actual full receipt cannot display original", async ({ page }) => {
    const p = await open(page, {
      mutate: (v) => {
        if (bad === "body") v.original.payload.purpose += "changed";
        if (bad === "governance") v.review_basis_note += "changed";
        if (bad === "audit") v.audit_only = true;
        return v;
      },
    });
    await page.getByRole("button", { name: "读取本件完整依据", exact: true }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "完整原件、回执或目录关系无法核对" })
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(p.errors).toEqual([]);
    expect(p.unexpected).toEqual([]);
  });
for (const roles of [["nurse"], "super_admin", []])
  test(
    "unsupported or malformed role " +
      JSON.stringify(roles) +
      " cannot load a governance directory",
    async ({ page }) => {
      const p = await open(page, { roles });
      await expect(
        page.getByText("当前会话、角色或本项范围不满足读取条件。", { exact: true })
      ).toBeVisible();
      expect(p.calls).toEqual([]);
      expect(p.errors).toEqual([]);
    }
  );
