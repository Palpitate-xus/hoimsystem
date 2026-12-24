const { beforeSourceHarness } = require("./fixtures/source-harness-setup.cjs");
const { openNativeDetails } = require("./fixtures/native-ui-details.cjs");
const { test, expect } = require("@playwright/test");
const {
  startDocumentExtractionAssistantHarness,
} = require("./fixtures/document-extraction-assistant-harness.cjs");
const {
  fixture: f,
  setupDocumentExtractionAssistant,
} = require("./fixtures/document-extraction-assistant-ui.cjs");
let harness;
beforeSourceHarness(test, async () => {
  harness = await startDocumentExtractionAssistantHarness();
});
test.afterAll(async () => {
  await harness?.close();
});
test.afterEach(async ({ page }) => {
  expect(page.__documentAssistantContext?.errors || []).toEqual([]);
  expect(page.__documentAssistantContext?.unexpected || []).toEqual([]);
});
const other = "supply_forecast",
  main = f.chat.states.succeeded.detail.data.run_id;
async function open(page, config = {}, initial = {}) {
  const ctx = await setupDocumentExtractionAssistant(page, config);
  await page.addInitScript(
    (v) => {
      window.__documentAssistantInitial = v;
    },
    {
      mode: "parent",
      featureKeys: ["guideline_ingestion", other],
      initialFeature: "guideline_ingestion",
      initialInput: f.chat.request.input,
      ...initial,
    }
  );
  await page.goto(harness.origin);
  await page.waitForFunction(() => !!window.__documentAssistantProbe?.assistant);
  return ctx;
}
async function choose(page) {
  await page.getByRole("button", { name: "核对预置原件", exact: true }).click();
  await expect(page.getByRole("button", { name: "提交未审核条款抽取", exact: true })).toBeEnabled();
}
async function ready(page, config = {}) {
  const ctx = await open(page, config);
  await choose(page);
  await page.getByRole("button", { name: "提交未审核条款抽取", exact: true }).click();
  await openNativeDetails(page, "抽取固定摘要");
  return ctx;
}
async function noGeneric(page) {
  await expect(page.getByRole("button", { name: "生成辅助建议", exact: true })).toHaveCount(0);
  await expect(page.getByText("补充资料或问题", { exact: true })).toHaveCount(0);
  await expect(page.getByPlaceholder("搜索有访问权限的患者", { exact: true })).toHaveCount(0);
  await expect(page.getByText("补充 JSON（可选）", { exact: true })).toHaveCount(0);
}
async function flush(page) {
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  );
}
test("real AIAssistant uses only dedicated source preview/task/history and hides generic submit/JSON/patient flows", async ({
  page,
}) => {
  const ctx = await open(page);
  await noGeneric(page);
  await choose(page);
  await page.getByRole("button", { name: "预览完整原文与引用", exact: true }).click();
  await page.getByRole("button", { name: "展开原文证据", exact: true }).click();
  await expect(page.getByLabel("抽取预览完整原文")).toBeVisible();
  await page.getByRole("dialog").getByLabel("Close this dialog").click();
  await page.getByRole("button", { name: "提交未审核条款抽取", exact: true }).click();
  await openNativeDetails(page, "抽取固定摘要");
  await page.getByRole("button", { name: "读取此原文任务历史", exact: true }).click();
  await expect(page.getByLabel("所选原文任务历史")).toBeVisible();
  await noGeneric(page);
  expect(ctx.calls.filter((c) => c.method === "POST").map((c) => c.path)).toEqual([
    "ai/document-extraction/context",
    "ai/runs",
  ]);
});
for (const id of [f.chat.request.input.document_original_id, null])
  test(
    "wrong feature plus explicit original marker " + String(id) + " never falls back",
    async ({ page }) => {
      const ctx = await open(
        page,
        {},
        { initialFeature: other, initialInput: { document_original_id: id } }
      );
      await expect(
        page.getByText("原文提取配置不可用，请联系管理员。", { exact: true })
      ).toBeVisible();
      await noGeneric(page);
      expect(ctx.calls.map((c) => c.path)).toEqual(["ai/features"]);
    }
  );
for (const mutation of ["feature_key", "removed_mode", "other_mode"])
  test(
    "sticky document mode clears private task on " + mutation + " with no generic API fallback",
    async ({ page }) => {
      const ctx = await ready(page),
        before = ctx.calls.length;
      await page.evaluate(
        ({ mutation, other }) => {
          const s = window.__documentAssistantProbe.assistant.$.setupState;
          if (mutation === "feature_key") s.featureKey = other;
          else {
            const feature = s.features.find((x) => x.key === "guideline_ingestion");
            if (mutation === "removed_mode") delete feature.input_mode;
            else feature.input_mode = "external_llm";
          }
        },
        { mutation, other }
      );
      await expect(
        page.getByText("原文提取配置不可用，请联系管理员。", { exact: true })
      ).toBeVisible();
      await expect(page.getByLabel("第1条逐字引文")).toHaveCount(0);
      await noGeneric(page);
      await flush(page);
      expect(ctx.calls.slice(before)).toEqual([]);
    }
  );
for (const change of ["patient", "encounter", "extra_input", "null_original"])
  test(
    "real Parent clears actual source/task for invalid " + change + " scope",
    async ({ page }) => {
      const ctx = await ready(page),
        before = ctx.calls.length;
      await page.evaluate((change) => {
        const p = window.__documentAssistantProbe;
        if (change === "patient") p.scope.patientId = 1;
        if (change === "encounter") p.scope.encounterRef = "other-admission";
        if (change === "extra_input")
          p.scope.initialInput = { ...p.scope.initialInput, home_id: 1 };
        if (change === "null_original") p.scope.initialInput = { document_original_id: null };
      }, change);
      await expect(page.getByText("原文引用无效，请重新选择。", { exact: true })).toBeVisible();
      await expect(page.getByLabel("第1条逐字引文")).toHaveCount(0);
      await noGeneric(page);
      await flush(page);
      expect(ctx.calls.slice(before)).toEqual([]);
    }
  );
for (const change of ["token", "role", "username", "keepalive"])
  test("real Parent loses private run and initial question on " + change, async ({ page }) => {
    await ready(page);
    await page.evaluate((change) => {
      const p = window.__documentAssistantProbe;
      if (change === "token") p.store.commit("user/token", "new-session");
      if (change === "role") p.store.commit("user/permissions", ["admin"]);
      if (change === "username") p.store.commit("user/username", "new-user");
      if (change === "keepalive") p.scope.mounted = false;
    }, change);
    await expect(page.getByLabel("第1条逐字引文")).toHaveCount(0);
    if (change === "role")
      await page.evaluate(() =>
        window.__documentAssistantProbe.store.commit("user/permissions", ["super_admin"])
      );
    if (change === "keepalive")
      await page.evaluate(() => (window.__documentAssistantProbe.scope.mounted = true));
    await expect(page.getByLabel("原文抽取可选问题")).toHaveValue("");
    await expect(page.getByLabel("已核对抽取原件")).toHaveCount(0);
    await noGeneric(page);
  });
test("held actual full response cannot restore private result after Parent token transition", async ({
  page,
}) => {
  let enter, release;
  const held = new Promise((r) => {
      enter = r;
    }),
    gate = new Promise((r) => {
      release = r;
    });
  await open(page, {
    beforeResponse: async ({ method, path }) => {
      if (method === "GET" && path === "ai/runs/" + main) {
        enter();
        await gate;
      }
    },
  });
  await choose(page);
  await page.getByRole("button", { name: "提交未审核条款抽取", exact: true }).click();
  await held;
  const done = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith("/ai/runs/" + main));
  await page.evaluate(() =>
    window.__documentAssistantProbe.store.commit("user/token", "new-session")
  );
  release();
  await (await done).finished();
  await flush(page);
  await expect(page.getByLabel("第1条逐字引文")).toHaveCount(0);
  await expect(page.getByLabel("原文抽取可选问题")).toHaveValue("");
});
