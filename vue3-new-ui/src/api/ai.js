import request from "@/utils/request";

const admin = "ai/admin";

export const getAIFeatures = () => request({ url: "ai/features", method: "get" });
export const getAIPatients = (params) => request({ url: "ai/patients", method: "get", params });
export const getAIEncounters = (params) => request({ url: "ai/encounters", method: "get", params });
export const getAIPrescriptions = (params) =>
  request({ url: "ai/prescriptions", method: "get", params });
export const getAIPathwayOptions = (params) =>
  request({ url: "ai/pathway-options", method: "get", params });
export const getAIAudioOptions = () => request({ url: "ai/audio-options", method: "get" });
export const getAIAudioAssets = (params) =>
  request({ url: "ai/audio-assets", method: "get", params });
export const getAIAudioAsset = (id) => request({ url: `ai/audio-assets/${id}`, method: "get" });
export const getAIAudioContent = (id) =>
  request({
    url: `ai/audio-assets/${id}/content`,
    method: "get",
    responseType: "blob",
    timeout: 120000,
  });
export const uploadAIAudio = (data) =>
  request({
    url: "ai/audio-assets",
    method: "post",
    data,
    headers: { "Content-Type": undefined },
    timeout: 180000,
  });
export const withdrawAIAudio = (id, data) =>
  request({ url: `ai/audio-assets/${id}/withdraw`, method: "post", data });
export const getAIAdminAudioAssets = (params) =>
  request({ url: `${admin}/audio-assets`, method: "get", params });
export const purgeAIAudio = (id, data) =>
  request({ url: `${admin}/audio-assets/${id}/purge`, method: "post", data });
export const getAIEcgOptions = () => request({ url: "ai/ecg-options", method: "get" });
export const getAIEcgAssets = (params) => request({ url: "ai/ecg-assets", method: "get", params });
export const getAIEcgAsset = (id) => request({ url: `ai/ecg-assets/${id}`, method: "get" });
export const getAIEcgWindow = (id, params) =>
  request({ url: `ai/ecg-assets/${id}/window`, method: "get", params, timeout: 30000 });
export const getAIEcgContent = (id, part) =>
  request({
    url: `ai/ecg-assets/${id}/content`,
    method: "get",
    params: { part },
    responseType: "blob",
    timeout: 120000,
  });
export const uploadAIEcg = (data) =>
  request({
    url: "ai/ecg-assets",
    method: "post",
    data,
    headers: { "Content-Type": undefined },
    timeout: 180000,
  });
export const withdrawAIEcg = (id, data) =>
  request({ url: `ai/ecg-assets/${id}/withdraw`, method: "post", data });
export const getAIAdminEcgAssets = (params) =>
  request({ url: `${admin}/ecg-assets`, method: "get", params });
export const purgeAIEcg = (id, data) =>
  request({ url: `${admin}/ecg-assets/${id}/purge`, method: "post", data });
export const getAIImageOptions = () => request({ url: "ai/image-options", method: "get" });
export const getAIImageOrders = (params) =>
  request({ url: "ai/image-orders", method: "get", params });
export const getAIImageAssets = (params) =>
  request({ url: "ai/image-assets", method: "get", params });
export const getAIImageAsset = (id) => request({ url: `ai/image-assets/${id}`, method: "get" });
export const getAIImagePixels = (id) =>
  request({
    url: `ai/image-assets/${id}/pixels`,
    method: "get",
    responseType: "arraybuffer",
    timeout: 120000,
  });
export const getAIImageContent = (id) =>
  request({
    url: `ai/image-assets/${id}/content`,
    method: "get",
    responseType: "blob",
    timeout: 120000,
  });
export const uploadAIImage = (data) =>
  request({
    url: "ai/image-assets",
    method: "post",
    data,
    headers: { "Content-Type": undefined },
    timeout: 180000,
  });
export const withdrawAIImage = (id, data) =>
  request({ url: `ai/image-assets/${id}/withdraw`, method: "post", data });
export const getAIAdminImageAssets = (params) =>
  request({ url: `${admin}/image-assets`, method: "get", params });
export const purgeAIImage = (id, data) =>
  request({ url: `${admin}/image-assets/${id}/purge`, method: "post", data });
export const getAIServiceOptions = (params) =>
  request({ url: "ai/service-options", method: "get", params });
export const getAIOperationalContext = (data) =>
  request({ url: "ai/operational-context", method: "post", data });
export const getAIClinicalContext = ({ feature_key, patient_id, encounter_ref, ...source_refs }) =>
  request({
    url: "ai/context",
    method: "post",
    data: { feature_key, patient_id, encounter_ref, source_refs },
  });
export const createAIRun = (data) => request({ url: "ai/runs", method: "post", data });
export const getAIRuns = (params = {}) => request({ url: "ai/runs", method: "get", params });
export const getAIRun = (id) => request({ url: `ai/runs/${id}`, method: "get" });
export const cancelAIRun = (id) => request({ url: `ai/runs/${id}/cancel`, method: "post" });
export const reviewAIRun = (id, data) =>
  request({ url: `ai/runs/${id}/feedback`, method: "post", data });

export const getAIAdminFeatures = () => request({ url: `${admin}/features`, method: "get" });
export const saveAIFeature = (key, data) =>
  request({ url: `${admin}/features/${key}`, method: "put", data });
export const getAIProviders = () => request({ url: `${admin}/providers`, method: "get" });
export const saveAIProvider = (id, data) =>
  request({
    url: id ? `${admin}/providers/${id}` : `${admin}/providers`,
    method: id ? "put" : "post",
    data,
  });
export const checkAISpeechProvider = (id, revision) =>
  request({
    url: `${admin}/providers/${id}/speech-capabilities`,
    method: "post",
    data: { expected_revision: revision },
    timeout: 15000,
  });
export const checkAIEcgProvider = (id, revision) =>
  request({
    url: `${admin}/providers/${id}/ecg-capabilities`,
    method: "post",
    data: { expected_revision: revision },
    timeout: 15000,
  });
export const checkAIImageProvider = (id, revision) =>
  request({
    url: `${admin}/providers/${id}/image-capabilities`,
    method: "post",
    data: { expected_revision: revision },
    timeout: 15000,
  });
export const getAIPrompts = (key) => request({ url: `${admin}/prompts/${key}`, method: "get" });
export const createAIPrompt = (key, data) =>
  request({ url: `${admin}/prompts/${key}`, method: "post", data });
export const activateAIPrompt = (key, data) =>
  request({ url: `${admin}/prompts/${key}/activate`, method: "post", data });
export const getAIKnowledge = (params) =>
  request({ url: `${admin}/knowledge`, method: "get", ...(params ? { params } : {}) });
export const getAIKnowledgeDetail = (id) =>
  request({ url: `${admin}/knowledge/${id}`, method: "get" });
export const createAIKnowledge = (data) =>
  request({ url: `${admin}/knowledge`, method: "post", data });
export const reviewAIKnowledge = (id, data) =>
  request({ url: `${admin}/knowledge/${id}/review`, method: "post", data });
export const getAIPathwaySources = (params) =>
  request({ url: `${admin}/pathway-sources`, method: "get", params });
export const importAIPathway = (id, data) =>
  request({ url: `${admin}/pathway-sources/${id}/import`, method: "post", data });
export const getAIPatientGrants = (params) =>
  request({ url: `${admin}/grants`, method: "get", ...(params ? { params } : {}) });
export const createAIPatientGrant = (data) =>
  request({ url: `${admin}/grants`, method: "post", data });
export const revokeAIPatientGrant = (id) =>
  request({ url: `${admin}/grants/${id}`, method: "delete" });
export const getAIAudit = () => request({ url: `${admin}/audit`, method: "get" });
export const getAIUsage = () => request({ url: `${admin}/usage`, method: "get" });
export const getAIAdminRuns = (params) => request({ url: `${admin}/runs`, method: "get", params });
export const getAIAdminRunTrace = (id) => request({ url: `${admin}/runs/${id}`, method: "get" });
export const getAIReviewSources = (params) =>
  request({ url: `${admin}/review-sources`, method: "get", params });
export const getAIReviewSource = (id) =>
  request({ url: `${admin}/review-sources/${id}`, method: "get" });
export const getAIReviewExcerpts = (params) =>
  request({ url: `${admin}/review-excerpts`, method: "get", params });
export const getAIReviewExcerpt = (id) =>
  request({ url: `${admin}/review-excerpts/${id}`, method: "get" });
export const createAIReviewExcerpt = (data) =>
  request({ url: `${admin}/review-excerpts`, method: "post", data });
export const reviewAIReviewExcerpt = (id, data) =>
  request({ url: `${admin}/review-excerpts/${id}/review`, method: "post", data });

export const getAIForecastSeries = (params = {}) =>
  request({ url: "ai/forecast-series", method: "get", params });
export const getAIAdminForecastSeries = (params = {}) =>
  request({ url: `${admin}/forecast-series`, method: "get", params });
export const getAIAdminForecastSeriesDetail = (id) =>
  request({ url: `${admin}/forecast-series/${encodeURIComponent(id)}`, method: "get" });
export const previewAIForecastSeries = (data) =>
  request({
    url: `${admin}/forecast-series/preview`,
    method: "post",
    data: JSON.stringify(data),
    headers: { "Content-Type": "application/json" },
  });
export const createAIForecastSeries = (data) =>
  request({
    url: `${admin}/forecast-series`,
    method: "post",
    data: JSON.stringify(data),
    headers: { "Content-Type": "application/json" },
  });
export const revokeAIForecastSeries = (id, data) =>
  request({
    url: `${admin}/forecast-series/${encodeURIComponent(id)}/revoke`,
    method: "post",
    data,
  });
