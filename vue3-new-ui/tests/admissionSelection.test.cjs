const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { readFileSync } = require("node:fs");
const { setImmediate } = require("node:timers/promises");
const { ref, reactive, computed, nextTick, watch } = require("vue");
const { filterInpatients } = require("../src/utils/inpatientSearch.cjs");

const script = readFileSync(require.resolve("../src/apps/shared/useAdmission.js"), "utf8")
  .replace(/^import .+;$/gm, "")
  .replace(/^export function/gm, "function");
const first = { admission_id: "ad-1", patient_id: 2, patient_name: "同名", admission_no: "101" };
const second = { admission_id: "ad-2", patient_id: 3, patient_name: "同名", admission_no: "102" };

function setup() {
  const user = reactive({
    "user/accessToken": "test-token",
    "user/authorization": {
      version: "1",
      permission_codes: ["GET /api/admission/getInpatientList"],
    },
  });
  const pending = [];
  const hooks = {};
  const context = {
    ref,
    computed,
    nextTick,
    watch,
    filterInpatients,
    getInpatientList: () => new Promise((resolve) => pending.push(resolve)),
    useStore: () => ({ getters: user }),
    takeCareItem: (path, rows) => rows.find((row) => row.admission_id === second.admission_id),
    onMounted: (fn) => (hooks.mount = fn),
    onActivated: (fn) => (hooks.activate = fn),
    onDeactivated: (fn) => (hooks.deactivate = fn),
  };
  vm.runInNewContext(script, context);
  const view = context.useAdmissionSelection("/inpatient/nursingStation");
  view.patientTable.value = { setCurrentRow: view.onPatientSelect };
  return { user, pending, hooks, view, useRows: context.useAdmissionRows };
}

test("only an authorized directory can activate a handoff and a revoked selection is cleared immediately", async () => {
  const { user, pending, hooks, view } = setup();
  hooks.mount();
  hooks.activate();
  assert.equal(pending.length, 1);
  pending[0]({ data: [first, second] });
  await setImmediate();
  assert.equal(view.currentPatient.value.patient_id, 3);
  assert.equal(view.filteredInpatients.value.length, 1);
  assert.equal(view.patientKeyword.value, "102");
  user["user/authorization"] = { version: "2", permission_codes: [] };
  assert.equal(view.currentPatient.value, null);
  assert.equal(view.filteredInpatients.value.length, 0);
  view.onPatientSelect(first);
  assert.equal(view.currentPatient.value, null);
  assert.equal(pending.length, 1);
});

test("leaving the page invalidates pending patient selection", async () => {
  const { hooks, pending, view } = setup();
  hooks.mount();
  hooks.deactivate();
  pending[0]({ data: [first, second] });
  await setImmediate();
  assert.equal(view.currentPatient.value, null);
  assert.equal(view.filteredInpatients.value.length, 0);
});

test("same-name patients and other admissions cannot appear in a selected execution list", async () => {
  const { view, useRows } = setup();
  const requests = [];
  const { rows, loading } = useRows(view.currentPatient, async (params) => {
    requests.push(params.admission_id);
    return {
      data: [
        first,
        second,
        { ...first, patient_id: second.patient_id },
        { ...second, patient_id: first.patient_id },
        { patient_name: first.patient_name },
      ],
    };
  });
  view.currentPatient.value = first;
  await setImmediate();
  assert.deepEqual(requests, ["ad-1"]);
  assert.equal(rows.value.length, 1);
  assert.equal(rows.value[0].admission_id, "ad-1");
  assert.equal(loading.value, false);
});

test("rapidly switching A to B to A rejects late results from both prior selections", async () => {
  const { view, useRows } = setup();
  const calls = [];
  const { rows, loading } = useRows(
    view.currentPatient,
    () => new Promise((resolve) => calls.push(resolve))
  );
  view.currentPatient.value = first;
  view.currentPatient.value = second;
  view.currentPatient.value = first;
  calls[1]({ data: [second] });
  await setImmediate();
  assert.equal(rows.value.length, 0);
  assert.equal(loading.value, true);
  calls[2]({ data: [{ ...first, note: "current" }] });
  await setImmediate();
  calls[0]({ data: [{ ...first, note: "stale" }] });
  await setImmediate();
  assert.equal(rows.value[0].note, "current");
  view.currentPatient.value = null;
  assert.equal(rows.value.length, 0);
  assert.equal(loading.value, false);
});
