import { computed, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import { useRouter } from "vue-router";
import { useStore } from "vuex";
import { matchesSearch } from "@/utils/search.cjs";

const pageSize = 40;

// Admission and imaging APIs return the authorized list. The other worklists
// search on the server so a match outside the first page can still be opened.
export function useStationQueue(station, current, site) {
  const store = useStore();
  const router = useRouter();
  const token = computed(() => store.getters["user/accessToken"]);
  const access = computed(() => store.getters["user/authorization"]);
  const canEnter = computed(() => {
    const codes = access.value?.permission_codes;
    return (
      Boolean(token.value) &&
      Array.isArray(codes) &&
      codes.includes("APP " + site) &&
      codes.includes(station.source)
    );
  });
  const canBoard = computed(
    () => canEnter.value && access.value.permission_codes.includes("GET /api/station/board")
  );
  const items = shallowRef([]);
  const keyword = ref("");
  const group = ref("");
  const limit = ref(pageSize);
  const loading = ref(false);
  const failed = ref(false);
  const total = ref(0);
  const page = ref(1);
  const pages = computed(() => Math.ceil(total.value / pageSize));
  let timer;
  let request = 0;

  const counts = computed(() => {
    const totals = new Map();
    for (const item of items.value) {
      const name = item.group || item.status;
      if (name) totals.set(name, 1 + (totals.get(name) || 0));
    }
    return totals;
  });
  const groups = computed(
    () => station.groups || (counts.value.size > 1 ? [...counts.value.keys()] : [])
  );
  const filtered = computed(() =>
    station.paged
      ? items.value
      : items.value.filter(
          (item) =>
            (!group.value || (item.group || item.status) === group.value) &&
            matchesSearch(keyword.value, [
              item.title,
              item.caption,
              item.status,
              ...item.facts.map(([, value]) => value),
            ])
        )
  );

  function resetFilters() {
    keyword.value = "";
    group.value = "";
  }

  function invalidate() {
    clearTimeout(timer);
    request++;
    current.value = null;
    items.value = [];
    failed.value = false;
    loading.value = false;
    total.value = 0;
    limit.value = pageSize;
  }

  async function load(target = 1) {
    invalidate();
    const id = request;
    if (!token.value || !access.value) return;
    if (!canEnter.value) return router.replace("/401");
    page.value = target;
    loading.value = true;
    try {
      const params = { page: target, page_size: pageSize };
      if (group.value && station.paged) params.station_status = station.groups.indexOf(group.value);
      const response = await station.load(keyword.value.trim(), params);
      if (id !== request) return;
      if (!Array.isArray(response.data)) throw new Error("工作列表格式异常");
      items.value = response.data.map((row) => ({ ...station.describe(row), row }));
      total.value = response.total ?? items.value.length;
      if (target > 1 && target > pages.value) return load(Math.max(1, pages.value));
    } catch {
      if (id === request) failed.value = true;
    } finally {
      if (id === request) loading.value = false;
    }
  }

  watch(
    [keyword, group],
    ([term], [previous]) => {
      if (station.paged) {
        invalidate();
        loading.value = true;
        timer = setTimeout(() => load(), term && term !== previous ? 250 : 0);
      } else {
        limit.value = pageSize;
        if (current.value && !filtered.value.includes(current.value)) current.value = null;
      }
    },
    { flush: "sync" }
  );

  watch(
    [access, token, canEnter],
    () => {
      resetFilters();
      load();
    },
    { immediate: true, flush: "sync" }
  );
  onBeforeUnmount(() => {
    clearTimeout(timer);
    request++;
  });
  return {
    canEnter,
    canBoard,
    items,
    keyword,
    group,
    limit,
    page,
    pages,
    total,
    counts,
    groups,
    filtered,
    loading,
    failed,
    load,
    resetFilters,
  };
}
