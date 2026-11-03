import registry from "./inventoryResultSchemas.json";
import fixed from "./inventoryFixedPolicy.json";
import { decodeGeneratedSchemas, generatedSchemaMatches } from "../sofaSchema";
import { supportCanonical, supportDigest, supportHash, supportId } from "../inpatientSupport";
const schemas = decodeGeneratedSchemas(registry),
  object = (v) => v !== null && typeof v === "object" && !Array.isArray(v),
  same = (a, b) => supportCanonical(a) === supportCanonical(b),
  keys = (v, n) => object(v) && same(Object.keys(v).sort(), [...n].sort()),
  bytes = (v) => new TextEncoder().encode(supportCanonical(v)).length,
  unique = (a) => new Set(a).size === a.length;
export const inventorySchemaMatches = (name, v) => generatedSchemaMatches(schemas, name, v);
export const inventoryAnalysisVersionSupported = (a) =>
  object(a) &&
  object(a.local_runtime) &&
  a.recipe_digest === fixed.recipe_digest &&
  a.input_policy_digest === fixed.input_policy_digest &&
  same(a.local_runtime.core_sha256, fixed.core_sha256);
export function inventoryClock(v) {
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
  abs = (v) => (v < 0n ? -v : v);
function gcd(a, b) {
  a = abs(a);
  while (b) {
    const c = a % b;
    a = b;
    b = c;
  }
  return a;
}
function fraction(n, d = 1n) {
  n = BigInt(n);
  d = BigInt(d);
  if (d <= 0n || abs(n).toString(2).length > 4096 || d.toString(2).length > 4096)
    throw new Error("精确分数超界");
  const g = gcd(n, d);
  return { numerator: String(n / g), denominator: String(d / g) };
}
export function inventoryFractionValid(v) {
  try {
    return (
      keys(v, ["numerator", "denominator"]) &&
      typeof v.numerator === "string" &&
      typeof v.denominator === "string" &&
      v.numerator.length <= 1235 &&
      v.denominator.length <= 1234 &&
      /^(0|-?[1-9][0-9]*)$/.test(v.numerator) &&
      /^[1-9][0-9]*$/.test(v.denominator) &&
      same(v, fraction(v.numerator, v.denominator))
    );
  } catch {
    return false;
  }
}
export const inventoryExactText = (v) =>
  v === null || v === undefined
    ? "未知（null）"
    : inventoryFractionValid(v)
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
function exactTree(v) {
  if (Array.isArray(v)) return v.every(exactTree);
  if (!object(v)) return true;
  if (
    Object.hasOwn(v, "numerator") &&
    Object.hasOwn(v, "denominator") &&
    !inventoryFractionValid(v)
  )
    return false;
  if (
    Object.hasOwn(v, "value") &&
    Object.hasOwn(v, "absent_reason") &&
    (v.value === null) !== (v.absent_reason !== null)
  )
    return false;
  if (
    Object.hasOwn(v, "mode") &&
    Object.hasOwn(v, "amount") &&
    ((v.mode === "known") !== (v.amount !== null) || (v.amount !== null && v.amount.value === null))
  )
    return false;
  for (const [k, x] of Object.entries(v)) {
    if (
      ["__proto__", "constructor", "prototype"].includes(k) ||
      (k.endsWith("_at") && x !== null && !inventoryClock(x)) ||
      !exactTree(x)
    )
      return false;
  }
  return true;
}
export async function verifyInventorySource(s, { validateCurrentRecipe = true } = {}) {
  try {
    if (
      !inventorySchemaMatches("InventorySource", s) ||
      bytes(s) > 8388608 ||
      !exactTree(s) ||
      s.source_id !== `inventory_scenario:${s.scenario_id}:${s.content_hash.slice(0, 12)}` ||
      s.as_of > s.captured_at ||
      (validateCurrentRecipe &&
        (s.recipe_digest !== fixed.recipe_digest ||
          s.input_policy_digest !== fixed.input_policy_digest)) ||
      !day(s.date_from) ||
      !day(s.date_to) ||
      s.date_from <= localDate(s.as_of, s.timezone)
    )
      return false;
    const midnight = calendar(s.timezone),
      days = s.scenario.days;
    if (days[0].date !== s.date_from || days.at(-1).date !== s.date_to) return false;
    for (const [i, d] of days.entries()) {
      if (d.date !== addDay(s.date_from, i) || !day(d.date)) return false;
      midnight(d.date);
      if (!day(addDay(d.date, 1))) return false;
      midnight(addDay(d.date, 1));
    }
    const refs = [s.observation.ref, s.scenario.ref, ...s.candidates.map((c) => c.ref)];
    if (
      !same(refs, s.member_manifest) ||
      (await supportDigest(s.member_manifest)) !== s.member_manifest_hash ||
      !unique(refs.map((r) => r.source_record_id)) ||
      !same(
        s.candidates.map((c) => c.candidate_id),
        s.declared_candidate_ids
      ) ||
      !unique(s.declared_candidate_ids)
    )
      return false;
    for (const r of refs)
      if (
        r.source_id !== `inventory_fact:${r.source_record_id}:${r.content_hash.slice(0, 12)}` ||
        r.recorded_at > r.published_at ||
        r.published_at > s.as_of
      )
        return false;
    const o = s.observation,
      l = o.legacy_snapshot;
    if (
      o.ref.kind !== "inventory_observation" ||
      s.scenario.ref.kind !== "future_quantity_scenario" ||
      l.captured_at > o.ref.recorded_at ||
      (o.method === "legacy_current_capture" && o.observed_at !== null) ||
      (o.method === "independent_count" && o.observed_at === null) ||
      (o.observed_at !== null && o.observed_at > o.ref.recorded_at) ||
      !unique(o.lots.map((r) => r.lot_id)) ||
      (l.batch_applicability === "applicable" && l.batch_quantity_sum === null) ||
      (l.batch_applicability === "not_applicable" && l.batch_quantity_sum !== null) ||
      (s.item_kind === "pharmaceutical" && l.batch_applicability === "not_applicable") ||
      (s.item_kind === "consumable" && l.batch_applicability === "applicable")
    )
      return false;
    const initial = new Set(o.lots.map((r) => r.lot_id));
    let orders = 0,
      lines = 0;
    for (const c of s.candidates) {
      if (c.ref.kind !== "purchase_candidate_plan" || !unique(c.orders.map((r) => r.order_id)))
        return false;
      const lots = new Set();
      orders += c.orders.length;
      for (const order of c.orders)
        for (const line of order.lines) {
          lines++;
          if (
            initial.has(line.lot_id) ||
            lots.has(line.lot_id) ||
            (line.arrival_date.value !== null &&
              (line.arrival_date.value < s.date_from || line.arrival_date.value > s.date_to))
          )
            return false;
          lots.add(line.lot_id);
        }
    }
    if (orders > 8192 || lines > 8192) return false;
    const checkDates = (v) => {
      if (Array.isArray(v)) return v.every(checkDates);
      if (!object(v)) return true;
      if (
        (Object.hasOwn(v, "valid_through") &&
          v.valid_through.value !== null &&
          !day(v.valid_through.value)) ||
        (Object.hasOwn(v, "arrival_date") &&
          v.arrival_date.value !== null &&
          !day(v.arrival_date.value))
      )
        return false;
      return Object.values(v).every(checkDates);
    };
    return checkDates(s);
  } catch {
    return false;
  }
}
const SCALE = 1000000n;
function arithmetic(current) {
  let work = 0,
    retained = 0;
  const tick = (n = 1) => {
      work += n;
      if (work > 20000000 || !current()) throw new Error("核对已过期或超计算预算");
    },
    integer = (n) => {
      tick();
      if (abs(n).toString(2).length > 4096) throw new Error("整数超界");
      return n;
    },
    add = (a, b) => integer(a + b),
    sub = (a, b) => integer(a - b),
    mul = (a, b) => integer(a * b),
    sum = (xs) => xs.reduce(add, 0n),
    out = (v, scale = SCALE) => {
      integer(v);
      return fraction(v, scale);
    },
    record = (v) => {
      const n = bytes(v);
      tick(1 + Math.floor(n / 16));
      retained += n + 2;
      if (retained > 8388608) throw new Error("完整证据超过构建容量");
      return v;
    };
  return {
    tick,
    integer,
    add,
    sub,
    mul,
    sum,
    out,
    record,
    get work() {
      return work;
    },
  };
}
function atoms(a, unit, dimension, reasons, m) {
  m.tick();
  if (a.unit_review !== "confirmed" || a.unit_token === null) {
    reasons.add(dimension + "_unit_unknown");
    return null;
  }
  if (a.unit_token !== unit) {
    reasons.add(dimension + "_unit_mismatch");
    return null;
  }
  if (a.value === null) {
    reasons.add(dimension === "cost" ? "unknown_cost" : "unknown_quantity");
    return null;
  }
  const negative = a.value.startsWith("-"),
    [whole, tail = ""] = a.value.replace(/^-/, "").split(".");
  let value = m.integer(BigInt(whole) * SCALE + BigInt(tail.padEnd(6, "0")));
  if (negative) value = -value;
  if (value < 0n) {
    reasons.add("invalid_original_inventory_quantity");
    return null;
  }
  return value;
}
const review = (v, reason, reasons) => {
  if (v !== "confirmed") reasons.add(reason);
};
function lotValues(l, s, reasons, m) {
  const quantity = atoms(l.quantity, s.quantity_unit_token, "quantity", reasons, m),
    frozen = atoms(l.frozen_quantity, s.quantity_unit_token, "quantity", reasons, m);
  review(l.expiry_review, "expiry_review_not_confirmed", reasons);
  review(l.frozen_review, "frozen_review_not_confirmed", reasons);
  if (frozen === null) reasons.add("unknown_frozen_quantity");
  if (l.valid_through.absent_reason === "unknown") reasons.add("unknown_expiry");
  if (quantity !== null && frozen !== null && frozen > quantity)
    reasons.add("frozen_exceeds_quantity");
  return { lot_id: l.lot_id, quantity, frozen, expiry: l.valid_through.value };
}
function opening(s, m) {
  const o = s.observation,
    l = o.legacy_snapshot,
    reasons = new Set();
  if (o.method !== "independent_count") reasons.add("opening_not_independently_observed");
  review(o.professional_review, "professional_review_not_confirmed", reasons);
  review(o.scope_review, "scope_not_confirmed", reasons);
  if (o.coverage !== "attested_complete")
    reasons.add(o.coverage === "incomplete" ? "coverage_incomplete" : "coverage_unknown");
  review(o.physical_reconciliation, "physical_reconciliation_unknown", reasons);
  review(l.reconciliation, "legacy_reconciliation_unknown", reasons);
  const lots = o.lots.map((r) => lotValues(r, s, reasons, m)),
    totals = [
      atoms(o.declared_total_quantity, s.quantity_unit_token, "quantity", reasons, m),
      atoms(l.catalog_quantity, s.quantity_unit_token, "quantity", reasons, m),
    ];
  if (l.batch_applicability === "applicable")
    totals.push(atoms(l.batch_quantity_sum, s.quantity_unit_token, "quantity", reasons, m));
  else if (l.batch_applicability === "unknown") reasons.add("legacy_batch_applicability_unknown");
  if (totals.some((v) => v === null)) reasons.add("legacy_quantity_unknown");
  if (new Set(totals.filter((v) => v !== null).map(String)).size > 1)
    reasons.add("initial_total_conflict");
  if (lots.every((r) => r.quantity !== null)) {
    const total = m.sum(lots.map((r) => r.quantity));
    if (totals.some((v) => v !== null && v !== total)) reasons.add("initial_total_conflict");
  }
  return { lots, reasons };
}
function constraint(r, s, dimension, reasons, m) {
  if (r.mode === "not_applicable") return null;
  if (r.mode === "unknown") {
    reasons.add("unknown_constraint");
    return null;
  }
  return atoms(
    r.amount,
    dimension === "cost" ? s.cost_unit_token : s.quantity_unit_token,
    dimension,
    reasons,
    m
  );
}
function scenario(s, m) {
  const r = s.scenario,
    reasons = new Set(),
    rules = new Set();
  review(r.scope_review, "scope_not_confirmed", reasons);
  review(r.policy.policy_review, "policy_not_confirmed", reasons);
  if (r.coverage !== "attested_complete")
    reasons.add(r.coverage === "incomplete" ? "coverage_incomplete" : "coverage_unknown");
  for (const [name, reason] of [
    ["opening_carry_forward", "opening_carry_forward_not_confirmed"],
    ["no_other_inventory_changes", "other_changes_not_confirmed"],
    ["frozen_quantities_unchanged", "frozen_continuation_not_confirmed"],
  ])
    review(r.assumptions[name], reason, reasons);
  const days = r.days.map((d) => {
    m.tick();
    return {
      date: d.date,
      required: atoms(d.required_quantity, s.quantity_unit_token, "quantity", reasons, m),
      minimum: constraint(d.minimum_end_usable, s, "quantity", rules, m),
      maximum: constraint(d.maximum_end_total, s, "quantity", rules, m),
    };
  });
  return { days, reasons, rules };
}
function plan(s, c, m) {
  const operational = new Set(),
    costReasons = new Set(),
    lots = [],
    terms = [],
    quantities = [];
  if (c.completeness !== "attested_complete") {
    operational.add("candidate_incomplete");
    costReasons.add("candidate_incomplete");
  }
  let fee = atoms(c.plan_fixed_fee, s.cost_unit_token, "cost", costReasons, m);
  if (fee !== null) terms.push(m.mul(fee, SCALE));
  for (const order of c.orders) {
    m.tick();
    fee = atoms(order.order_fixed_fee, s.cost_unit_token, "cost", costReasons, m);
    if (fee !== null) terms.push(m.mul(fee, SCALE));
    for (const line of order.lines) {
      m.tick();
      const row = lotValues(line, s, operational, m);
      if (line.arrival_date.value === null) operational.add("unknown_arrival");
      row.arrival = line.arrival_date.value;
      lots.push(row);
      quantities.push(row.quantity);
      const price = atoms(line.unit_price, s.cost_unit_token, "cost", costReasons, m);
      review(line.price_basis_review, "price_basis_not_confirmed", costReasons);
      if (row.quantity === null) costReasons.add("unknown_cost");
      if (price !== null && row.quantity !== null && line.price_basis_review === "confirmed")
        terms.push(m.mul(row.quantity, price));
    }
  }
  const subtotal = terms.length ? m.sum(terms) : null;
  return {
    lots,
    operational,
    costReasons,
    subtotal,
    cost: costReasons.size ? null : subtotal,
    ordered:
      c.completeness === "attested_complete" && quantities.every((v) => v !== null)
        ? m.sum(quantities)
        : null,
  };
}
const violation = (code, date, actual, limit, m, cost = false) =>
    m.record({
      code,
      date,
      actual: m.out(actual, cost ? SCALE * SCALE : SCALE),
      limit: m.out(limit, cost ? SCALE * SCALE : SCALE),
    }),
  compareId = (a, b) => (a.lot_id < b.lot_id ? -1 : a.lot_id > b.lot_id ? 1 : 0);
async function simulate(s, initial, receipts, days, m, current) {
  const balances = initial.map((r) => ({ ...r })),
    arrivals = new Map(),
    daily = [],
    violations = [],
    midnight = calendar(s.timezone);
  m.tick(balances.length);
  for (const row of receipts) {
    m.tick();
    if (!arrivals.has(row.arrival)) arrivals.set(row.arrival, []);
    arrivals.get(row.arrival).push(row);
  }
  let received = 0n,
    fulfilled = 0n,
    unmetTotal = 0n,
    expiredTotal = 0n;
  for (const d of days) {
    m.tick();
    const before = m.sum(balances.map((r) => r.quantity)),
      expiredLots = [],
      allocations = [],
      receivedIds = [];
    let expired = 0n,
      arrived = 0n;
    for (const row of balances) {
      m.tick();
      if (row.quantity !== 0n && row.expiry !== null && row.expiry < d.date) {
        expired = m.add(expired, row.quantity);
        expiredLots.push(m.record({ lot_id: row.lot_id, quantity: m.out(row.quantity) }));
        row.quantity = row.frozen = 0n;
      }
    }
    for (const original of arrivals.get(d.date) || []) {
      m.tick();
      const row = { ...original };
      arrived = m.add(arrived, row.quantity);
      receivedIds.push(row.lot_id);
      m.record(row.lot_id);
      if (row.quantity !== 0n && row.expiry !== null && row.expiry < d.date) {
        expired = m.add(expired, row.quantity);
        expiredLots.push(m.record({ lot_id: row.lot_id, quantity: m.out(row.quantity) }));
        row.quantity = row.frozen = 0n;
      }
      balances.push(row);
    }
    m.tick(balances.length * (Math.floor(Math.log2(Math.max(1, balances.length))) + 2));
    const ordered = [...balances].sort((a, b) =>
      a.expiry === null && b.expiry !== null
        ? 1
        : a.expiry !== null && b.expiry === null
          ? -1
          : a.expiry !== b.expiry
            ? a.expiry < b.expiry
              ? -1
              : 1
            : compareId(a, b)
    );
    let unmet = d.required;
    for (const row of ordered) {
      m.tick();
      const usable = m.sub(row.quantity, row.frozen),
        taken = unmet < usable ? unmet : usable;
      if (taken !== 0n) {
        row.quantity = m.sub(row.quantity, taken);
        unmet = m.sub(unmet, taken);
        allocations.push(m.record({ lot_id: row.lot_id, quantity: m.out(taken) }));
      }
      if (unmet === 0n) break;
    }
    const total = m.sum(balances.map((r) => r.quantity)),
      frozen = m.sum(balances.map((r) => r.frozen)),
      usable = m.sub(total, frozen),
      allocated = m.sub(d.required, unmet);
    if (
      m.add(before, arrived) !== m.add(m.add(allocated, expired), total) ||
      total !== m.add(usable, frozen)
    )
      throw new Error("库存守恒失败");
    if (unmet !== 0n) violations.push(violation("unmet_scenario_quantity", d.date, unmet, 0n, m));
    if (d.minimum !== null && usable < d.minimum)
      violations.push(violation("minimum_usable_not_met", d.date, usable, d.minimum, m));
    if (d.maximum !== null && total > d.maximum)
      violations.push(violation("maximum_total_exceeded", d.date, total, d.maximum, m));
    received = m.add(received, arrived);
    fulfilled = m.add(fulfilled, allocated);
    unmetTotal = m.add(unmetTotal, unmet);
    expiredTotal = m.add(expiredTotal, expired);
    m.tick(balances.length * (Math.floor(Math.log2(Math.max(1, balances.length))) + 2));
    const states = [];
    let stateBytes = 2;
    for (const r of [...balances].sort(compareId)) {
      const state = {
          lot_id: r.lot_id,
          quantity: m.out(r.quantity),
          frozen_quantity: m.out(r.frozen),
        },
        size = bytes(state);
      stateBytes += size + 1;
      m.tick(1 + Math.floor(size / 16));
      if (stateBytes > 8388608) throw new Error("完整批次状态超界");
      states.push(state);
    }
    const digest = await supportDigest(states);
    if (!current()) throw new Error("核对过期");
    const scalar = {
      date: d.date,
      day_start_at: midnight(d.date),
      day_end_at: midnight(addDay(d.date, 1)),
      opening_total: m.out(before),
      arrived: m.out(arrived),
      expired: m.out(expired),
      allocated: m.out(allocated),
      unmet: m.out(unmet),
      closing_total: m.out(total),
      closing_usable: m.out(usable),
      closing_frozen: m.out(frozen),
      lot_state_digest: digest,
    };
    m.record(scalar);
    daily.push({
      ...scalar,
      allocations,
      expired_lots: expiredLots,
      received_lot_ids: receivedIds,
    });
  }
  const terminal = balances
    .sort(compareId)
    .map((r) =>
      m.record({ lot_id: r.lot_id, quantity: m.out(r.quantity), frozen_quantity: m.out(r.frozen) })
    );
  return {
    daily,
    terminal,
    violations,
    totals: {
      received: m.out(received),
      fulfilled: m.out(fulfilled),
      unmet: m.out(unmetTotal),
      expired: m.out(expiredTotal),
      ending_total: daily.at(-1).closing_total,
      ending_usable: daily.at(-1).closing_usable,
      ending_frozen: daily.at(-1).closing_frozen,
    },
  };
}
async function expectedCandidate(s, c, o, sc, m, current) {
  const p = plan(s, c, m),
    ledgerReasons = new Set([...o.reasons, ...sc.reasons, ...p.operational]),
    totals = Object.fromEntries(
      [
        "ordered",
        "received",
        "fulfilled",
        "unmet",
        "expired",
        "ending_total",
        "ending_usable",
        "ending_frozen",
      ].map((k) => [k, null])
    );
  totals.ordered = p.ordered === null ? null : m.out(p.ordered);
  let daily = null,
    terminal = null,
    violations = [];
  if (!ledgerReasons.size) {
    const ledger = await simulate(s, o.lots, p.lots, sc.days, m, current);
    daily = ledger.daily;
    terminal = ledger.terminal;
    violations = ledger.violations;
    Object.assign(totals, ledger.totals);
  }
  const inventoryStatus =
      ledgerReasons.size || sc.rules.size
        ? "unknown"
        : violations.length
          ? "infeasible"
          : "feasible",
    budgetReasons = new Set(),
    limit = constraint(s.scenario.budget, s, "cost", budgetReasons, m);
  let budgetStatus;
  if (s.scenario.budget.mode === "not_applicable") budgetStatus = "not_applicable";
  else if (p.cost === null || budgetReasons.size) budgetStatus = "unknown";
  else if (p.cost > m.mul(limit, SCALE)) {
    budgetStatus = "violated";
    violations.push(violation("budget_exceeded", null, p.cost, m.mul(limit, SCALE), m, true));
  } else budgetStatus = "satisfied";
  const reasons = [
      ...new Set([...ledgerReasons, ...sc.rules, ...p.costReasons, ...budgetReasons]),
    ].sort(),
    status =
      reasons.length ||
      inventoryStatus === "unknown" ||
      p.cost === null ||
      budgetStatus === "unknown"
        ? "unknown"
        : violations.length
          ? "infeasible"
          : "feasible",
    result = {
      candidate_id: c.candidate_id,
      source_ref: c.ref,
      status,
      inventory_status: inventoryStatus,
      cost_status: p.cost === null ? "unknown" : "known",
      budget_status: budgetStatus,
      total_cost: p.cost === null ? null : m.out(p.cost, SCALE * SCALE),
      known_cost_subtotal: p.subtotal === null ? null : m.out(p.subtotal, SCALE * SCALE),
      reasons,
      violations,
      daily,
      terminal_lots: terminal,
      totals,
    };
  m.record(
    Object.fromEntries(
      Object.entries(result).filter(([k]) => !["daily", "terminal_lots", "violations"].includes(k))
    )
  );
  return result;
}
export async function verifyInventoryAnalysis(s, a, { current = () => true } = {}) {
  try {
    if (
      !current() ||
      !(await verifyInventorySource(s)) ||
      !inventorySchemaMatches("InventoryAnalysis", a) ||
      bytes(a) > 8388608 ||
      !exactTree(a) ||
      !inventoryAnalysisVersionSupported(a)
    )
      return false;
    const runtime = a.local_runtime,
      identity = Object.fromEntries(
        Object.entries(runtime).filter(([k]) => !["runtime_digest", "model_version"].includes(k))
      );
    if (
      runtime.recipe_digest !== fixed.recipe_digest ||
      runtime.input_policy_digest !== fixed.input_policy_digest ||
      (await supportDigest(identity)) !== runtime.runtime_digest ||
      runtime.model_version !== "inventory:" + runtime.runtime_digest
    )
      return false;
    const binding = Object.fromEntries(
      [
        "scenario_id",
        "source_id",
        "content_hash",
        "governance_hash",
        "profile_id",
        "profile_content_hash",
        "profile_governance_hash",
        "rule_id",
        "recipe_digest",
        "input_policy_digest",
        "member_manifest_hash",
      ].map((k) => [k, s[k]])
    );
    binding.projection_hash = await supportDigest(s);
    if (!same(binding, a.source_binding) || !current()) return false;
    const m = arithmetic(current);
    m.tick(Math.floor(bytes(s) / 16) + s.member_manifest.length);
    const o = opening(s, m),
      sc = scenario(s, m),
      results = [];
    for (const c of s.candidates) results.push(await expectedCandidate(s, c, o, sc, m, current));
    const feasible = results.filter((r) => r.status === "feasible");
    let bestCost = null;
    for (const r of feasible) {
      const value = r.total_cost;
      if (
        bestCost === null ||
        BigInt(value.numerator) * BigInt(bestCost.denominator) <
          BigInt(bestCost.numerator) * BigInt(value.denominator)
      )
        bestCost = value;
    }
    const best = feasible.filter((r) => same(r.total_cost, bestCost)).map((r) => r.candidate_id),
      unknown = results.filter((r) => r.status === "unknown").length,
      closed = !unknown && s.candidate_set_review === "confirmed";
    const expected = {
      schema_version: "inventory_analysis_v1",
      source_binding: binding,
      rule_id: s.rule_id,
      recipe_digest: fixed.recipe_digest,
      input_policy_digest: fixed.input_policy_digest,
      instructions_digest: a.instructions_digest,
      local_runtime: runtime,
      scope: "declared_finite_candidate_set",
      status: closed
        ? "complete_comparison"
        : s.candidate_set_review !== "confirmed"
          ? "candidate_set_unknown"
          : "input_unknown",
      candidate_results: results,
      best_known_feasible_candidate_ids: best,
      best_known_feasible_cost: bestCost,
      best_among_declared_candidates: !!(closed && best.length),
      all_declared_candidates_proven_infeasible: !!(closed && !best.length),
      candidate_count: results.length,
      known_feasible_count: feasible.length,
      known_infeasible_count: results.filter((r) => r.status === "infeasible").length,
      unknown_count: unknown,
      automatically_selected_candidate: null,
      projection_only: true,
      work_units: m.work,
    };
    return current() && same(expected, a);
  } catch {
    return false;
  }
}
async function hmacFactory(secret) {
  if (typeof secret !== "string" || !/^[a-f0-9]{64}$/.test(secret))
    throw new Error("场景密钥不完整");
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
const uuidFromHex = (h) =>
  `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
function numericOriginal(original) {
  const value = original.value;
  if (value === null) return { ...original };
  const [whole, tail = ""] = value.split(".");
  return {
    ...original,
    value: fraction(BigInt(whole + tail), BigInt("1" + "0".repeat(tail.length))),
  };
}
function physicalSignature(p) {
  return {
    total: numericOriginal(p.declared_total_quantity),
    lots: p.lots
      .map((r) => ({
        lot_id: r.lot_id,
        quantity: numericOriginal(r.quantity),
        frozen_quantity: numericOriginal(r.frozen_quantity),
        valid_through: r.valid_through,
        expiry_review: r.expiry_review,
        frozen_review: r.frozen_review,
      }))
      .sort(compareId),
  };
}
function privateAtoms(q) {
  if (typeof q.value !== "string" || !/^([0-9]+)(\.[0-9]{1,6})?$/.test(q.value))
    throw new Error("院内原量不完整");
  const [w, t = ""] = q.value.split(".");
  return BigInt(w) * SCALE + BigInt(t.padEnd(6, "0"));
}
function legacyFrozenConflict(selected) {
  const p = selected.payload,
    parent = selected.parent_binding,
    legacy = parent.legacy_snapshot,
    unit = parent.unit_definition;
  if (
    selected.item_kind !== "pharmaceutical" ||
    selected.professional_status !== "confirmed" ||
    p.method !== "independent_count" ||
    p.coverage !== "attested_complete" ||
    p.scope_review !== "confirmed" ||
    p.legacy_quantity_unit_review !== "confirmed" ||
    unit === null
  )
    return null;
  const original = unit.payload.original_unit_text,
    raw = legacy.sku.projection.unit;
  if (raw !== null && raw !== original) return null;
  let actual = 0n,
    claimed = 0n;
  const invalid = [];
  for (const row of legacy.batches) {
    const { stock, status } = row.projection;
    if (
      !Number.isSafeInteger(stock) ||
      stock < 0 ||
      !Number.isSafeInteger(status) ||
      ![0, 1].includes(status)
    )
      invalid.push({
        source_id: row.source_id,
        stock,
        stock_type: Number.isSafeInteger(stock)
          ? "integer"
          : stock === null
            ? "null"
            : "unsupported",
        status,
        reason:
          Number.isSafeInteger(stock) && stock < 0
            ? "negative_legacy_batch_stock"
            : "legacy_batch_frozen_state_unknown",
      });
    else if (status === 1) actual += BigInt(stock);
  }
  if (invalid.length)
    return { invalid_legacy_batches: invalid, legacy_collection_digest: legacy.collection_digest };
  for (const row of p.lots) {
    const q = row.frozen_quantity;
    if (
      q.value === null ||
      q.unit_review !== "confirmed" ||
      q.original_unit_text !== original ||
      row.frozen_review !== "confirmed"
    )
      return null;
    claimed += privateAtoms(q);
  }
  return claimed === actual * SCALE
    ? null
    : {
        legacy_frozen_quantity: fraction(actual),
        physical_frozen_quantity: fraction(claimed, SCALE),
        legacy_collection_digest: legacy.collection_digest,
      };
}
// This function only performs the unique mechanical private->public projection.
// The Scenario verifier owns the full private schema, source qualification,
// current/frozen governance and complete collection proof before using it.
export async function projectInventorySnapshot(snapshot, governanceHash) {
  try {
    const req = snapshot.request,
      collection = snapshot.collection,
      t = await hmacFactory(snapshot.identity_secret),
      opaque = async (ns, value) => uuidFromHex(await t(ns, value)),
      all = [...collection.unit_definitions, ...collection.source_records],
      find = (kind, id) =>
        all.find((r) => r.source.source_kind === kind && r.source.source_record_id === id)?.source,
      unit = find("unit_definition", req.unit_definition_id),
      observation = find("inventory_observation", req.observation.source_record_id),
      future = find("future_quantity_scenario", req.future_quantity_scenario.source_record_id),
      candidates = req.candidates.map((r) => find("purchase_candidate_plan", r.source_record_id));
    if (!unit || !observation || !future || candidates.some((r) => !r)) return null;
    const qToken = (unitId, text) =>
        t("quantity_unit", { unit_definition_id: unitId, original_unit_text: text }),
      quantity = async (raw, unitId) => ({
        value: raw.value,
        absent_reason: raw.absent_reason,
        unit_token:
          raw.original_unit_text === null ? null : await qToken(unitId, raw.original_unit_text),
        original_unit_hash: await t("original_quantity_unit", raw.original_unit_text),
        unit_review: raw.unit_review,
      }),
      costToken = (raw) =>
        t("cost_unit", {
          currency_text: raw.currency_text,
          original_cost_unit_text: raw.original_cost_unit_text,
        }),
      cost = async (raw) => ({
        value: raw.value,
        absent_reason: raw.absent_reason,
        unit_token:
          raw.currency_text === null || raw.original_cost_unit_text === null
            ? null
            : await costToken(raw),
        original_unit_hash: await t("original_cost_unit", {
          currency_text: raw.currency_text,
          original_cost_unit_text: raw.original_cost_unit_text,
        }),
        unit_review: raw.unit_review,
      }),
      ref = async (row) => {
        const id = await opaque("fact", row.source_record_id);
        return {
          source_record_id: id,
          source_id: `inventory_fact:${id}:${row.content_hash.slice(0, 12)}`,
          kind: row.source_kind,
          content_hash: row.content_hash,
          governance_hash: row.governance_hash,
          recorded_at: row.recorded_at,
          published_at: row.reviewed_at,
        };
      },
      lot = async (raw, unitId) => ({
        lot_id: await opaque("lot", raw.lot_id),
        quantity: await quantity(raw.quantity, unitId),
        frozen_quantity: await quantity(raw.frozen_quantity, unitId),
        valid_through: raw.valid_through,
        expiry_review: raw.expiry_review,
        frozen_review: raw.frozen_review,
      });
    const op = observation.payload,
      fp = future.payload,
      legacy = observation.parent_binding.legacy_snapshot,
      legacyUnit = legacy.sku.projection.unit,
      legacyReview = op.legacy_quantity_unit_review,
      unitProof = observation.parent_binding.unit_definition,
      mappedUnit =
        legacyReview === "confirmed" && unitProof !== null
          ? unitProof.payload.original_unit_text
          : null;
    const legacyAmount = async (value) => ({
      value: value === null ? null : String(value),
      absent_reason: value === null ? "unknown" : null,
      unit_token:
        legacyUnit === null && mappedUnit === null
          ? null
          : await qToken(
              observation.unit_definition_id,
              legacyUnit === null ? mappedUnit : legacyUnit
            ),
      original_unit_hash: await t("original_quantity_unit", legacyUnit),
      unit_review: legacyReview,
    });
    let batchSum = null;
    if (req.item_kind === "pharmaceutical") {
      batchSum = 0n;
      for (const row of legacy.batches) {
        if (!Number.isSafeInteger(row.projection.stock)) return null;
        batchSum += BigInt(row.projection.stock);
      }
    }
    const publicObservation = {
      ref: await ref(observation),
      observed_at: op.observed_at,
      method: op.method,
      professional_review: observation.professional_status,
      scope_review: op.scope_review,
      coverage: op.coverage,
      coverage_basis_hash: await t("observation_coverage_basis", op.coverage_basis_note),
      lots: await Promise.all(op.lots.map((r) => lot(r, observation.unit_definition_id))),
      declared_total_quantity: await quantity(
        op.declared_total_quantity,
        observation.unit_definition_id
      ),
      physical_reconciliation: op.physical_reconciliation,
      reconciliation_basis_hash: await t(
        "physical_reconciliation_basis",
        op.reconciliation_basis_note
      ),
      legacy_snapshot: {
        captured_at: legacy.captured_at,
        collection_digest: legacy.collection_digest,
        catalog_quantity: await legacyAmount(legacy.sku.projection.stock),
        batch_quantity_sum:
          req.item_kind === "pharmaceutical" ? await legacyAmount(batchSum) : null,
        batch_applicability: req.item_kind === "pharmaceutical" ? "applicable" : "not_applicable",
        reconciliation: op.legacy_reconciliation,
        basis_hash: await t("legacy_reconciliation_basis", {
          reconciliation_basis_note: op.legacy_reconciliation_basis_note,
          quantity_unit_review: op.legacy_quantity_unit_review,
          quantity_unit_basis_note: op.legacy_quantity_unit_basis_note,
        }),
      },
    };
    const selectedSignature = op.method === "independent_count" ? physicalSignature(op) : null,
      conflicts =
        selectedSignature === null
          ? []
          : collection.source_records
              .map((r) => r.source)
              .filter(
                (s) =>
                  s.source_record_id !== observation.source_record_id &&
                  s.source_kind === "inventory_observation" &&
                  s.status === "published" &&
                  s.unit_definition_id === observation.unit_definition_id &&
                  s.payload !== null &&
                  s.payload.method === "independent_count" &&
                  op.observed_at <= s.payload.observed_at &&
                  s.payload.observed_at <= req.as_of &&
                  !same(physicalSignature(s.payload), selectedSignature)
              )
              .map((s) => ({
                source_record_id: s.source_record_id,
                content_hash: s.content_hash,
                observed_at: s.payload.observed_at,
              }))
              .sort((a, b) =>
                a.source_record_id < b.source_record_id
                  ? -1
                  : a.source_record_id > b.source_record_id
                    ? 1
                    : 0
              ),
      dailyRules = new Map(req.daily_constraints.map((r) => [r.date, r])),
      days = [];
    for (const d of fp.days) {
      const rules = dailyRules.get(d.date);
      if (!rules) return null;
      const constraint = async (rule) => ({
        mode: rule.mode,
        amount: rule.amount === null ? null : await quantity(rule.amount, req.unit_definition_id),
      });
      days.push({
        date: d.date,
        required_quantity: await quantity(d.required_quantity, future.unit_definition_id),
        minimum_end_usable: await constraint(rules.minimum_end_usable),
        maximum_end_total: await constraint(rules.maximum_end_total),
      });
    }
    const frozenConflict = legacyFrozenConflict(observation),
      publicFuture = {
        ref: await ref(future),
        basis: fp.basis,
        quantity_definition: fp.quantity_definition,
        scope_review: fp.scope_review,
        coverage: fp.coverage,
        days,
        budget: {
          mode: req.shared_budget.mode,
          amount: req.shared_budget.amount === null ? null : await cost(req.shared_budget.amount),
        },
        policy: {
          event_order: "expire_then_receive_then_fefo_draw_then_check_v1",
          expiry_semantics: "valid_through_inclusive",
          allocation: "fefo_expiry_then_lot_id",
          stockout: "all_reviewed_daily_quantities_must_be_met",
          frozen_policy: "frozen_quantity_unavailable_until_expiry",
          policy_review: req.policy_review,
          basis_hash: await t("policy_basis", req.policy_basis_note),
        },
        assumptions: {
          opening_carry_forward: conflicts.length
            ? "unknown"
            : req.assumptions.opening_carry_forward,
          no_other_inventory_changes: req.assumptions.no_other_inventory_changes,
          frozen_quantities_unchanged:
            frozenConflict === null ? req.assumptions.frozen_quantities_unchanged : "unknown",
          basis_hash: await t("assumptions_basis", {
            basis_note: req.assumptions.basis_note,
            conflicting_counts: conflicts,
            legacy_frozen_conflict: frozenConflict,
          }),
        },
      };
    const publicCandidates = [];
    for (const original of candidates) {
      const p = original.payload,
        orders = [];
      for (const order of p.orders) {
        const lines = [];
        for (const line of order.lines)
          lines.push({
            ...(await lot(line, original.unit_definition_id)),
            arrival_date: line.arrival_date,
            unit_price: await cost(line.unit_price),
            price_basis_review: line.price_basis_review,
          });
        orders.push({
          order_id: await opaque("order", order.order_id),
          order_fixed_fee: await cost(order.order_fixed_fee),
          lines,
        });
      }
      publicCandidates.push({
        ref: await ref(original),
        candidate_id: await opaque("candidate", original.source_record_id),
        completeness: p.completeness,
        completeness_basis_hash: await t("candidate_completeness_basis", p.completeness_basis_note),
        plan_fixed_fee: await cost(p.plan_fixed_fee),
        orders,
      });
    }
    const reviews = new Map(
        req.member_reviews.map((r) => [r.source_kind + "\0" + r.source_record_id, r])
      ),
      allConfirmed = [unit, observation, future, ...candidates].every(
        (r) =>
          reviews.get(r.source_kind + "\0" + r.source_record_id)?.use === "confirmed" &&
          r.eligible &&
          r.professional_status === "confirmed"
      ),
      manifest = [publicObservation.ref, publicFuture.ref, ...publicCandidates.map((r) => r.ref)],
      content = await supportDigest(snapshot),
      profile = snapshot.profile;
    return {
      schema_version: "inventory_source_v1",
      scenario_id: snapshot.scenario_id,
      source_id: `inventory_scenario:${snapshot.scenario_id}:${content.slice(0, 12)}`,
      content_hash: content,
      governance_hash: governanceHash,
      profile_id: await opaque("profile", profile),
      profile_content_hash: await t("profile_content", profile),
      profile_governance_hash: governanceHash,
      rule_id: snapshot.recipe.rule_id,
      recipe_digest: snapshot.recipe_digest,
      input_policy_digest: snapshot.input_policy_digest,
      scope: "single_sku_single_physical_scope_single_quantity_and_cost_unit",
      item_kind: req.item_kind,
      item_token: await t("item", { item_kind: req.item_kind, item_id: req.item_id }),
      scope_token: await t("scope", req.scope),
      quantity_unit_token: await qToken(req.unit_definition_id, unit.payload.original_unit_text),
      cost_unit_token: await costToken(req.cost_unit),
      timezone: req.timezone,
      as_of: snapshot.as_of,
      captured_at: snapshot.captured_at,
      date_from: req.date_from,
      date_to: req.date_to,
      declared_candidate_ids: publicCandidates.map((r) => r.candidate_id),
      candidate_set_review:
        allConfirmed && req.cost_unit.review === "confirmed" ? req.candidate_set_review : "unknown",
      candidate_set_basis_hash: await t("candidate_set_basis", {
        basis_note: req.candidate_set_basis_note,
        member_reviews: req.member_reviews,
        cost_unit_review: req.cost_unit.review,
      }),
      member_manifest: manifest,
      member_manifest_hash: await supportDigest(manifest),
      observation: publicObservation,
      scenario: publicFuture,
      candidates: publicCandidates,
    };
  } catch {
    return null;
  }
}
const snapshotHmacCache = new WeakMap();
export async function inventoryOpaqueUuid(snapshot, namespace, value) {
  if (!object(snapshot) || typeof namespace !== "string" || !/^[a-z_]{1,64}$/.test(namespace))
    throw new Error("受控匿名标识命名空间无效");
  let entry = snapshotHmacCache.get(snapshot);
  if (!entry || entry.secret !== snapshot.identity_secret) {
    entry = { secret: snapshot.identity_secret, promise: hmacFactory(snapshot.identity_secret) };
    snapshotHmacCache.set(snapshot, entry);
  }
  return uuidFromHex(await (await entry.promise)(namespace, value));
}

// Reserved native markers are presence-based. A damaged original must still
// enter the strict native verifier instead of falling back to a legacy result.
export function inventoryRunHasNativeMarkers(value) {
  try {
    if (!object(value)) return false;
    const own = (v, k) => object(v) && Object.hasOwn(v, k),
      nativeModel = (v) => typeof v === "string" && v.startsWith("inventory:"),
      frozen = value.frozen_request,
      context = frozen?.payload?.context,
      domain = "declared_inventory_candidate_comparison";
    return (
      own(value, "inventory_findings") ||
      own(value.result, "inventory_analysis") ||
      ["inventory_binding", "inventory_source", "inventory_scenario"].some((k) =>
        own(context, k)
      ) ||
      own(frozen?.payload?.input, "inventory_scenario_id") ||
      nativeModel(frozen?.provider_snapshot?.model) ||
      nativeModel(value.context_metadata?.model_version) ||
      value.operational_findings?.source_domain === domain ||
      context?.source_domain === domain ||
      [
        value.selected_sources,
        value.operational_findings?.selected_sources,
        context?.selected_sources,
      ].some((v) => own(v, "inventory_scenario_id"))
    );
  } catch {
    return true;
  }
}
const positive = (v) => Number.isSafeInteger(v) && v > 0 && v <= 2147483647,
  pick = (v, n) => Object.fromEntries(n.map((k) => [k, v[k]]));
function expectedScope(binding, e = {}) {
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
    (e.scenarioId !== null && e.scenarioId !== undefined && !supportId(e.scenarioId))
  )
    return false;
  if (
    e.references !== null &&
    e.references !== undefined &&
    (!keys(e.references, ["inventory_scenario_id"]) ||
      e.references.inventory_scenario_id !== binding.scenario_id ||
      !supportId(e.references.inventory_scenario_id))
  )
    return false;
  return ["itemKind", "itemId", "scenarioId"].every(
    (k) =>
      e[k] === null ||
      e[k] === undefined ||
      e[k] === binding[{ itemKind: "item_kind", itemId: "item_id", scenarioId: "scenario_id" }[k]]
  );
}
export async function verifyInventoryContext(packet, expected = {}, options = {}) {
  try {
    const minimal = ["inventory_binding", "inventory_source", "inventory_scenario"],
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
      !inventorySchemaMatches("InventoryContextBinding", packet.inventory_binding) ||
      !expectedScope(packet.inventory_binding, expected) ||
      !(await verifyInventorySource(packet.inventory_source, {
        validateCurrentRecipe: options.auditOnly !== true,
      }))
    )
      return false;
    const b = packet.inventory_binding,
      s = packet.inventory_source,
      r = packet.inventory_scenario;
    const sourceKeys = [
      "scenario_id",
      "item_kind",
      "source_id",
      "content_hash",
      "profile_id",
      "profile_content_hash",
      "profile_governance_hash",
      "scope_token",
      "item_token",
      "quantity_unit_token",
      "cost_unit_token",
      "rule_id",
      "recipe_digest",
      "input_policy_digest",
      "member_manifest_hash",
    ];
    if (
      sourceKeys.some((k) => !same(s[k], b[k])) ||
      s.governance_hash !== b.scenario_governance_hash ||
      (await supportDigest(s)) !== b.projection_hash
    )
      return false;
    if (
      Object.hasOwn(packet, "scope") &&
      (packet.scope !== "hospital_inventory" ||
        packet.source_domain !== "declared_inventory_candidate_comparison" ||
        !same(packet.department_ids, []) ||
        !same(packet.selected_sources, { inventory_scenario_id: b.scenario_id }) ||
        packet.scope_note !== fixed.scope_note ||
        !same(packet.missing_data, fixed.missing_data) ||
        !same(packet.truncated_sources, []) ||
        !inventoryClock(packet.snapshot_time))
    )
      return false;
    const { verifyInventoryScenario } = await import("./inventoryScenarios");
    if (r.status !== "published" && options.auditOnly !== true) return false;
    if (
      !(await verifyInventoryScenario(r, {
        itemKind: b.item_kind,
        itemId: b.item_id,
        auditOnly: options.auditOnly === true,
      })) ||
      r.scenario_id !== b.scenario_id ||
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
    source_domain: "declared_inventory_candidate_comparison",
    department_ids: [],
    selected_sources: { inventory_scenario_id: binding.scenario_id },
    inventory_binding: binding,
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
function explanation(a) {
  const summary = a.best_among_declared_candidates
    ? `已完整比较${a.candidate_count}个声明方案，列出其中采购成本最低的可行方案及全部并列项。`
    : a.all_declared_candidates_proven_infeasible
      ? `已完整核对${a.candidate_count}个声明方案；该有限集合内没有满足全部声明约束的方案。`
      : `已核对${a.candidate_count}个声明方案；候选或范围存在未知项，不能证明整个声明集合的最优或不可行。`;
  return {
    summary,
    sections: [
      {
        title: "核对范围",
        source_ids: [a.source_binding.source_id],
        content: "单品种、单物理范围、明确单位与受审未来情景；逐个比较不可拆分的完整采购候选。",
      },
      {
        title: "库存与成本",
        source_ids: [],
        content:
          "按受审日事件顺序与FEFO逐日守恒，冻结量不可分配，过期移除仅为情景账；成本仅包含明确的采购单价及固定费。",
      },
    ],
    warnings: [
      "结果只适用于明确列出的候选集合，不证明所有可能采购组合的全局最优。",
      "未来数量是受审情景，不代表潜在需求；不执行采购、调拨、报损或库存写入，也未提供运营效果验证。",
    ],
    missing_data: a.candidate_results
      .filter((r) => r.status === "unknown")
      .map((r) => r.candidate_id + ":input_unknown")
      .concat(a.status === "candidate_set_unknown" ? ["declared_candidate_set_not_confirmed"] : []),
  };
}
export async function verifyInventoryRun(run, expected = {}, options = {}) {
  try {
    if (
      !object(run) ||
      !supportId(run.run_id) ||
      run.feature_key !== "inventory_optimization" ||
      !["queued", "running", "succeeded", "failed", "cancelled"].includes(run.status) ||
      run.patient_id !== null ||
      run.encounter_ref !== null ||
      !supportHash(run.context_digest) ||
      !object(run.result) ||
      Object.keys(run).some(
        (k) =>
          k.endsWith("_findings") &&
          !["inventory_findings", "tool_findings", "operational_findings"].includes(k) &&
          run[k] !== undefined &&
          run[k] !== null
      ) ||
      Object.keys(run.result).some((k) => k.endsWith("_analysis") && k !== "inventory_analysis")
    )
      return false;
    const packet = run.inventory_findings || run.frozen_request?.payload?.context;
    if (!(await verifyInventoryContext(packet, expected, options))) return false;
    const b = packet.inventory_binding,
      m = run.context_metadata;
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
        "instructions_digest",
        "model_version",
      ]) ||
      !supportHash(m.instructions_digest) ||
      typeof m.model_version !== "string" ||
      !/^inventory:[a-f0-9]{64}$/.test(m.model_version) ||
      !inventoryClock(m.snapshot_time) ||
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
          title: "受审库存实盘、未来数量情景与完整采购候选集合",
          content: supportCanonical({ inventory_binding: b }),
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
              ([k]) => !["inventory_source", "inventory_scenario"].includes(k)
            )
          ),
          short
        ) ||
        !keys(p.tools, []) ||
        !same(p.evidence, run.evidence) ||
        (run.snapshot_complete !== undefined && run.snapshot_complete !== true) ||
        !(await verifyInventoryContext(p.context, expected, options)) ||
        !same(p.context.inventory_binding, b) ||
        !object(p.input) ||
        Object.keys(p.input).some((k) => !["inventory_scenario_id", "question"].includes(k)) ||
        p.input.inventory_scenario_id !== b.scenario_id ||
        (Object.hasOwn(p.input, "question") &&
          (typeof p.input.question !== "string" || Array.from(p.input.question).length > 12000))
      )
        return false;
    }
    if (
      run.frozen_request &&
      (run.frozen_request.provider_snapshot?.model !== m.model_version ||
        typeof run.frozen_request.system_prompt !== "string" ||
        typeof run.frozen_request.task_prompt !== "string" ||
        (await rawDigest(
          run.frozen_request.system_prompt + "\n\n" + run.frozen_request.task_prompt
        )) !== m.instructions_digest)
    )
      return false;
    if (run.status !== "succeeded") return Object.keys(run.result).length === 0;
    const a = run.result.inventory_analysis;
    if (
      a?.instructions_digest !== m.instructions_digest ||
      a?.local_runtime?.model_version !== m.model_version
    )
      return false;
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
    if (!a || !(await verifyInventoryAnalysis(packet.inventory_source, a, options))) return false;
    return same(
      Object.fromEntries(Object.entries(run.result).filter(([k]) => k !== "inventory_analysis")),
      explanation(a)
    );
  } catch {
    return false;
  }
}
export function verifyInventoryReceipt(receipt, full) {
  try {
    if (
      !object(receipt) ||
      !object(full) ||
      receipt.run_id !== full.run_id ||
      !supportId(receipt.run_id) ||
      receipt.feature_key !== "inventory_optimization" ||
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
export async function resolveInventoryEvidence(evidence, packet, expected = {}, options = {}) {
  try {
    if (
      !(await verifyInventoryContext(packet, expected, options)) ||
      !same(evidence, {
        source_id: packet.inventory_binding.source_id,
        kind: "operational_record",
        title: "受审库存实盘、未来数量情景与完整采购候选集合",
        content: supportCanonical({ inventory_binding: packet.inventory_binding }),
      })
    )
      return null;
    return {
      ...evidence,
      content: JSON.stringify(
        {
          inventory_binding: packet.inventory_binding,
          inventory_scenario: packet.inventory_scenario,
        },
        null,
        2
      ),
    };
  } catch {
    return null;
  }
}
