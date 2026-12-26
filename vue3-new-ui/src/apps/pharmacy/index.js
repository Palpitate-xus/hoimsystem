import { getDispenseList } from "@/api/pharmacy";
import { defineStation } from "../shared/defineStation.js";

export default defineStation({
  source: "GET /api/pharmacy/dispenseList",
  paged: true,
  load: getDispenseList,
  queue: "处方队列",
  search: "搜索患者、医生或药品",
  empty: "暂无待处理处方",
  groups: ["待审核", "已审核", "已发药"],
  links: ["Dispense", "PrescriptionReview", "StockAlert"],
  actions: [["Dispense", "定位处方"]],
  describe: (row) => ({
    key: row.uuid,
    title: row.patient_name,
    caption: [row.doctor_name, row.create_time].filter(Boolean).join(" · "),
    status: ["待审核", "已审核", "已发药"][row.status],
    attention: row.status === 0,
    facts: [
      ["处方号", row.uuid],
      ["开方医生", row.doctor_name],
      ["开方时间", row.create_time],
      ["处方明细", row.phas?.map((p) => p.name + " × " + p.number).join("、")],
    ],
    input: { prescription_id: row.uuid },
    tasks: [
      [
        "interaction_review",
        "核查相互作用",
        "结合本次处方与已有审方规则命中项，核对相互作用和重复用药，注明依据。",
      ],
      [
        "allergy_review",
        "核对过敏记录",
        "逐项比对本次处方与已记录过敏信息。列出需人工确认的药品及证据。",
      ],
    ],
  }),
});
