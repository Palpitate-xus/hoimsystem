// Only direct text workflows participate in task matching. A suggestion never
// opens a specialist panel, changes the patient or submits a request by itself.
const tasks = {
  record_quality: {
    match: /病历(质控|核查|缺项|审核)|检查病历|漏写|病历.*不一致/,
    prompts: [
      "这份病历有哪些缺项？按优先级列出",
      "对照主诉和现病史，找出时间或描述上的矛盾",
      "标出缺少依据的表述，并附上原文",
    ],
  },
  patient_summary: {
    match: /患者摘要|病情概览|总结.*病情|梳理.*病程|就诊时间线|病史摘要/,
    prompts: [
      "用三句话概括目前的主要问题",
      "按时间梳理病程和重要检查结果",
      "整理正在使用的药物和已记录的过敏史",
    ],
  },
  differential_diagnosis: {
    match: /鉴别诊断|鉴别要点/,
    prompts: [
      "分别列出各候选诊断的支持和反对证据",
      "哪些关键表现还未查明？",
      "整理需要进一步鉴别的问题",
    ],
  },
  investigation_advice: {
    match: /检查检验建议|需要做哪些检查|还要做什么检查/,
    prompts: [
      "按临床问题整理检查目的",
      "对照近期报告，标出可能重复的检查",
      "哪些前提条件需要先确认？",
    ],
  },
  treatment_pathway: {
    prompts: [
      "对照已确认诊断，核对入径条件",
      "比较不同路径的适用条件和依据",
      "列出路径变异记录和待核对的原因",
    ],
  },
  progress_note: {
    match: /查房记录|(?:写|草拟|起草).*病程记录/,
    prompts: [
      "根据上次病程以来的变化起草记录",
      "整理今天的查房要点",
      "区分已完成的处置和待执行的计划",
    ],
  },
  admission_note: {
    match: /入院记录|入院病历/,
    prompts: ["按入院模板起草记录", "按时间梳理入院前经过", "逐项列出入院资料中的缺项"],
  },
  interaction_review: {
    prompts: ["解释本次审方提示的用药组合", "按有效成分核对重复用药", "列出需要药师复核的用药记录"],
  },
  allergy_review: {
    prompts: ["比对过敏史和处方成分", "列出过敏记录之间的冲突", "哪些过敏反应还需要向患者确认？"],
  },
  dose_review: {
    prompts: ["对照计算结果核对剂量和单位", "逐项查看给药频次", "哪些计算参数需要重新核对？"],
  },
  preconsultation: {
    prompts: ["帮我整理就诊时要说的症状", "我该怎么描述症状的变化？", "把我的问题整理成就诊清单"],
  },
  appointment_assistant: {
    prompts: ["按时间列出可预约的号源", "帮我对比可选的出诊时段", "查询所选科室最近的可约时间"],
  },
  hospital_navigation: {
    prompts: ["从起点到目的地怎么走？", "列出沿途需要换楼层的位置", "按顺序整理途经地点"],
  },
  clinical_questions: {
    match: /还要问|补充问诊|问诊提纲|需要追问/,
    prompts: ["下次问诊最需要补充哪些信息？", "按主诉整理追问清单", "哪些信息需要向患者本人核实？"],
  },
  outpatient_note: {
    match: /门诊(病历|记录|文书).*(草稿|起草)|(?:起草|写|整理).*门诊(病历|记录|文书)/,
    prompts: [
      "根据本次问诊起草门诊病历",
      "按时间顺序整理现病史",
      "将已确认的查体和检查结果分开整理",
    ],
  },
  discharge_summary: {
    match: /出院(小结|记录|摘要)/,
    prompts: [
      "起草出院小结，保留需要补充的字段",
      "梳理本次住院的诊疗经过",
      "整理已有的复诊安排和出院医嘱",
    ],
  },
  handover_summary: {
    match: /交接班|交班(要点|记录|摘要)|接班清单/,
    prompts: ["生成本班次交班要点", "列出尚未完成的事项和时间", "回顾最新变化，标注原始记录时间"],
  },
  clinical_consistency: {
    match: /医嘱.*一致|诊断.*一致性/,
    prompts: ["核对诊断和医嘱是否一致", "对照病程记录查找冲突", "列出需要人工核实的时间点"],
  },
  lab_interpretation: {
    match: /解读.*(化验|检验)|(化验|检验)(单|报告).*解读/,
    prompts: [
      "汇总超出报告参考范围的项目",
      "逐项说明异常结果及其局限",
      "列出需要结合病史核对的项目",
    ],
  },
  lab_trends: {
    match: /指标(趋势|变化)|化验趋势|对比.*检验/,
    prompts: [
      "对比最近两次检验结果",
      "按时间列出变化最大的指标",
      "哪些项目因单位不同无法直接比较？",
    ],
  },
  medication_reconciliation: {
    match: /用药(重整|核对)|核对.*(用药|药单)|入院带药/,
    prompts: ["按在用、停用和待确认整理用药", "对比入院前后用药变化", "标出剂量或频次缺失的记录"],
  },
  health_education: {
    match: /健康宣教|宣教材料/,
    prompts: [
      "把已确认的注意事项改写成患者能读懂的话",
      "整理一份日常照护清单",
      "用问答形式说明复诊安排",
    ],
  },
  guideline_qa: {
    match: /查.*指南|指南(依据|出处|怎么说)/,
    prompts: ["列出相关指南的名称和版本", "哪些条款适用于当前问题？", "标出适用条件和证据缺口"],
  },
};

const categoryPrompts = {
  cdss: ["列出需要优先复核的问题", "分别列出支持与不支持的依据", "还缺少哪些关键资料？"],
  records: ["按时间整理已确认的事实", "标出前后不一致的描述", "列出需要补充的记录"],
  pharmacy: ["核对用药记录中的差异", "按风险顺序列出复核要点", "哪些信息需要药师确认？"],
  diagnostics: ["提取关键结果和对应时间", "标注报告中的异常项", "列出需要复核的依据"],
  inpatient: ["汇总本次住院的主要变化", "整理下一班待办事项", "列出需要核实的记录"],
  patient: ["用通俗的话解释重点", "把下一步安排整理成清单", "我还需要准备哪些资料？"],
  operations: ["汇总所选范围内的变化", "比较主要指标，标出异常项", "列出需要进一步核实的数据"],
  knowledge: ["提炼要点并附来源", "按主题归纳资料", "指出资料之间的分歧"],
};

export function taskPrompts(feature) {
  if (!feature || !feature.enabled || feature.engine !== "llm") return [];
  return tasks[feature.key]?.prompts || categoryPrompts[feature.category] || [];
}

export function suggestTask(text, current, available, input) {
  const query = text.trim().normalize("NFKC");
  if (!query || !current || current.engine !== "llm" || tasks[current.key]?.match?.test(query))
    return;
  const refs = Object.keys(input).filter((key) => key !== "question");
  const matches = available.filter(
    (item) =>
      item.enabled &&
      item.engine === "llm" &&
      item.scope === current.scope &&
      item.key !== current.key &&
      tasks[item.key]?.match?.test(query) &&
      refs.every((key) => item.source_reference_keys?.includes(key))
  );
  return matches.length === 1 ? matches[0] : undefined;
}

export function canDiscuss(feature) {
  return (
    !!feature?.enabled && feature.engine === "llm" && ["patient", "input"].includes(feature.scope)
  );
}

// Only the excerpt deliberately attached by the user is sent. Never copy the
// entire run, evidence records, identifiers or a hidden conversation history.
export function composeQuestion(question, quote) {
  if (!quote) return question;
  return [
    "本次追问：" + question.trim(),
    "以下是用户选中的上次回答片段，尚未核实。请根据本次授权资料重新核对，不将片段作为事实依据。",
    JSON.stringify({ title: quote.title, excerpt: quote.text }),
  ].join("\n");
}
