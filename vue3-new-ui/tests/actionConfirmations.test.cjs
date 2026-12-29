const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const Vue = require("vue");
const { parse: parseSFC } = require("@vue/compiler-sfc");
const { parse } = require("@babel/parser");

function harness(file, decision = "confirm") {
  const source = fs.readFileSync(path.join(__dirname, "../src/views", file), "utf8");
  const { descriptor } = parseSFC(source);
  const script = descriptor.scriptSetup.content;
  const ast = parse(script, { sourceType: "module" });
  const imports = [],
    bindings = [],
    removals = [],
    requests = [],
    confirmations = [],
    notices = [],
    downloads = [];
  for (const node of ast.program.body) {
    if (node.type === "ImportDeclaration") {
      imports.push(...node.specifiers.map((specifier) => specifier.local.name));
      removals.push([node.start, node.end]);
    } else if (node.type === "VariableDeclaration")
      bindings.push(...node.declarations.map((entry) => entry.id.name));
    else if (node.type === "FunctionDeclaration") bindings.push(node.id.name);
  }
  let executable = script;
  for (const [start, end] of removals.reverse())
    executable = executable.slice(0, start) + executable.slice(end);
  const target = {
    kind: "user",
    key: "91",
    role: "doctor",
    label: "合成医生",
    version: 4,
    editable: true,
    available_permissions: ["GET /api/clinical/synthetic"],
    effective_permissions: [],
    allowed_permissions: [],
    data_scope: "existing",
    effective_data_scope: "existing",
    disabled: false,
  };
  const link = () => ({
    setAttribute() {},
    click() {
      downloads.push("download");
    },
    remove() {},
  });
  const dependencies = {
    ...Object.fromEntries(
      imports.map((name) => [
        name,
        async (...args) => {
          requests.push({ name, args });
          return { code: 200, data: [] };
        },
      ])
    ),
    defineProps: () => ({}),
    ref: Vue.ref,
    computed: Vue.computed,
    reactive: Vue.reactive,
    watch: () => {},
    onMounted: () => {},
    useStore: () => ({
      state: { user: { accessToken: "synthetic-authorized-session" } },
      getters: {
        "user/permissions": ["super_admin"],
        "user/username": "synthetic-admin",
        "user/authorization": {
          permission_codes: [
            "GET /api/access/catalog",
            "GET /api/access/policies/{kind}/{key}",
            "PUT /api/access/policies/{kind}/{key}",
          ],
        },
      },
    }),
    ElMessage: Object.fromEntries(
      ["success", "error", "warning"].map((level) => [
        level,
        (message) => notices.push({ level, message }),
      ])
    ),
    ElMessageBox: {
      confirm: async (...args) => {
        confirmations.push(args);
        if (decision !== "confirm") throw decision;
      },
    },
    importData: async (...args) => {
      requests.push({ name: "importData", args });
      return { code: 200, data: { imported: 1 } };
    },
    saveAccessPolicy: async (...args) => {
      requests.push({ name: "saveAccessPolicy", args: JSON.parse(JSON.stringify(args)) });
      return { code: 200, data: target };
    },
    getAccessPolicy: async () => ({ code: 200, data: target }),
    request: async (config) => {
      requests.push({ name: "request", config });
      return new Blob(["synthetic-export"]);
    },
    window: { URL: { createObjectURL: () => "blob:synthetic-export", revokeObjectURL() {} } },
    document: { createElement: link, body: { appendChild() {} } },
  };
  const names = [...new Set([...imports, "window", "document", "defineProps"])];
  const scope = new Function(...names, executable + `\nreturn { ${bindings.join(",")} };`)(
    ...names.map((name) => dependencies[name])
  );
  if (scope.policy) {
    scope.policy.value = target;
    scope.inherit.value = false;
    scope.selected.value = [];
  }
  return { scope, target, requests, confirmations, notices, downloads };
}

for (const decision of ["cancel", "close"]) {
  test(`canceling spreadsheet import (${decision}) makes no import request`, async () => {
    const h = harness("admin/dataImportExport.vue", decision);
    const event = {
      target: { files: [{ name: "synthetic-doctors.xlsx" }], value: "selected-file" },
    };
    await h.scope.handleImport("doctors", event);
    assert.equal(h.confirmations.length, 1);
    assert.equal(h.requests.length, 0);
    assert.equal(h.notices.length, 0);
    assert.equal(event.target.value, "");
  });
}

test("confirmed spreadsheet import submits the selected entity and exact file", async () => {
  const h = harness("admin/dataImportExport.vue");
  const file = { name: "synthetic-doctors.xlsx" };
  await h.scope.handleImport("doctors", { target: { files: [file], value: "selected-file" } });
  assert.match(h.confirmations[0][0], /synthetic-doctors\.xlsx/);
  assert.match(h.confirmations[0][0], /123456/);
  assert.deepEqual(h.requests, [{ name: "importData", args: ["doctors", file] }]);
  assert.equal(h.notices.at(-1).level, "success");
});

for (const decision of ["cancel", "close"]) {
  test(`canceling an empty custom permission policy (${decision}) makes no save request`, async () => {
    const h = harness("system/permission.vue", decision);
    await h.scope.submitPolicy();
    assert.equal(h.confirmations.length, 1);
    assert.equal(h.requests.length, 0);
    assert.equal(h.notices.length, 0);
    assert.equal(h.scope.saving.value, false);
  });
}

test("confirmed empty permission policy saves the exact explicit empty policy", async () => {
  const h = harness("system/permission.vue");
  await h.scope.submitPolicy();
  assert.equal(h.confirmations.length, 1);
  assert.deepEqual(h.requests, [
    {
      name: "saveAccessPolicy",
      args: [
        "user",
        "91",
        { expected_version: 4, allowed_permissions: [], data_scope: "existing", disabled: false },
      ],
    },
  ]);
  assert.equal(h.scope.saving.value, false);
});

test("inherited and nonempty policies keep their existing payloads without empty-policy confirmation", async () => {
  for (const inherit of [true, false]) {
    const h = harness("system/permission.vue", "cancel");
    h.scope.inherit.value = inherit;
    h.scope.selected.value = ["GET /api/clinical/synthetic", "GET /api/not-available"];
    await h.scope.submitPolicy();
    assert.equal(h.confirmations.length, 0);
    assert.deepEqual(
      h.requests[0].args[2].allowed_permissions,
      inherit ? null : ["GET /api/clinical/synthetic"]
    );
  }
});

for (const method of ["handleExport", "handleExportPackage"]) {
  for (const decision of ["cancel", "close"]) {
    test(`canceling unmasked ${method} (${decision}) sends no export request or download`, async () => {
      const h = harness("system/research.vue", decision);
      h.scope.form.anonymize = false;
      await h.scope[method]();
      assert.equal(h.confirmations.length, 1);
      assert.equal(h.requests.length, 0);
      assert.equal(h.downloads.length, 0);
      assert.equal(h.notices.length, 0);
      assert.equal(h.scope.loading.value, false);
    });
  }

  test(`confirmed unmasked ${method} preserves its selected export payload`, async () => {
    const h = harness("system/research.vue");
    h.scope.form.anonymize = false;
    h.scope.tables.value = [{ table: "patients" }, { table: "charges" }];
    h.scope.dateRange.value = ["2026-11-01", "2026-11-03"];
    await h.scope[method]();
    const packageExport = method === "handleExportPackage";
    assert.equal(h.confirmations.length, 1);
    assert.deepEqual(h.requests, [
      {
        name: "request",
        config: {
          url: packageExport ? "/research/export/package" : "/research/export",
          method: "POST",
          data: {
            ...(packageExport
              ? { anonymize: false, tables: ["patients", "charges"] }
              : { table: "patients", anonymize: false, format: "csv" }),
            from: "2026-11-01",
            to: "2026-11-03",
          },
          responseType: "blob",
        },
      },
    ]);
    assert.equal(h.downloads.length, 1);
    assert.equal(h.scope.loading.value, false);
  });

  test(`masked ${method} proceeds without the unmasked-data confirmation`, async () => {
    const h = harness("system/research.vue", "cancel");
    await h.scope[method]();
    assert.equal(h.confirmations.length, 0);
    assert.equal(h.requests.length, 1);
    assert.equal(h.requests[0].config.data.anonymize, true);
    assert.equal(h.downloads.length, 1);
  });
}
