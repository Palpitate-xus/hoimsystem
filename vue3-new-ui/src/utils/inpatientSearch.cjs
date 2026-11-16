const { matchesSearch } = require("./search.cjs");

function filterInpatients(inpatients, query) {
  return inpatients.filter((patient) =>
    matchesSearch(query, [
      patient.patient_name,
      patient.bed_no,
      patient.room_no,
      patient.admission_no,
      patient.admission_id,
      patient.admission_diagnosis,
      patient.department_name,
      patient.doctor_name,
    ])
  );
}

module.exports = { filterInpatients };
