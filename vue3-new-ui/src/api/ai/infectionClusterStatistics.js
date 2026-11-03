import {
  canonical,
  digest,
  fixed,
  modelValid,
  verifyStatisticsInput,
} from "./infectionClusterProofs";
const gcd = (a, b) => {
  while (b) {
    const r = a % b;
    a = b;
    b = r;
  }
  return a;
};
const fraction = (a, b = BigInt(1)) => {
  if (b <= BigInt(0) || a < BigInt(0)) throw new Error("Exact nonnegative fraction required");
  const g = gcd(a, b);
  return { numerator: String(a / g), denominator: String(b / g) };
};
function comb(n, k) {
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(k) || n < 0 || n > 4096 || k < 0 || k > n)
    throw new Error("Exact finite combination required");
  let x = BigInt(1);
  k = Math.min(k, n - k);
  for (let i = 1; i <= k; i++) x = (x * BigInt(n - k + i)) / BigInt(i);
  return x;
}
export function infectionFisherUpperTail(a, b, c, d) {
  const table = [a, b, c, d],
    n = a + b + c + d;
  if (table.some((x) => !Number.isSafeInteger(x) || x < 0) || n > 4096)
    throw new Error("Four actual integer case counts within4096 required");
  if (n === 0) return fraction(BigInt(1));
  const w = a + b,
    k = a + c,
    last = Math.min(w, k);
  let weight = comb(k, a) * comb(n - k, w - a),
    sum = weight;
  for (let x = a; x < last; x++) {
    const top = weight * BigInt(k - x) * BigInt(w - x),
      bottom = BigInt(x + 1) * BigInt(n - k - w + x + 1);
    if (top % bottom !== BigInt(0)) throw new Error("Exact integer tail recurrence failed");
    weight = top / bottom;
    sum += weight;
  }
  return fraction(sum, comb(n, w));
}
export async function evaluateInfectionStatistics(value, { current = () => true } = {}) {
  if (!(await verifyStatisticsInput(value, { current })) || !current())
    throw new Error("完整有限来源及比较族无法核对");
  const source = value.source,
    plan = value.scenario,
    m = plan.department_tokens.length * plan.windows.length,
    n = source.reports.length,
    work = n + m * (2 * n + 4);
  if (work > fixed.recipe.work_limit) throw new Error("完整计算工作量超限，未截取候选");
  const ledger = [],
    eligible = [],
    counts = { eligible: 0, excluded: 0, unknown: 0 },
    subjects = new Map();
  for (const r of source.reports) {
    const reasons = [];
    if (r.human_assessment !== "meets_definition")
      reasons.push(
        {
          does_not_meet: "human_does_not_meet_definition",
          undetermined: "human_undetermined",
          not_assessed: "human_not_assessed",
        }[r.human_assessment]
      );
    if (["null", "empty"].includes(r.pathogen.original_state))
      reasons.push("pathogen_" + r.pathogen.original_state);
    if (r.pathogen.assessment !== "mapped") reasons.push("pathogen_code_not_mapped");
    else if (r.pathogen.reviewed_code !== plan.pathogen_code)
      reasons.push("other_reviewed_pathogen_code");
    if (r.department_token === null) reasons.push("department_not_recorded");
    const disposition = !reasons.length
      ? "eligible"
      : reasons.includes("human_does_not_meet_definition") ||
          reasons.includes("other_reviewed_pathogen_code")
        ? "excluded"
        : "unknown";
    ledger.push({
      case_token: r.case_token,
      patient_token: r.patient_token,
      original_content_hash: r.original_content_hash,
      disposition,
      reasons,
    });
    counts[disposition]++;
    if (disposition === "eligible") {
      eligible.push(r);
      subjects.set(r.patient_token, (subjects.get(r.patient_token) || 0) + 1);
    }
  }
  const repeated = [...subjects]
      .filter(([, count]) => count > 1)
      .map(([token]) => token)
      .sort(),
    alphaN = BigInt(plan.alpha_decimal.slice(2)),
    alphaD = BigInt("1" + "0".repeat(plan.alpha_decimal.length - 2)),
    candidates = [];
  for (const department of plan.department_tokens)
    for (const window of plan.windows) {
      if (!current()) return null;
      const t = [0, 0, 0, 0];
      for (const r of eligible) {
        const inside = window.date_from <= r.onset_date && r.onset_date <= window.date_to;
        t[(inside ? 0 : 2) + (r.department_token === department ? 0 : 1)]++;
      }
      const [a, b, c, d] = t,
        total = eligible.length,
        w = a + b,
        k = a + c,
        degenerate = total === 0 || [0, total].includes(w) || [0, total].includes(k),
        unavailable = repeated.length > 0,
        p = unavailable ? null : infectionFisherUpperTail(a, b, c, d);
      let adjusted = null,
        threshold = null,
        expected = null;
      if (!unavailable) {
        const pn = BigInt(p.numerator),
          pd = BigInt(p.denominator),
          top = pn * BigInt(m);
        adjusted = top >= pd ? fraction(BigInt(1)) : fraction(top, pd);
        threshold = degenerate
          ? false
          : BigInt(adjusted.numerator) * alphaD <= alphaN * BigInt(adjusted.denominator);
        if (total > 0)
          expected = {
            window_in_department: fraction(BigInt(w * k), BigInt(total)),
            window_in_other: fraction(BigInt(w * (total - k)), BigInt(total)),
            window_out_department: fraction(BigInt((total - w) * k), BigInt(total)),
            window_out_other: fraction(BigInt((total - w) * (total - k)), BigInt(total)),
            basis:
              "fixed_observed_case_table_margins_under_independence_null_not_population_expectation",
          };
      }
      const candidate_id = await digest({ department_token: department, window });
      if (!current()) return null;
      candidates.push({
        candidate_id,
        department_token: department,
        window,
        table: {
          window_in_department: a,
          window_in_other: b,
          window_out_department: c,
          window_out_other: d,
        },
        fixed_margin_expectations: expected,
        status: unavailable ? "inference_unavailable" : degenerate ? "no_information" : "evaluated",
        exact_p: p,
        bonferroni_p: adjusted,
        nominal_declared_family_threshold_met: threshold,
        comparison_basis: "case_set_department_time_association_not_risk_or_diagnosis",
      });
    }
  return {
    schema_version: "infection_statistics_analysis_v1",
    source_binding: plan.source_binding,
    scenario_content_hash: value.scenario_content_hash,
    scenario_governance_hash: value.scenario_governance_hash,
    recipe_hash: value.recipe_hash,
    status: repeated.length
      ? "inference_unavailable_repeated_eligible_subject"
      : "evaluated_in_declared_case_set",
    family_size: m,
    eligible_records: counts.eligible,
    excluded_records: counts.excluded,
    unknown_records: counts.unknown,
    repeated_eligible_subject_tokens: repeated,
    record_dispositions: ledger,
    candidates,
    preflight_work_upper_bound: work,
    arithmetic_basis: "exact_integer_hypergeometric_tail_and_rational_bonferroni",
    denominator: "not_provided",
    automatic_actions: false,
    limitations: structuredClone(fixed.statistics_limitations),
  };
}
export async function verifyInfectionAnalysis(value, result, { current = () => true } = {}) {
  try {
    if (!current() || !modelValid("Analysis", result)) return false;
    const expected = await evaluateInfectionStatistics(value, { current });
    return current() && expected !== null && canonical(expected) === canonical(result);
  } catch {
    return false;
  }
}
