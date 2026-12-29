import axios from "axios";
import {
  baseURL,
  contentType,
  debounce,
  invalidCode,
  loginInterception,
  noPermissionCode,
  requestTimeout,
  successCode,
  tokenName,
} from "@/config";
import store from "@/store";
import eventBus from "@/utils/eventBus";
import qs from "qs";
import router from "@/router";
import { ElLoading, ElMessage } from "element-plus";
import { isPlainObject, pickBy } from "lodash-es";

const successCodes = new Set(Array.isArray(successCode) ? successCode : [successCode]);
const pendingEdits = new Set();
let loadingInstance;

function showLoading(config) {
  if (!debounce.some((path) => config.url?.includes(path))) return;
  if (!pendingEdits.size) loadingInstance = ElLoading.service();
  pendingEdits.add(config);
}

function finishLoading(config) {
  if (!pendingEdits.delete(config) || pendingEdits.size) return;
  loadingInstance.close();
  loadingInstance = undefined;
}

const handleCode = (code, msg) => {
  switch (code) {
    case invalidCode:
      ElMessage.error(msg || `后端接口${code}异常`);
      store.dispatch("user/resetAccessToken");
      if (loginInterception) {
        location.reload();
      }
      break;
    case noPermissionCode:
      if (store.state.user.accessToken?.startsWith("web_")) {
        store.dispatch("user/endSession");
        break;
      }
      store.dispatch("user/resetAccessToken");
      router.push({ path: "/login" }).catch(() => {});
      break;
    case 403:
      eventBus.emit("access-denied");
      ElMessage.error(msg || "当前账号没有此项操作权限");
      break;
    default:
      ElMessage.error(msg || `后端接口${code}异常`);
      break;
  }
};

// 请求重试配置
const retryConfig = { retry: 3, retryDelay: 500 };

const IDEMPOTENT_METHODS = new Set(["get", "head", "options"]);
const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

const canRetry = (error) => {
  const config = error?.config;
  if (
    !config ||
    !(config.retry > (config.__retryCount || 0)) ||
    error.code === "ERR_CANCELED" ||
    error.code === "ECONNABORTED" ||
    error.code === "ERR_BLOCKED_ORIGIN" ||
    config.signal?.aborted
  )
    return false;

  const method = (config.method || "get").toLowerCase();
  // 写操作只有在调用方明确提供幂等键时才允许自动重试，防止重复挂号、收费或开药。
  if (!IDEMPOTENT_METHODS.has(method) && !config.headers?.["Idempotency-Key"]) return false;

  const status = error.response?.status;
  return status === undefined || RETRYABLE_STATUS.has(status);
};

const retryDelay = (error, attempt) => {
  const retryAfter = Number(error.response?.headers?.["retry-after"]);
  if (Number.isFinite(retryAfter) && retryAfter >= 0) return retryAfter * 1000;
  const base = error.config.retryDelay || retryConfig.retryDelay;
  return base * 2 ** (attempt - 1) + Math.floor(Math.random() * 200);
};

const instance = axios.create({
  baseURL,
  timeout: requestTimeout,
  // Keep genuine timeouts retryable as ETIMEDOUT; native XHR aborts must stop.
  transitional: { clarifyTimeoutError: true },
  headers: {
    "Content-Type": contentType,
  },
});

instance.defaults.retry = retryConfig.retry;
instance.defaults.retryDelay = retryConfig.retryDelay;

const assertHospitalDestination = (config) => {
  let allowed = false;
  try {
    const trusted = new URL(baseURL, window.location.href);
    const target = new URL(
      instance.getUri({
        baseURL: config.baseURL,
        url: config.url,
        allowAbsoluteUrls: config.allowAbsoluteUrls,
      }),
      document.baseURI
    );
    allowed =
      ["http:", "https:"].includes(target.protocol) &&
      target.origin === trusted.origin &&
      !target.username &&
      !target.password;
  } catch {
    // Reject malformed destinations before attaching hospital credentials.
  }
  if (!allowed) {
    // Do not attach config, which can contain credentials or patient data.
    throw new axios.AxiosError("请求目标不属于配置的医院服务", "ERR_BLOCKED_ORIGIN");
  }
};

// Axios reuses the original headers on retry. Check them before attaching
// credentials so an old request cannot be replayed under another login.
function assertCurrentSession(config) {
  const sentToken = config?.headers?.[tokenName] || "";
  if (config && sentToken !== (store.state.user.accessToken || "")) {
    throw new axios.CanceledError("登录状态已变化");
  }
}

function waitForRetry(delay, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(new axios.CanceledError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, delay);
    signal?.addEventListener("abort", abort, { once: true });
  });
}

function prepareRequest(config) {
  assertHospitalDestination(config);
  if (config.__retryCount) assertCurrentSession(config);
  if (config.signal?.aborted) throw new axios.CanceledError();
  const token = store.state.user.accessToken;
  if (token) config.headers[tokenName] = token;
  else delete config.headers[tokenName];

  // Keep explicit zero, false and empty strings in submitted forms.
  if (isPlainObject(config.data)) {
    config.data = pickBy(config.data, (value) => value !== null && value !== undefined);
  }
  if (
    config.data &&
    config.headers["Content-Type"] === "application/x-www-form-urlencoded;charset=UTF-8"
  ) {
    config.data = qs.stringify(config.data);
  }
  showLoading(config);
  return config;
}

function readResponse({ data, config }) {
  finishLoading(config);
  assertCurrentSession(config);
  if (config.responseType === "blob" || config.responseType === "arraybuffer") return data;
  if (data == null) {
    ElMessage.error("后端接口返回数据为空");
    throw new Error("后端接口返回数据为空");
  }
  if (successCodes.has(data.code)) return data;
  const message = data.msg || "未知错误";
  handleCode(data.code, message);
  throw new Error(message);
}

function responseMessage(data, fallback) {
  const detail = data.detail;
  if (data.msg) return data.msg;
  if (typeof detail === "string" && detail) return detail;
  if (Array.isArray(detail)) {
    const messages = detail
      .slice(0, 3)
      .map((item) => item?.msg)
      .filter(Boolean);
    if (messages.length) return messages.join("；");
  }
  return fallback || "未知错误";
}

function networkMessage(message = "") {
  if (message === "Network Error") return "后端接口连接异常";
  if (message.includes("timeout")) return "后端接口请求超时";
  if (message.includes("Request failed with status code"))
    return `后端接口${message.slice(-3)}异常`;
  return "后端接口未知异常";
}

async function handleRequestError(error) {
  const { config, response, message } = error || {};
  finishLoading(config);
  if (axios.isCancel(error)) throw error;
  assertCurrentSession(config);
  if (error?.code === "ERR_BLOCKED_ORIGIN") {
    ElMessage.error(message);
  } else if (canRetry(error)) {
    config.__retryCount = (config.__retryCount || 0) + 1;
    await waitForRetry(retryDelay(error, config.__retryCount), config.signal);
    return instance(config);
  } else if (response?.data) {
    handleCode(response.status, responseMessage(response.data, message));
  } else {
    ElMessage.error(networkMessage(message));
  }
  throw error || new Error("发生未知错误");
}

instance.interceptors.request.use(prepareRequest);
instance.interceptors.response.use(readResponse, handleRequestError);

export default instance;
