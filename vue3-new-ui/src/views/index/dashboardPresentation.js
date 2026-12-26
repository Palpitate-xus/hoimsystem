export function money(value) {
  const match = String(value ?? "").match(/^(-?)(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) return "—";
  const whole = match[2].replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${match[1]}${whole}.${(match[3] || "").padEnd(2, "0").slice(0, 2)}`;
}

export function metricValue(metric, value = metric.value) {
  if (value === null || value === undefined || value === "") return "—";
  if (metric.unit === "元") return money(value) === "—" ? "—" : `¥${money(value)}`;
  const number = Number(value);
  return Number.isFinite(number)
    ? number.toLocaleString("zh-CN", { maximumFractionDigits: metric.unit === "%" ? 1 : 0 })
    : "—";
}

export function comparison(metric) {
  if (metric.value === null || metric.value === undefined || metric.value === "") return null;
  if (metric.previous === null || metric.previous === undefined) return null;
  const current = Number(metric.value),
    previous = Number(metric.previous);
  if (!Number.isFinite(current) || !Number.isFinite(previous)) return null;
  if (current === previous) return { direction: "flat", label: "与昨日持平" };
  if (previous === 0) return { direction: "flat", label: "昨日为 0" };
  const change = ((current - previous) / Math.abs(previous)) * 100;
  return {
    direction: change > 0 ? "up" : "down",
    label: `${change > 0 ? "+" : ""}${change.toLocaleString("zh-CN", { maximumFractionDigits: 1 })}%`,
  };
}

export function allowedDestinations(tree, roles, deniedNames = []) {
  const destinations = new Map(),
    denied = new Set(deniedNames);
  function visit(routes, parent = "") {
    for (const route of routes || []) {
      if (!route || denied.has(route.name) || route.hidden) continue;
      if (route.meta?.permissions && !route.meta.permissions.some((role) => roles.includes(role)))
        continue;
      const path = route.path?.startsWith("/")
        ? route.path
        : `${parent}/${route.path || ""}`.replace(/\/{2,}/g, "/");
      if (route.name && !route.children?.length && path.startsWith("/"))
        destinations.set(route.name, {
          name: route.name,
          path,
          title: route.meta?.title || route.name,
        });
      visit(route.children, path);
    }
  }
  visit(tree);
  return destinations;
}

export const metricRoutes = {
  registrations: ["WindowRegistration", "Registration", "DoctorMedicalRecord"],
  appointments: ["WindowAppointment", "Appointment", "DoctorSchedule"],
  net_receipts: ["ChargeList", "ChargeRecords", "PatientCharge"],
  inpatients: ["Admission"],
  bed_occupancy: ["WardManagement", "Admission"],
  pending_prescriptions: ["Dispense", "DoctorPrescription", "PatientPrescription"],
  pending_dispensing: ["Dispense"],
  critical_values: ["LabResult"],
  pending_laboratory: ["LabResult"],
  pending_triage: ["TriageDesk"],
  notices: ["NoticeManagement"],
};

export const todoRoutes = {
  prescription_review: ["Dispense", "DoctorPrescription"],
  dispensing: ["Dispense"],
  pending_payments: ["ChargeList", "PatientCharge", "ChargeRecords"],
  appointments: ["WindowAppointment", "Appointment"],
  critical_values: ["LabResult", "DoctorMedicalRecord"],
  laboratory: ["LabResult", "LabOrder"],
  triage: ["TriageDesk"],
  queue: ["QueueList", "QueueProgress"],
};

const clinical = [
  "DoctorMedicalRecord",
  "DoctorPrescription",
  "QueueList",
  "LabOrder",
  "InpatientOrderPage",
  "Emr",
];
const administration = [
  "WindowRegistration",
  "WindowAppointment",
  "DoctorMedicalRecord",
  "DoctorPrescription",
  "Admission",
  "Dispense",
  "ChargeList",
  "LabResult",
  "QueueList",
];

// The role determines priority only. The visible navigation and allowed
// destinations still decide which actions can be displayed and opened.
export const shortcutsByRole = {
  super_admin: ["Reports", "OperationalAnalytics", ...administration],
  admin: [...administration, "Reports"],
  doctor: clinical,
  director: clinical,
  pharmacist: [
    "Dispense",
    "StockAlert",
    "Pharmaceutical",
    "Purchase",
    "StockCheck",
    "PrescriptionReview",
  ],
  lab_technician: ["LabResult", "Imaging", "LabQc", "Blood"],
  cashier: [
    "ChargeList",
    "WindowRegistration",
    "WindowAppointment",
    "Invoice",
    "DailySettlement",
    "Insurance",
  ],
  registrar: ["WindowRegistration", "RegistrarService", "WindowAppointment", "PatientCard"],
  guide: ["TriageDesk", "QueueList", "PatrolRecord", "Triage"],
  nurse: ["NursingStation", "Emar", "VitalSignPage", "Infusion", "ShiftHandover", "WardManagement"],
  patient: [
    "Appointment",
    "Registration",
    "PatientCharge",
    "PatientPrescription",
    "HealthRecord",
    "QueueProgress",
  ],
};
