import { computed, ref } from "vue";

// Each table and remote picker owns its request counter. Only the current
// response may update rows, failure feedback or the loading indicator.
function useDirectoryQuery(load, failureText) {
  const rows = ref([]);
  const total = ref(0);
  const loading = ref(false);
  const error = ref("");
  let sequence = 0;

  async function query(keyword, pagination) {
    const current = ++sequence;
    loading.value = true;
    error.value = "";
    try {
      const response = await load(keyword, pagination);
      if (current !== sequence) return;
      rows.value = response.data || [];
      total.value = response.total ?? rows.value.length;
    } catch {
      if (current !== sequence) return;
      rows.value = [];
      total.value = 0;
      error.value = failureText;
    } finally {
      if (current === sequence) loading.value = false;
    }
  }

  return { rows, total, loading, error, query };
}

export function useDirectory(load) {
  const {
    rows: list,
    total,
    loading,
    error: listError,
    query,
  } = useDirectoryQuery(load, "查询失败，请重新搜索");
  const searchQuery = ref("");
  const appliedSearch = ref("");
  const currentPage = ref(1);
  const pageSize = ref(10);

  function fetchList() {
    return query(appliedSearch.value, { page: currentPage.value, page_size: pageSize.value });
  }

  function search() {
    appliedSearch.value = searchQuery.value;
    currentPage.value = 1;
    return fetchList();
  }

  function changePage(value) {
    if (value === currentPage.value) return;
    currentPage.value = value;
    return fetchList();
  }

  function changePageSize(value) {
    if (value === pageSize.value) return;
    pageSize.value = value;
    currentPage.value = 1;
    return fetchList();
  }

  return {
    list,
    total,
    loading,
    listError,
    searchQuery,
    appliedSearch,
    currentPage,
    pageSize,
    fetchList,
    search,
    changePage,
    changePageSize,
  };
}

export function useDirectoryPicker(load) {
  const { rows, loading, error, query } = useDirectoryQuery(load, "查询失败，请重新输入搜索");
  const selected = ref(null);
  const options = computed(() => {
    if (error.value) return [];
    const item = selected.value;
    if (!item || rows.value.some((row) => row.id === item.id)) return rows.value;
    return [item, ...rows.value];
  });

  function remember(id) {
    selected.value = options.value.find((item) => item.id === id) || null;
  }

  function search(keyword = "") {
    return query(keyword, { page: 1, page_size: 20 });
  }

  return { selected, options, loading, error, remember, search };
}
