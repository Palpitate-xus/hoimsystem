// Exact checks of the fixed, public physical-bed model. Array indices and date
// milliseconds are bounded integers; quantities, fractions and microseconds use
// BigInt throughout. This verifier never substitutes missing original values.
const abs = (v) => (v < 0n ? -v : v),
  gcd = (a, b) => {
    a = abs(a);
    while (b) {
      const c = a % b;
      a = b;
      b = c;
    }
    return a;
  };
const f = (n, d = 1n) => {
    n = BigInt(n);
    d = BigInt(d);
    if (d === 0n) throw new Error("Zero denominator");
    if (d < 0n) {
      n = -n;
      d = -d;
    }
    const g = gcd(n, d);
    return { n: n / g, d: d / g };
  },
  add = (a, b) => f(a.n * b.d + b.n * a.d, a.d * b.d),
  sub = (a, b) => f(a.n * b.d - b.n * a.d, a.d * b.d),
  mul = (a, b) => f(a.n * b.n, a.d * b.d),
  div = (a, b) => f(a.n * b.d, a.d * b.n),
  cmp = (a, b) => (a.n * b.d < b.n * a.d ? -1 : a.n * b.d > b.n * a.d ? 1 : 0),
  absolute = (a) => f(abs(a.n), a.d),
  sum = (list) => list.reduce(add, f(0n)),
  out = (a) => ({ numerator: String(a.n), denominator: String(a.d) }),
  input = (v) => f(v.numerator, v.denominator);
const unsigned = /^(0|[1-9][0-9]{0,1023})$/,
  signed = /^(0|-?[1-9][0-9]{0,1023})$/,
  positive = /^[1-9][0-9]{0,1023}$/;
// Backtest actuals retain the original bounded JSON Count type. BigUInt and
// rational values never take this path or pass through Number.
const originalCount = (value) => {
  if (value < 0n || value > 2147483647n)
    throw new Error("Original count exceeds exact JSON Count bounds");
  return Number(value);
};
export function bedFractionValid(v) {
  try {
    return (
      v !== null &&
      typeof v === "object" &&
      !Array.isArray(v) &&
      Object.keys(v).sort().join(",") === "denominator,numerator" &&
      typeof v.numerator === "string" &&
      signed.test(v.numerator) &&
      typeof v.denominator === "string" &&
      positive.test(v.denominator) &&
      gcd(BigInt(v.numerator), BigInt(v.denominator)) === 1n
    );
  } catch {
    return false;
  }
}
export const bedBigUIntValid = (v) => typeof v === "string" && unsigned.test(v);
export const bedExactText = (v) =>
  v === null || v === undefined
    ? "未定义（null）"
    : bedFractionValid(v)
      ? v.denominator === "1"
        ? v.numerator
        : `${v.numerator} / ${v.denominator}`
      : "无效精确分数";
const addDate = (d, n) =>
    new Date(Date.parse(`${d}T00:00:00.000Z`) + n * 86400000).toISOString().slice(0, 10),
  micros = (t) => BigInt(Date.parse(t.slice(0, 19) + "Z")) * 1000n + BigInt(t.slice(20, 26));
const recipes = ["weekday_mean_4w", "seasonal_naive_7d", "rolling_mean_7d", "rolling_mean_28d"];
const targets = [
    "occupied_physical_bed_census",
    "physical_admission_events",
    "physical_discharge_events",
    "physical_transfer_in_events",
    "physical_transfer_out_events",
  ],
  flows = ["admission_events", "discharge_events", "transfer_in_events", "transfer_out_events"];
function calendar(source) {
  const formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: source.timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }),
    known = new Map();
  for (const day of source.days) {
    known.set(day.date, day.day_start_at);
    known.set(addDate(day.date, 1), day.day_end_at);
  }
  const parts = (ms) =>
    Object.fromEntries(
      formatter
        .formatToParts(new Date(ms))
        .filter((p) => p.type !== "literal")
        .map((p) => [p.type, p.value])
    );
  return (date) => {
    if (known.has(date)) return known.get(date);
    const center = Date.parse(`${date}T00:00:00.000Z`),
      offsets = new Set(),
      matches = new Set();
    for (let hours = -48; hours <= 48; hours++) {
      const clock = center + hours * 3600000,
        p = parts(clock),
        local = Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}.000Z`);
      offsets.add(local - clock);
    }
    for (const offset of offsets) {
      const candidate = center - offset,
        p = parts(candidate);
      if (
        `${p.year}-${p.month}-${p.day}` === date &&
        p.hour === "00" &&
        p.minute === "00" &&
        p.second === "00"
      )
        matches.add(new Date(candidate).toISOString().replace(".000Z", ".000000Z"));
    }
    if (matches.size !== 1) throw new Error("Business midnight is ambiguous or nonexistent");
    const value = [...matches][0];
    known.set(date, value);
    return value;
  };
}
function metric(pairs) {
  const errors = pairs.map((r) => absolute(sub(f(r.actual), r.point))),
    absoluteSum = sum(errors),
    squared = sum(errors.map((e) => mul(e, e))),
    actual = pairs.reduce((v, r) => v + r.actual, 0n),
    zero = pairs.filter((r) => r.scale.n === 0n).length;
  return {
    pair_count: pairs.length,
    unique_target_dates: new Set(pairs.map((r) => r.target_date)).size,
    absolute_error_sum: out(absoluteSum),
    squared_error_sum: out(squared),
    actual_sum: String(actual),
    mae: out(div(absoluteSum, f(pairs.length))),
    mse: out(div(squared, f(pairs.length))),
    wape: actual === 0n ? null : out(div(absoluteSum, f(actual))),
    wape_undefined_reason: actual === 0n ? "zero_actual_sum" : null,
    mase: zero
      ? null
      : out(div(sum(errors.map((e, i) => div(e, pairs[i].scale))), f(pairs.length))),
    mase_undefined_reason: zero ? "zero_origin_scale" : null,
    nonzero_scale_pairs: pairs.length - zero,
    zero_scale_pairs: zero,
  };
}
function intervalMetric(rows) {
  const covered = rows.filter(
    (r) => cmp(r.lower, f(r.actual)) <= 0 && cmp(f(r.actual), r.upper) <= 0
  ).length;
  return {
    covered_count: covered,
    evaluated_count: rows.length,
    empirical_coverage: out(f(covered, rows.length)),
    unique_target_dates: new Set(rows.map((r) => r.target_date)).size,
    mean_width: out(div(sum(rows.map((r) => sub(r.upper, r.lower))), f(rows.length))),
    nominal_coverage: out(f(9n, 10n)),
    coverage_guarantee: "not_provided",
  };
}
function forecast(values, dates, horizon, midnight) {
  const n = values.length,
    cache = new Map(),
    point = (recipe, t, h) => {
      const key = recipe + ":" + t + ":" + h;
      if (cache.has(key)) return cache.get(key);
      let value;
      if (recipe === "weekday_mean_4w") {
        let total = 0n;
        for (let i = t - 28; i < t; i++) if (i % 7 === (t + h - 1) % 7) total += values[i];
        value = f(total, 4n);
      } else if (recipe === "seasonal_naive_7d") value = f(values[t - 7 + ((h - 1) % 7)]);
      else {
        const window = recipe === "rolling_mean_7d" ? 7 : 28;
        value = f(
          values.slice(t - window, t).reduce((a, b) => a + b, 0n),
          window
        );
      }
      cache.set(key, value);
      return value;
    };
  function interval(t, h) {
    const origins = [];
    for (let r = Math.max(28, t - h - 27); r <= t - h; r++) origins.push(r);
    const errors = origins
        .map((r) => absolute(sub(f(values[r + h - 1]), point(recipes[0], r, h))))
        .sort(cmp),
      order = Math.floor((9 * (errors.length + 1) + 9) / 10);
    if (errors.length < 20 || order > errors.length)
      throw new Error("Insufficient prior calibration");
    const p = point(recipes[0], t, h),
      radius = errors[order - 1],
      lower = sub(p, radius);
    return {
      lower: cmp(lower, f(0n)) < 0 ? f(0n) : lower,
      upper: add(p, radius),
      calibration_n: errors.length,
      calibration_order: order,
      calibration_radius: radius,
      calibration_last_target_date: dates[origins.at(-1) + h - 1],
      calibration_first_origin_date: dates[origins[0] - 1],
    };
  }
  const origins = [],
    scales = new Map(),
    scaleRows = [];
  for (let t = n - horizon - 27; t <= n - horizon; t++) {
    origins.push(t);
    let total = 0n;
    for (let i = 7; i < t; i++) total += abs(values[i] - values[i - 7]);
    const scale = f(total, t - 7);
    scales.set(t, scale);
    scaleRows.push({
      origin_date: dates[t - 1],
      training_days: t,
      lag_pair_count: t - 7,
      absolute_difference_sum: String(total),
      scale: out(scale),
    });
  }
  const comparisons = [],
    allPrimary = [];
  for (const recipe of recipes) {
    const pairs = [],
      external = [];
    for (const t of origins)
      for (let h = 1; h <= horizon; h++) {
        const row = {
            origin_date: dates[t - 1],
            training_days: t,
            lead_days: h,
            target_date: dates[t + h - 1],
            actual: values[t + h - 1],
            point: point(recipe, t, h),
            scale: scales.get(t),
          },
          calibrated = recipe === recipes[0] ? interval(t, h) : null;
        if (calibrated) Object.assign(row, calibrated);
        pairs.push(row);
        const e = {
          origin_date: row.origin_date,
          training_days: t,
          lead_days: h,
          target_date: row.target_date,
          actual: originalCount(row.actual),
          point: out(row.point),
          origin_scale: out(row.scale),
        };
        for (const key of [
          "lower",
          "upper",
          "calibration_n",
          "calibration_order",
          "calibration_radius",
          "calibration_last_target_date",
        ])
          e[key] = calibrated
            ? ["lower", "upper", "calibration_radius"].includes(key)
              ? out(calibrated[key])
              : calibrated[key]
            : null;
        external.push(e);
      }
    comparisons.push({
      recipe,
      metrics: metric(pairs),
      by_lead: Array.from({ length: horizon }, (_, i) => ({
        lead_days: i + 1,
        metrics: metric(pairs.filter((r) => r.lead_days === i + 1)),
      })),
      pairs: external,
    });
    if (recipe === recipes[0]) allPrimary.push(...pairs);
  }
  const points = [];
  for (let h = 1; h <= horizon; h++) {
    const date = addDate(dates.at(-1), h),
      c = interval(n, h);
    points.push({
      date,
      lead_days: h,
      census_at_or_day_end_at: midnight(addDate(date, 1)),
      point: out(point(recipes[0], n, h)),
      ...Object.fromEntries(
        Object.entries(c).map(([k, v]) => [
          k,
          ["lower", "upper", "calibration_radius"].includes(k) ? out(v) : v,
        ])
      ),
    });
  }
  return {
    forecast: points,
    backtest: {
      data_basis: "current_snapshot_retrospective",
      historical_as_of_replay: false,
      origin_count: 28,
      horizon_days: horizon,
      forecast_pair_count: 28 * horizon,
      unique_target_dates: horizon + 27,
      overlapping_targets: true,
      origin_from: dates[origins[0] - 1],
      origin_to: dates[origins.at(-1) - 1],
      primary: comparisons[0],
      baselines: comparisons.slice(1),
      interval_metrics: {
        ...intervalMetric(allPrimary),
        by_lead: Array.from({ length: horizon }, (_, i) => ({
          lead_days: i + 1,
          ...intervalMetric(allPrimary.filter((r) => r.lead_days === i + 1)),
        })),
      },
      mase_scale: { lag_days: 7, method: "origin_prefix_mean_abs_lag7", origins: scaleRows },
    },
  };
}
function dayValues(source, index) {
  const originals = new Map(
      (index === 0 ? source.census_observations : source.flow_observations).map((o) => [
        o.ref.source_id,
        o,
      ])
    ),
    values = [],
    missing = [],
    methods = new Set();
  let latest = null;
  for (const day of source.days) {
    const id = day[index === 0 ? "census_source_id" : "flow_source_id"],
      selection = day[index === 0 ? "census_selection_reason" : "flow_selection_reason"],
      o = originals.get(id),
      reasons = [];
    let value = null;
    if (!o)
      reasons.push(
        selection === "unresolved_conflict" ? "unresolved_conflict" : "missing_selected_original"
      );
    else {
      const q = o[index === 0 ? "occupied_beds" : flows[index - 1]];
      if (q.value === null)
        reasons.push(
          q.absent_reason === "not_recorded" ? "not_recorded_quantity" : "unknown_quantity"
        );
      if (o.coverage !== "attested_complete")
        reasons.push(o.coverage === "unknown" ? "coverage_unknown" : "coverage_incomplete");
      if (index === 0 && o.boundary_state_confirmed !== "confirmed")
        reasons.push("boundary_not_confirmed");
      if (reasons.length === 0) {
        value = q.value;
        methods.add(o.method);
        latest = { date: day.date, value, source_id: id };
      }
    }
    values.push(value);
    if (reasons.length) missing.push({ date: day.date, source_id: id, reasons });
  }
  return { values, missing, latest, methods };
}
function target(source, index, horizon, midnight) {
  const { values, missing, latest, methods } = dayValues(source, index),
    review = source.target_coverage[index],
    gates = [];
  for (const [k, reason] of [
    ["same_scope_confirmed", "scope_not_confirmed"],
    ["same_definition_confirmed", "definition_not_confirmed"],
    ["same_method_confirmed", "method_not_confirmed"],
  ])
    if (review[k] !== "confirmed") gates.push(reason);
  if (methods.size > 1) gates.push("mixed_methods");
  const complete = missing.length === 0 && gates.length === 0;
  return {
    target: targets[index],
    status: complete ? "complete" : "input_unknown",
    history_days: values.length,
    eligible_day_count: values.filter((x) => x !== null).length,
    target_gate_reasons: gates,
    missing_days: missing,
    method: methods.size === 1 ? [...methods][0] : null,
    observed_sum: complete ? String(values.reduce((a, b) => a + BigInt(b), 0n)) : null,
    last_eligible_observation: latest,
    last_day_value: gates.length ? null : values.at(-1),
    forecast: null,
    backtest: null,
    ...(complete
      ? forecast(
          values.map(BigInt),
          source.days.map((d) => d.date),
          horizon,
          midnight
        )
      : {}),
  };
}
function capacityReasons(items) {
  if (items.length === 0) return ["missing_capacity_interval"];
  if (items.length > 1) return ["unresolved_capacity_overlap"];
  const o = items[0],
    reasons = [];
  if (o.operational_total_beds.value === null)
    reasons.push(
      o.operational_total_beds.absent_reason === "not_recorded"
        ? "not_recorded_quantity"
        : "unknown_quantity"
    );
  if (o.coverage !== "attested_complete")
    reasons.push(o.coverage === "unknown" ? "coverage_unknown" : "coverage_incomplete");
  for (const k of ["staff_readiness", "equipment_readiness", "isolation_applicability"])
    if (o[k] !== "confirmed") reasons.push(k + "_not_confirmed");
  return reasons;
}
function capacityDay(source, day, discharge) {
  const start = day.day_start_at,
    end = day.day_end_at,
    items = source.capacity_intervals.filter(
      (o) =>
        o.basis_kind === "observed_operational_capacity" && o.start_at < end && o.end_at > start
    ),
    starts = new Map(),
    ends = new Map(),
    originals = new Map(items.map((o) => [o.ref.source_id, o])),
    boundaries = new Set([start, end]);
  for (const o of items) {
    const left = start > o.start_at ? start : o.start_at,
      right = end < o.end_at ? end : o.end_at;
    boundaries.add(left);
    boundaries.add(right);
    if (!starts.has(left)) starts.set(left, []);
    starts.get(left).push(o.ref.source_id);
    if (!ends.has(right)) ends.set(right, []);
    ends.get(right).push(o.ref.source_id);
  }
  const clocks = [...boundaries].sort(),
    active = new Set(),
    segments = [];
  let known = 0n,
    unknown = 0n,
    conflict = 0n,
    integral = 0n,
    size = 0;
  for (let i = 0; i < clocks.length - 1; i++) {
    const left = clocks[i],
      right = clocks[i + 1];
    for (const id of ends.get(left) || []) active.delete(id);
    for (const id of starts.get(left) || []) active.add(id);
    const ids = [...active].sort(),
      reasons = capacityReasons(ids.map((id) => originals.get(id))),
      status = reasons.length === 0 ? "known" : ids.length > 1 ? "conflict" : "unknown",
      duration = micros(right) - micros(left),
      value = status === "known" ? originals.get(ids[0]).operational_total_beds.value : null;
    if (status === "known") {
      known += duration;
      integral += BigInt(value) * duration;
    } else if (status === "conflict") conflict += duration;
    else unknown += duration;
    const segment = {
      start_at: left,
      end_at: right,
      duration_us: String(duration),
      status,
      reasons,
      source_ids: ids,
      operational_total_beds: value,
      bed_microseconds: value === null ? null : String(BigInt(value) * duration),
    };
    size += new TextEncoder().encode(JSON.stringify(segment)).length + 1;
    if (size > 8388608) throw new Error("Capacity proof exceeds complete limit");
    segments.push(segment);
  }
  const duration = micros(end) - micros(start),
    complete = known === duration;
  return {
    date: day.date,
    day_start_at: start,
    day_end_at: end,
    day_duration_us: String(duration),
    basis_kind: "observed_operational_capacity",
    status: complete ? "complete" : known ? "partial" : "unknown",
    segments,
    known_duration_us: String(known),
    unknown_duration_us: String(unknown),
    conflict_duration_us: String(conflict),
    known_bed_microseconds: known ? String(integral) : null,
    total_bed_microseconds: complete ? String(integral) : null,
    mean_operational_beds: complete ? out(f(integral, duration)) : null,
    local_discharge_events_per_mean_operational_bed:
      complete && integral && discharge !== null
        ? out(f(BigInt(discharge) * duration, integral))
        : null,
    ratio_undefined_reason: !complete
      ? "capacity_unknown"
      : !integral
        ? "zero_capacity_integral"
        : discharge === null
          ? "discharge_unknown"
          : null,
  };
}
function boundaryPressure(source, point, date, clock) {
  const items = source.capacity_intervals
      .filter(
        (o) =>
          o.basis_kind === "reviewed_future_scenario" && o.start_at <= clock && clock < o.end_at
      )
      .sort((a, b) => (a.ref.source_id < b.ref.source_id ? -1 : 1)),
    reasons = capacityReasons(items),
    capacity = reasons.length === 0 ? items[0].operational_total_beds.value : null,
    status =
      point === null
        ? "forecast_unknown"
        : items.length > 1
          ? "capacity_conflict"
          : capacity === null
            ? "capacity_unknown"
            : "known",
    r = {
      date,
      census_at: clock,
      status,
      capacity_status: capacity !== null ? "known" : items.length > 1 ? "conflict" : "unknown",
      capacity_reasons: reasons,
      capacity_source_ids: items.map((o) => o.ref.source_id),
      operational_total_beds: capacity,
      point_minus_capacity: null,
      lower_minus_capacity: null,
      upper_minus_capacity: null,
      point_relation: null,
      interval_relation: null,
      point_to_capacity_ratio: null,
      ratio_undefined_reason: status !== "known" ? status : capacity === 0 ? "zero_capacity" : null,
    };
  if (status === "known") {
    const p = input(point.point),
      lower = input(point.lower),
      upper = input(point.upper),
      c = f(capacity);
    for (const [k, v] of [
      ["point", p],
      ["lower", lower],
      ["upper", upper],
    ])
      r[k + "_minus_capacity"] = out(sub(v, c));
    r.point_relation = cmp(p, c) < 0 ? "below" : cmp(p, c) > 0 ? "above" : "equal";
    r.interval_relation =
      cmp(upper, c) < 0
        ? "entirely_below"
        : cmp(lower, c) > 0
          ? "entirely_above"
          : cmp(lower, c) < 0 && cmp(c, upper) < 0
            ? "straddles"
            : "touches";
    r.point_to_capacity_ratio = capacity === 0 ? null : out(div(p, c));
  }
  return r;
}
export function computeBedEvidence(source, horizon) {
  if (![7, 14].includes(horizon) || !Number.isSafeInteger(horizon))
    throw new Error("Explicit fixed horizon required");
  const midnight = calendar(source),
    rows = targets.map((_, index) => target(source, index, horizon, midnight)),
    discharge = dayValues(source, 2).values,
    capacities = [],
    pressure = [];
  let size = 0;
  const append = (list, value) => {
    size += new TextEncoder().encode(JSON.stringify(value)).length + 1;
    if (size > 8388608) throw new Error("Complete native proof exceeds limit");
    list.push(value);
  };
  for (const row of rows) {
    size += new TextEncoder().encode(JSON.stringify(row)).length + 1;
    if (size > 8388608) throw new Error("Complete native proof exceeds limit");
  }
  for (const [i, day] of source.days.entries())
    append(
      capacities,
      capacityDay(source, day, rows[2].target_gate_reasons.length ? null : discharge[i])
    );
  for (let lead = 1; lead <= horizon; lead++) {
    const date = addDate(source.date_to, lead);
    append(
      pressure,
      boundaryPressure(
        source,
        rows[0].forecast?.[lead - 1] || null,
        date,
        midnight(addDate(date, 1))
      )
    );
  }
  const count = rows.filter((t) => t.status === "complete").length;
  return {
    history_days: source.days.length,
    primary_census_status: rows[0].status,
    targets: rows,
    capacity_days: capacities,
    future_pressure: pressure,
    summary_status:
      count === 5 ? "all_targets_complete" : count ? "partial_targets" : "no_complete_targets",
  };
}
