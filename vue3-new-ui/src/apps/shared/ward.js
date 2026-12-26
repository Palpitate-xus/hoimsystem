import { getInpatientList } from "@/api/admission";

export const ward = {
  source: "GET /api/admission/getInpatientList",
  load: () => getInpatientList({}),
  queue: "在院患者",
  empty: "暂无在院患者",
  search: "姓名、床号、住院号或病区",
  describe(row) {
    const bed = row.bed_no ? row.bed_no + " 床" : "未分床";
    return {
      key: row.admission_id,
      title: row.patient_name,
      caption: [row.ward_name, row.admission_no].filter(Boolean).join(" · "),
      status: bed,
      group: row.ward_name || "未分病区",
      facts: [
        ["住院号", row.admission_no],
        ["病区与床位", [row.ward_name, bed].filter(Boolean).join(" · ")],
        ["入院时间", row.admission_time],
        ["科室与病房", [row.department_name, row.room_no].filter(Boolean).join(" · ")],
        ["主管医生", row.doctor_name],
        ["入院诊断", row.admission_diagnosis],
      ],
      encounterRef: row.admission_id,
      input: { admission_id: row.admission_id },
    };
  },
};
