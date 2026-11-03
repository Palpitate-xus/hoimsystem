import {
  computed,
  inject,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  provide,
  shallowRef,
  unref,
  watch,
} from "vue";
import { useRoute } from "vue-router";
import { useStore } from "vuex";
import {
  cloneAssistantContext,
  createAssistantSession,
  sameAssistantContext,
} from "@/utils/aiAssistantSession.cjs";

const assistantKey = Symbol("workflow-ai-assistant");
const businessRoles = new Set([
  "super_admin",
  "admin",
  "director",
  "doctor",
  "nurse",
  "pharmacist",
  "patient",
  "guide",
  "lab_technician",
  "cashier",
]);
const preferredFeatures = [
  [/^\/doctor\/prescription/, "interaction_review"],
  [/^\/doctor\//, "record_quality"],
  [/^\/inpatient\/discharge/, "discharge_summary"],
  [/^\/inpatient\/nursingStation|^\/vitalsign\//, "handover_summary"],
  [/^\/inpatient\//, "patient_summary"],
  [/^\/pharmacy\//, "drug_comparison"],
  [/^\/lab\//, "patient_summary"],
  [/^\/patient\//, "preconsultation"],
  [/^\/report\//, "operations_qa"],
];

export function provideAiAssistant() {
  const route = useRoute();
  const store = useStore();
  const state = shallowRef(null);
  const session = createAssistantSession((value) => {
    state.value = value;
  });
  state.value = session.state;
  const workflow = shallowRef(null);
  let workflowOwner = null;
  let trigger = null;
  const available = computed(() => {
    if (!store.getters["user/accessToken"]) return false;
    if (!(store.getters["user/permissions"] || []).some((role) => businessRoles.has(role)))
      return false;
    const authorization = store.getters["user/authorization"];
    if (!authorization) return true;
    return (
      !authorization.denied_route_names.includes("AIWorkbench") &&
      authorization.permission_codes.includes("GET /api/ai/features") &&
      authorization.permission_codes.includes("POST /api/ai/runs")
    );
  });
  const host = {
    state,
    available,
    open(context, options = {}) {
      if (!available.value) return null;
      trigger = options.trigger || document.activeElement;
      const defaults = workflow.value || {
        initialFeature: preferredFeatures.find(([pattern]) => pattern.test(route.path))?.[1] || "",
      };
      return session.open(context || defaults);
    },
    close({ restoreFocus = false } = {}) {
      const previous = trigger;
      trigger = null;
      session.close();
      if (restoreFocus && previous?.isConnected) previous.focus({ preventScroll: true });
    },
    minimize: () => session.minimize(),
    restore: () => session.restore(),
    toggleExpanded: () => session.toggleExpanded(),
    invalidate: (generation) => session.invalidate(generation),
    setWorkflow(owner, context) {
      const next = context ? cloneAssistantContext(context) : null;
      if (workflowOwner === owner && sameAssistantContext(workflow.value, next)) return;
      if (state.value.context) host.close();
      workflowOwner = owner;
      workflow.value = next;
    },
    clearWorkflow(owner) {
      if (workflowOwner !== owner) return;
      workflowOwner = null;
      workflow.value = null;
    },
  };
  watch(
    () => route.fullPath,
    () => {
      host.close();
      workflowOwner = null;
      workflow.value = null;
    },
    { flush: "sync" }
  );
  watch(
    () => [
      store.getters["user/accessToken"],
      store.getters["user/username"],
      store.getters["user/permissions"],
      store.getters["user/authorization"],
    ],
    () => host.close(),
    { deep: true, flush: "sync" }
  );
  onBeforeUnmount(() => host.close());
  provide(assistantKey, host);
  return host;
}

export function useAiAssistant() {
  return inject(assistantKey, null);
}

export function useAiWorkflowContext(context) {
  const host = useAiAssistant();
  if (!host) return;
  const route = useRoute();
  const pagePath = route.path;
  const owner = Symbol("workflow-context");
  let active = true;
  const publish = () => {
    if (active && route.path === pagePath) host.setWorkflow(owner, unref(context));
  };
  watch(context, publish, { immediate: true, deep: true, flush: "sync" });
  watch(() => route.fullPath, publish, { flush: "post" });
  onActivated(() => {
    active = true;
    publish();
  });
  onDeactivated(() => {
    active = false;
    host.clearWorkflow(owner);
  });
  onBeforeUnmount(() => {
    active = false;
    host.clearWorkflow(owner);
  });
}
