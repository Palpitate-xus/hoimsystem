const { matchesSearch } = require("./search.cjs");

const categoryLabels = {
  cdss: "临床辅助",
  pharmacy: "用药与药房",
  records: "病历与文书",
  diagnostics: "检查与检验",
  inpatient: "住院与护理",
  patient: "患者服务",
  operations: "运营管理",
  knowledge: "知识与科研",
};

const aliases = {
  patient_summary: "患者摘要 病情概览 全景病历",
  clinical_questions: "追问 问诊 补充问诊",
  differential_diagnosis: "鉴别诊断 诊断候选 DDx",
  investigation_advice: "辅助检查 化验 检验检查建议",
  treatment_pathway: "治疗方案 临床路径 CDSS",
  personalized_treatment: "个体化治疗 方案调整",
  multimorbidity_review: "共病 多病 联合治疗",
  response_review: "疗效评价 治疗复评",
  referral_mdt: "转诊 会诊 多学科 MDT",
  guideline_qa: "指南查询 循证问答",
  drug_comparison: "药物对比 选药 用药方案",
  prescription_draft: "开药 处方拟稿 Rx",
  interaction_review: "药物相互作用 重复用药 DDI 审方",
  allergy_review: "药物过敏 过敏史",
  dose_review: "药物剂量 剂量审核 用量",
  special_population_medication: "儿童 老年 孕妇 哺乳 特殊人群",
  antimicrobial_review: "抗生素 抗感染 抗菌药 审批",
  medication_reconciliation: "药物重整 用药核对 入院带药",
  adr_signal: "ADR 药品不良反应 副作用",
  drug_substitution: "缺药 替代药 替换药品",
  medical_transcription: "语音转写 语音病历 ASR 录音",
  outpatient_note: "门诊文书 门诊记录 EMR",
  admission_note: "入院病历 入院文书",
  progress_note: "病程记录 查房文书",
  discharge_summary: "出院记录 出院文书 小结",
  record_quality: "病历质控 病历审核 病历复核 书写质控",
  icd_candidates: "ICD ICD10 ICD-10 疾病编码",
  record_home_review: "首页质控 病案首页",
  consent_material: "知情同意 医患沟通",
  clinical_consistency: "诊断 医嘱 文书 一致性核查",
  lab_interpretation: "化验解读 化验单 检验报告",
  lab_trends: "化验趋势 指标变化",
  critical_value_assistance: "危急值 危急结果",
  lab_quality_signal: "检验质控 实验室 QC",
  imaging_report_assistant: "影像报告 放射报告 读片报告",
  imaging_detection: "影像识别 胸片 X光 CT MRI DICOM",
  ecg_analysis: "心电图 ECG EKG 波形",
  pathology_screening: "病理切片 病理筛查",
  exam_summary: "体检报告 总检",
  screening_plan: "健康筛查 复查 随诊计划",
  deterioration_risk: "NEWS NEWS2 qSOFA 病情恶化 早期预警",
  sepsis_risk: "SOFA 脓毒症 器官功能 障碍",
  aki_risk: "AKI KDIGO 急性肾损伤 肌酐 尿量",
  vte_assessment: "VTE DVT PE 血栓 深静脉 肺栓塞",
  nursing_risk_assessment: "跌倒 压疮 压力性损伤 护理风险",
  nursing_plan: "护理计划 护理措施",
  handover_summary: "交班 接班 交接班 SBAR",
  perioperative_assessment: "术前评估 手术风险 围术期",
  perioperative_antibiotics: "手术预防用药 围术期抗生素",
  emergency_triage_assistant: "急诊 分诊 急症",
  conversational_triage: "导诊 症状分流 看什么科",
  preconsultation: "预问诊 问诊 症状采集",
  patient_report_explanation: "患者报告 化验单解读 看懂报告",
  health_education: "宣教 健康教育",
  rehabilitation_care: "康复 出院指导 居家照护",
  chronic_followup: "慢病管理 随访 复诊",
  medication_adherence: "服药依从性 用药回访",
  hospital_navigation: "院内导航 就医流程 办事",
  appointment_assistant: "预约 挂号 号源",
  accessible_voice: "适老 无障碍 多语言 语音",
  operations_qa: "数据问答 经营分析 BI",
  visit_forecast: "门诊量 就诊量 客流预测",
  roster_optimization: "排班 医生班次 号源优化",
  bed_forecast: "床位预测 床位占用 入出转",
  surgery_scheduling: "手术排程 手术排班 排台",
  supply_forecast: "药品耗材 需求预测 物资预测",
  inventory_optimization: "库存 临期 积压 采购 补货",
  drg_evidence_review: "DRG DIP 病案编码 诊断相关分组",
  charge_reconciliation: "费用核对 漏收费 漏记账 对账",
  feedback_analysis: "满意度 评价 投诉 意见反馈",
  guideline_ingestion: "指南入库 文献抽取 原文摘录",
  guideline_change_review: "指南变更 版本对比 双原文",
  drug_label_extraction: "说明书 药品标签 字段抽取",
  research_cohort: "科研队列 病例筛选 纳排标准",
  deidentification: "去标识 脱敏 匿名化 隐私",
  research_extraction: "科研变量 原文抽取 CRF",
  incident_rca: "RCA 根因分析 不良事件 调查",
  infection_cluster: "院感 感染聚集 聚集性信号",
  operations_support: "运维 故障排查 系统支持",
  clinical_training: "临床培训 模拟病例 教学",
};

function featureLabel(feature) {
  return feature.number == null ? feature.name : `${feature.number} · ${feature.name}`;
}

function featureSearchFields(feature) {
  const number = feature.number == null ? "" : String(feature.number);
  return [
    feature.name,
    feature.key,
    feature.key?.replaceAll("_", " "),
    number,
    number ? number.padStart(2, "0") : "",
    number ? `#${number}` : "",
    categoryLabels[feature.category],
    feature.category,
    aliases[feature.key],
    ...(Array.isArray(feature.inputs) ? feature.inputs : []),
    ...(Array.isArray(feature.deliverables) ? feature.deliverables : []),
  ].filter((value) => typeof value === "string");
}

// The caller supplies only the features authorized for this business entry.
function groupFeaturesForSearch(features, query = "") {
  const groups = new Map();
  for (const feature of features) {
    if (!matchesSearch(query, featureSearchFields(feature))) continue;
    const key = feature.category || "other";
    if (!groups.has(key))
      groups.set(key, { key, label: categoryLabels[key] || "其他任务", items: [] });
    groups.get(key).items.push(feature);
  }
  return [...groups.values()];
}

module.exports = { featureLabel, featureSearchFields, groupFeaturesForSearch };
