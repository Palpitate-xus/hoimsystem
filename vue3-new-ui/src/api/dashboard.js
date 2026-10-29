import request from "@/utils/request";

export function getDashboardOverview(days, signal) {
  return request({ url: "dashboard/overview", method: "get", params: { days }, signal, retry: 0 });
}
