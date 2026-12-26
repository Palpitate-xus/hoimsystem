// Each site exposes only these destinations after the role and policy filters run.
const sites = {
  outpatient: ["DoctorMedicalRecord", "QueueList", "DoctorPrescription", "LabOrder"],
  inpatient: ["Emr", "InpatientOrderPage", "Surgery", "PatientAllergy"],
  nursing: ["NursingStation", "Emar", "VitalSignPage", "ShiftHandover"],
  imaging: ["Imaging"],
  laboratory: ["LabResult", "LabQc", "LabPackage"],
  pharmacy: ["Dispense", "PrescriptionReview", "StockAlert"],
};

function siteUrl(id) {
  return Object.hasOwn(sites, id) ? `/apps/${id}/` : null;
}

module.exports = { sites, siteUrl };
