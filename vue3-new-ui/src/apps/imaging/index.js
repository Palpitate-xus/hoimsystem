import { getImagingOrders } from "@/api/imaging";

export default {
  source: "GET /api/imaging/order/list",
  load: () => getImagingOrders(),
  queue: "影像检查",
  search: "患者、检查号、类型或部位",
  empty: "暂无影像申请",
  links: ["Imaging"],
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
      ["报告意见", row.report?.impression],
    ],
    input: { imaging_order_id: row.imaging_order_id },
    tasks: row.status === 5 ? [] : [["imaging_detection", "复核原始影像"]],
  }),
};
