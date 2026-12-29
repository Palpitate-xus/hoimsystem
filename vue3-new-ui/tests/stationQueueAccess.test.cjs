const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { setImmediate } = require("node:timers/promises");
const vm = require("node:vm");
const { reactive, computed, ref, shallowRef, watch } = require("vue");
const { matchesSearch } = require("../src/utils/search.cjs");

const source = "GET /api/admission/getInpatientList";
const board = "GET /api/station/board";
const nursing = "APP nursing";
const script = readFileSync(require.resolve("../src/apps/shared/useStationQueue.js"), "utf8")
  .replace(/^import .+;$/gm, "")
  .replace(/^export function/gm, "function");

function setup(permissions) {
  const getters = reactive({
    "user/accessToken": "session",
    "user/authorization": { permission_codes: permissions },
  });
  const redirects = [];
  const pending = [];
  const current = shallowRef(null);
  const station = {
    source,
    load: () => new Promise((resolve) => pending.push(resolve)),
    describe: (row) => ({ key: row.id, title: row.name, facts: [] }),
  };
  const context = {
    ref,
    shallowRef,
    computed,
    watch,
    clearTimeout,
    setTimeout,
    matchesSearch,
    onBeforeUnmount() {},
    useStore: () => ({ getters }),
    useRouter: () => ({ replace: (route) => redirects.push(route) }),
  };
  vm.runInNewContext(script, context);
  const queue = context.useStationQueue(station, current, "nursing");
  return { queue, current, redirects, pending, getters };
}

test("the shared inpatient list or a different app never opens nursing", () => {
  for (const permissions of [
    [source, board],
    [source, board, "APP inpatient"],
    [nursing, board],
  ]) {
    const { queue, pending, redirects } = setup(permissions);
    assert.equal(queue.canEnter.value, false);
    assert.equal(queue.canBoard.value, false);
    assert.deepEqual(redirects, ["/401"]);
    assert.equal(pending.length, 0);
  }
});

test("an authorized worklist does not automatically enable the task board", () => {
  const { queue, pending, redirects } = setup([source, nursing]);
  assert.equal(queue.canEnter.value, true);
  assert.equal(queue.canBoard.value, false);
  assert.equal(pending.length, 1);
  assert.deepEqual(redirects, []);
});

test("revoking the app clears open records and discards outstanding worklist responses", async () => {
  const { queue, current, pending, getters, redirects } = setup([source, nursing, board]);
  assert.equal(queue.canBoard.value, true);
  pending[0]({ data: [{ id: 1, name: "甲" }] });
  await setImmediate();
  current.value = queue.items.value[0];
  assert.equal(current.value.title, "甲");
  getters["user/authorization"] = { permission_codes: [source, board] };
  assert.equal(current.value, null);
  assert.equal(queue.items.value.length, 0);
  assert.equal(queue.canBoard.value, false);
  assert.equal(pending.length, 1);
  assert.deepEqual(redirects, ["/401"]);
  getters["user/authorization"] = { permission_codes: [source, nursing, board] };
  assert.equal(pending.length, 2);
  getters["user/authorization"] = { permission_codes: [source, "APP inpatient", board] };
  pending[1]({ data: [{ id: 2, name: "乙" }] });
  await setImmediate();
  assert.equal(queue.items.value.length, 0);
  assert.equal(queue.canEnter.value, false);
  assert.equal(queue.canBoard.value, false);
});

test("a signed-out station drops pending records without redirecting to a permission error", async () => {
  const { queue, pending, getters, redirects } = setup([source, nursing, board]);
  getters["user/accessToken"] = "";
  pending[0]({ data: [{ id: 1, name: "甲" }] });
  await setImmediate();
  assert.equal(queue.items.value.length, 0);
  assert.equal(queue.canEnter.value, false);
  assert.equal(queue.canBoard.value, false);
  assert.deepEqual(redirects, []);
});
