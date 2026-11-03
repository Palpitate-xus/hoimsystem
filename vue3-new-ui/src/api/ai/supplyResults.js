import registry from "./supplyResultSchemas.json";
import fixed from "./supplyFixedPolicy.json";
import { decodeGeneratedSchemas, generatedSchemaMatches } from "../sofaSchema";
import { supportCanonical, supportDigest, supportHash, supportId } from "../inpatientSupport";
const schemas = decodeGeneratedSchemas(registry),
  object = (v) => v !== null && typeof v === "object" && !Array.isArray(v),
  same = (a, b) => supportCanonical(a) === supportCanonical(b),
  pick = (v, names) => Object.fromEntries(names.map((k) => [k, v[k]])),
  keys = (v, names) => object(v) && same(Object.keys(v).sort(), [...names].sort()),
  bytes = (v) => new TextEncoder().encode(supportCanonical(v)).length,
  unique = (a) => new Set(a).size === a.length;
export const supplyTargets = [
    "recorded_request_quantity",
    "gross_fulfilled_issue_quantity",
    "confirmed_consumed_quantity",
  ],
  supplyModels = ["croston", "sba", "tsb", "prefix_mean", "last28_mean", "seasonal_naive7"];
export const supplySchemaMatches = (name, v) => generatedSchemaMatches(schemas, name, v);
export const supplyAnalysisVersionSupported = (a) =>
  object(a) &&
  object(a.local_runtime) &&
  a.recipe_digest === fixed.recipe_digest &&
  a.input_policy_digest === fixed.input_policy_digest &&
  same(a.local_runtime.core_sha256, fixed.core_sha256);
const positive = (v) => Number.isSafeInteger(v) && v > 0 && v <= 2147483647;
export function supplyClock(v) {
  try {
    return (
      typeof v === "string" &&
      /^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}Z$/.test(v) &&
      new Date(v.slice(0, 23) + "Z").toISOString() === v.slice(0, 23) + "Z"
    );
  } catch {
    return false;
  }
}
const day = (v) => {
    try {
      return (
        typeof v === "string" &&
        /^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$/.test(v) &&
        new Date(v + "T00:00:00.000Z").toISOString().slice(0, 10) === v
      );
    } catch {
      return false;
    }
  },
  addDay = (d, n) =>
    new Date(Date.parse(d + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10),
  basis = (v) =>
    typeof v === "string" &&
    Array.from(v).filter((c) => !/[\s\u0085\u001c-\u001f]/u.test(c)).length >= 20 &&
    new TextEncoder().encode(v).length <= 4000;
const abs = (v) => (v < 0n ? -v : v);
function gcd(a, b) {
  a = abs(a);
  while (b) {
    const c = a % b;
    a = b;
    b = c;
  }
  return a;
}
function q(n, d = 1n) {
  n = BigInt(n);
  d = BigInt(d);
  if (!d) throw new Error("零分母");
  if (d < 0n) {
    n = -n;
    d = -d;
  }
  if (abs(n).toString(2).length > 200000 || d.toString(2).length > 200000)
    throw new Error("精确整数超界");
  const g = gcd(n, d);
  return { n: n / g, d: d / g };
}
const plus = (a, b) => q(a.n * b.d + b.n * a.d, a.d * b.d),
  minus = (a, b) => q(a.n * b.d - b.n * a.d, a.d * b.d),
  times = (a, b) => q(a.n * b.n, a.d * b.d),
  divide = (a, b) => q(a.n * b.d, a.d * b.n),
  absolute = (a) => q(abs(a.n), a.d),
  sum = (a) => a.reduce(plus, q(0)),
  out = (a) => ({ numerator: String(a.n), denominator: String(a.d) }),
  input = (a) => q(a.numerator, a.denominator),
  decimal = (s) => {
    const [a, b = ""] = s.split(".");
    return q(BigInt(a + b), BigInt("1" + "0".repeat(b.length)));
  };
export function supplyFractionValid(v) {
  try {
    return (
      keys(v, ["numerator", "denominator"]) &&
      typeof v.numerator === "string" &&
      typeof v.denominator === "string" &&
      v.numerator.length <= 60208 &&
      v.denominator.length <= 60207 &&
      /^(0|-?[1-9][0-9]*)$/.test(v.numerator) &&
      /^[1-9][0-9]*$/.test(v.denominator) &&
      same(out(input(v)), v)
    );
  } catch {
    return false;
  }
}
export const supplyExactText = (v) =>
  v === null || v === undefined
    ? "未定义（null）"
    : supplyFractionValid(v)
      ? v.denominator === "1"
        ? v.numerator
        : `${v.numerator} / ${v.denominator}`
      : "无效精确分数";
function calendar(zone) {
  const known = new Map();
  if (["UTC", "Etc/UTC", "Etc/GMT", "GMT"].includes(zone)) return (d) => d + "T00:00:00.000000Z";
  const fmt = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }),
    parts = (ms) =>
      Object.fromEntries(
        fmt
          .formatToParts(new Date(ms))
          .filter((p) => p.type !== "literal")
          .map((p) => [p.type, p.value])
      );
  return (d) => {
    if (known.has(d)) return known.get(d);
    const center = Date.parse(d + "T00:00:00Z"),
      offsets = new Set(),
      found = new Set();
    for (let h = -48; h <= 48; h++) {
      const t = center + h * 3600000,
        p = parts(t);
      offsets.add(
        Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`) - t
      );
    }
    for (const delta of offsets) {
      const t = center - delta,
        p = parts(t);
      if (
        `${p.year}-${p.month}-${p.day}` === d &&
        p.hour === "00" &&
        p.minute === "00" &&
        p.second === "00"
      )
        found.add(new Date(t).toISOString().replace(".000Z", ".000000Z"));
    }
    if (found.size !== 1) throw new Error("非唯一实际日界");
    known.set(d, [...found][0]);
    return known.get(d);
  };
}
const localDate = (clock, zone) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(new Date(clock))
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, p.value])
  );
  return `${p.year}-${p.month}-${p.day}`;
};
function exactTree(v, key = "") {
  if (Array.isArray(v)) return v.every((x) => exactTree(x, key));
  if (!object(v)) return true;
  if (Object.hasOwn(v, "numerator") && Object.hasOwn(v, "denominator") && !supplyFractionValid(v))
    return false;
  for (const [k, x] of Object.entries(v)) {
    if (
      ["__proto__", "constructor", "prototype"].includes(k) ||
      (k.endsWith("_at") && x !== null && !supplyClock(x)) ||
      !exactTree(x, k)
    )
      return false;
  }
  return true;
}
export async function verifySupplySource(s, { validateCurrentRecipe = true } = {}) {
  try {
    if (
      !supplySchemaMatches("SupplySource", s) ||
      bytes(s) > 8388608 ||
      !exactTree(s) ||
      !supplyClock(s.as_of) ||
      s.source_id !== `supply_series:${s.series_id}:${s.content_hash.slice(0, 12)}` ||
      (validateCurrentRecipe &&
        (s.recipe_digest !== fixed.recipe_digest ||
          s.input_policy_digest !== fixed.input_policy_digest)) ||
      s.as_of > s.captured_at ||
      s.date_to !== addDay(localDate(s.as_of, s.timezone), -1) ||
      !same(
        s.target_coverage.map((r) => r.target),
        supplyTargets
      ) ||
      !same(
        s.days.flatMap((d) => d.selections.map((r) => r.target)),
        s.days.flatMap(() => supplyTargets)
      )
    )
      return false;
    for (const p of Object.values(s.parameters)) {
      if (
        !supplyFractionValid(p) ||
        BigInt(p.numerator) <= 0n ||
        BigInt(p.numerator) > BigInt(p.denominator) ||
        BigInt(p.denominator) > 1000n
      )
        return false;
    }
    const midnight = calendar(s.timezone),
      manifest = new Map(s.member_manifest.map((r) => [r.source_id, r])),
      originals = new Map(s.observations.map((r) => [r.ref.source_id, r])),
      used = new Set();
    if (
      manifest.size !== s.member_manifest.length ||
      !unique(s.member_manifest.map((r) => r.source_record_id)) ||
      originals.size !== s.observations.length ||
      (await supportDigest(s.member_manifest)) !== s.member_manifest_hash ||
      s.days[0].date !== s.date_from ||
      s.days.at(-1).date !== s.date_to
    )
      return false;
    const refKeys = ["source_record_id", "source_id", "kind", "content_hash", "governance_hash"];
    for (const m of s.member_manifest)
      if (m.source_id !== `supply_day:${m.source_record_id}:${m.content_hash.slice(0, 12)}`)
        return false;
    for (const o of s.observations) {
      const m = manifest.get(o.ref.source_id);
      if (
        (o.quantity.value === null) !== (o.quantity.absent_reason !== null) ||
        !m ||
        !same(pick(m, refKeys), o.ref) ||
        m.status !== "published" ||
        !m.eligible ||
        m.selection !== "confirmed" ||
        !(
          o.day_start_at < o.day_end_at &&
          o.day_end_at <= o.observed_at &&
          o.observed_at <= o.recorded_at &&
          o.recorded_at <= o.published_at &&
          o.published_at <= s.as_of
        )
      )
        return false;
    }
    if (
      !same(
        [...manifest.values()]
          .filter((m) => m.status === "published" && m.eligible && m.selection === "confirmed")
          .map((m) => m.source_id)
          .sort(),
        [...originals.keys()].sort()
      )
    )
      return false;
    for (const [i, d] of s.days.entries()) {
      if (
        d.date !== addDay(s.date_from, i) ||
        d.day_start_at !== midnight(d.date) ||
        d.day_end_at !== midnight(addDay(d.date, 1)) ||
        d.day_end_at > s.as_of
      )
        return false;
      for (const r of d.selections) {
        if ((r.source_id === null) !== (r.absent_reason !== null)) return false;
        if (r.source_id !== null) {
          const o = originals.get(r.source_id);
          if (
            !o ||
            used.has(r.source_id) ||
            o.target !== r.target ||
            o.date !== d.date ||
            o.day_start_at !== d.day_start_at ||
            o.day_end_at !== d.day_end_at
          )
            return false;
          used.add(r.source_id);
        }
      }
    }
    for (let lead = 1; lead <= 14; lead++) if (!day(addDay(s.date_to, lead))) return false;
    return used.size === originals.size;
  } catch {
    return false;
  }
}
async function hmacFactory(secret) {
  const key = await crypto.subtle.importKey(
      "raw",
      Uint8Array.from(secret.match(/../g), (v) => parseInt(v, 16)),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    ),
    cache = new Map();
  return async (name, value) => {
    const text = supportCanonical([name, value]);
    if (!cache.has(text))
      cache.set(
        text,
        crypto.subtle
          .sign("HMAC", key, new TextEncoder().encode(text))
          .then((v) =>
            Array.from(new Uint8Array(v), (b) => b.toString(16).padStart(2, "0")).join("")
          )
      );
    return cache.get(text);
  };
}
export async function projectSupplySnapshot(snapshot, gov) {
  const req = snapshot.request,
    c = snapshot.collection,
    t = await hmacFactory(snapshot.identity_secret),
    midnight = calendar(req.timezone),
    unit = c.unit_definitions.find(
      (r) => r.source.source_record_id === req.unit_definition_id
    )?.source;
  if (
    !unit ||
    unit.status !== "published" ||
    !unit.eligible ||
    unit.professional_status !== "confirmed" ||
    unit.content_hash !== req.expected_unit_content_hash ||
    unit.governance_hash !== req.expected_unit_governance_hash
  )
    return null;
  const all = [...c.unit_definitions, ...c.source_records],
    reviews = new Map(
      req.member_reviews.map((r) => [r.source_kind + "\0" + r.source_record_id, r])
    ),
    selected = new Set(),
    refs = new Map(),
    manifest = [],
    observations = [];
  if (reviews.size !== req.member_reviews.length || reviews.size !== all.length) return null;
  for (const r of all) {
    const s = r.source,
      v = reviews.get(s.source_kind + "\0" + s.source_record_id);
    if (
      !v ||
      v.expected_content_hash !== s.content_hash ||
      v.expected_governance_hash !== s.governance_hash ||
      !basis(v.basis_note) ||
      (v.selection === "confirmed" &&
        (!s.eligible || s.status !== "published" || s.payload === null))
    )
      return null;
  }
  if (reviews.get("unit_definition\0" + req.unit_definition_id)?.selection !== "confirmed")
    return null;
  for (const r of c.source_records) {
    const s = r.source,
      v = reviews.get("daily_quantity\0" + s.source_record_id),
      ref = {
        source_record_id: s.source_record_id,
        source_id: s.source_id,
        kind: "daily_quantity",
        content_hash: s.content_hash,
        governance_hash: s.governance_hash,
      };
    manifest.push({
      ...ref,
      status: s.status,
      eligible: s.eligible,
      selection: v.selection,
      selection_basis_hash: await t("selection_basis", v.basis_note),
    });
    if (v.selection !== "confirmed") continue;
    const p = s.payload;
    observations.push({
      ref,
      target: p.target,
      date: p.date,
      day_start_at: p.day_start_at,
      day_end_at: p.day_end_at,
      quantity: p.quantity,
      unit_token:
        p.original_unit_text === null
          ? null
          : await t("unit", {
              unit_definition_id: s.unit_definition_id,
              original_unit_text: p.original_unit_text,
            }),
      original_unit_hash: await t("original_unit", p.original_unit_text),
      unit_review: p.unit_review,
      coverage: p.coverage,
      coverage_basis_hash: await t("coverage_basis", p.coverage_basis_note),
      method: p.method,
      original_scope_hash: await t("original_scope", {
        item_kind: s.item_kind,
        item_id: s.item_id,
        scope: s.scope,
      }),
      external_record_key_hash:
        p.external_record_key === null
          ? null
          : await t("external_record_key", p.external_record_key),
      stock_constraint: p.stock_constraint,
      stock_constraint_basis_hash: await t("stock_constraint_basis", p.stock_constraint_basis_note),
      observed_at: p.observed_at,
      recorded_at: s.recorded_at,
      published_at: s.reviewed_at,
    });
    refs.set(s.source_record_id, s.source_id);
  }
  const days = [];
  for (const d of req.days) {
    const selections = [];
    for (const s of d.selections) {
      const members = c.source_records
          .filter(
            (r) =>
              r.locator.target === s.target &&
              (r.locator.date === d.date ||
                (r.locator.day_start_at < midnight(addDay(d.date, 1)) &&
                  r.locator.day_end_at > midnight(d.date)))
          )
          .map((r) => ({
            ...pick(r.source, [
              "source_record_id",
              "content_hash",
              "governance_hash",
              "status",
              "eligible",
            ]),
            locator_hash: r.locator_hash,
          }))
          .sort((a, b) => a.source_record_id.localeCompare(b.source_record_id)),
        mid = midnight,
        g = {
          date: d.date,
          day_start_at: mid(d.date),
          day_end_at: mid(addDay(d.date, 1)),
          target: s.target,
          members,
        };
      if (
        (await supportDigest(g)) !== s.group_digest ||
        !basis(s.basis_note) ||
        (members.filter((m) => m.eligible && m.status === "published").length > 1 &&
          (s.source_record_id !== null || s.absent_reason !== "unresolved_conflict"))
      )
        return null;
      if (s.source_record_id !== null) {
        const raw = c.source_records.find(
          (r) => r.source.source_record_id === s.source_record_id
        )?.source;
        if (
          !raw ||
          !members.some((m) => m.source_record_id === s.source_record_id) ||
          selected.has(s.source_record_id) ||
          reviews.get("daily_quantity\0" + s.source_record_id)?.selection !== "confirmed" ||
          raw.payload.target !== s.target ||
          raw.payload.date !== d.date ||
          raw.payload.timezone !== req.timezone
        )
          return null;
        selected.add(s.source_record_id);
      }
      selections.push({
        target: s.target,
        source_id: s.source_record_id === null ? null : refs.get(s.source_record_id),
        absent_reason: s.absent_reason,
      });
    }
    const m = midnight;
    days.push({
      date: d.date,
      day_start_at: m(d.date),
      day_end_at: m(addDay(d.date, 1)),
      selections,
    });
  }
  if (!same([...selected].sort(), [...refs.keys()].sort())) return null;
  manifest.sort((a, b) => a.source_record_id.localeCompare(b.source_record_id));
  observations.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.target.localeCompare(b.target) ||
      a.ref.source_record_id.localeCompare(b.ref.source_record_id)
  );
  const content = await supportDigest(snapshot),
    profile = await t("profile", snapshot.profile),
    id =
      profile.slice(0, 8) +
      "-" +
      profile.slice(8, 12) +
      "-" +
      profile.slice(12, 16) +
      "-" +
      profile.slice(16, 20) +
      "-" +
      profile.slice(20, 32);
  return {
    schema_version: "supply_source_v1",
    series_id: snapshot.series_id,
    source_id: `supply_series:${snapshot.series_id}:${content.slice(0, 12)}`,
    content_hash: content,
    governance_hash: gov,
    profile_id: id,
    profile_content_hash: await supportDigest(snapshot.profile),
    profile_governance_hash: gov,
    rule_id: snapshot.recipe.rule_id,
    recipe_digest: snapshot.recipe_digest,
    input_policy_digest: snapshot.input_policy_digest,
    scope: "single_sku_single_scope_single_unit",
    item_kind: req.item_kind,
    item_token: await t("item", { item_kind: req.item_kind, item_id: req.item_id }),
    scope_token: await t("scope", req.scope),
    unit_token: await t("unit", {
      unit_definition_id: req.unit_definition_id,
      original_unit_text: unit.payload.original_unit_text,
    }),
    timezone: req.timezone,
    date_from: req.date_from,
    date_to: req.date_to,
    as_of: snapshot.as_of,
    captured_at: snapshot.captured_at,
    historical_collection_digest: c.historical_collection_digest,
    current_membership_digest: c.current_membership_digest,
    member_manifest_hash: await supportDigest(manifest),
    parameters: req.parameters,
    target_coverage: await Promise.all(
      req.target_coverage.map(async (r) => ({
        target: r.target,
        same_scope_confirmed: r.same_scope_confirmed,
        same_definition_confirmed: r.same_definition_confirmed,
        same_method_confirmed: r.same_method_confirmed,
        basis_hash: await t("target_coverage_basis", {
          target: r.target,
          basis_note: r.basis_note,
        }),
      }))
    ),
    days,
    member_manifest: manifest,
    observations,
  };
}
function arithmetic() {
  let work = 0;
  const op = (a, b, kind) => {
    const sizes = [a.n, a.d, b.n, b.d].map((v) => (v === 0n ? 0 : abs(v).toString(2).length)),
      n = sizes.reduce((a, b) => a + b, 0);
    work += 1 + n + Math.floor((n * n) / 4096);
    if (
      work > 2000000000 ||
      Math.max(sizes[0] + sizes[3], sizes[2] + sizes[1], sizes[1] + sizes[3], sizes[0] + sizes[2]) +
        1 >
        200000
    )
      throw new Error("原量计算超精确预算");
    return kind === "add"
      ? plus(a, b)
      : kind === "sub"
        ? minus(a, b)
        : kind === "mul"
          ? times(a, b)
          : divide(a, b);
  };
  const add = (a, b) => op(a, b, "add"),
    sub = (a, b) => op(a, b, "sub"),
    mul = (a, b) => op(a, b, "mul"),
    div = (a, b) => op(a, b, "div"),
    total = (xs) => xs.reduce(add, q(0));
  return { add, sub, mul, div, total };
}
const stateOut = (s) => ({
  positive_count: s.count,
  first_positive_day: s.first,
  last_positive_day: s.last,
  size: s.z === null ? null : out(s.z),
  interval: s.interval === null ? null : out(s.interval),
  occurrence_probability: s.p === null ? null : out(s.p),
});
function predict(values, prefix, t, model, parameters, state, math) {
  const { mul, div, sub } = math;
  if (supplyModels.indexOf(model) < 3 && state.count < 2) return null;
  let v;
  if (model === "croston") v = [div(state.z, state.interval)];
  else if (model === "sba")
    v = [mul(sub(q(1), div(parameters.interval, q(2))), div(state.z, state.interval))];
  else if (model === "tsb") v = [mul(state.z, state.p)];
  else if (model === "prefix_mean") v = [div(prefix[t], q(t))];
  else if (model === "last28_mean") v = [div(sub(prefix[t], prefix[t - 28]), q(28))];
  else v = values.slice(t - 7, t);
  return {
    wire: {
      representation: model === "seasonal_naive7" ? "repeat_last_week" : "constant_rate",
      values: v.map(out),
    },
    values: v,
  };
}
function metrics(rows, math, cumulative = false) {
  if (!rows.length) return null;
  const { total, mul, div } = math,
    errors = rows.map((r) => r.error),
    signed = total(errors),
    absoluteSum = total(errors.map(absolute)),
    squared = total(errors.map((e) => mul(e, e))),
    actual = total(rows.map((r) => r.actual)),
    zero = rows.filter((r) => r.scale.n === 0n).length,
    scaled =
      cumulative || zero
        ? null
        : div(total(rows.map((r) => div(absolute(r.error), r.scale))), q(rows.length));
  return {
    count: rows.length,
    unique_target_dates: new Set(rows.map((r) => r.date)).size,
    error_sum: out(signed),
    absolute_error_sum: out(absoluteSum),
    squared_error_sum: out(squared),
    actual_sum: out(actual),
    me: out(div(signed, q(rows.length))),
    mae: out(div(absoluteSum, q(rows.length))),
    mse: out(div(squared, q(rows.length))),
    wape: actual.n === 0n ? null : out(div(absoluteSum, actual)),
    wape_undefined_reason: actual.n === 0n ? "zero_actual_sum" : null,
    mase: scaled === null ? null : out(scaled),
    mase_undefined_reason: cumulative
      ? "not_applicable_to_cumulative"
      : zero
        ? "zero_origin_scale"
        : null,
    zero_scale_count: zero,
  };
}
const unknownModel = (model) => ({
  model,
  status: "input_unknown",
  initialization: supplyModels.indexOf(model) < 3 ? "first_positive_elapsed_v1" : "not_applicable",
  terminal_state: null,
  prediction: null,
  horizon_forecast_sum: null,
  forecast_dates: [],
  rolling_origins: [],
  eligible_origin_count: 0,
  eligible_pair_count: 0,
  distinct_target_dates: 0,
  directly_comparable: false,
  metrics: null,
  by_lead: [],
  cumulative_horizon_metrics: null,
  uncertainty: "not_provided",
});
async function expectedTarget(source, index, horizon, math, current) {
  const originals = new Map(source.observations.map((o) => [o.ref.source_id, o])),
    texts = [],
    missing = [],
    methods = new Set();
  let latest = null,
    constrained = 0,
    stockUnknown = 0;
  for (const day of source.days) {
    const selection = day.selections[index],
      o = originals.get(selection.source_id),
      reasons = [];
    let value = null;
    if (!o) reasons.push(selection.absent_reason);
    else {
      constrained += Number(["partial", "full"].includes(o.stock_constraint));
      stockUnknown += Number(o.stock_constraint === "unknown");
      if (o.quantity.value === null)
        reasons.push(
          o.quantity.absent_reason === "not_recorded" ? "not_recorded_quantity" : "unknown_quantity"
        );
      if (o.coverage !== "attested_complete")
        reasons.push(o.coverage === "unknown" ? "coverage_unknown" : "coverage_incomplete");
      if (o.unit_review !== "confirmed" || o.unit_token === null)
        reasons.push("unit_not_confirmed");
      else if (o.unit_token !== source.unit_token) reasons.push("unit_mismatch");
      if (!reasons.length) {
        value = o.quantity.value;
        methods.add(o.method);
        latest = { date: day.date, source_id: o.ref.source_id, value, unit_token: o.unit_token };
      }
    }
    texts.push(value);
    if (reasons.length) missing.push({ date: day.date, source_id: selection.source_id, reasons });
  }
  const review = source.target_coverage[index],
    gates = [];
  for (const [k, r] of [
    ["same_scope_confirmed", "scope_not_confirmed"],
    ["same_definition_confirmed", "definition_not_confirmed"],
    ["same_method_confirmed", "method_not_confirmed"],
  ])
    if (review[k] !== "confirmed") gates.push(r);
  if (methods.size > 1) gates.push("mixed_methods");
  const complete = !gates.length && !missing.length,
    known = texts.filter((x) => x !== null).map(decimal),
    knownSum = known.length ? out(math.total(known)) : null;
  let trailing = null;
  if (complete) {
    trailing = 0;
    for (let i = known.length - 1; i >= 0 && known[i].n === 0n; i--) trailing++;
  }
  const result = {
    target: supplyTargets[index],
    status: complete ? "complete" : "input_unknown",
    target_gate_reasons: gates,
    missing_days: missing,
    eligible_day_count: known.length,
    observed_sum: complete ? knownSum : null,
    known_observed_sum: knownSum,
    last_day_value: gates.length ? null : texts.at(-1),
    last_eligible_observation: latest,
    positive_days: known.filter((v) => v.n > 0n).length,
    zero_days: known.filter((v) => v.n === 0n).length,
    trailing_zero_days: trailing,
    stock_constrained_days: constrained,
    stock_constraint_unknown_days: stockUnknown,
    models: [],
  };
  if (!complete) {
    result.models = supplyModels.map(unknownModel);
    return result;
  }
  const values = texts.map(decimal),
    dates = source.days.map((d) => d.date),
    n = values.length,
    params = {
      size: input(source.parameters.alpha_size),
      interval: input(source.parameters.alpha_interval),
      occurrence: input(source.parameters.beta_occurrence),
    },
    origins = Array.from({ length: 28 }, (_, i) => n - horizon - 27 + i),
    wanted = new Set([...origins, n]),
    prefix = [q(0)],
    differences = [q(0)],
    states = new Map(),
    digests = new Map(),
    scales = new Map();
  let state = { count: 0, first: null, last: null, z: null, interval: null, p: null };
  for (let i = 1; i <= n; i++) {
    const v = values[i - 1];
    prefix.push(math.add(prefix.at(-1), v));
    differences.push(
      i > 1 ? math.add(differences.at(-1), absolute(math.sub(v, values[i - 2]))) : q(0)
    );
    if (v.n > 0n) {
      if (state.first === null)
        state = { count: 1, first: i, last: i, z: v, interval: q(i), p: q(1, i) };
      else
        state = {
          count: state.count + 1,
          first: state.first,
          last: i,
          z: math.add(state.z, math.mul(params.size, math.sub(v, state.z))),
          interval: math.add(
            state.interval,
            math.mul(params.interval, math.sub(q(i - state.last), state.interval))
          ),
          p: math.add(state.p, math.mul(params.occurrence, math.sub(q(1), state.p))),
        };
    } else if (state.first !== null)
      state = {
        ...state,
        p: math.add(state.p, math.mul(params.occurrence, q(-state.p.n, state.p.d))),
      };
    if (wanted.has(i)) states.set(i, { ...state });
  }
  for (const t of origins) {
    scales.set(t, math.div(differences[t], q(t - 1)));
    digests.set(
      t,
      await supportDigest({ dates: dates.slice(0, t), original_values: texts.slice(0, t) })
    );
  }
  for (const model of supplyModels) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (!current()) throw new Error("核对范围已变化");
    const intermittent = supplyModels.indexOf(model) < 3,
      terminal = states.get(n),
      pred = predict(values, prefix, n, model, params, terminal, math),
      folds = [],
      rows = [],
      cumulative = [],
      leads = Array.from({ length: horizon }, () => []);
    for (const t of origins) {
      const st = states.get(t),
        p = predict(values, prefix, t, model, params, st, math),
        actual = math.sub(prefix[t + horizon], prefix[t]),
        forecast = p
          ? math.total(Array.from({ length: horizon }, (_, h) => p.values[h % p.values.length]))
          : null;
      if (p) {
        for (let h = 0; h < horizon; h++) {
          const r = {
            error: math.sub(p.values[h % p.values.length], values[t + h]),
            actual: values[t + h],
            scale: scales.get(t),
            date: dates[t + h],
          };
          rows.push(r);
          leads[h].push(r);
        }
        cumulative.push({
          error: math.sub(forecast, actual),
          actual,
          scale: scales.get(t),
          date: dates[t + horizon - 1],
        });
      }
      folds.push({
        origin_date: dates[t - 1],
        training_days: t,
        training_digest: digests.get(t),
        status: p ? "complete" : "insufficient_positive_observations",
        state: stateOut(intermittent ? st : { ...st, z: null, interval: null, p: null }),
        origin_scale: out(scales.get(t)),
        prediction: p?.wire || null,
        horizon_actual_sum: out(actual),
        horizon_forecast_sum: forecast === null ? null : out(forecast),
        horizon_error: forecast === null ? null : out(math.sub(forecast, actual)),
      });
    }
    const eligible = folds.filter((r) => r.status === "complete").length;
    result.models.push({
      model,
      status: !pred
        ? "insufficient_positive_observations"
        : eligible === 28
          ? "complete"
          : "partial_backtest",
      initialization: intermittent ? "first_positive_elapsed_v1" : "not_applicable",
      terminal_state: stateOut(
        intermittent ? terminal : { ...terminal, z: null, interval: null, p: null }
      ),
      prediction: pred?.wire || null,
      horizon_forecast_sum: pred
        ? out(
            math.total(
              Array.from({ length: horizon }, (_, h) => pred.values[h % pred.values.length])
            )
          )
        : null,
      forecast_dates: pred
        ? Array.from({ length: horizon }, (_, i) => addDay(source.date_to, i + 1))
        : [],
      rolling_origins: folds,
      eligible_origin_count: eligible,
      eligible_pair_count: rows.length,
      distinct_target_dates: new Set(rows.map((r) => r.date)).size,
      directly_comparable: eligible === 28,
      metrics: metrics(rows, math),
      by_lead: leads.map((r, i) => ({ lead_days: i + 1, metrics: metrics(r, math) })),
      cumulative_horizon_metrics: metrics(cumulative, math, true),
      uncertainty: "not_provided",
    });
  }
  return result;
}
export async function verifySupplyAnalysis(source, analysis, { current = () => true } = {}) {
  try {
    if (
      !current() ||
      !(await verifySupplySource(source)) ||
      !supplySchemaMatches("SupplyAnalysis", analysis) ||
      bytes(analysis) > 8388608 ||
      !exactTree(analysis) ||
      analysis.recipe_digest !== fixed.recipe_digest ||
      analysis.input_policy_digest !== fixed.input_policy_digest ||
      analysis.rule_id !== fixed.recipe.rule_id ||
      ![7, 14].includes(analysis.horizon_days) ||
      analysis.planned_pair_count !== 28 * analysis.horizon_days ||
      analysis.distinct_planned_target_dates !== analysis.horizon_days + 27 ||
      analysis.work_units <= 0 ||
      analysis.work_units > 2000000000
    )
      return false;
    const runtime = analysis.local_runtime;
    if (
      !same(runtime.core_sha256, fixed.core_sha256) ||
      runtime.recipe_digest !== fixed.recipe_digest ||
      runtime.input_policy_digest !== fixed.input_policy_digest ||
      (await supportDigest(
        pick(
          runtime,
          fixed.runtime_fields.filter((k) => !["runtime_digest", "model_version"].includes(k))
        )
      )) !== runtime.runtime_digest ||
      runtime.model_version !== `supply:${runtime.runtime_digest}`
    )
      return false;
    const bound = pick(
      source,
      Object.keys(analysis.source_binding).filter((k) => k !== "projection_hash")
    );
    bound.projection_hash = await supportDigest(source);
    if (!same(bound, analysis.source_binding)) return false;
    const math = arithmetic(),
      targets = [];
    for (let i = 0; i < 3; i++)
      targets.push(await expectedTarget(source, i, analysis.horizon_days, math, current));
    return current() && same(targets, analysis.targets);
  } catch {
    return false;
  }
}
function expectedScope(binding, expected) {
  const e = expected || {};
  if (
    (e.itemKind !== null && e.itemKind !== undefined) !==
    (e.itemId !== null && e.itemId !== undefined)
  )
    return false;
  if (
    (e.itemKind !== null &&
      e.itemKind !== undefined &&
      !["pharmaceutical", "consumable"].includes(e.itemKind)) ||
    (e.itemId !== null && e.itemId !== undefined && !positive(e.itemId)) ||
    (e.horizonDays !== null &&
      e.horizonDays !== undefined &&
      (!Number.isSafeInteger(e.horizonDays) || ![7, 14].includes(e.horizonDays))) ||
    (e.seriesId !== null && e.seriesId !== undefined && !supportId(e.seriesId))
  )
    return false;
  if (e.references !== null && e.references !== undefined) {
    const r = e.references;
    if (
      (!keys(r, ["supply_series_id"]) && !keys(r, ["supply_series_id", "horizon_days"])) ||
      !supportId(r.supply_series_id) ||
      r.supply_series_id !== binding.series_id ||
      (Object.hasOwn(r, "horizon_days") && r.horizon_days !== binding.horizon_days)
    )
      return false;
  }
  return ["itemKind", "itemId", "horizonDays", "seriesId"].every(
    (k) =>
      e[k] === null ||
      e[k] === undefined ||
      e[k] ===
        binding[
          {
            itemKind: "item_kind",
            itemId: "item_id",
            horizonDays: "horizon_days",
            seriesId: "series_id",
          }[k]
        ]
  );
}
export async function verifySupplyContext(packet, expected = {}, options = {}) {
  try {
    const minimal = ["supply_binding", "supply_source", "supply_series"],
      full = [
        ...minimal,
        "scope",
        "source_domain",
        "department_ids",
        "selected_sources",
        "scope_note",
        "missing_data",
        "truncated_sources",
        "snapshot_time",
      ];
    if (options.current && !options.current()) return false;
    if (
      (!keys(packet, minimal) && !keys(packet, full)) ||
      bytes(packet) > 3 * 8388608 ||
      !supplySchemaMatches("SupplyContextBinding", packet.supply_binding) ||
      !expectedScope(packet.supply_binding, expected) ||
      !(await verifySupplySource(packet.supply_source, {
        validateCurrentRecipe: options.auditOnly !== true,
      }))
    )
      return false;
    const b = packet.supply_binding,
      s = packet.supply_source,
      r = packet.supply_series;
    const sourceKeys = [
      "series_id",
      "item_kind",
      "source_id",
      "content_hash",
      "profile_id",
      "profile_content_hash",
      "profile_governance_hash",
      "scope_token",
      "item_token",
      "unit_token",
      "rule_id",
      "recipe_digest",
      "input_policy_digest",
      "historical_collection_digest",
      "current_membership_digest",
      "member_manifest_hash",
    ];
    if (
      sourceKeys.some((k) => !same(s[k], b[k])) ||
      s.governance_hash !== b.series_governance_hash ||
      (await supportDigest(s)) !== b.projection_hash
    )
      return false;
    if (Object.hasOwn(packet, "scope")) {
      if (
        packet.scope !== "hospital_inventory" ||
        packet.source_domain !== "recorded_supply_quantity_series" ||
        !same(packet.department_ids, []) ||
        !same(packet.selected_sources, { supply_series_id: b.series_id }) ||
        packet.scope_note !== fixed.scope_note ||
        !same(packet.missing_data, fixed.missing_data) ||
        !same(packet.truncated_sources, []) ||
        !supplyClock(packet.snapshot_time)
      )
        return false;
    }
    const { verifySupplySeries } = await import("./supplySeries");
    if (r.status !== "published" && options.auditOnly !== true) return false;
    if (
      !(await verifySupplySeries(r, {
        itemKind: b.item_kind,
        itemId: b.item_id,
        auditOnly: options.auditOnly === true,
      })) ||
      r.series_id !== b.series_id ||
      r.content_hash !== b.content_hash ||
      r.projection_hash !== b.projection_hash ||
      r.collection_digest !== b.collection_digest ||
      r.unit_definition_id !== b.unit_definition_id ||
      !same(r.public_source, s)
    )
      return false;
    return !options.current || options.current();
  } catch {
    return false;
  }
}
function shortContext(binding, snapshotTime) {
  return {
    scope: "hospital_inventory",
    source_domain: "recorded_supply_quantity_series",
    department_ids: [],
    selected_sources: { supply_series_id: binding.series_id },
    supply_binding: binding,
    scope_note: fixed.scope_note,
    missing_data: fixed.missing_data,
    truncated_sources: [],
    snapshot_time: snapshotTime,
  };
}
const rawDigest = async (text) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))),
    (b) => b.toString(16).padStart(2, "0")
  ).join("");
function explanation(analysis) {
  const n = analysis.targets.filter((r) => r.status === "complete").length;
  return {
    summary: `已核对${n}/3项完整的已记录数量序列；六种固定方法分别展示，不自动选择最优模型。`,
    sections: [
      {
        title: "预测范围",
        source_ids: [analysis.source_binding.source_id],
        content: "仅预测已记录请求、毛实发和确认实耗；不推断潜在需求，不生成采购量或缺货概率。",
      },
      {
        title: "回顾评价",
        source_ids: [],
        content: `使用28个滚动原点与${analysis.horizon_days}日预测；完整时为${analysis.planned_pair_count}个重叠原点—步长误差，涉及${analysis.distinct_planned_target_dates}个不同目标日期。`,
      },
    ],
    warnings: [
      "这是当前原件的回顾评价，不保证当时已经可得；没有提供运营或临床效果验证。",
      "实发和实耗可能受历史供应约束；缺货期间实发零不能证明请求零或需求消失。",
    ],
    missing_data: analysis.targets
      .filter((r) => r.status !== "complete")
      .map((r) => r.target + ":input_unknown"),
  };
}
export async function verifySupplyRun(run, expected = {}, options = {}) {
  try {
    if (
      !object(run) ||
      !supportId(run.run_id) ||
      run.feature_key !== "supply_forecast" ||
      !["queued", "running", "succeeded", "failed", "cancelled"].includes(run.status) ||
      run.patient_id !== null ||
      run.encounter_ref !== null ||
      !supportHash(run.context_digest) ||
      !object(run.result) ||
      Object.keys(run).some(
        (k) =>
          k.endsWith("_findings") &&
          !["supply_findings", "tool_findings", "operational_findings"].includes(k) &&
          run[k] !== undefined &&
          run[k] !== null
      ) ||
      Object.keys(run.result).some((k) => k.endsWith("_analysis") && k !== "supply_analysis")
    )
      return false;
    const packet = run.supply_findings || run.frozen_request?.payload?.context;
    if (!(await verifySupplyContext(packet, expected, options))) return false;
    const b = packet.supply_binding;
    const m = run.context_metadata;
    if (
      !keys(m, [
        "clinical_context_fingerprint",
        "context_digest",
        "department_ids",
        "feature_revision",
        "missing_data",
        "snapshot_time",
        "source_count",
        "tool_fingerprint",
        "validation_status",
      ]) ||
      !supplyClock(m.snapshot_time) ||
      !positive(m.feature_revision) ||
      m.source_count !== 1 ||
      !["unreviewed", "pilot", "validated", "suspended"].includes(m.validation_status) ||
      m.context_digest !== run.context_digest ||
      !same(m.department_ids, []) ||
      !same(m.missing_data, fixed.missing_data) ||
      !keys(run.tool_findings, [])
    )
      return false;
    const short = shortContext(b, m.snapshot_time),
      fingerprint = Object.fromEntries(
        Object.entries(short).filter(([k]) => k !== "snapshot_time")
      );
    if (
      (await supportDigest(short)) !== run.context_digest ||
      (await supportDigest(fingerprint)) !== m.clinical_context_fingerprint ||
      (await supportDigest({})) !== m.tool_fingerprint ||
      !same(
        run.operational_findings,
        pick(short, [
          "scope",
          "source_domain",
          "department_ids",
          "snapshot_time",
          "missing_data",
          "truncated_sources",
          "scope_note",
        ])
      ) ||
      !same(run.evidence, [
        {
          source_id: b.source_id,
          kind: "operational_record",
          title: "受审物资申请、实际发出与确认消耗完整原量序列",
          content: supportCanonical({ supply_binding: b }),
        },
      ])
    )
      return false;
    if (run.frozen_request) {
      const p = run.frozen_request.payload;
      if (
        !p ||
        !same(
          Object.fromEntries(
            Object.entries(p.context || {}).filter(
              ([k]) => !["supply_source", "supply_series"].includes(k)
            )
          ),
          short
        ) ||
        !keys(p.tools, []) ||
        !same(p.evidence, run.evidence) ||
        (run.snapshot_complete !== undefined && run.snapshot_complete !== true) ||
        !(await verifySupplyContext(p.context, expected, options)) ||
        !same(p.context.supply_binding, b) ||
        !object(p.input) ||
        Object.keys(p.input).some(
          (k) => !["supply_series_id", "horizon_days", "question"].includes(k)
        ) ||
        p.input.supply_series_id !== b.series_id ||
        p.input.horizon_days !== b.horizon_days ||
        (Object.hasOwn(p.input, "question") &&
          (typeof p.input.question !== "string" || Array.from(p.input.question).length > 12000))
      )
        return false;
    }
    if (run.status !== "succeeded") return Object.keys(run.result).length === 0;
    const a = run.result.supply_analysis;
    if (
      run.frozen_request &&
      (typeof run.frozen_request.system_prompt !== "string" ||
        typeof run.frozen_request.task_prompt !== "string" ||
        run.frozen_request.provider_snapshot?.model !== a?.local_runtime?.model_version ||
        run.frozen_request.provider_snapshot?.revision !== run.provider_revision ||
        run.frozen_request.provider_snapshot?.provider_id !== run.provider_id ||
        a?.instructions_digest !==
          (await rawDigest(
            run.frozen_request.system_prompt + "\n\n" + run.frozen_request.task_prompt
          )))
    )
      return false;
    if (
      !a ||
      a.horizon_days !== b.horizon_days ||
      !(await verifySupplyAnalysis(packet.supply_source, a, options))
    )
      return false;
    return same(
      Object.fromEntries(Object.entries(run.result).filter(([k]) => k !== "supply_analysis")),
      explanation(a)
    );
  } catch {
    return false;
  }
}
export function verifySupplyReceipt(receipt, full) {
  try {
    if (
      !object(receipt) ||
      !object(full) ||
      receipt.run_id !== full.run_id ||
      !supportId(receipt.run_id) ||
      receipt.feature_key !== "supply_forecast" ||
      receipt.feature_key !== full.feature_key ||
      receipt.patient_id !== null ||
      receipt.encounter_ref !== null ||
      full.patient_id !== null ||
      full.encounter_ref !== null ||
      !supportHash(receipt.context_digest) ||
      receipt.context_digest !== full.context_digest ||
      !["queued", "running", "succeeded", "failed", "cancelled"].includes(receipt.status)
    )
      return false;
    return (
      !["succeeded", "failed", "cancelled"].includes(receipt.status) ||
      receipt.status === full.status
    );
  } catch {
    return false;
  }
}
export async function resolveSupplyEvidence(evidence, packet, expected = {}, options = {}) {
  try {
    if (
      !(await verifySupplyContext(packet, expected, options)) ||
      evidence?.source_id !== packet.supply_binding.source_id ||
      evidence.kind !== "operational_record" ||
      typeof evidence.content !== "string"
    )
      return null;
    const v = JSON.parse(evidence.content);
    if (
      !keys(v, ["supply_binding"]) ||
      !same(v.supply_binding, packet.supply_binding) ||
      evidence.content !== supportCanonical(v)
    )
      return null;
    return {
      ...evidence,
      content: JSON.stringify(
        { supply_binding: packet.supply_binding, supply_series: packet.supply_series },
        null,
        2
      ),
    };
  } catch {
    return null;
  }
}
