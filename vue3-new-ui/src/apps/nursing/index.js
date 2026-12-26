import { getExecutionList } from "@/api/inpatientOrder";
import { defineStation } from "../shared/defineStation.js";
import { ward } from "../shared/ward.js";

export default defineStation({
  ...ward,
  links: ["NursingStation", "Emar", "VitalSignPage", "ShiftHandover"],
  actions: [["NursingStation", "查看执行单与护理记录"]],
  activity: {
    permission: "GET /api/inpatientOrder/getExecutionList",
    label: "待执行",
    load: (row, paging) =>
      getExecutionList({ ...paging, admission_id: row.admission_id, status: 0 }),
    entries: (rows) =>
      rows
        .filter((item) => item.status === 0)
        .map((item) => ({
          id: item.execution_id,
          label: item.item_names,
          time: item.planned_time,
          state: item.status_text,
        })),
  },
  tasks: [
    [
      "handover_summary",
      "整理交班重点",
      "按本次住院记录整理本班观察、已执行事项与待接班确认事项，标注时间及来源。",
    ],
    [
      "nursing_plan",
      "起草护理计划",
      "基于本次入院评估和护理记录整理已有问题、护理目标及待核对事项。",
    ],
  ],
});
