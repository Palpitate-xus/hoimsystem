import { getInpatientOrderList } from "@/api/inpatientOrder";
import { defineStation } from "../shared/defineStation.js";
import { ward } from "../shared/ward.js";

export default defineStation({
  ...ward,
  actions: [
    ["Emr", "打开住院病历"],
    ["InpatientOrderPage", "查看医嘱"],
  ],
  activity: {
    permission: "GET /api/inpatientOrder/getList",
    label: "当前医嘱",
    load: (row, paging) =>
      getInpatientOrderList({ ...paging, active_only: true, admission_id: row.admission_id }),
    entries: (rows) =>
      rows
        .filter((item) => [0, 1, 2].includes(item.status))
        .map((item) => ({
          id: item.order_id,
          label: [
            item.priority > 0 ? item.priority_text : "",
            item.order_type_text,
            item.items?.map((entry) => entry.item_name).join("、") || item.category_text,
          ]
            .filter(Boolean)
            .join(" · "),
          time: item.start_time || item.create_time,
          state: item.status_text,
        })),
  },
  tasks: [
    [
      "patient_summary",
      "查房前摘要",
      "按本次住院时间线整理病情变化、已核实的检查结果和待处理事项，逐条注明依据。",
    ],
    [
      "progress_note",
      "起草病程记录",
      "根据本次住院资料起草病程记录。分开记录观察事实与待确认事项，缺少的数据留空。",
    ],
    ["record_quality", "核对病历", "核查本次住院记录的时间顺序、缺项与前后不一致的内容。"],
  ],
});
