import request from "@/utils/request";

export const getBoard = (station, lane, page) =>
  request({ url: "/station/board", method: "get", params: { station, lane, page } });

export const getFollowUp = (data) => request({ url: "/station/context", method: "post", data });

export const createTask = (data) => request({ url: "/station/task/create", method: "post", data });

export const transitionTask = (data) =>
  request({ url: "/station/task/transition", method: "post", data });
