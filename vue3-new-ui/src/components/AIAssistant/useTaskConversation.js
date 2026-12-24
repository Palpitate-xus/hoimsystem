import { computed, nextTick, ref, watch } from "vue";
import { noticeText } from "@/utils/noticeText.cjs";
import { canDiscuss, composeQuestion, suggestTask, taskPrompts } from "./taskGuide";

export function useTaskConversation({
  feature,
  patientId,
  encounterRef,
  features,
  input,
  question,
  run,
  requestIssue,
  submitting,
  busy,
  submit,
  disabledReason,
  documentDraft,
  enabled,
  preview,
  extraInput,
}) {
  const composer = ref(null);
  const feed = ref(null);
  const quote = ref(null);
  const previous = ref([]);
  const sent = ref(null);
  let generation = 0;
  const active = computed(
    () => enabled.value && canDiscuss(feature.value) && !preview.value && !extraInput.value
  );
  const canQuote = computed(
    () =>
      active.value &&
      !documentDraft.value &&
      run.value?.status === "succeeded" &&
      !run.value.preview &&
      run.value.feature_key === feature.value.key &&
      (run.value.patient_id ?? null) === (patientId.value ?? null) &&
      (run.value.encounter_ref || "") === (encounterRef.value || "") &&
      sent.value?.id === run.value.run_id &&
      !submitting.value &&
      !requestIssue.value
  );
  const prompts = computed(() => {
    if (!enabled.value) return [];
    const draft = question.value.trimEnd();
    return taskPrompts(feature.value).filter(
      (text) => !draft.includes(text) && draft.length + text.length + 1 <= 12000
    );
  });
  const suggestion = computed(() => {
    if (!active.value || quote.value || submitting.value || busy.value || requestIssue.value)
      return;
    return suggestTask(question.value, feature.value, features.value, input.value);
  });

  function reset() {
    generation++;
    quote.value = null;
    sent.value = null;
    previous.value = [];
  }

  function startPrompt(text) {
    if (!prompts.value.includes(text)) return;
    const draft = question.value.trimEnd();
    question.value = draft ? draft + "\n" + text : text;
    nextTick(() => composer.value?.focus());
  }

  function attach(title, text) {
    if (!canQuote.value || !text?.trim()) return;
    quote.value = { title, text, id: run.value.run_id };
    nextTick(() => composer.value?.focus());
  }

  function scrollToReply() {
    nextTick(() => {
      const node = feed.value?.querySelector(".current-reply");
      if (!node || !enabled.value) return;
      const container = feed.value;
      container.scrollTop +=
        node.getBoundingClientRect().top - container.getBoundingClientRect().top - 12;
    });
  }

  async function send() {
    if (disabledReason.value || submitting.value || busy.value) return;
    if (!active.value) return submit();
    const ticket = generation;
    const draft = question.value;
    const attached = quote.value;
    if (attached && run.value && (!canQuote.value || attached.id !== run.value.run_id)) return;
    const lastRun = run.value;
    const lastSent = sent.value;
    const prompt = composeQuestion(draft, attached);
    if (prompt.length > 12000) return;
    await submit(prompt);
    if (ticket !== generation || !run.value || requestIssue.value || lastRun === run.value) return;
    if (lastSent && lastRun?.status === "succeeded" && lastSent.id === lastRun.run_id) {
      const summary = documentDraft.value ? "" : noticeText(lastRun.result?.summary);
      previous.value = [...previous.value.slice(-3), { ...lastSent, summary }];
    }
    sent.value = {
      id: run.value.run_id,
      text: draft.trim() || feature.value.name,
      reference: attached?.title,
    };
    if (question.value === draft) question.value = "";
    quote.value = null;
    scrollToReply();
  }

  watch([preview, extraInput], reset, { flush: "sync" });
  watch(requestIssue, (issue) => {
    if ([401, 403].includes(issue?.status)) reset();
    if (issue) scrollToReply();
  });
  watch(
    () => run.value?.status,
    (status) => {
      if (status && !["queued", "running"].includes(status)) scrollToReply();
    }
  );

  return {
    composer,
    feed,
    quote,
    previous,
    sent,
    active,
    canQuote,
    prompts,
    suggestion,
    reset,
    startPrompt,
    attach,
    send,
    scrollToReply,
  };
}
