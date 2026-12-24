const test = require("node:test");
const assert = require("node:assert/strict");
const { effectScope, ref } = require("vue");
const { useDedicatedPanel } = require("../src/components/AIAssistant/useDedicatedPanel.js");

function setup(t, feature, input) {
  const scope = effectScope();
  t.after(() => scope.stop());
  const key = ref(feature);
  const source = ref(input);
  const panel = scope.run(() => useDedicatedPanel(key, () => source.value));
  return { key, source, panel };
}

test("an explicit feature takes precedence over initial references", (t) => {
  const { key, source, panel } = setup(t, "incident_rca", { charge_case_id: 42 });
  assert.equal(panel.value, "rca");
  key.value = "patient_summary";
  assert.equal(panel.value, "charge");
  source.value = {};
  assert.equal(panel.value, "charge");
});

test("ambiguous references keep the existing panel until a single source remains", (t) => {
  const { source, panel } = setup(t, "", {});
  assert.equal(panel.value, null);
  source.value = { clinical_training_submission_id: 2, charge_case_id: null };
  assert.equal(panel.value, "charge");
  source.value = { clinical_training_submission_id: 2, rca_evidence_case_id: 3 };
  assert.equal(panel.value, "charge");
  source.value = { clinical_training_submission_id: 2 };
  assert.equal(panel.value, "clinical_training");
});

test("research variable batches and document drafts remain in their own workflows", (t) => {
  const draft = setup(t, "guideline_ingestion", {});
  draft.key.value = "research_extraction";
  assert.equal(draft.panel.value, "document");
  const research = setup(t, "", { research_variable_batch_id: "batch" });
  research.source.value = {};
  research.key.value = "guideline_ingestion";
  assert.equal(research.panel.value, "research_variables");
});
