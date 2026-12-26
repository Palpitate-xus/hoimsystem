import request from "@/utils/request";

export function getPendingLabOrders(keyword = "") {
  return request({ url: "labResult/getPending", method: "get", params: { keyword } });
}

export function getLabResultList(keyword = "", options = {}) {
  return request({ url: "labResult/getList", method: "get", params: { ...options, keyword } });
}

export function getCriticalLabResults() {
  return request({ url: "labResult/getCritical", method: "get" });
}

export function getLabResultDetail(data) {
  return request({ url: "labResult/detail", method: "post", data });
}

export function createLabResult(data) {
  return request({ url: "labResult/create", method: "post", data });
}

export function auditLabResult(data) {
  return request({ url: "labResult/audit", method: "post", data });
}

export function sampleReceive(data) {
  return request({ url: "lab/sampleReceive", method: "post", data });
}

export function sampleReject(data) {
  return request({ url: "lab/sampleReject", method: "post", data });
}

export function sampleTracking(lab_order_id) {
  return request({ url: "lab/sampleTracking", method: "get", params: { lab_order_id } });
}
