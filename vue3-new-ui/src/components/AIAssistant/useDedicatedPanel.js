import { ref, watch } from "vue";

// Order resolves multiple initial references when no explicit feature is selected.
const panels = [
  ["charge_reconciliation", "charge_case_id", "charge"],
  ["guideline_ingestion", "document_original_id", "document"],
  ["feedback_analysis", "satisfaction_case_id", "satisfaction"],
  ["drug_label_extraction", "drug_label_source_binding_id", "drug_label"],
  ["guideline_change_review", "document_change_scope_id", "document_change"],
  ["research_cohort", "research_cohort_case_id", "research_cohort"],
  ["deidentification", "deidentification_case_id", "deidentification"],
  ["operations_support", "operations_case_id", "operations"],
  ["clinical_training", "clinical_training_submission_id", "clinical_training"],
  ["incident_rca", "rca_evidence_case_id", "rca"],
  ["infection_cluster", "infection_cluster_scenario_id", "infection"],
  ["research_extraction", "research_variable_batch_id", "research_variables"],
].map(([feature, reference, panel]) => ({ feature, reference, panel }));

function hasReference(input, reference) {
  if (!input || typeof input !== "object") return false;
  if (
    Array.isArray(input) &&
    ["infection_cluster_scenario_id", "research_variable_batch_id"].includes(reference)
  )
    return false;
  return Object.hasOwn(input, reference);
}

export function useDedicatedPanel(featureKey, getInput) {
  const current = ref(null);
  const references = panels.map(
    ({ reference }) =>
      () =>
        hasReference(getInput(), reference)
  );

  watch(
    [featureKey, ...references],
    ([key, ...present]) => {
      // A dedicated task must never fall back to generic submission on reference removal.
      if (current.value === "research_variables") return;
      if (current.value === "document" && key === "research_extraction") return;
      const explicit = panels.find((item) => item.feature === key);
      if (explicit) {
        current.value = explicit.panel;
        return;
      }
      const matches = panels.filter((_, index) => present[index]);
      if (matches.length === 1 || (!current.value && matches.length))
        current.value = matches[0].panel;
    },
    { immediate: true, flush: "sync" }
  );

  return current;
}
