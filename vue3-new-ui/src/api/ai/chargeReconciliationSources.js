import request from "@/utils/request";
import {
  supportCanonical as canonical,
  supportDigest as digest,
  supportHash as sha,
  supportId as uuid,
} from "@/api/inpatientSupport";
import { decodeGeneratedSchemas, generatedSchemaMatches } from "@/api/sofaSchema";
import { supplySourceBasis } from "./supplySources";
import packed from "./chargeReconciliationSourceSchemas.json";
import fixedPolicy from "./chargeReconciliationFixedPolicy.json";

const schemas = decodeGeneratedSchemas(packed),
  encoder = new TextEncoder();
const object = (v) => v !== null && typeof v === "object" && !Array.isArray(v),
  same = (a, b) => canonical(a) === canonical(b),
  pick = (v, ks) => Object.fromEntries(ks.map((k) => [k, v[k]]));
const keys = (v, ks) => object(v) && same(Object.keys(v).sort(), [...ks].sort()),
  positive = (v) => Number.isSafeInteger(v) && v > 0 && v <= 2147483647;
const scalar = (v) =>
  typeof v === "string" &&
  !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(v);
function scalars(v) {
  return typeof v === "string"
    ? scalar(v)
    : Array.isArray(v)
      ? v.every(scalars)
      : object(v)
        ? Object.entries(v).every(([k, c]) => scalar(k) && scalars(c))
        : v === null || typeof v === "boolean" || Number.isSafeInteger(v);
}
const compareText = (a, b) => {
  const aa = Array.from(a),
    bb = Array.from(b);
  for (let i = 0; i < Math.min(aa.length, bb.length); i++) {
    const n = aa[i].codePointAt(0) - bb[i].codePointAt(0);
    if (n) return n;
  }
  return aa.length - bb.length;
};
const bytes = (v) => encoder.encode(typeof v === "string" ? v : canonical(v)).length;
function clock(v, utc = true) {
  try {
    return (
      typeof v === "string" &&
      new RegExp(
        "^\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d\\.\\d{6}" + (utc ? "Z" : "") + "$"
      ).test(v) &&
      !v.startsWith("0000-") &&
      new Date(v.slice(0, 23) + "Z").toISOString() === v.slice(0, 23) + "Z"
    );
  } catch {
    return false;
  }
}
function calendar(row) {
  return Object.entries(row).every(([k, v]) =>
    v === null || k === "charge_date"
      ? v === null ||
        (/^\d{4}-\d\d-\d\d$/.test(v) &&
          !v.startsWith("0000-") &&
          new Date(v + "T00:00:00.000Z").toISOString() === v + "T00:00:00.000Z")
      : ![
          "admission_time",
          "discharge_time",
          "start_time",
          "stop_time",
          "create_time",
          "audit_time",
          "planned_time",
          "execution_time",
          "verified_at",
          "administration_time",
          "settled_time",
          "refunded_time",
        ].includes(k) || clock(v, false)
  );
}
export const chargeSourceBasis = (v) => scalar(v) && supplySourceBasis(v);
export const chargeSourceRevokeBasis = (v) => scalar(v) && supplySourceBasis(v, 1000);
export const chargeCaseReferencesValid = (v) =>
  keys(v, ["charge_case_id"]) && uuid(v.charge_case_id);
export const chargeScopeValid = (v) =>
  keys(v, ["patient_id", "admission_id"]) && positive(v.patient_id) && uuid(v.admission_id);
export const chargeSourceSchema = (name) =>
  Object.hasOwn(schemas, name) ? structuredClone(schemas[name]) : null;
export function chargeSourceRequestValid(name, v) {
  try {
    if (!scalars(v) || !generatedSchemaMatches(schemas, name, v) || bytes(v) > 8388608)
      return false;
    if (name === "SourceReview") return chargeSourceBasis(v.basis_note);
    if (name === "SourceRevoke") return chargeSourceRevokeBasis(v.basis_note);
    if (name === "CaptureRequest") return chargeScopeValid(v);
    return (
      name === "CaseCreate" &&
      chargeScopeValid(v.request) &&
      scalar(v.note) &&
      bytes(v.note) <= 4000
    );
  } catch {
    return false;
  }
}
const read = (url, params = {}) => request({ url, method: "get", params, retry: 0 });
const id = (v) => {
  if (!uuid(v)) throw new Error("账目原件标识须为规范UUID");
  return v;
};
const write = (url, v, name) => {
  if (!chargeSourceRequestValid(name, v))
    throw new Error("须完整明确本次住院账目范围、CAS和本次治理依据");
  return request({
    url,
    method: "post",
    data: JSON.stringify(v),
    headers: { "Content-Type": "application/json" },
    retry: 0,
  });
};
function queryScope(q, listing = false) {
  if (
    !object(q) ||
    Object.keys(q).some(
      (k) =>
        ![
          "patient_id",
          "admission_id",
          ...(listing ? ["audit_only", "page", "page_size"] : []),
        ].includes(k)
    )
  )
    return false;
  const scoped = Object.hasOwn(q, "patient_id") || Object.hasOwn(q, "admission_id");
  return (
    (!scoped || chargeScopeValid(pick(q, ["patient_id", "admission_id"]))) &&
    (!listing ||
      ((!Object.hasOwn(q, "audit_only") || typeof q.audit_only === "boolean") &&
        (!Object.hasOwn(q, "page") || positive(q.page)) &&
        (!Object.hasOwn(q, "page_size") || (positive(q.page_size) && q.page_size <= 100)) &&
        (scoped || q.audit_only === true)))
  );
}
export const getChargeReconciliationOptions = (params = {}) => {
  if (!queryScope(params)) throw new Error("须明确完整实际患者与住院范围");
  return read("/ai/charge-reconciliation/options", params);
};
export const getChargeReconciliationCases = (params = {}) => {
  if (!queryScope(params, true)) throw new Error("账目目录须完整作用域或独立Super审计");
  return read("/ai/charge-reconciliation/cases", params);
};
export const getChargeReconciliationCase = (v, options = {}) => {
  if (
    !object(options) ||
    Object.keys(options).some((k) => k !== "auditOnly") ||
    (Object.hasOwn(options, "auditOnly") && typeof options.auditOnly !== "boolean")
  )
    throw new Error("原件读取模式须为明确布尔值");
  return read(`/ai/charge-reconciliation/cases/${id(v)}`, {
    audit_only: options.auditOnly ?? false,
  });
};
export const previewChargeReconciliationCase = (v) =>
  write("/ai/charge-reconciliation/cases/preview", v, "CaptureRequest");
export const createChargeReconciliationCase = (v) =>
  write("/ai/charge-reconciliation/cases", v, "CaseCreate");
export const reviewChargeReconciliationCase = (identifier, v) =>
  write(`/ai/charge-reconciliation/cases/${id(identifier)}/review`, v, "SourceReview");
export const revokeChargeReconciliationCase = (identifier, v) =>
  write(`/ai/charge-reconciliation/cases/${id(identifier)}/revoke`, v, "SourceRevoke");

const groups = [
  ["charges", "charge", "charge_id"],
  ["orders", "order", "order_id"],
  ["order_items", "order_item", "item_id"],
  ["executions", "execution", "execution_id"],
  ["administrations", "administration", "administration_id"],
];
const identity = [
  "case_snapshot_id",
  "patient_id",
  "admission_id",
  "schema_version",
  "created_at",
  "created_by",
  "collection_digest",
];
const governance = [
  "status",
  "revision",
  "reviewed_at",
  "reviewed_by",
  "review_basis_note",
  "revoked_at",
  "revoked_by",
  "revoke_reason",
];
const metadata = [...identity, ...governance, "content_hash", "source_id", "governance_hash"],
  proofKeys = [...metadata, "snapshot", "public_source", "projection_hash"];
const freezePolicy = (v) => {
  if (object(v)) {
    Object.values(v).forEach(freezePolicy);
    Object.freeze(v);
  }
  return v;
};
export const chargeProjectionPolicy = freezePolicy(fixedPolicy);
export function chargeRecordedStateLabel(group, field, value) {
  const entries = fixedPolicy.recorded_status_legends[group]?.[field];
  return Number.isSafeInteger(value) && object(entries) && Object.hasOwn(entries, String(value))
    ? entries[String(value)]
    : "unknown";
}

// No Number coercion: these are Python/driver representations, not original
// decimal entries. Browser checks strings, null/state, and complete SHA binding;
// it does not claim to reconstruct Python's shortest repr from binary_hex.
function floatStrings(q) {
  if (!generatedSchemaMatches(schemas, "StoredFloat", q)) return false;
  if (q.state === "null") return q.value_text === null && q.binary_hex === null;
  if (q.state !== "finite") {
    const expected = q.state === "nan" ? "nan" : q.state === "positive_infinity" ? "inf" : "-inf";
    return q.value_text === expected && q.binary_hex === expected;
  }
  const decimal = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:e[+-]?\d+)?$/;
  const hex = /^-?0x(?:0\.0|[01]\.[0-9a-f]{13})p[+-](?:0|[1-9]\d*)$/;
  if (
    !decimal.test(q.value_text) ||
    !hex.test(q.binary_hex) ||
    q.value_text.startsWith("-") !== q.binary_hex.startsWith("-")
  )
    return false;
  return (
    !["0.0", "-0.0"].includes(q.value_text) ||
    q.binary_hex === (q.value_text[0] === "-" ? "-" : "") + "0x0.0p+0"
  );
}
function witnessStrings(v) {
  if (v.value_text === null || v.binary_hex === null)
    return v.value_text === null && v.binary_hex === null;
  return floatStrings({
    state: "finite",
    value_text: v.value_text,
    binary_hex: v.binary_hex,
    precision_basis: "fetched_ORM_float_not_original_decimal_or_SQLite_MySQL_precision_equivalence",
    storage_witness: null,
  });
}
export async function verifyChargeReconciliationCapture(value, expected = null) {
  try {
    if (
      !scalars(value) ||
      !generatedSchemaMatches(schemas, "Collection", value) ||
      bytes(value) > 8388608 ||
      !chargeScopeValid(value.request) ||
      (expected !== null && !same(value.request, expected)) ||
      !clock(value.captured_at) ||
      value.patient_binding.patient_id !== value.request.patient_id ||
      value.admission.patient_id !== value.request.patient_id ||
      value.admission.admission_id !== value.request.admission_id ||
      !calendar(value.admission)
    )
      return false;
    const decimal = (v) =>
      v === null ||
      (typeof v === "string" &&
        /^-?(?:(?:0|[1-9]\d*)(?:\.\d+)?(?:E[+-](?:0|[1-9]\d*))?|s?NaN\d*|Infinity)$/.test(v));
    if (
      !decimal(value.admission.deposit_amount) ||
      value.charges.some((r) => !decimal(r.unit_price) || !decimal(r.total_amount)) ||
      value.order_items.some((r) => !decimal(r.unit_price) || !decimal(r.total_price))
    )
      return false;
    const manifest = [
      {
        kind: "patient_binding",
        record_id: String(value.request.patient_id),
        content_hash: await digest(value.patient_binding),
      },
      {
        kind: "admission",
        record_id: value.request.admission_id,
        content_hash: await digest(value.admission),
      },
    ];
    for (const [key, kind, primary] of groups) {
      const ids = value[key].map((row) => row[primary]);
      if (
        ids.some((v) => v === null) ||
        !same(
          ids,
          [...new Set(ids)].sort((a, b) =>
            typeof a === "number" && typeof b === "number" ? a - b : compareText(a, b)
          )
        ) ||
        !value[key].every(calendar)
      )
        return false;
      for (const row of value[key])
        manifest.push({ kind, record_id: String(row[primary]), content_hash: await digest(row) });
    }
    manifest.sort((a, b) =>
      a.kind === b.kind ? compareText(a.record_id, b.record_id) : a.kind < b.kind ? -1 : 1
    );
    if (
      manifest.length > 8192 ||
      !same(manifest, value.member_manifest) ||
      (await digest(manifest)) !== value.manifest_hash
    )
      return false;
    const { captured_at, collection_digest, ...content } = value;
    if ((await digest(content)) !== collection_digest) return false;
    const orders = new Map(value.orders.map((row) => [row.order_id, row])),
      executions = new Map(value.executions.map((row) => [row.execution_id, row]));
    if (
      [...value.orders, ...value.charges].some(
        (row) =>
          row.patient_id !== value.request.patient_id ||
          row.admission_id !== value.request.admission_id
      ) ||
      [...value.order_items, ...value.executions].some((row) => !orders.has(row.order_id)) ||
      value.administrations.some(
        (row) =>
          !orders.has(row.order_id) ||
          row.patient_id !== value.request.patient_id ||
          !executions.has(row.execution_id) ||
          executions.get(row.execution_id).order_id !== row.order_id
      )
    )
      return false;
    const witnessMethod =
      {
        mysql_same_statement_double_promotion: "mysql_CAST_AS_DOUBLE_in_same_current_statement",
        postgresql_same_statement_float8:
          "postgresql_CAST_AS_DOUBLE_PRECISION_in_same_current_statement",
      }[value.float_capture_basis] ?? null;
    return value.charges.every(
      (row) =>
        floatStrings(row.quantity) &&
        (row.quantity.storage_witness !== null) === (witnessMethod !== null) &&
        (row.quantity.storage_witness === null ||
          (row.quantity.storage_witness.method === witnessMethod &&
            witnessStrings(row.quantity.storage_witness) &&
            (row.quantity.state === "null") === (row.quantity.storage_witness.value_text === null)))
    );
  } catch {
    return false;
  }
}
function display(snapshot, value) {
  if (value === null) return null;
  let text = value;
  for (const key of ["name", "identity", "phone", "address"]) {
    const item = snapshot.collection.patient_binding[key];
    if (item && Array.from(item).length >= 2) text = text.split(item).join("[已隐藏直接标识]");
  }
  return text
    .replace(
      /(?<!\p{Decimal_Number})\p{Decimal_Number}{17}[\p{Decimal_Number}Xx](?!\p{Decimal_Number})/gu,
      "[证件号已隐藏]"
    )
    .replace(
      /(?<!\p{Decimal_Number})1[3-9]\p{Decimal_Number}{9}(?!\p{Decimal_Number})/gu,
      "[手机号已隐藏]"
    );
}
export async function projectChargeReconciliationSnapshot(snapshot, meta) {
  try {
    const c = snapshot.collection,
      key = await crypto.subtle.importKey(
        "raw",
        Uint8Array.from(snapshot.identity_secret.match(/../g), (v) => parseInt(v, 16)),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"]
      );
    const token = async (kind, v) =>
      "charge_" +
      kind +
      ":" +
      Array.from(
        new Uint8Array(
          await crypto.subtle.sign("HMAC", key, encoder.encode(kind + ":" + String(v)))
        ),
        (v) => v.toString(16).padStart(2, "0")
      ).join("");
    const specs = [
      [
        "charges",
        "charge",
        "charge_id",
        [
          "item_name",
          "item_type",
          "quantity",
          "unit_price",
          "total_amount",
          "charge_date",
          "status",
          "create_time",
          "settled_time",
          "refunded_time",
        ],
      ],
      [
        "orders",
        "order",
        "order_id",
        ["order_type", "category", "status", "priority", "start_time", "stop_time", "create_time"],
      ],
      [
        "order_items",
        "order_item",
        "item_id",
        ["item_name", "item_type", "quantity", "unit", "days", "unit_price", "total_price"],
      ],
      ["executions", "execution", "execution_id", ["planned_time", "execution_time", "status"]],
      [
        "administrations",
        "administration",
        "administration_id",
        ["status", "verified_at", "administration_time"],
      ],
    ];
    const result = {
        schema_version: "charge_ledger_source_v1",
        source_id: meta.source_id,
        content_hash: meta.content_hash,
        governance_hash: meta.governance_hash,
        collection_digest: c.collection_digest,
        policy: structuredClone(chargeProjectionPolicy),
      },
      orders = new Set(c.orders.map((r) => r.order_id));
    for (const [name, kind, primary, fields] of specs) {
      result[name] = await Promise.all(
        c[name].map(async (original) => {
          const row = {
            source_id: await token(kind, original[primary]),
            ...Object.fromEntries(
              fields.map((field) => [
                field,
                ["item_name", "unit"].includes(field)
                  ? display(snapshot, original[field])
                  : original[field],
              ])
            ),
          };
          for (const [field, allowed] of [
            [
              "item_type",
              ["drug", "consumable", "bed", "service", "exam", "surgery", "anesthesia"],
            ],
            ["category", ["drug", "treatment", "exam", "diet", "nursing", "other"]],
          ])
            if (Object.hasOwn(row, field)) {
              row[field] = allowed.includes(original[field]) ? original[field] : "unknown";
              row["original_" + field + "_hash"] = await digest(original[field]);
            }
          for (const field of ["unit_price", "total_amount", "total_price"])
            if (Object.hasOwn(row, field))
              row[field + "_state"] =
                original[field] === null
                  ? "null"
                  : /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(original[field])
                    ? "finite"
                    : "nonfinite";
          if (Object.hasOwn(original, "order_id"))
            row.order_source_id = await token("order", original.order_id);
          if (kind === "administration")
            row.execution_source_id = await token("execution", original.execution_id);
          if (kind === "charge") {
            const linked = original.related_order_id;
            row.order_association =
              linked === null
                ? "not_recorded"
                : orders.has(linked)
                  ? "recorded_same_admission"
                  : "unresolved_or_out_of_scope";
            row.order_source_id = orders.has(linked) ? await token("order", linked) : null;
          }
          return row;
        })
      );
    }
    result.admission = pick(c.admission, [
      "status",
      "deposit_amount",
      "admission_time",
      "discharge_time",
    ]);
    const deposit = c.admission.deposit_amount;
    result.admission.deposit_amount_state =
      deposit === null
        ? "null"
        : /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(deposit)
          ? "finite"
          : "nonfinite";
    return result;
  } catch {
    return null;
  }
}
function metadataState(v) {
  const reviewed = v.reviewed_at !== null,
    revoked = v.revoked_at !== null;
  if (
    !clock(v.created_at) ||
    (reviewed &&
      (!positive(v.reviewed_by) || !clock(v.reviewed_at) || v.reviewed_at < v.created_at)) ||
    (!reviewed && v.reviewed_by !== null) ||
    (revoked &&
      (!positive(v.revoked_by) ||
        !clock(v.revoked_at) ||
        v.revoked_at < (v.reviewed_at || v.created_at))) ||
    (!revoked && v.revoked_by !== null)
  )
    return false;
  return v.status === "draft"
    ? v.revision === 1 && !reviewed && !revoked
    : ["published", "rejected"].includes(v.status)
      ? v.revision === 2 && reviewed && !revoked
      : v.status === "revoked" && revoked && v.revision === (reviewed ? 3 : 2);
}
function governanceValid(v) {
  if (!clock(v.created_at)) return false;
  const reviewed = v.reviewed_at !== null,
    revoked = v.revoked_at !== null;
  if (reviewed) {
    if (
      !positive(v.reviewed_by) ||
      !clock(v.reviewed_at) ||
      v.reviewed_at < v.created_at ||
      !chargeSourceBasis(v.review_basis_note)
    )
      return false;
  } else if (v.reviewed_by !== null || v.review_basis_note !== "") return false;
  if (revoked) {
    if (
      !positive(v.revoked_by) ||
      !clock(v.revoked_at) ||
      v.revoked_at < (v.reviewed_at || v.created_at) ||
      !chargeSourceRevokeBasis(v.revoke_reason)
    )
      return false;
  } else if (v.revoked_by !== null || v.revoke_reason !== "") return false;
  return v.status === "draft"
    ? v.revision === 1 && !reviewed && !revoked
    : ["published", "rejected"].includes(v.status)
      ? v.revision === 2 && reviewed && !revoked
      : v.status === "revoked" && revoked && v.revision === (reviewed ? 3 : 2);
}
export async function chargePublishedMetadata(value) {
  const result = {
    ...pick(value, metadata),
    status: "published",
    revision: 2,
    revoked_at: null,
    revoked_by: null,
    revoke_reason: "",
  };
  result.governance_hash = await digest(pick(result, governance));
  return result;
}
export async function verifyChargeReconciliationOriginal(value) {
  try {
    if (
      !scalars(value) ||
      !generatedSchemaMatches(schemas, "CaseOriginalProof", value) ||
      bytes(value) > 8388608 ||
      !governanceValid(value) ||
      (await digest(pick(value, governance))) !== value.governance_hash ||
      value.source_id !== `charge_case:${value.case_snapshot_id}:${value.content_hash.slice(0, 12)}`
    )
      return false;
    const s = value.snapshot;
    if (
      (await digest(s)) !== value.content_hash ||
      !same(
        pick(s, [
          "case_snapshot_id",
          "patient_id",
          "admission_id",
          "schema_version",
          "created_by",
          "created_at",
        ]),
        pick(value, [
          "case_snapshot_id",
          "patient_id",
          "admission_id",
          "schema_version",
          "created_by",
          "created_at",
        ])
      ) ||
      s.collection.captured_at > value.created_at ||
      s.collection.collection_digest !== value.collection_digest ||
      !(await verifyChargeReconciliationCapture(
        s.collection,
        pick(value, ["patient_id", "admission_id"])
      ))
    )
      return false;
    const published =
      value.status === "published" || (value.status === "revoked" && value.reviewed_at !== null);
    if (
      (value.public_source !== null) !== published ||
      (value.projection_hash !== null) !== published
    )
      return false;
    if (!published) return true;
    const projected = await projectChargeReconciliationSnapshot(
      s,
      await chargePublishedMetadata(value)
    );
    return (
      projected !== null &&
      same(projected, value.public_source) &&
      (await digest(projected)) === value.projection_hash
    );
  } catch {
    return false;
  }
}
const scopeMatches = (row, { patientId = null, admissionId = null } = {}) =>
  (patientId === null || row.patient_id === patientId) &&
  (admissionId === null || row.admission_id === admissionId);
export async function verifyChargeReconciliationCase(
  row,
  { patientId = null, admissionId = null, auditOnly = false } = {}
) {
  try {
    const flags = [
      "scope_current",
      "eligible",
      "audit_only",
      "ineligibility_reasons",
      "can_record",
      "can_review",
      "can_revoke",
    ];
    if (
      !keys(row, [...proofKeys, ...flags]) ||
      !metadataState(row) ||
      !scopeMatches(row, { patientId, admissionId }) ||
      !flags
        .filter((k) => k !== "ineligibility_reasons")
        .every((k) => typeof row[k] === "boolean") ||
      row.audit_only !== auditOnly ||
      row.can_record !== true ||
      row.eligible !== (row.status === "published" && row.scope_current && !auditOnly) ||
      (row.can_review && !(row.status === "draft" && row.scope_current)) ||
      (row.can_revoke && !["draft", "published"].includes(row.status))
    )
      return false;
    const reasons = [
      ...(!row.scope_current ? ["recorded_collection_changed_or_unavailable"] : []),
      ...(row.status !== "published" ? ["case_not_published"] : []),
      ...(auditOnly ? ["frozen_audit_not_new_execution"] : []),
    ];
    if (!same(reasons, row.ineligibility_reasons)) return false;
    const full = auditOnly || (row.scope_current && ["draft", "published"].includes(row.status));
    if (row.snapshot === null)
      return (
        !full &&
        row.public_source === null &&
        row.review_basis_note === null &&
        row.revoke_reason === null &&
        sha(row.content_hash) &&
        sha(row.governance_hash) &&
        sha(row.collection_digest) &&
        row.source_id === `charge_case:${row.case_snapshot_id}:${row.content_hash.slice(0, 12)}` &&
        generatedSchemaMatches(schemas, "CaseMetadata", {
          ...pick(row, metadata),
          review_basis_note: "",
          revoke_reason: "",
        }) &&
        clock(row.created_at) &&
        [row.reviewed_at, row.revoked_at].every((v) => v === null || clock(v))
      );
    return full && (await verifyChargeReconciliationOriginal(pick(row, proofKeys)));
  } catch {
    return false;
  }
}
export async function verifyChargeReconciliationFrozenCase(row, expected = {}) {
  try {
    if (
      !object(row) ||
      row.frozen_task_view !== true ||
      row.can_record !== false ||
      row.can_review !== false ||
      row.can_revoke !== false ||
      !scopeMatches(row, expected)
    )
      return false;
    const full = pick(row, proofKeys);
    if (
      !(await verifyChargeReconciliationOriginal(full)) ||
      !["published", "revoked"].includes(row.status) ||
      row.reviewed_at === null
    )
      return false;
    const rest = { ...row };
    delete rest.frozen_task_view;
    if (Object.hasOwn(rest, "audit_only"))
      return verifyChargeReconciliationCase(
        { ...rest, can_record: true, can_review: false, can_revoke: false },
        { ...expected, auditOnly: rest.audit_only }
      );
    return keys(row, [...proofKeys, "frozen_task_view", "can_record", "can_review", "can_revoke"]);
  } catch {
    return false;
  }
}
export async function verifyChargeReconciliationTransition(after, before, action, body) {
  try {
    const revoke = action === "revoke";
    if (
      !["publish", "reject", "revoke"].includes(action) ||
      !chargeSourceRequestValid(revoke ? "SourceRevoke" : "SourceReview", body) ||
      !(await verifyChargeReconciliationCase(before, { auditOnly: before.audit_only })) ||
      before.snapshot === null ||
      !(await verifyChargeReconciliationCase(after, {
        auditOnly: after.audit_only,
        patientId: before.patient_id,
        admissionId: before.admission_id,
      })) ||
      !same(pick(after, identity), pick(before, identity)) ||
      after.content_hash !== before.content_hash ||
      body.expected_revision !== before.revision ||
      body.expected_content_hash !== before.content_hash ||
      body.expected_governance_hash !== before.governance_hash ||
      after.revision !== before.revision + 1
    )
      return false;
    if (!revoke)
      return (
        before.status === "draft" &&
        after.status === (action === "publish" ? "published" : "rejected") &&
        after.review_basis_note === body.basis_note &&
        body.decision === action
      );
    const expected = {
      ...pick(after, governance),
      review_basis_note: before.review_basis_note,
      revoke_reason: body.basis_note,
    };
    return (
      ["draft", "published"].includes(before.status) &&
      after.status === "revoked" &&
      same(
        pick(after, ["reviewed_at", "reviewed_by"]),
        pick(before, ["reviewed_at", "reviewed_by"])
      ) &&
      (await digest(expected)) === after.governance_hash
    );
  } catch {
    return false;
  }
}
// A redacted receipt discloses only metadata and opaque SHA anchors. Its hidden
// basis is never restored or presented as independently reconstructed content.
export async function verifyChargeReconciliationMetadataRevoke(after, before, body) {
  try {
    if (
      !chargeSourceRequestValid("SourceRevoke", body) ||
      before.snapshot !== null ||
      after.snapshot !== null ||
      before.audit_only !== false ||
      after.audit_only !== false ||
      !before.can_revoke ||
      !["draft", "published"].includes(before.status) ||
      !(await verifyChargeReconciliationCase(before)) ||
      !(await verifyChargeReconciliationCase(after)) ||
      !same(pick(before, identity), pick(after, identity)) ||
      before.content_hash !== after.content_hash ||
      body.expected_revision !== before.revision ||
      body.expected_content_hash !== before.content_hash ||
      body.expected_governance_hash !== before.governance_hash ||
      after.status !== "revoked" ||
      after.revision !== before.revision + 1 ||
      !same(
        pick(before, ["reviewed_at", "reviewed_by"]),
        pick(after, ["reviewed_at", "reviewed_by"])
      ) ||
      after.governance_hash === before.governance_hash
    )
      return false;
    return after.can_revoke === false && after.can_review === false && after.eligible === false;
  } catch {
    return false;
  }
}
export function chargeSourceOptionsValid(v, query = {}) {
  try {
    return (
      keys(v, [
        "scope",
        "patient_id",
        "admission_id",
        "can_record",
        "can_review",
        "requires_actual_scope",
        "max_rows",
        "max_bytes",
        "schema_version",
        "cash_receipt",
        "cash_refund",
        "request_schemas",
      ]) &&
      v.scope === "single_actual_inpatient_admission" &&
      v.patient_id === (query.patient_id ?? null) &&
      v.admission_id === (query.admission_id ?? null) &&
      v.can_record === (v.patient_id !== null) &&
      typeof v.can_review === "boolean" &&
      v.requires_actual_scope === true &&
      v.max_rows === 8192 &&
      v.max_bytes === 8388608 &&
      v.schema_version === "charge_case_snapshot_v1" &&
      v.cash_receipt === "not_provided" &&
      v.cash_refund === "not_provided" &&
      keys(v.request_schemas, ["CaptureRequest", "CaseCreate", "SourceReview", "SourceRevoke"]) &&
      (v.can_record ? chargeScopeValid(pick(v, ["patient_id", "admission_id"])) : true)
    );
  } catch {
    return false;
  }
}
export function chargeSourceDirectoryValid(v, query) {
  try {
    if (
      !queryScope(query, true) ||
      !keys(v, ["items", "total", "page", "page_size"]) ||
      !Array.isArray(v.items) ||
      !Number.isSafeInteger(v.total) ||
      v.total < 0 ||
      v.page !== (query.page || 1) ||
      v.page_size !== (query.page_size || 20) ||
      v.page_size < 1 ||
      v.page_size > 100 ||
      v.items.length !== Math.min(v.page_size, Math.max(0, v.total - (v.page - 1) * v.page_size)) ||
      new Set(v.items.map((r) => r.case_snapshot_id)).size !== v.items.length
    )
      return false;
    return v.items.every(
      (r) =>
        keys(r, [
          "case_snapshot_id",
          "patient_id",
          "admission_id",
          "schema_version",
          "created_at",
          "created_by",
          "collection_digest",
          "content_hash",
          "status",
          "revision",
          "reviewed_at",
          "revoked_at",
          "source_id",
          "detail_required",
        ]) &&
        uuid(r.case_snapshot_id) &&
        positive(r.patient_id) &&
        uuid(r.admission_id) &&
        positive(r.created_by) &&
        r.schema_version === "charge_case_snapshot_v1" &&
        sha(r.content_hash) &&
        sha(r.collection_digest) &&
        clock(r.created_at) &&
        [r.reviewed_at, r.revoked_at].every((t) => t === null || (clock(t) && t >= r.created_at)) &&
        r.detail_required === true &&
        r.source_id === `charge_case:${r.case_snapshot_id}:${r.content_hash.slice(0, 12)}` &&
        (!query.patient_id || r.patient_id === query.patient_id) &&
        (!query.admission_id || r.admission_id === query.admission_id) &&
        (r.status === "draft"
          ? r.revision === 1 && r.reviewed_at === null && r.revoked_at === null
          : ["published", "rejected"].includes(r.status)
            ? r.revision === 2 && r.reviewed_at !== null && r.revoked_at === null
            : r.status === "revoked" &&
              r.revoked_at !== null &&
              r.revision === (r.reviewed_at === null ? 2 : 3))
    );
  } catch {
    return false;
  }
}
