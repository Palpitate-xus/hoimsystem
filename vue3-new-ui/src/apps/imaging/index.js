import { getImagingOrders } from "@/api/imaging";

export default {
  source: "GET /api/imaging/order/list",
  load: () => getImagingOrders(),
  queue: "影像检查",
  search: "患者、检查号、类型或部位",
  empty: "暂无影像申请",
  actions: [["Imaging", "调阅影像"]],
  describe: (row) => ({
    key: row.imaging_order_id,
    title: row.patient_name,
    caption: [row.modality, row.body_part, row.accession_no].filter(Boolean).join(" · "),
    status: row.status_text,
    attention: row.priority > 0 && row.status < 4,
    facts: [
      ["检查号", row.accession_no],
      ["部位", [row.modality, row.body_part].filter(Boolean).join(" · ")],
      ["申请时间", row.create_time],
      ["申请医生", row.doctor_name],
      ["检查排期", row.schedule_time || "未登记"],
      ["优先级", row.priority === 1 ? "急诊" : "常规"],
      ["临床诊断", row.clinical_diagnosis],
      [
        "影像回传",
        row.viewer_url
          ? "已关联阅片地址"
          : { pending: "等待同步", synced: "已同步", failed: "同步失败" }[row.integration_status],
      ],
      ...(row.report
        ? [
            ["报告状态", row.report.status_text],
            ["影像所见", row.report.findings],
            ["报告意见", row.report.impression],
            ...(row.report.review_note ? [["审核意见", row.report.review_note]] : []),
          ]
        : []),
    ],
    input: { imaging_order_id: row.imaging_order_id },
    tasks: row.status === 5 ? [] : [["imaging_detection", "复核原始影像"]],
  }),
};
