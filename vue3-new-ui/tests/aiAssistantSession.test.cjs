const test = require("node:test");
const assert = require("node:assert/strict");
const {
  cloneAssistantContext,
  sameAssistantContext,
  createAssistantSession,
} = require("../src/utils/aiAssistantSession.cjs");

test("business context is a detached snapshot of permitted props only", () => {
  const source = {
    title: "原记录核查",
    patientId: 901,
    encounterRef: "visit-a",
    featureKeys: ["record_quality"],
    initialFeature: "record_quality",
    initialInput: { record_id: "source-a", nested: [{ value: 0 }] },
    api_key: "PRIVATE_KEY",
    accessToken: "PRIVATE_TOKEN",
    username: "PRIVATE_ACCOUNT",
  };
  const snapshot = cloneAssistantContext(source);
  source.featureKeys.push("patient_summary");
  source.initialInput.nested[0].value = 99;
  source.patientId = 902;
  assert.deepEqual(snapshot, {
    title: "原记录核查",
    patientId: 901,
    encounterRef: "visit-a",
    featureKeys: ["record_quality"],
    initialFeature: "record_quality",
    initialInput: { record_id: "source-a", nested: [{ value: 0 }] },
  });
  assert.equal(JSON.stringify(snapshot).includes("PRIVATE_"), false);
});

test("source snapshots preserve explicit undefined, null, zero, false and Unicode", () => {
  const snapshot = cloneAssistantContext({
    patientId: null,
    pharmaceuticalId: 0,
    rcaEventId: undefined,
    rcaExpectedPatientId: null,
    initialInput: {
      empty: undefined,
      absent: null,
      amount: 0,
      checked: false,
      text: "\uFEFF原文\r\n🧪e\u0301",
    },
  });
  assert.equal(Object.hasOwn(snapshot, "rcaEventId"), true);
  assert.equal(snapshot.rcaEventId, undefined);
  assert.equal(snapshot.pharmaceuticalId, 0);
  assert.deepEqual(snapshot.initialInput, {
    empty: undefined,
    absent: null,
    amount: 0,
    checked: false,
    text: "\uFEFF原文\r\n🧪e\u0301",
  });
  assert.equal(Object.hasOwn(snapshot, "encounterRef"), false);
});

test("opening another business record replaces rather than merges all previous context", () => {
  const session = createAssistantSession();
  const original = session.open({
    patientId: 901,
    encounterRef: "visit-a",
    initialInput: { record_id: "source-a" },
    pharmaceuticalId: 73,
  });
  const current = session.open({ patientId: 902, initialInput: { nursing_plan_id: "source-b" } });
  assert.ok(current > original);
  assert.deepEqual(session.state.context, {
    patientId: 902,
    initialInput: { nursing_plan_id: "source-b" },
  });
  assert.equal(Object.hasOwn(session.state.context, "encounterRef"), false);
  assert.equal(Object.hasOwn(session.state.context, "pharmaceuticalId"), false);
});

test("minimizing and restoring preserve the exact active generation and input snapshot", () => {
  const session = createAssistantSession();
  const generation = session.open({ patientId: 901, initialInput: { record_id: "source-a" } });
  const context = session.state.context;
  session.minimize();
  assert.equal(session.state.minimized, true);
  session.restore();
  assert.equal(session.state.minimized, false);
  assert.equal(session.state.generation, generation);
  assert.equal(session.state.context, context);
});

test("an old source owner cannot invalidate a newer patient session", () => {
  const session = createAssistantSession();
  const old = session.open({ patientId: 901 });
  const current = session.open({ patientId: 902 });
  session.invalidate(old);
  assert.equal(session.state.generation, current);
  assert.equal(session.state.context.patientId, 902);
  session.invalidate(current);
  assert.equal(session.state.context, null);
  assert.ok(session.state.generation > current);
});

test("close destroys context and presentation state and a later open starts fresh", () => {
  const session = createAssistantSession();
  const generation = session.open({ patientId: 901, initialInput: { question: "PRIVATE_DRAFT" } });
  session.toggleExpanded();
  session.minimize();
  session.close();
  assert.equal(session.state.context, null);
  assert.equal(session.state.minimized, false);
  assert.equal(session.state.expanded, false);
  assert.ok(session.state.generation > generation);
  session.open();
  assert.deepEqual(session.state.context, {});
  assert.equal(JSON.stringify(session.state).includes("PRIVATE_DRAFT"), false);
});

test("presentation controls cannot recreate a closed session", () => {
  const changes = [];
  const session = createAssistantSession((value) => changes.push(value));
  session.minimize();
  session.restore();
  session.toggleExpanded();
  assert.equal(session.state.context, null);
  assert.deepEqual(changes, []);
  session.open({ patientId: 901 });
  session.close();
  const count = changes.length;
  session.minimize();
  session.restore();
  session.toggleExpanded();
  assert.equal(session.state.context, null);
  assert.equal(changes.length, count);
});

test("source comparisons distinguish missing bindings, explicit null, undefined and array types", () => {
  assert.equal(
    sameAssistantContext(
      { initialInput: { value: 0, present: null } },
      { initialInput: { present: null, value: 0 } }
    ),
    true
  );
  assert.equal(sameAssistantContext({}, { patientId: undefined }), false);
  assert.equal(sameAssistantContext({ patientId: null }, { patientId: undefined }), false);
  assert.equal(sameAssistantContext({ initialInput: [] }, { initialInput: {} }), false);
  assert.equal(
    sameAssistantContext({ featureKeys: ["one", "two"] }, { featureKeys: ["two", "one"] }),
    false
  );
  assert.equal(
    sameAssistantContext({ initialInput: { score: 0 } }, { initialInput: { score: false } }),
    false
  );
});

test("cyclic business packets can be snapshotted and compared without retaining the caller object", () => {
  const input = { record_id: "source-a" };
  input.self = input;
  const snapshot = cloneAssistantContext({ initialInput: input });
  assert.notEqual(snapshot.initialInput, input);
  assert.equal(snapshot.initialInput.self, snapshot.initialInput);
  assert.equal(
    sameAssistantContext(snapshot, cloneAssistantContext({ initialInput: input })),
    true
  );
  const changed = cloneAssistantContext({ initialInput: input });
  changed.initialInput.record_id = "source-b";
  assert.equal(sameAssistantContext(snapshot, changed), false);
});

test("an own prototype-looking input field stays data and cannot modify object prototypes", () => {
  const input = JSON.parse(
    '{"__proto__":{"assistant_session_polluted":true},"record_id":"source-a"}'
  );
  const snapshot = cloneAssistantContext({ initialInput: input });
  assert.equal(Object.getPrototypeOf(snapshot.initialInput), Object.prototype);
  assert.equal(Object.hasOwn(snapshot.initialInput, "__proto__"), true);
  assert.equal(snapshot.initialInput.__proto__.assistant_session_polluted, true);
  assert.equal({}.assistant_session_polluted, undefined);
});
