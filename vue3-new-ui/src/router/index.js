import { createRouter, createWebHashHistory } from "vue-router";
import Layout from "@/layouts/index.vue";
import EmptyLayout from "@/layouts/EmptyLayout.vue";
import { publicPath } from "@/config";

export const constantRoutes = [
  {
    path: "/login",
    component: () => import("@/views/login/index.vue"),
    hidden: true,
  },
  {
    path: "/register",
    component: () => import("@/views/register/index.vue"),
    hidden: true,
  },
  {
    path: "/401",
    name: "401",
    component: () => import("@/views/401.vue"),
    hidden: true,
  },
  {
    path: "/404",
    name: "404",
    component: () => import("@/views/404.vue"),
    hidden: true,
  },
];

export const asyncRoutes = [
  {
    path: "/ai",
    component: Layout,
    redirect: "/ai/workbench",
    name: "AIPlatform",
    alwaysShow: true,
    meta: {
      title: "AI 平台",
      icon: "HoimAssistant",
      permissions: [
        "super_admin",
        "admin",
        "doctor",
        "director",
        "nurse",
        "pharmacist",
        "patient",
        "guide",
        "lab_technician",
        "cashier",
      ],
    },
    children: [
      {
        path: "workbench",
        name: "AIWorkbench",
        hidden: true,
        component: () => import("@/views/ai/workbench.vue"),
        meta: {
          title: "AI 业务助手",
          icon: "HoimAssistant",
          permissions: [
            "super_admin",
            "admin",
            "doctor",
            "director",
            "nurse",
            "pharmacist",
            "patient",
            "guide",
            "lab_technician",
            "cashier",
          ],
        },
      },
      {
        path: "manage",
        name: "AIManagement",
        component: () => import("@/views/system/aiManagement.vue"),
        meta: { title: "AI 管理中心", icon: "HoimSettings", permissions: ["super_admin"] },
      },
    ],
  },
  {
    path: "/",
    component: Layout,
    redirect: "/index",
    children: [
      {
        path: "apps/outpatient",
        name: "OutpatientStation",
        hidden: true,
        component: () => import("@/apps/outpatient/index.js"),
        meta: {
          title: "门诊医师工作站",
          station: "outpatient",
          icon: "HoimStethoscope",
          permissions: ["doctor", "director"],
        },
      },
      {
        path: "apps/inpatient",
        name: "InpatientStation",
        hidden: true,
        component: () => import("@/apps/inpatient/index.js"),
        meta: {
          title: "住院医师工作站",
          station: "inpatient",
          icon: "HoimHospital",
          permissions: ["doctor", "director", "admin"],
        },
      },
      {
        path: "apps/nursing",
        name: "NursingStationApp",
        hidden: true,
        component: () => import("@/apps/nursing/index.js"),
        meta: {
          title: "病区护士工作站",
          station: "nursing",
          icon: "HoimNursing",
          permissions: ["nurse", "admin"],
        },
      },
      {
        path: "apps/imaging",
        name: "ImagingStation",
        hidden: true,
        component: () => import("@/apps/imaging/index.vue"),
        meta: {
          title: "影像工作站",
          station: "imaging",
          icon: "HoimImaging",
          permissions: ["admin", "doctor", "director", "lab_technician"],
        },
      },
      {
        path: "apps/laboratory",
        name: "LaboratoryStation",
        hidden: true,
        component: () => import("@/apps/laboratory/index.js"),
        meta: {
          title: "检验工作站",
          station: "laboratory",
          icon: "HoimLab",
          permissions: ["admin", "lab_technician"],
        },
      },
      {
        path: "apps/pharmacy",
        name: "PharmacyStation",
        hidden: true,
        component: () => import("@/apps/pharmacy/index.js"),
        meta: {
          title: "药师工作站",
          station: "pharmacy",
          icon: "HoimPharmacy",
          permissions: ["admin", "pharmacist"],
        },
      },
      {
        path: "account",
        alias: "/personalCenter/personalCenter",
        name: "Account",
        component: () => import("@/views/account/index.vue"),
        hidden: true,
        meta: { title: "个人中心", icon: "HoimUser" },
      },
      {
        path: "index",
        name: "Index",
        component: () => import("@/views/index/index.vue"),
        meta: {
          title: "首页",
          icon: "HoimHome",
          affix: true,
        },
      },
    ],
  },

  {
    path: "/admin",
    component: Layout,
    redirect: "noRedirect",
    name: "Admin",
    alwaysShow: true,
    meta: { title: "管理员模块", icon: "HoimResources", permissions: ["admin"] },
    children: [
      {
        path: "doctorManagement",
        name: "DoctorManagement",
        component: () => import("@/views/admin/doctorManagement.vue"),
        meta: { title: "医生管理", icon: "HoimStethoscope", permissions: ["admin"] },
      },
      {
        path: "patientManagement",
        name: "PatientManagement",
        component: () => import("@/views/admin/patientManagement.vue"),
        meta: { title: "病人管理", icon: "HoimUser", permissions: ["admin"] },
      },
      {
        path: "departmentManagement",
        name: "DepartmentManagement",
        component: () => import("@/views/admin/departmentManagement.vue"),
        meta: { title: "科室管理", icon: "HoimResources", permissions: ["admin"] },
      },
      {
        path: "campusManagement",
        name: "CampusManagement",
        component: () => import("@/views/admin/campusManagement.vue"),
        meta: { title: "院区管理", icon: "HoimResources", permissions: ["admin"] },
      },
      {
        path: "navigationManagement",
        name: "NavigationManagement",
        component: () => import("@/views/admin/navigationManagement.vue"),
        meta: { title: "院内路线管理", icon: "HoimGuide", permissions: ["admin"] },
      },
      {
        path: "noticeManagement",
        name: "NoticeManagement",
        component: () => import("@/views/admin/noticeManagement.vue"),
        meta: { title: "通知公告", icon: "HoimMessage", permissions: ["admin"] },
      },
      {
        path: "chargeRecords",
        name: "ChargeRecords",
        component: () => import("@/views/admin/chargeRecords.vue"),
        meta: { title: "收费记录查询", icon: "HoimInvoice", permissions: ["admin"] },
      },
      {
        path: "slotPool",
        name: "SlotPool",
        component: () => import("@/views/admin/slotPool.vue"),
        meta: { title: "号源池管理", icon: "HoimCalendar", permissions: ["admin"] },
      },
      {
        path: "dataImportExport",
        name: "DataImportExport",
        component: () => import("@/views/admin/dataImportExport.vue"),
        meta: { title: "数据导入导出", icon: "HoimTransfer", permissions: ["admin"] },
      },
    ],
  },

  {
    path: "/patient",
    component: Layout,
    redirect: "noRedirect",
    name: "Patient",
    alwaysShow: true,
    meta: {
      title: "患者服务",
      icon: "HoimGuide",
      permissions: ["patient", "guide", "doctor", "director"],
    },
    children: [
      {
        path: "triage",
        name: "Triage",
        component: () => import("@/views/patient/triage.vue"),
        meta: { title: "智能导诊", icon: "HoimGuide", permissions: ["patient", "guide"] },
      },
      {
        path: "navigation",
        name: "Navigation",
        component: () => import("@/views/patient/navigation.vue"),
        meta: { title: "就诊导航", icon: "HoimGuide", permissions: ["patient"] },
      },
      {
        path: "appointment",
        name: "Appointment",
        component: () => import("@/views/patient/appointment.vue"),
        meta: { title: "预约挂号", icon: "HoimCalendar", permissions: ["patient"] },
      },
      {
        path: "registration",
        name: "Registration",
        component: () => import("@/views/patient/registration.vue"),
        meta: { title: "现场挂号", icon: "HoimRegistration", permissions: ["patient"] },
      },
      {
        path: "familyMember",
        name: "FamilyMember",
        component: () => import("@/views/patient/familyMember.vue"),
        meta: { title: "家庭成员", icon: "HoimUsers", permissions: ["patient"] },
      },
      {
        path: "charge",
        name: "PatientCharge",
        component: () => import("@/views/patient/charge.vue"),
        meta: { title: "缴费管理", icon: "HoimWallet", permissions: ["patient"] },
      },
      {
        path: "medicalRecord",
        name: "PatientMedicalRecord",
        component: () => import("@/views/patient/medicalRecord.vue"),
        meta: { title: "病历查询", icon: "HoimRecords", permissions: ["patient"] },
      },
      {
        path: "prescription",
        name: "PatientPrescription",
        component: () => import("@/views/patient/prescription.vue"),
        meta: { title: "处方查询", icon: "HoimPrescription", permissions: ["patient"] },
      },
      {
        path: "healthRecord",
        name: "HealthRecord",
        component: () => import("@/views/patient/healthRecord.vue"),
        meta: { title: "健康档案", icon: "HoimHealth", permissions: ["patient"] },
      },
      {
        path: "queueProgress",
        name: "QueueProgress",
        component: () => import("@/views/patient/queueProgress.vue"),
        meta: { title: "排队进度", icon: "HoimQueue", permissions: ["patient"] },
      },
      {
        path: "review",
        name: "Review",
        component: () => import("@/views/patient/review.vue"),
        meta: { title: "就诊评价", icon: "HoimStar", permissions: ["patient"] },
      },
      {
        path: "prepaid",
        name: "Prepaid",
        component: () => import("@/views/patient/prepaid.vue"),
        meta: { title: "预交金管理", icon: "HoimWallet", permissions: ["patient"] },
      },
      {
        path: "referral",
        name: "Referral",
        component: () => import("@/views/patient/referral.vue"),
        meta: {
          title: "双向转诊",
          icon: "HoimTransfer",
          permissions: ["admin", "doctor", "director"],
        },
      },
    ],
  },

  {
    path: "/doctor",
    component: Layout,
    redirect: "noRedirect",
    name: "Doctor",
    alwaysShow: true,
    meta: {
      title: "医生工作站",
      icon: "HoimStethoscope",
      permissions: ["admin", "doctor", "director"],
    },
    children: [
      {
        path: "schedule",
        name: "DoctorSchedule",
        component: () => import("@/views/doctor/schedule.vue"),
        meta: {
          title: "医生排班",
          icon: "HoimCalendar",
          permissions: ["admin", "doctor", "director"],
        },
      },
      {
        path: "scheduleChange",
        name: "ScheduleChange",
        component: () => import("@/views/doctor/scheduleChange.vue"),
        meta: {
          title: "停诊/加号申请",
          icon: "HoimCalendar",
          permissions: ["admin", "doctor", "director"],
        },
      },
      {
        path: "medicalRecord",
        name: "DoctorMedicalRecord",
        component: () => import("@/views/doctor/medicalRecord.vue"),
        meta: {
          title: "病历管理",
          icon: "HoimDocument",
          permissions: ["admin", "doctor", "director"],
        },
      },
      {
        path: "prescription",
        name: "DoctorPrescription",
        component: () => import("@/views/doctor/prescription.vue"),
        meta: {
          title: "处方管理",
          icon: "HoimPrescription",
          permissions: ["admin", "doctor", "director"],
        },
      },
      {
        path: "prescriptionTemplate",
        name: "PrescriptionTemplate",
        component: () => import("@/views/doctor/prescriptionTemplate.vue"),
        meta: {
          title: "处方模板",
          icon: "HoimPrescription",
          permissions: ["admin", "doctor", "director"],
        },
      },
      {
        path: "diagnosisTemplate",
        name: "DiagnosisTemplate",
        component: () => import("@/views/doctor/diagnosisTemplate.vue"),
        meta: {
          title: "诊断模板",
          icon: "HoimDocument",
          permissions: ["admin", "doctor", "director"],
        },
      },
      {
        path: "labOrder",
        name: "LabOrder",
        component: () => import("@/views/doctor/labOrder.vue"),
        meta: {
          title: "检查检验申请",
          icon: "HoimLab",
          permissions: ["admin", "doctor", "director"],
        },
      },
      {
        path: "attendance",
        name: "Attendance",
        component: () => import("@/views/doctor/attendance.vue"),
        meta: {
          title: "考勤签到",
          icon: "HoimCheckIn",
          permissions: ["admin", "doctor", "director"],
        },
      },
      {
        path: "mdt",
        name: "Mdt",
        component: () => import("@/views/doctor/mdt.vue"),
        meta: {
          title: "多学科会诊",
          icon: "HoimStethoscope",
          permissions: ["admin", "doctor", "director"],
        },
      },
      {
        path: "referralApproval",
        name: "ReferralApproval",
        component: () => import("@/views/doctor/referralApproval.vue"),
        meta: { title: "转诊/会诊审批", icon: "HoimTransfer", permissions: ["admin", "director"] },
      },
      {
        path: "clinicalPathway",
        name: "ClinicalPathway",
        component: () => import("@/views/doctor/clinicalPathway.vue"),
        meta: {
          title: "临床路径",
          icon: "HoimGuide",
          permissions: ["admin", "doctor", "director"],
        },
      },
    ],
  },

  {
    path: "/pharmacy",
    component: Layout,
    redirect: "noRedirect",
    name: "Pharmacy",
    alwaysShow: true,
    meta: {
      title: "药房管理",
      icon: "HoimPharmacy",
      permissions: ["admin", "pharmacist", "director"],
    },
    children: [
      {
        path: "pharmaceutical",
        name: "Pharmaceutical",
        component: () => import("@/views/pharmacy/pharmaceutical.vue"),
        meta: {
          title: "药品管理",
          icon: "HoimDatabase",
          permissions: ["admin", "pharmacist", "director"],
        },
      },
      {
        path: "antibiotic",
        name: "Antibiotic",
        component: () => import("@/views/pharmacy/antibiotic.vue"),
        meta: {
          title: "抗菌药物管理",
          icon: "HoimPharmacy",
          permissions: ["admin", "pharmacist", "director"],
        },
      },
      {
        path: "rxReviewRule",
        name: "RxReviewRule",
        component: () => import("@/views/pharmacy/rxReviewRule.vue"),
        meta: {
          title: "审方规则引擎",
          icon: "HoimSettings",
          permissions: ["admin", "pharmacist", "director", "doctor"],
        },
      },
      {
        path: "dispense",
        name: "Dispense",
        component: () => import("@/views/pharmacy/dispense.vue"),
        meta: {
          title: "处方审核与发药",
          icon: "HoimPharmacy",
          permissions: ["admin", "pharmacist"],
        },
      },
      {
        path: "stockAlert",
        name: "StockAlert",
        component: () => import("@/views/pharmacy/stockAlert.vue"),
        meta: { title: "库存预警", icon: "HoimAlert", permissions: ["admin", "pharmacist"] },
      },
      {
        path: "stockCheck",
        name: "StockCheck",
        component: () => import("@/views/pharmacy/stockCheck.vue"),
        meta: { title: "库存盘点", icon: "HoimClipboard", permissions: ["admin", "pharmacist"] },
      },
      {
        path: "inventoryAdjustment",
        name: "InventoryAdjustment",
        component: () => import("@/views/pharmacy/inventoryAdjustment.vue"),
        meta: { title: "库存调整", icon: "HoimSettings", permissions: ["admin", "pharmacist"] },
      },
      {
        path: "drugDamage",
        name: "DrugDamage",
        component: () => import("@/views/pharmacy/drugDamage.vue"),
        meta: { title: "药品报损", icon: "HoimPackage", permissions: ["admin", "pharmacist"] },
      },
      {
        path: "dispenseStats",
        name: "DispenseStats",
        component: () => import("@/views/pharmacy/dispenseStats.vue"),
        meta: { title: "发药统计", icon: "HoimChart", permissions: ["admin", "pharmacist"] },
      },
      {
        path: "specialDrug",
        name: "SpecialDrug",
        component: () => import("@/views/pharmacy/specialDrug.vue"),
        meta: { title: "特殊药品", icon: "HoimKey", permissions: ["admin", "pharmacist"] },
      },
      {
        path: "prescriptionReview",
        name: "PrescriptionReview",
        component: () => import("@/views/pharmacy/prescriptionReview.vue"),
        meta: { title: "处方点评", icon: "HoimMessage", permissions: ["admin", "pharmacist"] },
      },
      {
        path: "consumable",
        name: "Consumable",
        component: () => import("@/views/pharmacy/consumable.vue"),
        meta: { title: "耗材管理", icon: "HoimPackage", permissions: ["admin", "pharmacist"] },
      },
      {
        path: "purchase",
        name: "Purchase",
        component: () => import("@/views/pharmacy/purchase.vue"),
        meta: { title: "药品采购", icon: "HoimPackage", permissions: ["admin", "pharmacist"] },
      },
      {
        path: "adverseReaction",
        name: "AdverseReaction",
        component: () => import("@/views/pharmacy/adverseReaction.vue"),
        meta: { title: "ADR监测", icon: "HoimAlert", permissions: ["admin", "pharmacist"] },
      },
    ],
  },

  {
    path: "/charge",
    component: Layout,
    redirect: "noRedirect",
    name: "Charge",
    alwaysShow: true,
    meta: {
      title: "收费管理",
      icon: "HoimWallet",
      permissions: ["admin", "cashier", "patient", "registrar"],
    },
    children: [
      {
        path: "chargeList",
        name: "ChargeList",
        component: () => import("@/views/charge/chargeList.vue"),
        meta: {
          title: "费用管理",
          icon: "HoimWallet",
          permissions: ["admin", "cashier", "patient"],
        },
      },
      {
        path: "chargeItem",
        name: "ChargeItem",
        component: () => import("@/views/charge/chargeItem.vue"),
        meta: { title: "收费项目", icon: "HoimInvoice", permissions: ["admin", "cashier"] },
      },
      {
        path: "insuranceCatalog",
        name: "InsuranceCatalog",
        component: () => import("@/views/charge/insuranceCatalog.vue"),
        meta: { title: "医保目录对照", icon: "HoimInvoice", permissions: ["admin", "cashier"] },
      },
      {
        path: "invoice",
        name: "Invoice",
        component: () => import("@/views/charge/invoice.vue"),
        meta: { title: "发票管理", icon: "HoimInvoice", permissions: ["admin", "cashier"] },
      },
      {
        path: "windowRegistration",
        name: "WindowRegistration",
        component: () => import("@/views/charge/windowRegistration.vue"),
        meta: {
          title: "窗口挂号",
          icon: "HoimRegistration",
          permissions: ["admin", "cashier", "registrar"],
        },
      },
      {
        path: "registrarService",
        name: "RegistrarService",
        component: () => import("@/views/charge/windowRegistration.vue"),
        meta: { title: "挂号员服务", icon: "HoimReception", permissions: ["admin", "registrar"] },
      },
      {
        path: "windowAppointment",
        name: "WindowAppointment",
        component: () => import("@/views/charge/windowAppointment.vue"),
        meta: {
          title: "窗口预约处理",
          icon: "HoimCalendar",
          permissions: ["admin", "cashier", "registrar"],
        },
      },
      {
        path: "patientCard",
        name: "PatientCard",
        component: () => import("@/views/charge/patientCard.vue"),
        meta: {
          title: "就诊卡办理",
          icon: "HoimCard",
          permissions: ["admin", "registrar", "patient"],
        },
      },
      {
        path: "insurance",
        name: "Insurance",
        component: () => import("@/views/charge/insurance.vue"),
        meta: {
          title: "医保与费用控制",
          icon: "HoimShield",
          permissions: ["admin", "cashier", "director"],
        },
      },
      {
        path: "dailySettlement",
        name: "DailySettlement",
        component: () => import("@/views/charge/dailySettlement.vue"),
        meta: { title: "日结对账", icon: "HoimCheckIn", permissions: ["admin", "cashier"] },
      },
    ],
  },

  {
    path: "/queue",
    component: Layout,
    redirect: "noRedirect",
    name: "Queue",
    alwaysShow: true,
    meta: {
      title: "排队叫号",
      icon: "HoimQueue",
      permissions: ["admin", "doctor", "director", "guide", "nurse"],
    },
    children: [
      {
        path: "triageDesk",
        name: "TriageDesk",
        component: () => import("@/views/queue/triageDesk.vue"),
        meta: {
          title: "分诊台管理",
          icon: "HoimReception",
          permissions: ["admin", "doctor", "director", "guide"],
        },
      },
      {
        path: "queueList",
        name: "QueueList",
        component: () => import("@/views/queue/queueList.vue"),
        meta: {
          title: "候诊队列",
          icon: "HoimQueue",
          permissions: ["admin", "doctor", "director", "guide"],
        },
      },
      {
        path: "patrolRecord",
        name: "PatrolRecord",
        component: () => import("@/views/queue/patrolRecord.vue"),
        meta: {
          title: "候诊巡视",
          icon: "HoimMonitor",
          permissions: ["admin", "doctor", "director", "guide"],
        },
      },
      {
        path: "emergencyTriage",
        name: "EmergencyTriage",
        component: () => import("@/views/queue/emergencyTriage.vue"),
        meta: {
          title: "急诊分诊",
          icon: "HoimEmergency",
          permissions: ["admin", "doctor", "director", "nurse"],
        },
      },
      {
        path: "emergencyRescue",
        name: "EmergencyRescue",
        component: () => import("@/views/queue/emergencyRescue.vue"),
        meta: {
          title: "抢救记录",
          icon: "HoimEmergency",
          permissions: ["admin", "doctor", "director", "nurse"],
        },
      },
      {
        path: "emergencyObservation",
        name: "EmergencyObservation",
        component: () => import("@/views/queue/emergencyObservation.vue"),
        meta: {
          title: "留观管理",
          icon: "HoimHospital",
          permissions: ["admin", "doctor", "director", "nurse"],
        },
      },
      {
        path: "emergencyGreenChannel",
        name: "EmergencyGreenChannel",
        component: () => import("@/views/queue/emergencyGreenChannel.vue"),
        meta: {
          title: "绿色通道",
          icon: "HoimGuide",
          permissions: ["admin", "doctor", "director", "nurse"],
        },
      },
      {
        path: "emergencyMedicalRecord",
        name: "EmergencyMedicalRecord",
        component: () => import("@/views/queue/emergencyMedicalRecord.vue"),
        meta: {
          title: "急诊病历",
          icon: "HoimDocument",
          permissions: ["admin", "doctor", "director"],
        },
      },
    ],
  },

  {
    path: "/checkin",
    component: Layout,
    redirect: "noRedirect",
    name: "CheckIn",
    alwaysShow: true,
    meta: { title: "报到签到", icon: "HoimCheckIn", permissions: ["admin", "patient"] },
    children: [
      {
        path: "checkIn",
        name: "CheckInPage",
        component: () => import("@/views/checkin/checkIn.vue"),
        meta: { title: "预约报到", icon: "HoimCheckIn", permissions: ["admin", "patient"] },
      },
      {
        path: "breachRecord",
        name: "BreachRecord",
        component: () => import("@/views/checkin/breachRecord.vue"),
        meta: { title: "违约记录", icon: "HoimAlert", permissions: ["admin"] },
      },
    ],
  },

  {
    path: "/vitalsign",
    component: Layout,
    redirect: "noRedirect",
    name: "VitalSign",
    alwaysShow: true,
    meta: { title: "护士预检", icon: "HoimThermometer", permissions: ["admin", "nurse"] },
    children: [
      {
        path: "vitalSign",
        name: "VitalSignPage",
        component: () => import("@/views/vitalsign/vitalSign.vue"),
        meta: { title: "生命体征录入", icon: "HoimThermometer", permissions: ["admin", "nurse"] },
      },
      {
        path: "nursingAssessment",
        name: "NursingAssessment",
        component: () => import("@/views/vitalsign/nursingAssessment.vue"),
        meta: { title: "入院护理评估", icon: "HoimClipboard", permissions: ["admin", "nurse"] },
      },
      {
        path: "nursingPlan",
        name: "NursingPlan",
        component: () => import("@/views/vitalsign/nursingPlan.vue"),
        meta: { title: "护理计划", icon: "HoimClipboard", permissions: ["admin", "nurse"] },
      },
      {
        path: "criticalCareRecord",
        name: "CriticalCareRecord",
        component: () => import("@/views/vitalsign/criticalCareRecord.vue"),
        meta: { title: "危重护理记录", icon: "HoimEmergency", permissions: ["admin", "nurse"] },
      },
      {
        path: "surgeryNursingRecord",
        name: "SurgeryNursingRecord",
        component: () => import("@/views/vitalsign/surgeryNursingRecord.vue"),
        meta: { title: "手术护理记录", icon: "HoimSurgery", permissions: ["admin", "nurse"] },
      },
      {
        path: "infection",
        name: "Infection",
        component: () => import("@/views/vitalsign/infection.vue"),
        meta: {
          title: "院感监测",
          icon: "HoimShield",
          permissions: ["admin", "nurse", "doctor", "director"],
        },
      },
      {
        path: "blood",
        name: "Blood",
        component: () => import("@/views/vitalsign/blood.vue"),
        meta: {
          title: "血库管理",
          icon: "HoimBlood",
          permissions: ["admin", "nurse", "doctor", "director"],
        },
      },
    ],
  },

  {
    path: "/equipment",
    component: Layout,
    redirect: "noRedirect",
    name: "Equipment",
    alwaysShow: true,
    meta: {
      title: "物资设备",
      icon: "HoimEquipment",
      permissions: ["admin", "director", "nurse", "pharmacist"],
    },
    children: [
      {
        path: "index",
        name: "EquipmentIndex",
        component: () => import("@/views/equipment/index.vue"),
        meta: {
          title: "设备与耗材",
          icon: "HoimEquipment",
          permissions: ["admin", "director", "nurse", "pharmacist"],
        },
      },
    ],
  },

  {
    path: "/lab",
    component: Layout,
    redirect: "noRedirect",
    name: "Lab",
    alwaysShow: true,
    meta: { title: "检验科", icon: "HoimLab", permissions: ["admin", "doctor", "lab_technician"] },
    children: [
      {
        path: "labResult",
        name: "LabResult",
        component: () => import("@/views/lab/labResult.vue"),
        meta: {
          title: "检查结果录入",
          icon: "HoimLab",
          permissions: ["admin", "doctor", "lab_technician"],
        },
      },
      {
        path: "labPackage",
        name: "LabPackage",
        component: () => import("@/views/lab/labPackage.vue"),
        meta: {
          title: "检验套餐维护",
          icon: "HoimLab",
          permissions: ["admin", "doctor", "lab_technician"],
        },
      },
      {
        path: "labQc",
        name: "LabQc",
        component: () => import("@/views/lab/labQc.vue"),
        meta: { title: "质控管理", icon: "HoimShield", permissions: ["admin", "lab_technician"] },
      },
      {
        path: "imaging",
        name: "Imaging",
        component: () => import("@/views/lab/imaging.vue"),
        meta: {
          title: "影像检查",
          icon: "HoimImaging",
          permissions: ["admin", "doctor", "director", "lab_technician"],
        },
      },
    ],
  },

  {
    path: "/followup",
    component: Layout,
    redirect: "noRedirect",
    name: "FollowUp",
    alwaysShow: true,
    meta: { title: "复诊随访", icon: "HoimPhone", permissions: ["admin", "doctor", "director"] },
    children: [
      {
        path: "followUp",
        name: "FollowUpPage",
        component: () => import("@/views/followup/followUp.vue"),
        meta: {
          title: "随访管理",
          icon: "HoimPhone",
          permissions: ["admin", "doctor", "director"],
        },
      },
    ],
  },

  {
    path: "/report",
    component: Layout,
    redirect: "noRedirect",
    name: "Report",
    alwaysShow: true,
    meta: { title: "报表统计", icon: "HoimChart", permissions: ["admin", "director", "cashier"] },
    children: [
      {
        path: "reports",
        name: "Reports",
        component: () => import("@/views/report/reports.vue"),
        meta: {
          title: "统计报表",
          icon: "HoimChart",
          permissions: ["admin", "director", "cashier"],
        },
      },
      {
        path: "departmentPerformance",
        name: "DepartmentPerformance",
        component: () => import("@/views/report/departmentPerformance.vue"),
        meta: { title: "科室绩效核算", icon: "HoimChart", permissions: ["admin", "super_admin"] },
      },
      {
        path: "operations",
        name: "OperationalAnalytics",
        component: () => import("@/views/report/operations.vue"),
        meta: { title: "运营趋势", icon: "HoimMonitor", permissions: ["admin", "director"] },
      },
    ],
  },

  {
    path: "/system",
    component: Layout,
    redirect: "noRedirect",
    name: "System",
    alwaysShow: true,
    meta: { title: "系统管理", icon: "HoimSettings", permissions: ["admin"] },
    children: [
      {
        path: "logs",
        name: "Logs",
        component: () => import("@/views/system/logs.vue"),
        meta: { title: "操作日志", icon: "HoimClipboard", permissions: ["admin"] },
      },
      {
        path: "monitor",
        name: "Monitor",
        component: () => import("@/views/system/monitor.vue"),
        meta: { title: "系统监控", icon: "HoimMonitor", permissions: ["admin"] },
      },
      {
        path: "scheduler",
        name: "Scheduler",
        component: () => import("@/views/system/scheduler.vue"),
        meta: { title: "定时任务", icon: "HoimCalendar", permissions: ["admin"] },
      },
      {
        path: "integrationOutbox",
        name: "IntegrationOutbox",
        component: () => import("@/views/system/integrationOutbox.vue"),
        meta: { title: "集成可靠性", icon: "HoimNetwork", permissions: ["admin"] },
      },
      {
        path: "dict",
        name: "Dict",
        component: () => import("@/views/system/dict.vue"),
        meta: { title: "数据字典", icon: "HoimClipboard", permissions: ["admin"] },
      },
      {
        path: "config",
        name: "Config",
        component: () => import("@/views/system/config.vue"),
        meta: { title: "系统参数", icon: "HoimSettings", permissions: ["admin"] },
      },
      {
        path: "messageCenter",
        name: "MessageCenter",
        component: () => import("@/views/system/messageCenter.vue"),
        meta: {
          title: "消息中心",
          icon: "HoimMessage",
          permissions: ["admin", "patient", "doctor", "director"],
        },
      },
      {
        path: "backup",
        name: "Backup",
        component: () => import("@/views/system/backup.vue"),
        meta: { title: "数据备份恢复", icon: "HoimDatabase", permissions: ["admin"] },
      },
      {
        path: "permission",
        name: "Permission",
        component: () => import("@/views/system/permission.vue"),
        meta: { title: "权限分配", icon: "HoimKey", permissions: ["admin"] },
      },
      {
        path: "adverseEvent",
        name: "AdverseEvent",
        component: () => import("@/views/system/adverseEvent.vue"),
        meta: { title: "不良事件上报", icon: "HoimAlert", permissions: ["admin"] },
      },
      {
        path: "mdroIsolation",
        name: "MdroIsolation",
        component: () => import("@/views/system/mdroIsolation.vue"),
        meta: {
          title: "MDRO隔离管理",
          icon: "HoimShield",
          permissions: ["admin", "doctor", "director", "nurse"],
        },
      },
      {
        path: "notifiableDisease",
        name: "NotifiableDisease",
        component: () => import("@/views/system/notifiableDisease.vue"),
        meta: {
          title: "传染病报告卡",
          icon: "HoimAlert",
          permissions: ["admin", "doctor", "director", "lab_technician"],
        },
      },
      {
        path: "qualityManagement",
        name: "QualityManagement",
        component: () => import("@/views/system/qualityManagement.vue"),
        meta: {
          title: "RCA与HQMS指标",
          icon: "HoimShield",
          permissions: ["admin", "doctor", "director"],
        },
      },
      {
        path: "research",
        name: "Research",
        component: () => import("@/views/system/research.vue"),
        meta: {
          title: "科研数据导出",
          icon: "HoimRecords",
          permissions: ["admin", "doctor", "director"],
        },
      },
      {
        path: "digitalSignature",
        name: "DigitalSignature",
        component: () => import("@/views/system/digitalSignature.vue"),
        meta: {
          title: "CA数字签名",
          icon: "HoimKey",
          permissions: ["admin", "doctor", "director"],
        },
      },
      {
        path: "editor",
        name: "HtmlEditor",
        hidden: true,
        component: () => import("@/views/system/editor.vue"),
        meta: { title: "内容编辑器", icon: "HoimDocument", permissions: ["admin"] },
      },
    ],
  },

  {
    path: "/inpatient",
    component: Layout,
    redirect: "noRedirect",
    name: "Inpatient",
    alwaysShow: true,
    meta: {
      title: "住院管理",
      icon: "HoimHospital",
      permissions: ["admin", "doctor", "nurse", "director"],
    },
    children: [
      {
        path: "opsExtension",
        name: "OpsExtension",
        component: () => import("@/views/inpatient/opsExtension.vue"),
        meta: {
          title: "运营扩展(CSSD/PIVAS/评分/路径)",
          icon: "HoimNetwork",
          permissions: ["admin", "doctor", "director", "nurse", "pharmacist"],
        },
      },
      {
        path: "homeIcdWorkbench",
        name: "HomeIcdWorkbench",
        component: () => import("@/views/inpatient/homeIcdWorkbench.vue"),
        meta: {
          title: "ICD编码工作台",
          icon: "HoimRecords",
          permissions: ["admin", "doctor", "director"],
        },
      },
      {
        path: "wardManagement",
        name: "WardManagement",
        component: () => import("@/views/inpatient/wardManagement.vue"),
        meta: { title: "病区床位", icon: "HoimHospital", permissions: ["admin", "nurse"] },
      },
      {
        path: "admission",
        name: "Admission",
        component: () => import("@/views/inpatient/admission.vue"),
        meta: { title: "入院登记", icon: "HoimHospital", permissions: ["admin", "nurse"] },
      },
      {
        path: "inpatientOrder",
        name: "InpatientOrderPage",
        component: () => import("@/views/inpatient/inpatientOrder.vue"),
        meta: {
          title: "住院医嘱",
          icon: "HoimClipboard",
          permissions: ["admin", "doctor", "director"],
        },
      },
      {
        path: "nursingStation",
        name: "NursingStation",
        component: () => import("@/views/inpatient/nursingStation.vue"),
        meta: { title: "护士工作站", icon: "HoimNursing", permissions: ["admin", "nurse"] },
      },
      {
        path: "emar",
        name: "Emar",
        component: () => import("@/views/inpatient/emar.vue"),
        meta: { title: "eMAR 扫码给药", icon: "HoimPrescription", permissions: ["admin", "nurse"] },
      },
      {
        path: "infusion",
        name: "Infusion",
        component: () => import("@/views/inpatient/infusion.vue"),
        meta: {
          title: "输液管理",
          icon: "HoimInfusion",
          permissions: ["admin", "doctor", "director", "nurse"],
        },
      },
      {
        path: "injection",
        name: "Injection",
        component: () => import("@/views/inpatient/injection.vue"),
        meta: {
          title: "注射管理",
          icon: "HoimSyringe",
          permissions: ["admin", "doctor", "director", "nurse"],
        },
      },
      {
        path: "skinTest",
        name: "SkinTest",
        component: () => import("@/views/inpatient/skinTest.vue"),
        meta: {
          title: "皮试管理",
          icon: "HoimSyringe",
          permissions: ["admin", "doctor", "director", "nurse"],
        },
      },
      {
        path: "allergy",
        name: "PatientAllergy",
        component: () => import("@/views/inpatient/allergy.vue"),
        meta: {
          title: "过敏标识",
          icon: "HoimAlert",
          permissions: ["admin", "doctor", "director", "nurse"],
        },
      },
      {
        path: "shiftHandover",
        name: "ShiftHandover",
        component: () => import("@/views/inpatient/shiftHandover.vue"),
        meta: { title: "交接班记录", icon: "HoimTransfer", permissions: ["admin", "nurse"] },
      },
      {
        path: "dispenseVerification",
        name: "DispenseVerification",
        component: () => import("@/views/inpatient/dispenseVerification.vue"),
        meta: {
          title: "配药核对",
          icon: "HoimPharmacy",
          permissions: ["admin", "nurse", "pharmacist"],
        },
      },
      {
        path: "inpatientCharge",
        name: "InpatientChargePage",
        component: () => import("@/views/inpatient/inpatientCharge.vue"),
        meta: { title: "住院费用", icon: "HoimWallet", permissions: ["admin", "cashier"] },
      },
      {
        path: "discharge",
        name: "DischargePage",
        component: () => import("@/views/inpatient/discharge.vue"),
        meta: { title: "出院结算", icon: "HoimHospital", permissions: ["admin", "nurse"] },
      },
      {
        path: "emr",
        name: "Emr",
        component: () => import("@/views/inpatient/emr.vue"),
        meta: {
          title: "电子病历",
          icon: "HoimRecords",
          permissions: ["admin", "doctor", "director"],
        },
      },
      {
        path: "medicalRecordHome",
        name: "MedicalRecordHome",
        component: () => import("@/views/inpatient/medicalRecordHome.vue"),
        meta: {
          title: "病案首页",
          icon: "HoimRecords",
          permissions: ["admin", "doctor", "director"],
        },
      },
      {
        path: "medicalRecordArchive",
        name: "MedicalRecordArchive",
        component: () => import("@/views/inpatient/medicalRecordArchive.vue"),
        meta: {
          title: "病案归档/借阅",
          icon: "HoimRecords",
          permissions: ["admin", "doctor", "director"],
        },
      },
      {
        path: "icd10",
        name: "Icd10",
        component: () => import("@/views/inpatient/icd10.vue"),
        meta: {
          title: "ICD-10 编码",
          icon: "HoimDocument",
          permissions: ["admin", "doctor", "director"],
        },
      },
      {
        path: "medicalRecordHomeQuality",
        name: "MedicalRecordHomeQuality",
        component: () => import("@/views/inpatient/medicalRecordHomeQuality.vue"),
        meta: {
          title: "病案首页质控",
          icon: "HoimShield",
          permissions: ["admin", "doctor", "director"],
        },
      },
      {
        path: "surgery",
        name: "Surgery",
        component: () => import("@/views/inpatient/surgery.vue"),
        meta: {
          title: "手术麻醉",
          icon: "HoimSurgery",
          permissions: ["admin", "doctor", "director"],
        },
      },
    ],
  },

  {
    path: "/exam",
    component: Layout,
    redirect: "noRedirect",
    name: "Exam",
    alwaysShow: true,
    meta: {
      title: "体检管理",
      icon: "HoimClipboard",
      permissions: ["admin", "doctor", "director"],
    },
    children: [
      {
        path: "examManagement",
        name: "ExamManagement",
        component: () => import("@/views/exam/exam.vue"),
        meta: {
          title: "体检管理",
          icon: "HoimClipboard",
          permissions: ["admin", "doctor", "director"],
        },
      },
    ],
  },

  {
    path: "/error",
    component: EmptyLayout,
    redirect: "noRedirect",
    name: "Error",
    hidden: true,
    meta: { title: "错误页", icon: "HoimAlert" },
    children: [
      {
        path: "401",
        name: "Error401",
        component: () => import("@/views/401"),
        meta: { title: "401", icon: "HoimKey" },
      },
      {
        path: "404",
        name: "Error404",
        component: () => import("@/views/404"),
        meta: { title: "404", icon: "HoimGuide" },
      },
    ],
  },
  {
    path: "/:pathMatch(.*)*",
    redirect: "/404",
    hidden: true,
  },
];

const router = createRouter({
  history: createWebHashHistory(publicPath),
  routes: constantRoutes,
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) {
      return savedPosition;
    } else {
      return { top: 0 };
    }
  },
});

export function resetRouter() {
  try {
    router.getRoutes().forEach((route) => {
      const { name } = route;
      if (name && name !== "Login") {
        router.hasRoute(name) && router.removeRoute(name);
      }
    });
  } catch (error) {
    window.location.reload();
  }
}

export default router;
