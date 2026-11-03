import { computed, onBeforeUnmount, onDeactivated, watch } from "vue";
import { useStore } from "vuex";
import { trainingStaffRoles } from "@/api/ai/clinicalTrainingSources";
import { trainingCanonical, trainingScalar } from "@/api/ai/clinicalTrainingCore";
export function useClinicalTrainingSession(props, clear) {
  const store = useStore();
  let epoch = 0;
  const role = computed(
      () =>
        ["super_admin", "admin", "director", "doctor", "nurse", "pharmacist"].find((r) =>
          store.state.user?.permissions?.includes(r)
        ) ?? null
    ),
    allowed = computed(
      () =>
        props.active !== false &&
        trainingScalar(store.state.user?.accessToken) &&
        store.state.user.accessToken.length > 0 &&
        trainingScalar(store.state.user?.username) &&
        store.state.user.username.length > 0 &&
        trainingStaffRoles.includes(role.value) &&
        (!props.governance || role.value === "super_admin")
    ),
    identity = computed(() =>
      trainingCanonical([
        store.state.user?.accessToken ?? null,
        store.state.user?.username ?? null,
        store.state.user?.permissions ?? null,
        props.active,
        props.governance ?? false,
        props.configRevision ?? null,
      ])
    );
  function advance() {
    epoch++;
  }
  function invalidate() {
    advance();
    clear();
  }
  watch(identity, invalidate, { flush: "sync" });
  onDeactivated(invalidate);
  onBeforeUnmount(invalidate);
  return {
    store,
    role,
    allowed,
    advance,
    invalidate,
    ticket: () => ({ epoch, identity: identity.value }),
    current: (t) => allowed.value && t.epoch === epoch && t.identity === identity.value,
  };
}
