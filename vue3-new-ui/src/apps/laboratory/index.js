import { getLabResultList } from "@/api/lab";
import { defineStation } from "../shared/defineStation.js";

export default defineStation({
  source: "GET /api/labResult/getList",
  paged: true,
  load: getLabResultList,
  queue: "检验报告",
  search: "搜索检查项目、报告号或结果",
  empty: "暂无检验报告",
  groups: ["待审核", "已审核"],
  links: ["LabResult", "LabQc", "LabPackage"],
  actions: [["LabResult", "查看报告"]],
  describe: (row) => ({
    key: row.id,
    title: row.check_name,
    caption: row.check_time,
    status: row.audit_status === 0 ? "待审核" : row.audit_status === 1 ? "已审核" : "已退回",
    attention: row.audit_status === 0,
    facts: [
      ["报告号", row.id],
      ["报告时间", row.check_time],
      ["检验技师", row.technician_name],
      ["检验结果", row.result],
    ],
    input: { lab_result_id: row.id },
    tasks:
      row.audit_status === 1
        ? [
            [
              "lab_interpretation",
              "梳理检验结果",
              "按原始报告列出项目、数值、单位、参考区间和异常标记。标明需要复核的缺失信息。",
            ],
            [
              "lab_trends",
              "对比历次结果",
              "按采样时间对比同一检验项目，标注单位差异和不可直接比较的结果。",
            ],
          ]
        : [],
  }),
});
