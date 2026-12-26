import { computed, nextTick, onActivated, onDeactivated, onMounted, ref, watch } from "vue";
import { useStore } from "vuex";
import { ElMessage } from "element-plus";
import { getInpatientList } from "@/api/admission";
import { filterInpatients } from "@/utils/inpatientSearch.cjs";
import { takeCareItem } from "./careItem";

export function useAdmissionSelection(path) {
  const store = useStore();
  const active = ref(false);
  const patientTable = ref(null);
  const patientKeyword = ref("");
  const inpatients = ref([]);
  const currentPatient = ref(null);
  const authorization = computed(() => store.getters["user/authorization"]);
  const canReadInpatients = computed(
    () =>
      authorization.value?.permission_codes?.includes("GET /api/admission/getInpatientList") ===
      true
  );
  const filteredInpatients = computed(() =>
    filterInpatients(inpatients.value, patientKeyword.value)
  );

  function onPatientSelect(row) {
    if (
      row?.patient_id &&
      row.admission_id &&
      canReadInpatients.value &&
      inpatients.value.includes(row)
    ) {
      currentPatient.value = row;
    }
  }

  // A fresh directory is required on entry and after every authorization change.
  watch(
    [
      active,
      () => store.getters["user/accessToken"],
      () => authorization.value?.version,
      canReadInpatients,
    ],
    async ([visible, token], _, onCleanup) => {
      let stale = false;
      onCleanup(() => {
        stale = true;
      });
      currentPatient.value = null;
      patientKeyword.value = "";
      inpatients.value = [];
      if (!visible || !token || !canReadInpatients.value) return;

      try {
        const { data } = await getInpatientList({});
        if (stale) return;
        inpatients.value = data || [];
        const row = takeCareItem(path, inpatients.value);
        if (!row || patientKeyword.value) return;
        patientKeyword.value = row.admission_no || "";
        await nextTick();
        if (!stale && !currentPatient.value) patientTable.value?.setCurrentRow(row);
      } catch (error) {
        if (!stale) ElMessage.error(error?.msg || "在院患者加载失败");
      }
    },
    { flush: "sync" }
  );
  const activate = () => {
    active.value = true;
  };
  onMounted(activate);
  onActivated(activate);
  onDeactivated(() => {
    active.value = false;
  });

  return {
    patientTable,
    canReadInpatients,
    patientKeyword,
    filteredInpatients,
    currentPatient,
    onPatientSelect,
  };
}

export function belongsToAdmission(row, patient) {
  return (
    !!patient && row?.admission_id === patient.admission_id && row.patient_id === patient.patient_id
  );
}

// Every panel owns its request counter. Selecting A, B and then A again must
// discard the first response even though the admission id is identical.
export function useAdmissionRows(currentPatient, request) {
  const rows = ref([]);
  const loading = ref(false);
  let version = 0;

  async function load() {
    const current = ++version;
    const patient = currentPatient.value;
    if (!patient) {
      loading.value = false;
      return;
    }
    loading.value = true;
    try {
      const { data } = await request({ admission_id: patient.admission_id });
      if (version === current)
        rows.value = (data || []).filter((row) => belongsToAdmission(row, patient));
    } catch {
      // API errors are reported by the request layer.
      if (version === current) rows.value = [];
    } finally {
      if (version === current) loading.value = false;
    }
  }

  watch(
    currentPatient,
    () => {
      rows.value = [];
      load();
    },
    { flush: "sync" }
  );
  return { rows, loading, load };
}
