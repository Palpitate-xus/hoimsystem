import { getMedicalRecordList } from "@/api/doctor";
import { defineStation } from "../shared/defineStation.js";

export default defineStation({
  source: "GET /api/medicalRecord/getList",
  paged: true,
  load: getMedicalRecordList,
  queue: "接诊病历",
  search: "搜索患者、主诉或诊断",
  empty: "暂无接诊病历",
  groups: ["草稿", "已签名"],
  actions: [["DoctorMedicalRecord", "查看病历", "POST /api/medicalRecord/detail"]],
  describe: (row) => ({
    key: row.uuid,
    title: row.patient_name,
    caption: row.consultation_time,
    status: row.status === 1 ? "已签名" : "草稿",
    attention: row.status === 0,
    facts: [
      ["就诊时间", row.consultation_time],
      row.registration_uuid ? ["挂号单", row.registration_uuid] : ["病历号", row.uuid],
      ["主诉", row.symptom],
      ["诊断", row.result],
    ],
    encounterRef: row.registration_uuid,
    input: { record_id: row.uuid },
    tasks: [
      [
        "record_quality",
        "核对病历缺项",
        "逐项核对主诉、诊断与记录依据，列出缺失信息和需要向患者确认的问题。",
      ],
      [
        "patient_summary",
        "梳理就诊经过",
        "按时间梳理本次就诊和相关既往记录，标注来源及仍待核实的内容。",
      ],
    ],
  }),
});
