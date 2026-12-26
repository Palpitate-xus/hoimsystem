const { pasteOriginalText } = require("./fixtures/paste-original-text.cjs");
const { fillNativeDetails } = require("./fixtures/native-ui-details.cjs");
const { test, expect } = require("@playwright/test");
const {
  startResearchVariableSourceDomHarness,
} = require("./fixtures/research-variable-source-dom-harness.cjs");
const {
  F,
  openResearchVariableSource: open,
  chooseProject,
  directory,
  select,
  assertClean,
} = require("./fixtures/research-variable-source-dom-ui.cjs");
let harness;
test.beforeAll(async () => {
  harness = await startResearchVariableSourceDomHarness();
});
test.afterAll(async ({}, info) => {
  if (!harness) return;
  await harness.close();
  await info.attach("original-variable-source-dom-cleanup", {
    body: JSON.stringify({
      closed: !harness.listening,
      removed: !require("node:fs").existsSync(harness.directory),
      unhandled: harness.unhandled,
    }),
    contentType: "application/json",
  });
});
test("no project, patient, dictionary or first batch is silently selected or fetched", async ({
  page,
}) => {
  const s = await open(page, harness);
  await expect(page.getByRole("button", { name: "刷新变量来源目录", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "登记明确变量字典", exact: true })).toHaveCount(0);
  expect(s.seen).toEqual([]);
  assertClean(s);
});
test("explicit project plus whole dictionary pair preserves hidden original until explicit expansion", async ({
  page,
}) => {
  const s = await open(page, harness);
  await chooseProject(page);
  await directory(page);
  await expect(page.getByLabel("完整变量来源原件", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "显式展开完整来源原件", exact: true }).click();
  await expect(page.getByLabel("完整变量来源原件", { exact: true })).toContainText(
    F.data(
      "dictionary.published.definition"
    ).value.payload.variables[0].extraction_instruction.split("\ufeff")[0]
  );
  expect(s.seen.filter((v) => v.path.endsWith("/parts/definition"))).toHaveLength(1);
  expect(s.seen.filter((v) => v.path.endsWith("/parts/scope"))).toHaveLength(1);
  assertClean(s);
});
test("typed dictionary form sends every actual field without JSON editing or preconfirmed review", async ({
  page,
}) => {
  const s = await open(page, harness);
  await chooseProject(page);
  await page.getByRole("button", { name: "登记明确变量字典", exact: true }).click();
  const request = F.record("dictionary.create").request_json,
    v = request.variables[0];
  for (const [label, value] of [
    ["字典标题", request.title],
    ["完整研究用途", request.purpose],
    ["完整字典登记依据", request.basis_note],
  ])
    await page.getByLabel(label, { exact: true }).fill(value);
  await page.getByRole("button", { name: "添加明确变量", exact: true }).click();
  await page.getByLabel("变量键 1", { exact: true }).fill(v.variable_key);
  await page.getByLabel("变量显示名称 1", { exact: true }).fill(v.label);
  await select(page, "明确原记录族 1", "门诊病历原记录");
  await select(page, "明确原字段 1", "symptom · verbatim_text");
  await page.getByLabel("原记录窗口首日 1", { exact: true }).fill(v.record_window.date_from);
  await page.getByLabel("原记录窗口末日 1", { exact: true }).fill(v.record_window.date_to);
  await page.getByText("未知，保留null", { exact: true }).click();
  await pasteOriginalText(
    page.getByLabel("完整抽取口径与依据 1", { exact: true }),
    v.extraction_instruction
  );
  await page.getByRole("button", { name: "提交完整来源草稿", exact: true }).click();
  await expect(
    page.getByText("完整草稿已创建并重读；未自动技术发布、模型调用或导出。", { exact: true })
  ).toBeVisible();
  await expect(page.getByRole("dialog", { name: "变量来源完整核对", exact: true })).toBeVisible();
  await expect(page.locator(".el-overlay-dialog:visible")).toHaveCount(1);
  expect(s.posts).toHaveLength(1);
  expect(s.posts[0].body).toEqual(request);
  assertClean(s);
});
test("independent definition review sends actual content CAS and remains a draft", async ({
  page,
}) => {
  const s = await open(page, harness, { roles: ["doctor"], phase: "draft" });
  await chooseProject(page);
  await directory(page);
  await select(page, "变量来源本次决定", "独立核查所提供变量定义");
  await page
    .getByLabel("变量来源本次完整依据", { exact: true })
    .fill(F.record("dictionary.definition_review").request_json.basis_note);
  await page.getByRole("button", { name: "提交独立变量定义核查", exact: true }).click();
  await expect(
    page.getByText("本次治理和完整分件已核对；当前患者、项目用途和模型权限仍分别由服务端核验。", {
      exact: true,
    })
  ).toBeVisible();
  await expect(page.getByText(/独立定义核查 recorded_reviewed/)).toBeVisible();
  expect(s.posts).toHaveLength(1);
  assertClean(s);
});
test("Super explicitly publishes reviewed dictionary and verifies exact fresh full parts", async ({
  page,
}) => {
  const s = await open(page, harness, { roles: ["super_admin"], phase: "definition_reviewed" });
  await chooseProject(page);
  await directory(page);
  await select(page, "变量来源本次决定", "技术发布本件");
  await page
    .getByLabel("变量来源本次完整依据", { exact: true })
    .fill(F.record("dictionary.publish").request_json.basis_note);
  await page.getByRole("button", { name: "提交变量来源技术审核", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "用本字典明确捕获患者批次", exact: true })
  ).toBeVisible();
  expect(s.posts).toHaveLength(1);
  assertClean(s);
});
test("whole explicit patient preview and actual Batch draft do not select or call a model", async ({
  page,
}) => {
  const s = await open(page, harness);
  await chooseProject(page);
  await directory(page);
  await page.getByRole("button", { name: "用本字典明确捕获患者批次", exact: true }).click();
  await page.getByText("项目患者 " + F.source.patient_ids[0], { exact: true }).click();
  await page.getByRole("button", { name: "按当前授权预览完整批次", exact: true }).click();
  await expect(page.getByText(/本次预览已核对全部/)).toBeVisible();
  await page
    .getByLabel("完整批次捕获依据", { exact: true })
    .fill(F.record("batch.create").request_json.basis_note);
  await page.getByRole("button", { name: "提交完整来源草稿", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "变量来源完整核对", exact: true })).toBeVisible();
  await expect(
    page.getByText("完整草稿已创建并重读；未自动技术发布、模型调用或导出。", { exact: true })
  ).toBeVisible();
  expect(s.posts).toHaveLength(1);
  expect(s.seen.some((v) => v.path.includes("/runs"))).toBe(false);
  assertClean(s);
});
test("Super technical directory keeps every private part unavailable and cannot select", async ({
  page,
}) => {
  const s = await open(page, harness, { auditOnly: true, roles: ["super_admin"] });
  await page.getByRole("button", { name: "刷新变量来源目录", exact: true }).click();
  await page.getByRole("button", { name: "核对本件技术元数据", exact: true }).click();
  const detail = page.getByRole("dialog", { name: "变量来源完整核对", exact: true });
  await expect(detail).toContainText(F.source.dictionary_id);
  await expect(detail.getByText("当前无权读取完整来源。", { exact: true })).toBeVisible();
  expect(s.seen.every((v) => v.path.includes("/technical/"))).toBe(true);
  for (const label of ["显式展开完整来源原件", "提交变量来源技术审核", "明确选择本完整批次"])
    await expect(page.getByRole("button", { name: label, exact: true })).toHaveCount(0);
  assertClean(s);
});
test("explicit initial Batch is pending until full fresh read and no first selection is inferred", async ({
  page,
}) => {
  const s = await open(page, harness, {
    mode: "input",
    initialReferences: { research_variable_batch_id: F.source.batch_id },
  });
  expect(s.seen).toEqual([]);
  await page.getByRole("button", { name: "核对传入批次", exact: true }).click();
  await expect(page.getByText(/已选择批次/)).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        window.__researchVariableSourceProbe.events.at(-1).value.references
          .research_variable_batch_id
    )
  ).toBe(F.source.batch_id);
  assertClean(s);
});
for (const key of ["token", "role", "username", "active", "keepalive", "close", "destroy"])
  test("held complete Batch read cannot restore after " + key, async ({ page }) => {
    const s = await open(page, harness, {
      mode: "input",
      initialReferences: { research_variable_batch_id: F.source.batch_id },
      hold: "source",
    });
    await page.getByRole("button", { name: "核对传入批次", exact: true }).click();
    await expect.poll(() => !!s.release).toBe(true);
    await page.evaluate((key) => {
      const p = window.__researchVariableSourceProbe;
      if (key === "token") p.store.commit("user/token", "next-session");
      if (key === "role") p.store.commit("user/permissions", ["nurse"]);
      if (key === "username") p.store.commit("user/username", "another-user");
      if (key === "active") p.scope.active = false;
      if (key === "keepalive") p.scope.mounted = false;
      if (key === "close") p.component.clear();
      if (key === "destroy") p.scope.destroyed = true;
    }, key);
    s.release();
    await expect(page.getByText(/已选择批次/)).toHaveCount(0);
    expect(
      await page.evaluate(() => window.__researchVariableSourceProbe.events.at(-1).value)
    ).toBe(null);
    assertClean(s);
  });
for (const initialReferences of [
  { research_variable_batch_id: null },
  { research_variable_batch_id: F.source.batch_id, patient_id: 1 },
  { charge_case_id: F.source.batch_id },
])
  test(
    "foreign or null explicit reference sends zero Source requests " +
      JSON.stringify(initialReferences),
    async ({ page }) => {
      const s = await open(page, harness, { mode: "input", initialReferences });
      await expect(page.getByRole("alert").filter({ hasText: "传入的批次引用无效" })).toBeVisible();
      expect(s.seen).toEqual([]);
      assertClean(s);
    }
  );
for (const options of [
  { token: " " },
  { username: " " },
  { roles: ["patient"] },
  { auditOnly: true, roles: ["pharmacist"] },
])
  test(
    "invalid current session or technical role performs zero requests " + JSON.stringify(options),
    async ({ page }) => {
      const s = await open(page, harness, options);
      await expect(
        page.getByText("当前会话、角色或模式不满足本项条件。", { exact: true })
      ).toBeVisible();
      expect(s.seen).toEqual([]);
      assertClean(s);
    }
  );
test("programmatic nested Source selection survives actual ElementPlus close transition", async ({
  page,
}) => {
  const s = await open(page, harness, { mode: "input" });
  await page.getByRole("button", { name: "选择变量来源", exact: true }).click();
  await chooseProject(page);
  await directory(page, "batch");
  await page.getByRole("button", { name: "明确选择本完整批次", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  );
  await expect(page.getByText(/已选择批次/)).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        window.__researchVariableSourceProbe.events.at(-1).value.references
          .research_variable_batch_id
    )
  ).toBe(F.source.batch_id);
  expect(s.seen.filter((v) => v.path.endsWith("/parts/snapshot"))).toHaveLength(2);
  assertClean(s);
});
test("Super publishes an actual full Batch draft through distinct current parts", async ({
  page,
}) => {
  const s = await open(page, harness, { roles: ["super_admin"], batchPhase: "draft" });
  await chooseProject(page);
  await directory(page, "batch");
  await select(page, "变量来源本次决定", "技术发布本件");
  await page
    .getByLabel("变量来源本次完整依据", { exact: true })
    .fill(F.record("batch.publish").request_json.basis_note);
  await page.getByRole("button", { name: "提交变量来源技术审核", exact: true }).click();
  await expect(page.getByRole("button", { name: "明确选择本完整批次", exact: true })).toBeVisible();
  expect(s.posts).toHaveLength(1);
  assertClean(s);
});
for (const kind of ["dictionary", "batch"])
  test(
    "explicit " + kind + " withdrawal verifies actual complete revision and cannot execute",
    async ({ page }) => {
      const s = await open(page, harness, { roles: ["super_admin"] });
      await chooseProject(page);
      await directory(page, kind);
      await page
        .getByLabel("变量来源本次完整依据", { exact: true })
        .fill(F.record(kind + ".revoke").request_json.basis_note);
      await page.getByRole("button", { name: "按原作者或超管权限撤销本件", exact: true }).click();
      await expect(
        page.getByText(
          "本次治理和完整分件已核对；当前患者、项目用途和模型权限仍分别由服务端核验。",
          { exact: true }
        )
      ).toBeVisible();
      await expect(page.getByText(/当前来源条件不满足/)).toBeVisible();
      await expect(
        page.getByRole("button", { name: "明确选择本完整批次", exact: true })
      ).toHaveCount(0);
      expect(s.posts).toHaveLength(1);
      assertClean(s);
    }
  );
test("actual rejected definition remains readable under permission without becoming eligible", async ({
  page,
}) => {
  const s = await open(page, harness, { rejected: true });
  await chooseProject(page);
  await directory(page);
  await expect(page.getByText(/当前来源条件不满足/)).toBeVisible();
  for (const name of ["用本字典明确捕获患者批次", "提交独立变量定义核查", "提交变量来源技术审核"])
    await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
  assertClean(s);
});
test("Pharmacist can choose an explicit76 project without querying the four-role registry", async ({
  page,
}) => {
  const s = await open(page, harness, { roles: ["pharmacist"] });
  await expect(page.getByLabel("已授权变量项目标识", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "读取授权变量项目", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "读取明确项目目录", exact: true })).toHaveCount(0);
  expect(s.seen).toEqual([]);
  assertClean(s);
});
test("source withdrawal and corrupt whole original both clear a pending Input", async ({
  page,
}) => {
  const s = await open(page, harness, {
    mode: "input",
    initialReferences: { research_variable_batch_id: F.source.batch_id },
    corrupt: true,
  });
  await page.getByRole("button", { name: "核对传入批次", exact: true }).click();
  await expect(
    page.getByText("当前完整批次、治理关系或用途无法核对；请显式重读。", { exact: true })
  ).toBeVisible();
  expect(await page.evaluate(() => window.__researchVariableSourceProbe.events.at(-1).value)).toBe(
    null
  );
  assertClean(s);
});
test("actual withdrawn permission 403 denies full Batch even in Super mode", async ({ page }) => {
  const s = await open(page, harness, {
    mode: "input",
    roles: ["super_admin"],
    deny: true,
    initialReferences: { research_variable_batch_id: F.source.batch_id },
  });
  await page.getByRole("button", { name: "核对传入批次", exact: true }).click();
  await expect(
    page.getByText("当前项目或逐患者研究授权不足，旧来源已清除。", { exact: true })
  ).toBeVisible();
  expect(s.seen.filter((v) => v.path.includes("/parts/"))).toHaveLength(0);
  assertClean(s);
});
test("destroying an already selected Input emits final null and leaves no retained clinical source", async ({
  page,
}) => {
  const s = await open(page, harness, {
    mode: "input",
    initialReferences: { research_variable_batch_id: F.source.batch_id },
  });
  await page.getByRole("button", { name: "核对传入批次", exact: true }).click();
  await expect(page.getByText(/已选择批次/)).toBeVisible();
  await page.evaluate(() => {
    window.__researchVariableSourceProbe.scope.destroyed = true;
  });
  await expect(page.getByText("已卸载", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.__researchVariableSourceProbe.events.at(-1).value)).toBe(
    null
  );
  assertClean(s);
});
test("late WebCrypto full source verification cannot survive current identity change", async ({
  page,
}) => {
  const s = await open(page, harness, {
    mode: "input",
    initialReferences: { research_variable_batch_id: F.source.batch_id },
  });
  await page.evaluate(() => {
    const original = crypto.subtle.digest.bind(crypto.subtle);
    let held = false;
    crypto.subtle.digest = (...args) => {
      if (held) return original(...args);
      held = true;
      return new Promise((resolve) => {
        window.__releaseCrypto = async () => resolve(await original(...args));
      });
    };
  });
  await page.getByRole("button", { name: "核对传入批次", exact: true }).click();
  await expect.poll(() => page.evaluate(() => !!window.__releaseCrypto)).toBe(true);
  await page.evaluate(async () => {
    window.__researchVariableSourceProbe.store.commit("user/username", "new-reader");
    await window.__releaseCrypto();
  });
  await expect(page.getByText(/已选择批次/)).toHaveCount(0);
  expect(await page.evaluate(() => window.__researchVariableSourceProbe.events.at(-1).value)).toBe(
    null
  );
  assertClean(s);
});
test("reactivation keeps initial reference pending until a new explicit read", async ({ page }) => {
  const s = await open(page, harness, {
    mode: "input",
    initialReferences: { research_variable_batch_id: F.source.batch_id },
  });
  await page.getByRole("button", { name: "核对传入批次", exact: true }).click();
  await expect(page.getByText(/已选择批次/)).toBeVisible();
  const count = s.seen.length;
  await page.evaluate(async () => {
    const p = window.__researchVariableSourceProbe;
    p.scope.active = false;
    await new Promise((r) => setTimeout(r, 0));
    p.scope.active = true;
  });
  await expect(page.getByText(/待核对批次：/)).toBeVisible();
  expect(s.seen).toHaveLength(count);
  expect(await page.evaluate(() => window.__researchVariableSourceProbe.events.at(-1).value)).toBe(
    null
  );
  assertClean(s);
});
test("manual known reference requires explicit whole read and editing it clears availability", async ({
  page,
}) => {
  const s = await open(page, harness, { mode: "input" });
  await fillNativeDetails(page, "明确已授权批次引用", F.source.batch_id);
  expect(s.seen).toEqual([]);
  await page.getByRole("button", { name: "读取已知批次", exact: true }).click();
  await expect(page.getByText(/已选择批次/)).toBeVisible();
  await fillNativeDetails(page, "明确已授权批次引用", "not-a-batch");
  await expect(page.getByText(/已选择批次/)).toHaveCount(0);
  expect(await page.evaluate(() => window.__researchVariableSourceProbe.events.at(-1).value)).toBe(
    null
  );
  assertClean(s);
});
test("user close invalidates an actual held nested complete read before dialog leave", async ({
  page,
}) => {
  const s = await open(page, harness, { mode: "input", hold: "source" });
  await page.getByRole("button", { name: "选择变量来源", exact: true }).click();
  await chooseProject(page);
  await page.getByText("完整变量批次", { exact: true }).click();
  await page.getByRole("button", { name: "刷新变量来源目录", exact: true }).click();
  await page.getByRole("button", { name: "按当前授权读取完整两件", exact: true }).click();
  await expect.poll(() => !!s.release).toBe(true);
  await page
    .getByRole("dialog", { name: "明确选择变量来源", exact: true })
    .locator(".el-dialog__headerbtn")
    .first()
    .click();
  s.release();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText(/已选择批次/)).toHaveCount(0);
  expect(await page.evaluate(() => window.__researchVariableSourceProbe.events.at(-1).value)).toBe(
    null
  );
  assertClean(s);
});
test("Batch displayed literal bytes remain exact and complete proof never equates null with absence", async ({
  page,
}) => {
  const s = await open(page, harness);
  await chooseProject(page);
  await directory(page, "batch");
  await page.getByRole("button", { name: "显式展开完整来源原件", exact: true }).click();
  const literal = F.data("batch.published.source").value.documents.find(
    (v) => typeof v.literal === "string" && v.literal.includes("🧪")
  );
  if (literal)
    expect(
      await page.getByLabel("变量来源原字面值", { exact: true }).locator("pre").allTextContents()
    ).toContain(literal.literal);
  const detail = JSON.parse(await page.getByLabel("完整变量来源原件", { exact: true }).textContent());
  expect(detail.source.documents).toEqual(F.data("batch.published.source").value.documents);
  expect(detail.snapshot.snapshot.capture.records).toEqual(
    F.data("batch.published.snapshot").value.snapshot.capture.records
  );
  assertClean(s);
});
test("changing selected patients invalidates held full preview and blocks stale create", async ({
  page,
}) => {
  const s = await open(page, harness, { hold: "preview" });
  await chooseProject(page);
  await directory(page);
  await page.getByRole("button", { name: "用本字典明确捕获患者批次", exact: true }).click();
  await page.getByText("项目患者 " + F.source.patient_ids[0], { exact: true }).click();
  await page.getByRole("button", { name: "按当前授权预览完整批次", exact: true }).click();
  await expect.poll(() => !!s.release).toBe(true);
  await page.getByText("项目患者 " + F.source.patient_ids[0], { exact: true }).click();
  s.release();
  await page
    .getByLabel("完整批次捕获依据", { exact: true })
    .fill(F.record("batch.create").request_json.basis_note);
  await page.getByRole("button", { name: "提交完整来源草稿", exact: true }).click();
  await expect(
    page
      .getByRole("dialog", { name: "明确患者与完整变量批次", exact: true })
      .getByText("请填写完整类型字段、明确依据，并重新预览当前批次。", { exact: true })
  ).toBeVisible();
  expect(s.posts).toHaveLength(0);
  assertClean(s);
});
