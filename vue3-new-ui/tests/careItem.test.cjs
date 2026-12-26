const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { createRouter, createMemoryHistory } = require("vue-router");

const source = readFileSync(require.resolve("../src/apps/shared/careItem.js"), "utf8")
  .replace('import store from "@/store";', "export const store = {getters: {}};")
  .replace('import { ElMessage } from "element-plus";', "export const ElMessage = {warning(){}};");
const moduleUnderTest = import(
  "data:text/javascript;base64," + Buffer.from(source).toString("base64")
);
const targets = [
  ["/doctor/medicalRecord", "uuid"],
  ["/inpatient/emr", "admission_id"],
  ["/inpatient/inpatientOrder", "admission_id"],
  ["/inpatient/nursingStation", "admission_id"],
  ["/lab/imaging", "imaging_order_id"],
  ["/lab/labResult", "id"],
  ["/pharmacy/dispense", "uuid"],
];

async function session() {
  const { openCareItem, takeCareItem, store } = await moduleUnderTest;
  const router = createRouter({
    history: createMemoryHistory(),
    routes: ["/", "/blocked", ...targets.map(([path]) => path)].map((path) => ({
      path,
      component: {},
    })),
  });
  await router.push("/");
  store.getters = { "user/accessToken": "example", "user/authorization": { version: "a" } };
  return { router, openCareItem, takeCareItem, user: store.getters };
}

for (const [path, field] of targets) {
  test(
    path + " selects only the fresh authorized row once, with no identifiers in browser history",
    async () => {
      const { openCareItem, takeCareItem, router } = await session();
      const row = { patient_id: 702, patient_name: "同名", [field]: "private-case-1" };
      await openCareItem(router, path, row);
      const fresh = { ...row, updated: true };
      const different = { ...fresh, [field]: "private-case-2" };
      assert.equal(router.currentRoute.value.fullPath, path);
      assert.doesNotMatch(JSON.stringify(router.options.history.state), /private-case|702|同名/);
      assert.equal(takeCareItem(path, [different, fresh]), fresh);
      assert.equal(takeCareItem(path, [fresh]), null);
    }
  );
}

test("missing, ambiguous, changed and reassigned records cannot be reopened", async () => {
  const path = "/doctor/medicalRecord";
  const row = { patient_id: 17, uuid: "record-1", registration_uuid: "visit-1" };
  for (const list of [
    [],
    [{ ...row, patient_id: 18 }],
    [row, row],
    [{ ...row, registration_uuid: "visit-2" }],
  ]) {
    const { openCareItem, takeCareItem, router } = await session();
    await openCareItem(router, path, row);
    assert.equal(takeCareItem(path, list), null);
    assert.equal(takeCareItem(path, [row]), null);
  }
});

test("redirect, grant changes, user changes and leaving a page discard outstanding requests", async () => {
  const path = "/inpatient/emr";
  const row = { patient_id: 2, admission_id: "a" };
  for (const scenario of ["redirect", "grant", "logout", "another route"]) {
    const { openCareItem, takeCareItem, router, user } = await session();
    if (scenario === "redirect") router.beforeEach((to) => (to.path === path ? "/blocked" : true));
    await openCareItem(router, path, row);
    if (scenario === "grant") user["user/authorization"].version = "b";
    if (scenario === "logout") user["user/accessToken"] = "another";
    if (scenario === "another route") {
      await router.push("/");
      await router.push(path);
    }
    assert.equal(takeCareItem(path, [row]), null);
  }
});

test("unknown targets or incomplete records cannot navigate", async () => {
  const { openCareItem, router } = await session();
  for (const row of [
    { patient_id: 2 },
    { uuid: "id" },
    { patient_id: 0, uuid: "id" },
    { patient_id: 2, uuid: "bad id" },
  ]) {
    await openCareItem(router, "/doctor/medicalRecord", row);
  }
  await openCareItem(router, "/bad", { uuid: "id", patient_id: 2 });
  assert.equal(router.currentRoute.value.fullPath, "/");
});
