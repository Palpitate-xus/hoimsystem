// Navigation is a projection of the authorized route tree. Virtual groups are
// never registered with the router and cannot grant access to a page.
const groups = [
  [
    "patient-care",
    "就诊服务",
    "HoimGuide",
    "Triage Navigation Appointment Registration CheckInPage QueueProgress PatientCharge PatientCard",
  ],
  [
    "patient-records",
    "我的健康",
    "HoimHealth",
    "PatientPrescription PatientMedicalRecord HealthRecord Review FamilyMember Prepaid",
  ],
  [
    "clinic",
    "门诊诊疗",
    "HoimStethoscope",
    "DoctorMedicalRecord DoctorPrescription QueueList LabOrder Mdt Referral ReferralApproval FollowUpPage ClinicalPathway PrescriptionTemplate DiagnosisTemplate ExamManagement",
  ],
  [
    "reception",
    "门诊运行",
    "HoimReception",
    "WindowRegistration RegistrarService WindowAppointment PatientCard SlotPool CheckInPage TriageDesk QueueList Triage PatrolRecord DoctorSchedule ScheduleChange BreachRecord Attendance",
  ],
  [
    "emergency",
    "急诊",
    "HoimEmergency",
    "EmergencyTriage EmergencyGreenChannel EmergencyRescue EmergencyMedicalRecord EmergencyObservation",
  ],
  [
    "inpatient",
    "住院诊疗",
    "HoimHospital",
    "InpatientOrderPage Emr Surgery OpsExtension PatientAllergy",
  ],
  [
    "nursing",
    "护理病区",
    "HoimNursing",
    "NursingStation Emar VitalSignPage Infusion Injection SkinTest DispenseVerification ShiftHandover NursingAssessment NursingPlan CriticalCareRecord SurgeryNursingRecord WardManagement Admission DischargePage",
  ],
  ["diagnostics", "医技检查", "HoimLab", "LabResult Imaging LabQc LabPackage Blood"],
  [
    "pharmacy",
    "药事管理",
    "HoimPharmacy",
    "Dispense StockAlert Pharmaceutical Purchase StockCheck InventoryAdjustment DrugDamage SpecialDrug Antibiotic PrescriptionReview AdverseReaction RxReviewRule DispenseStats Consumable",
  ],
  [
    "finance",
    "收费财务",
    "HoimWallet",
    "ChargeList ChargeRecords InpatientChargePage Invoice DailySettlement Insurance InsuranceCatalog ChargeItem",
  ],
  [
    "records",
    "病案科研",
    "HoimRecords",
    "MedicalRecordHome MedicalRecordHomeQuality HomeIcdWorkbench MedicalRecordArchive Icd10 Research DigitalSignature",
  ],
  [
    "quality",
    "医疗质量",
    "HoimShield",
    "Infection MdroIsolation NotifiableDisease AdverseEvent QualityManagement",
  ],
  ["analytics", "运营分析", "HoimChart", "Reports OperationalAnalytics DepartmentPerformance"],
  [
    "resources",
    "基础资料",
    "HoimResources",
    "EquipmentIndex DoctorManagement PatientManagement DepartmentManagement CampusManagement NavigationManagement NoticeManagement DataImportExport",
  ],
  [
    "platform",
    "系统设置",
    "HoimSettings",
    "AIManagement Permission Monitor Logs Config Dict Scheduler IntegrationOutbox Backup",
  ],
].map(([id, title, icon, names]) => ({ id, title, icon, names: names.split(" ") }));

const roleOrder = [
  "super_admin",
  "admin",
  "director",
  "doctor",
  "nurse",
  "pharmacist",
  "lab_technician",
  "cashier",
  "registrar",
  "guide",
  "patient",
];
const workflows = {
  super_admin:
    "analytics reception finance clinic inpatient nursing emergency diagnostics pharmacy records quality resources MessageCenter platform",
  admin:
    "reception finance analytics clinic pharmacy inpatient nursing emergency diagnostics records quality resources MessageCenter platform",
  director:
    "clinic inpatient records analytics diagnostics pharmacy emergency nursing reception quality resources MessageCenter platform",
  doctor:
    "clinic inpatient emergency diagnostics nursing records reception quality analytics pharmacy resources MessageCenter platform",
  nurse: "nursing inpatient emergency diagnostics quality resources MessageCenter platform",
  pharmacist: "pharmacy resources MessageCenter platform",
  lab_technician: "diagnostics quality resources MessageCenter platform",
  cashier: "finance reception analytics resources MessageCenter platform",
  registrar: "reception resources MessageCenter platform",
  guide: "reception resources MessageCenter platform",
  patient: "patient-care patient-records MessageCenter",
};
const standalone = new Set(["Index", "MessageCenter"]);
const titles = {
  OpsExtension: "临床协同",
  DoctorMedicalRecord: "门诊病历",
  DoctorPrescription: "处方开立",
  Emr: "住院病历",
  PatientCharge: "就诊缴费",
  RegistrarService: "窗口挂号",
};
const external = (path) => /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(path || "");

export function primaryRole(roles = []) {
  return roleOrder.find((role) => roles.includes(role)) || "";
}

export function resolveNavigationPath(parent = "/", child = "") {
  if (external(child)) return child;
  if (external(parent)) {
    if (!child) return parent;
    try {
      return new URL(child, parent.endsWith("/") ? parent : `${parent}/`).href;
    } catch {
      return parent;
    }
  }
  const segments = (child.startsWith("/") ? child : `${parent}/${child}`).split("/");
  const result = [];
  for (const segment of segments) {
    if (segment === "..") result.pop();
    else if (segment && segment !== ".") result.push(segment);
  }
  return `/${result.join("/")}`;
}

export function buildNavigation(routes, roles = [], deniedNames = []) {
  const denied = new Set(deniedNames);
  const role = primaryRole(roles);
  const leaves = [];
  const collect = (nodes, parent = "/", ancestors = []) => {
    for (const node of nodes || []) {
      if (node.hidden || node.name === "AIWorkbench" || denied.has(node.name)) continue;
      if (node.meta?.permissions && !roles.some((value) => node.meta.permissions.includes(value)))
        continue;
      const path = resolveNavigationPath(parent, node.path);
      if (Array.isArray(node.children)) {
        collect(node.children, path, [...ancestors, node]);
      } else if (node.meta?.title && !node.redirect) {
        const originalTitle = node.meta.title;
        leaves.push({
          ...node,
          path,
          meta: {
            ...node.meta,
            title: Object.hasOwn(titles, node.name) ? titles[node.name] : originalTitle,
          },
          navigationOriginalTitle: originalTitle,
          navigationAncestors: ancestors,
        });
      }
    }
  };
  collect(routes);
  const byName = new Map(leaves.map((leaf) => [leaf.name || leaf.path, leaf]));
  const mergeDuplicate = (canonical, alias) => {
    const primary = byName.get(canonical);
    const backup = byName.get(alias);
    if (primary && backup) {
      primary.navigationAliases = [{ name: backup.name, path: backup.path }];
      byName.delete(alias);
    }
  };
  mergeDuplicate("WindowRegistration", "RegistrarService");
  if (role === "patient") mergeDuplicate("PatientCharge", "ChargeList");

  const assigned = new Set();
  const menu = new Map();
  const destinations = new Map();
  for (const group of groups) {
    for (const name of group.names) if (!destinations.has(name)) destinations.set(name, group.id);
  }
  for (const name of ["PatientCard", "CheckInPage"])
    destinations.set(name, role === "patient" ? "patient-care" : "reception");
  destinations.set(
    "QueueList",
    ["doctor", "director", "admin", "super_admin"].includes(role) ? "clinic" : "reception"
  );
  if (role === "guide") destinations.set("Triage", "reception");
  if (role === "patient") destinations.set("ChargeList", "patient-care");

  for (const name of standalone) {
    if (byName.has(name)) {
      menu.set(name, byName.get(name));
      assigned.add(name);
    }
  }
  for (const group of groups) {
    const names = [...group.names, ...(group.id === "patient-care" ? ["ChargeList"] : [])];
    if (role === "guide" && group.id === "reception")
      names.sort((a, b) => (a === "TriageDesk" ? -1 : b === "TriageDesk" ? 1 : 0));
    const children = names
      .filter(
        (name) => destinations.get(name) === group.id && byName.has(name) && !assigned.has(name)
      )
      .map((name) => {
        assigned.add(name);
        return byName.get(name);
      });
    if (!children.length) continue;
    const title =
      group.id === "reception"
        ? { guide: "导诊分诊", registrar: "挂号服务", doctor: "排班考勤", director: "排班考勤" }[
            role
          ] || group.title
        : group.title;
    menu.set(
      group.id,
      children.length === 1
        ? children[0]
        : {
            name: `Navigation_${group.id}`,
            path: `/__navigation__/${group.id}`,
            navigationGroup: group.id,
            alwaysShow: true,
            meta: { title, icon: group.icon },
            children,
          }
    );
  }
  // Server-defined routes which are not in the workflow map retain their source
  // grouping instead of silently disappearing from the navigation.
  for (const [key, leaf] of byName) {
    if (assigned.has(key)) continue;
    const source = leaf.navigationAncestors.find((ancestor) => ancestor.meta?.title);
    const groupKey = source ? `source:${source.name || source.path}` : `leaf:${key}`;
    if (!source) menu.set(groupKey, leaf);
    else {
      if (!menu.has(groupKey))
        menu.set(groupKey, {
          name: `Navigation_${groupKey}`,
          path: `/__navigation__/source-${menu.size}`,
          navigationGroup: groupKey,
          alwaysShow: true,
          meta: { ...source.meta },
          children: [],
        });
      menu.get(groupKey).children.push(leaf);
    }
  }
  const order = [
    "Index",
    ...(workflows[role] || "").split(" "),
    ...groups.map((group) => group.id),
    "MessageCenter",
    ...menu.keys(),
  ];
  return [...new Set(order)]
    .filter((key) => menu.has(key))
    .map((key) => {
      const node = menu.get(key);
      return node.children?.length === 1 ? node.children[0] : node;
    });
}

const searchTerms = new Map([
  ["LabOrder", "检查申请 检验申请 开检查 开化验"],
  ["PatientManagement", "患者管理 患者档案"],
  ["DoctorManagement", "医师管理"],
  ["EquipmentIndex", "设备台账 资产编号 维修记录 保养记录 耗材追溯"],
  ["QueueProgress", "排队叫号 候诊"],
  ["PatientCharge", "交费 待缴费用"],
  ["DoctorPrescription", "开处方 开药"],
  ["AIManagement", "模型配置 模型服务 提示词"],
]);

export function filterNavigation(navigation, query = "") {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return navigation;
  const matches = (node) =>
    [node.meta?.title, node.navigationOriginalTitle, searchTerms.get(node.name)].some((value) =>
      value?.toLocaleLowerCase().includes(needle)
    );
  const filter = (nodes) =>
    nodes.flatMap((node) => {
      if (matches(node)) return [node];
      if (!node.children) return [];
      const children = filter(node.children);
      return children.length ? [{ ...node, children }] : [];
    });
  return filter(navigation);
}

export function findNavigationTrail(navigation, route) {
  const find = (nodes, predicate, parents = []) => {
    for (const node of nodes) {
      if (!node.children && predicate(node)) return [...parents, node];
      if (node.children) {
        const result = find(node.children, predicate, [...parents, node]);
        if (result.length) return result;
      }
    }
    return [];
  };
  if (route.meta?.activeMenu) {
    const active = find(navigation, (node) => node.path === route.meta.activeMenu);
    if (active.length) return active;
  }
  return find(
    navigation,
    (node) =>
      node.path === route.path ||
      (route.name && node.name === route.name) ||
      node.navigationAliases?.some(
        (alias) => alias.path === route.path || (route.name && alias.name === route.name)
      )
  );
}

export function activeNavigationPath(navigation, route) {
  return findNavigationTrail(navigation, route).at(-1)?.path || "";
}
