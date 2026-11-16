const test = require("node:test");
const assert = require("node:assert/strict");
const {
  featureLabel,
  featureSearchFields,
  groupFeaturesForSearch,
} = require("../src/utils/aiFeatureSearch.cjs");

const features = [
  {
    number: 1,
    key: "patient_summary",
    name: "患者全景摘要",
    category: "cdss",
    enabled: true,
    inputs: ["本次就诊", "在用药"],
    deliverables: ["待办清单"],
  },
  {
    number: 42,
    key: "sepsis_risk",
    name: "脓毒症风险提示",
    category: "inpatient",
    enabled: false,
    inputs: ["原住院器官支持记录"],
    deliverables: ["六轴评分"],
  },
  {
    number: 43,
    key: "aki_risk",
    name: "急性肾损伤风险提示",
    category: "inpatient",
    enabled: true,
  },
  {
    number: 68,
    key: "drg_evidence_review",
    name: "DRG和DIP编码证据核对",
    category: "operations",
  },
].map(Object.freeze);
Object.freeze(features);

const keys = (query, source = features) =>
  groupFeaturesForSearch(source, query).flatMap((group) => group.items.map((item) => item.key));

test("Chinese names, numbers, padded numbers and literal English keys find existing features", () => {
  assert.deepEqual(keys("脓毒症"), ["sepsis_risk"]);
  assert.deepEqual(keys("42"), ["sepsis_risk"]);
  assert.deepEqual(keys("０１"), ["patient_summary"]);
  assert.deepEqual(keys("#43"), ["aki_risk"]);
  assert.deepEqual(keys("SEPSIS_RISK"), ["sepsis_risk"]);
  assert.deepEqual(keys("sepsis risk"), ["sepsis_risk"]);
});

test("common abbreviations and business synonyms cover tasks whose names omit them", () => {
  assert.deepEqual(keys("SOFA"), ["sepsis_risk"]);
  assert.deepEqual(keys("ｋｄｉｇｏ"), ["aki_risk"]);
  assert.deepEqual(keys("病情概览"), ["patient_summary"]);
  assert.deepEqual(keys("DIP"), ["drg_evidence_review"]);
});

test("input, deliverable and category terms support AND tokens across fields", () => {
  assert.deepEqual(keys("住院 六轴"), ["sepsis_risk"]);
  assert.deepEqual(keys("临床 待办"), ["patient_summary"]);
  assert.deepEqual(keys("SOFA 肾损伤"), []);
});

test("search keeps category and item order and removes empty groups", () => {
  const groups = groupFeaturesForSearch(features, "风险");
  assert.deepEqual(
    groups.map((group) => group.label),
    ["住院与护理"]
  );
  assert.deepEqual(groups[0].items, [features[1], features[2]]);
});

test("only supplied authorized business-entry features can be returned", () => {
  const allowed = [features[0]];
  assert.deepEqual(keys("SOFA", allowed), []);
  assert.deepEqual(keys("68", allowed), []);
  assert.deepEqual(keys("RCA", allowed), []);
  assert.deepEqual(keys("", allowed), ["patient_summary"]);
});

test("search never mutates source options or changes disabled-feature state", () => {
  const before = JSON.stringify(features);
  const match = groupFeaturesForSearch(features, "SOFA")[0].items[0];
  assert.equal(match, features[1]);
  assert.equal(match.enabled, false);
  assert.equal(JSON.stringify(features), before);
});

test("empty and cleared searches restore every group while unmatched literal text returns none", () => {
  assert.deepEqual(
    keys("   "),
    features.map((item) => item.key)
  );
  assert.deepEqual(keys("不存在的辅助功能"), []);
  assert.deepEqual(keys(".*"), []);
  assert.deepEqual(
    keys(""),
    features.map((item) => item.key)
  );
});

test("optional metadata and future categories keep searchable labels without invented values", () => {
  const feature = { key: "future_task", name: "新任务", category: "future" };
  assert.equal(featureLabel(feature), "新任务");
  assert.equal(featureLabel(features[0]), "1 · 患者全景摘要");
  assert.equal(groupFeaturesForSearch([feature], "future task")[0].label, "其他任务");
  assert.ok(featureSearchFields(feature).every((field) => typeof field === "string"));
});
