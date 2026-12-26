import { ElMessage } from "element-plus";
import store from "@/store";

const identifiers = new Map([
  ["/doctor/medicalRecord", "uuid"],
  ["/inpatient/emr", "admission_id"],
  ["/inpatient/inpatientOrder", "admission_id"],
  ["/inpatient/nursingStation", "admission_id"],
  ["/lab/imaging", "imaging_order_id"],
  ["/lab/labResult", "id"],
  ["/pharmacy/dispense", "uuid"],
]);

let pending = null;

function clear(item) {
  if (!item || pending !== item) return;
  pending = null;
  item.stop();
  clearTimeout(item.timer);
}

// Only the next successful navigation can accept the handoff. Never put the
// patient's identifiers or medical information into URLs or browser storage.
export async function openCareItem(router, path, row) {
  clear(pending);
  const key = identifiers.get(path);
  const id = row?.[key];
  const token = store.getters["user/accessToken"];
  if (
    !key ||
    !token ||
    typeof id !== "string" ||
    !/^[\w-]{1,64}$/.test(id) ||
    !Number.isSafeInteger(row?.patient_id) ||
    row.patient_id < 1
  ) {
    ElMessage.warning("记录信息不完整，请刷新列表");
    return;
  }
  const item = {
    path,
    id,
    key,
    patient: row.patient_id,
    visit: row.registration_uuid,
    token,
    version: store.getters["user/authorization"]?.version,
  };
  pending = item;
  item.stop = router.afterEach((to, from, failure) => {
    if (failure) return;
    if (item.arrived || to.path !== path) clear(item);
    else item.arrived = true;
  });
  item.timer = setTimeout(() => clear(item), 60000);
  try {
    const failure = await router.push(path);
    if (failure) clear(item);
    return failure;
  } catch (error) {
    clear(item);
    throw error;
  }
}

// A paginated destination may not contain the record on its first page.
// Restrict the fresh query to the selected ID, then verify the returned row.
export function careItemParams(path) {
  const item = pending;
  if (
    !item?.arrived ||
    item.path !== path ||
    store.getters["user/accessToken"] !== item.token ||
    store.getters["user/authorization"]?.version !== item.version
  )
    return {};
  return { station_record_id: item.id };
}

// Always select the row returned by the destination's fresh, authorized query.
export function takeCareItem(path, rows) {
  const item = pending;
  if (!item?.arrived || item.path !== path) return null;
  clear(item);
  if (
    store.getters["user/accessToken"] !== item.token ||
    store.getters["user/authorization"]?.version !== item.version
  )
    return null;

  const matches = Array.isArray(rows) ? rows.filter((row) => row?.[item.key] === item.id) : [];
  const row = matches[0];
  if (
    matches.length !== 1 ||
    row.patient_id !== item.patient ||
    (path === "/doctor/medicalRecord" && row.registration_uuid !== item.visit)
  ) {
    ElMessage.warning("所选记录已变化，请重新选择");
    return null;
  }
  return row;
}
