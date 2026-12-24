const { openNativeTextDetails } = require("./fixtures/native-ui-details.cjs");
const { beforeSourceHarness } = require("./fixtures/source-harness-setup.cjs");
const { test, expect } = require("@playwright/test"),
  { startResearchCohortRootHarness } = require("./fixtures/research-cohort-root-harness.cjs"),
  { openResearchParent: open } = require("./fixtures/research-cohort-root-parent-ui.cjs");
let h;
beforeSourceHarness(test, async () => {
  h = await startResearchCohortRootHarness();
});
test.afterAll(async () => {
  await h?.close();
});
test.afterEach(async ({ page }) => {
  const s = page.__researchParentState;
  if (s) {
    s.release?.();
    expect(s.errors).toEqual([]);
    expect(s.unexpected).toEqual([]);
  }
});
const submit = (page) => page.getByRole("button", { name: "提交科研待核问题任务", exact: true }),
  reread = (page) => page.getByRole("button", { name: "重新核对明确科研病例来源", exact: true });
for (const kind of ["chat", "responses"])
  test(
    "actual .24 admin " +
      kind +
      " complete current Case and same-ID split Task require explicit reads",
    async ({ page }) => {
      const s = await open(page, h, { kind });
      await expect(submit(page)).toBeDisabled();
      expect(s.calls.every((v) => v.path === "/api/ai/features")).toBe(true);
      await reread(page).click();
      await expect(submit(page)).toBeEnabled({ timeout: 15000 });
      const input = page.getByLabel("本次科研待核原问题");
      await input.fill(s.packet.selection.question);
      // Browsers normalize CRLF to LF in textarea values. The submitted text must match what the user sees.
      const question = await input.inputValue();
      expect(question).toBe(s.packet.selection.question.replace(/\r\n?/g, "\n"));
      await page.getByRole("button", { name: "预览本次模型来源与原问题", exact: true }).click();
      await expect(page.getByLabel("本次公开科研来源")).toContainText(
        s.packet.parts_owner.source.source_id
      );
      await page
        .getByRole("dialog", { name: "本次公开模型来源与原问题预览", exact: true })
        .getByLabel("Close this dialog")
        .click();
      await submit(page).click();
      await expect(page.getByLabel("科研任务技术状态")).toContainText("待核问题已保存");
      await page.getByRole("button", { name: "查看本次结果", exact: true }).click();
      await openNativeTextDetails(page, s.packet.parts_owner.result.summary, { timeout: 5000 });
      const post = s.calls.filter((v) => v.method === "POST");
      expect(post).toHaveLength(1);
      expect(JSON.parse(post[0].body)).toEqual({ ...s.packet.selection, question });
      await expect(page.getByRole("button", { name: "生成辅助建议", exact: true })).toHaveCount(0);
    }
  );
for (const [title, initial] of [
  ["null whole", { initialInput: null }],
  ["null ref", { initialInput: { research_cohort_case_id: null } }],
  ["foreign ref", { initialInput: { coding_case_id: "00000000-0000-0000-0000-000000000000" } }],
  ["foreign patient", { patientId: 1 }],
  ["foreign admission", { encounterRef: "00000000-0000-0000-0000-000000000000" }],
  ["foreign SKU", { pharmaceuticalId: 1 }],
])
  test(
    "research native wrapper rejects " + title + " without generic fallback or Source read",
    async ({ page }) => {
      const s = await open(page, h, { initial });
      await expect(
        page.getByText("当前功能配置或来源引用不属于有限科研队列任务，请重新明确选择。", {
          exact: true,
        })
      ).toBeVisible();
      await expect(submit(page)).toHaveCount(0);
      await expect(page.getByRole("button", { name: "生成辅助建议", exact: true })).toHaveCount(0);
      expect(s.calls.every((v) => v.path === "/api/ai/features")).toBe(true);
    }
  );
for (const field of ["mode", "engine", "scope", "revision", "roles", "enabled", "validation"])
  test(
    "current configuration " + field + " mismatch prevents Source and model reads",
    async ({ page }) => {
      const s = await open(page, h, {
        mutateFeature: (f) => {
          if (field === "mode") f.input_mode = "hospital";
          if (field === "engine") f.engine = "native";
          if (field === "scope") f.scope = "patient";
          if (field === "revision") f.revision = "1";
          if (field === "roles") f.allowed_roles = ["admin", "unregistered_role"];
          if (field === "enabled") f.enabled = false;
          if (field === "validation") f.validation_status = "suspended";
        },
      });
      await expect(
        page.getByText("当前功能配置或来源引用不属于有限科研队列任务，请重新明确选择。", {
          exact: true,
        })
      ).toBeVisible();
      await expect(submit(page)).toHaveCount(0);
      expect(s.calls.every((v) => v.path === "/api/ai/features")).toBe(true);
    }
  );
test("actual config containing doctor does not grant Doctor native research use", async ({
  page,
}) => {
  const s = await open(page, h, { roles: ["doctor"] });
  await expect(submit(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "生成辅助建议", exact: true })).toHaveCount(0);
  expect(s.calls.every((v) => v.path === "/api/ai/features")).toBe(true);
});
test("unselected explicit scope opens neither a Case nor an automatic first candidate", async ({
  page,
}) => {
  const s = await open(page, h, { initial: { initialInput: {} } });
  await expect(submit(page)).toBeDisabled();
  await expect(reread(page)).toHaveCount(0);
  expect(s.calls.every((v) => v.path === "/api/ai/features")).toBe(true);
});
for (const boundary of ["token", "username", "keepalive"])
  test(
    "new " + boundary + " clears previous free question and requires explicit Source reread",
    async ({ page }) => {
      const s = await open(page, h);
      await reread(page).click();
      await expect(submit(page)).toBeEnabled();
      await page.getByLabel("本次科研待核原问题").fill("PRIVATE_PRIOR_RESEARCH_QUESTION");
      await page.evaluate((boundary) => {
        const p = window.__researchRootProbe;
        if (boundary === "token") p.store.commit("user/token", "new-research-session");
        if (boundary === "username") p.store.commit("user/username", "another-author");
        if (boundary === "keepalive") p.scope.mounted = false;
      }, boundary);
      if (boundary === "keepalive")
        await page.evaluate(() => (window.__researchRootProbe.scope.mounted = true));
      await expect(page.getByLabel("本次科研待核原问题")).toHaveValue("");
      await expect(submit(page)).toBeDisabled();
      expect(s.calls.filter((v) => v.method === "POST")).toEqual([]);
    }
  );
test("after native binding, switching to generic feature cannot downgrade this session", async ({
  page,
}) => {
  const s = await open(page, h);
  await expect(reread(page)).toBeVisible();
  await page.evaluate(() => {
    const p = window.__researchRootProbe;
    p.parent.$.setupState.featureKey = "operations_qa";
    p.scope.initialInput = {};
  });
  await expect(page.getByRole("button", { name: "生成辅助建议", exact: true })).toHaveCount(0);
  await expect(submit(page)).toHaveCount(0);
  expect(s.calls.every((v) => v.path === "/api/ai/features")).toBe(true);
});
for (const boundary of ["close", "token"])
  test(
    "held current Source GET cannot restore native selection after " + boundary,
    async ({ page }) => {
      const s = await open(page, h, { hold: "source" });
      await reread(page).click();
      await expect.poll(() => !!s.release).toBe(true);
      await page.evaluate((boundary) => {
        const p = window.__researchRootProbe;
        if (boundary === "close") p.scope.mounted = false;
        else p.store.commit("user/token", "new-inflight-session");
      }, boundary);
      s.release();
      if (boundary === "close")
        await page.evaluate(() => (window.__researchRootProbe.scope.mounted = true));
      await expect(submit(page)).toBeDisabled();
      expect(s.calls.filter((v) => v.method === "POST")).toEqual([]);
    }
  );
test("actual independently authorized Super configuration exemption opens only a pending explicit Case reference", async ({
  page,
}) => {
  const proof = require("./fixtures/research-cohort-root-parent-ui.cjs").superProof,
    s = await open(page, h, {
      roles: ["super_admin"],
      initial: { initialInput: { research_cohort_case_id: proof.case_id } },
    });
  expect(proof.allowed_roles).toEqual(["admin", "doctor"]);
  expect(proof.responses.map((v) => v.status)).toEqual([200, 409]);
  await expect(reread(page)).toBeVisible();
  await expect(submit(page)).toBeDisabled();
  expect(s.calls.every((v) => v.path === "/api/ai/features")).toBe(true);
});
