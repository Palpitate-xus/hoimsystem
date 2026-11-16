const test = require("node:test");
const assert = require("node:assert/strict");
const { filterInpatients } = require("../src/utils/inpatientSearch.cjs");

const patient = Object.freeze({
  patient_name: "张甲",
  bed_no: "B-06",
  room_no: "306",
  admission_no: "ZY20261116001",
  admission_id: "admission-a",
  admission_diagnosis: "肺炎",
  department_name: "呼吸科",
  doctor_name: "李医生",
  patient_id: 901,
  identity: "UNSEARCHABLE_PRIVATE_IDENTITY",
});
const other = Object.freeze({ patient_name: "王乙", bed_no: 0, patient_id: 902 });
const inpatients = Object.freeze([patient, other]);

test("ward search matches only explicit patient, bed, room, admission, diagnosis, department and doctor fields", () => {
  for (const query of [
    "张甲",
    "b-06",
    "306",
    "ZY20261116001",
    "admission-a",
    "肺炎",
    "呼吸科",
    "李医生",
  ])
    assert.deepEqual(filterInpatients(inpatients, query), [patient]);
  assert.deepEqual(filterInpatients(inpatients, "UNSEARCHABLE_PRIVATE_IDENTITY"), []);
  assert.deepEqual(filterInpatients(inpatients, "901"), []);
});

test("ward search normalizes full-width text and combines words across fields", () => {
  assert.deepEqual(filterInpatients(inpatients, " Ｂ-０６ 肺炎 李医生 "), [patient]);
  assert.deepEqual(filterInpatients(inpatients, "张甲 B-07"), []);
  assert.deepEqual(filterInpatients(inpatients, "王乙 0"), [other]);
});

test("cleared and unmatched searches keep original record references without selecting or changing patients", () => {
  const before = JSON.stringify(inpatients);
  assert.deepEqual(filterInpatients(inpatients, ""), inpatients);
  assert.deepEqual(filterInpatients(inpatients, "不存在"), []);
  assert.equal(filterInpatients(inpatients, "肺炎")[0], patient);
  assert.equal(JSON.stringify(inpatients), before);
});

test("optional or missing DTO values never crash or become invented search matches", () => {
  assert.deepEqual(filterInpatients([{}], ""), [{}]);
  assert.deepEqual(filterInpatients([{}], "undefined"), []);
  assert.deepEqual(filterInpatients([{ patient_name: null, admission_no: 123 }], "123"), [
    { patient_name: null, admission_no: 123 },
  ]);
  assert.deepEqual(filterInpatients(inpatients, ".*"), []);
});
