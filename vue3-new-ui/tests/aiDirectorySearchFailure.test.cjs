const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { parse: parseVue } = require("@vue/compiler-sfc");
const { parse } = require("@babel/parser");
const vue = require("vue");

function setup(reply) {
  const { descriptor } = parseVue(
    fs.readFileSync(path.resolve(__dirname, "../src/views/system/aiManagement.vue"), "utf8")
  );
  let body = descriptor.scriptSetup.content;
  const imports = parse(body, { sourceType: "module" }).program.body.filter(
    (node) => node.type === "ImportDeclaration"
  );
  const store = vue.reactive({
    state: {
      user: {
        accessToken: "test-session",
        username: "super01",
        permissions: ["super_admin"],
        authorization: {
          version: 1,
          permission_codes: ["GET /api/ai/admin/knowledge", "GET /api/ai/admin/grants"],
        },
      },
    },
  });
  const scope = {};
  for (const item of imports)
    for (const spec of item.specifiers) {
      const name = spec.local.name;
      scope[name] =
        item.source.value === "vue"
          ? ["onMounted", "onBeforeUnmount", "onDeactivated"].includes(name)
            ? () => {}
            : vue[name]
          : name === "store"
            ? store
            : item.source.value === "@/api/ai"
              ? (params) => reply(name, params)
              : name.startsWith("AI_MANAGEMENT_")
                ? []
                : name === "ElMessage"
                  ? { error() {}, info() {}, success() {}, warning() {} }
                  : {};
    }
  for (const item of [...imports].reverse())
    body = body.slice(0, item.start) + body.slice(item.end);
  const effects = vue.effectScope();
  const state = effects.run(() =>
    new Function(
      ...Object.keys(scope),
      body +
        "\nreturn {knowledge,grants,knowledgeTotal,grantTotal,knowledgeError,grantError,knowledgeSearch,grantSearch,searchKnowledge,searchGrants};"
    )(...Object.values(scope))
  );
  return { state, store, stop: () => effects.stop() };
}

for (const domain of ["knowledge", "grants"]) {
  test(`${domain}: reject failed searches, ignore old failures and invalidate same-role authorization`, async () => {
    let rejectOld;
    const calls = [];
    const { state, store, stop } = setup((name, params) => {
      calls.push({ name, params });
      if (params.keyword === "old")
        return new Promise((_, reject) => {
          rejectOld = reject;
        });
      if (params.keyword === "fail") return Promise.reject(new Error("network failure"));
      return Promise.resolve({ data: [{ id: 99 }], total: 1 });
    });
    try {
      const search = domain === "knowledge" ? "searchKnowledge" : "searchGrants";
      const query = domain === "knowledge" ? "knowledgeSearch" : "grantSearch";
      const error = domain === "knowledge" ? "knowledgeError" : "grantError";
      const total = domain === "knowledge" ? "knowledgeTotal" : "grantTotal";
      await state[search]();
      state[query].value = "fail";
      await assert.doesNotReject(state[search]());
      assert.deepEqual(state[domain].value, []);
      assert.equal(state[total].value, 0);
      assert.match(state[error].value, /失败/);
      state[query].value = "old";
      const previous = state[search]();
      state[query].value = "current";
      await state[search]();
      rejectOld(new Error("late failure"));
      await assert.doesNotReject(previous);
      assert.equal(state[domain].value[0].id, 99);
      assert.equal(state[error].value, "");
      state[query].value = "old";
      const pending = state[search]();
      store.state.user.authorization = { version: 2, permission_codes: [] };
      assert.deepEqual(state[domain].value, []);
      assert.equal(state[total].value, 0);
      const before = calls.length;
      await state[search]();
      assert.equal(calls.length, before);
      assert.match(state[error].value, /权限/);
      rejectOld(new Error("revoked late failure"));
      await assert.doesNotReject(pending);
      assert.match(state[error].value, /权限/);
      store.state.user.authorization = null;
      state[query].value = "current";
      await state[search]();
      assert.equal(state[domain].value[0].id, 99);
    } finally {
      stop();
    }
  });
}
