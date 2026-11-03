import { aiError } from "@/utils/aiError.cjs";
import {
  computed,
  nextTick,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  reactive,
  watch,
} from "vue";
import { useClinicalTrainingSession } from "./useClinicalTrainingSession";
import {
  trainingCanonical,
  trainingDigest,
  trainingId,
  trainingKeys,
  trainingSame,
} from "@/api/ai/clinicalTrainingCore";
import {
  getTrainingPractice,
  getTrainingPublishedLesson,
  getTrainingPracticePart,
  verifyTrainingPracticeMetadata,
  verifyTrainingPublicPart,
  verifyTrainingPracticeParts,
} from "@/api/ai/clinicalTrainingSources";
import {
  trainingTaskSelectionValid,
  trainingTaskObjectives,
  getTrainingTaskFeatures,
  verifyTrainingFeature,
  getTrainingTaskDescriptor,
  verifyTrainingTaskDescriptor,
  createTrainingSharedTask,
  getTrainingSharedTask,
  verifyTrainingTaskMetadata,
  getTrainingTaskPart,
  verifyTrainingTaskParts,
  getTrainingTasks,
  verifyTrainingTaskDirectory,
  cancelTrainingSharedTask,
  verifyTrainingCancelAck,
  recordTrainingSharedTaskFeedback,
} from "@/api/ai/clinicalTrainingTasks";

export const trainingSubmissionReferencesValid = (v) =>
  v === null ||
  (trainingKeys(v, ["clinical_training_submission_id"]) &&
    trainingId(v.clinical_training_submission_id));
export function useClinicalTrainingAssistant(props, emit) {
  const v = reactive({
    feature: null,
    descriptor: null,
    selected: null,
    sourceHash: null,
    objective: "",
    run: null,
    parts: null,
    busy: false,
    error: "",
    configBusy: false,
    configError: "",
    history: null,
    previewOpen: false,
    partsOpen: false,
    feedbackOutcome: "",
    feedbackComment: "",
    feedbackAck: null,
    kept: true,
    practiceKey: 0,
  });
  let timer = null,
    flow = 0,
    configurationFlow = 0,
    resettingPractice = false;
  function stop() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }
  function clear({ selection = true, configuration = false } = {}) {
    flow++;
    stop();
    v.run = null;
    v.parts = null;
    v.busy = false;
    v.error = "";
    v.previewOpen = false;
    v.partsOpen = false;
    v.feedbackAck = null;
    v.feedbackComment = "";
    v.feedbackOutcome = "";
    if (selection) {
      v.selected = null;
      v.sourceHash = null;
      v.objective = "";
      emit("selection", null);
    }
    if (configuration) {
      configurationFlow++;
      v.feature = null;
      v.descriptor = null;
      v.history = null;
      v.configBusy = false;
      v.configError = "";
    }
    emit("run-change", null);
    emit("invalidate");
  }
  const session = useClinicalTrainingSession(props, () => clear({ configuration: true }));
  const authorized = computed(
    () =>
      session.allowed.value &&
      v.kept &&
      trainingSubmissionReferencesValid(props.initialReferences) &&
      (props.initialObjective === "" ||
        Object.hasOwn(trainingTaskObjectives, props.initialObjective))
  );
  const configured = computed(
    () =>
      authorized.value &&
      verifyTrainingFeature(v.feature) &&
      verifyTrainingTaskDescriptor(v.descriptor) &&
      v.feature.allowed_roles.includes(session.role.value)
  );
  const ready = computed(
    () =>
      configured.value &&
      v.feature.enabled &&
      v.feature.provider_configured &&
      v.feature.validation_status === "validated" &&
      trainingTaskSelectionValid({ ...v.selected, objective: v.objective })
  );
  const ticket = () => ({ session: session.ticket(), flow }),
    current = (t) => authorized.value && session.current(t.session) && flow === t.flow;
  function fail(e, t) {
    if (!current(t)) return;
    resettingPractice = true;
    v.practiceKey++;
    nextTick(() => {
      resettingPractice = false;
    });
    v.history = null;
    clear();
    v.error =
      e?.response?.status === 403
        ? "当前账户、来源或独立模型许可不可用，已清除旧任务正文。"
        : e?.response?.status === 409
          ? "当前来源、教学配置或任务锚已变化，请重新核对。"
          : aiError(e, "当前完整教学任务无法核对。").message;
  }
  async function configuration() {
    clear({ configuration: true });
    if (!authorized.value) return;
    const t = session.ticket(),
      version = ++configurationFlow,
      currentConfig = () => authorized.value && session.current(t) && version === configurationFlow;
    v.configBusy = true;
    try {
      const all = (await getTrainingTaskFeatures()).data;
      if (!currentConfig()) return;
      const rows = Array.isArray(all) ? all.filter((x) => x?.key === "clinical_training") : [];
      if (rows.length !== 1 || !verifyTrainingFeature(rows[0]))
        throw new Error("当前教学配置无法核对");
      const descriptor = (await getTrainingTaskDescriptor()).data;
      if (!currentConfig()) return;
      if (!verifyTrainingTaskDescriptor(descriptor)) throw new Error("教学讲解暂不可用");
      v.feature = rows[0];
      v.descriptor = descriptor;
    } catch (e) {
      if (currentConfig()) {
        v.feature = null;
        v.descriptor = null;
        v.configError = "AI讲解配置暂不可用，本地练习仍可使用。";
      }
    } finally {
      if (currentConfig()) v.configBusy = false;
    }
  }
  async function practiceSource(reference, t) {
    const meta = (await getTrainingPractice(reference.clinical_training_submission_id)).data;
    if (!current(t)) return null;
    if (
      !verifyTrainingPracticeMetadata(meta) ||
      meta.submission_id !== reference.clinical_training_submission_id
    )
      throw new Error("本人实际提交标识无法核对");
    const lesson = await getTrainingPublishedLesson(meta.review_id);
    if (!current(t)) return null;
    if (
      !(await verifyTrainingPublicPart(lesson, {
        reviewId: meta.review_id,
        lessonId: meta.lesson_id,
        current: () => current(t),
      }))
    )
      throw new Error("当前审核题面或版本不可读");
    const parts = Object.fromEntries(
      await Promise.all(
        ["submission", "feedback", "references"].map(async (k) => [
          k,
          await getTrainingPracticePart(meta.submission_id, k),
        ])
      )
    );
    if (!current(t)) return null;
    if (
      !(await verifyTrainingPracticeParts(meta, parts, {
        publicLesson: lesson.value,
        current: () => current(t),
      }))
    )
      throw new Error("本人提交、固定计数或完整参考无法核对");
    return {
      meta,
      source: {
        schema_version: "clinical_training_feedback_source_v1",
        source_id: meta.submission_id,
        lesson: lesson.value,
        submission: parts.submission.value,
        feedback: parts.feedback.value,
        references: parts.references.value,
        intended_use: "explain_actual_recorded_practice_not_patient_treatment_or_credentialing",
      },
    };
  }
  async function select(reference) {
    clear();
    if (!authorized.value || !trainingSubmissionReferencesValid(reference) || reference === null)
      return;
    const t = ticket();
    v.busy = true;
    try {
      const row = await practiceSource(reference, t);
      if (!row || !current(t)) return;
      const sha = await trainingDigest(row.source);
      if (current(t)) {
        v.selected = { clinical_training_submission_id: row.meta.submission_id };
        v.sourceHash = sha;
        v.objective = props.initialObjective || "";
        emit("selection", v.selected);
      }
    } catch (e) {
      fail(e, t);
    } finally {
      if (current(t)) v.busy = false;
    }
  }
  function practiceSelection(value) {
    if (resettingPractice) return;
    return select(value);
  }
  async function fullParts(meta, t) {
    if (!verifyTrainingTaskMetadata(meta) || meta.parts_state !== "available")
      throw new Error("当前任务仅有技术状态，不能读取练习正文");
    const parts = Object.fromEntries(
      await Promise.all(
        ["task", "source", "binding", "result"].map(async (name) => [
          name,
          await getTrainingTaskPart(meta.run_id, name),
        ])
      )
    );
    if (!current(t)) return null;
    if (!(await verifyTrainingTaskParts(meta, parts, { current: () => current(t) })))
      throw new Error("当前四分件或实际用量回执不一致");
    const latest = (await getTrainingSharedTask(meta.run_id)).data;
    if (!current(t)) return null;
    if (!verifyTrainingTaskMetadata(latest, { runId: meta.run_id }) || !trainingSame(latest, meta))
      throw new Error("任务状态在完整核对期间变化，请重新读取");
    return parts;
  }
  function accept(meta, t, expected = {}) {
    if (!verifyTrainingTaskMetadata(meta, expected)) throw new Error("原任务ID或教学绑定无法核对");
    if (!current(t)) return false;
    v.parts = null;
    v.partsOpen = false;
    v.run = meta;
    emit("run-change", meta);
    return true;
  }
  function poll(t, id, binding) {
    if (!current(t) || !["queued", "running"].includes(v.run?.status)) return;
    timer = setTimeout(async () => {
      timer = null;
      try {
        const meta = (await getTrainingSharedTask(id)).data;
        if (!current(t)) return;
        if (
          !verifyTrainingTaskMetadata(meta, { runId: id }) ||
          !trainingSame(meta.binding, binding)
        )
          throw new Error("原任务当前来源锚已不同");
        accept(meta, t, { runId: id });
        if (meta.status === "succeeded") {
          const parts = await fullParts(meta, t);
          if (parts && current(t)) {
            v.parts = parts;
            v.partsOpen = true;
          }
        } else poll(t, id, binding);
      } catch (e) {
        fail(e, t);
      }
    }, 1500);
  }
  async function generate(preview = false) {
    if (
      v.busy ||
      !(preview
        ? configured.value &&
          session.role.value === "super_admin" &&
          trainingTaskSelectionValid({ ...v.selected, objective: v.objective })
        : ready.value)
    )
      return;
    const selection = { ...v.selected, objective: v.objective },
      expectedHash = v.sourceHash;
    clear({ selection: false });
    const t = ticket();
    v.busy = true;
    try {
      const original = await practiceSource(selection, t);
      if (!original || !current(t)) return;
      if ((await trainingDigest(original.source)) !== expectedHash)
        throw new Error("已选本人提交的完整来源变化");
      const all = (await getTrainingTaskFeatures()).data;
      if (!current(t)) return;
      const rows = Array.isArray(all) ? all.filter((x) => x?.key === "clinical_training") : [];
      if (rows.length !== 1 || !verifyTrainingFeature(rows[0]) || !trainingSame(rows[0], v.feature))
        throw new Error("当前教学模型配置已变化，请重新读取");
      const ack = (await createTrainingSharedTask(selection, { preview })).data;
      if (!current(t)) return;
      if (
        !verifyTrainingTaskMetadata(ack, {
          submissionId: selection.clinical_training_submission_id,
          objective: selection.objective,
        }) ||
        ack.binding === null ||
        ack.binding.source_projection_hash !== expectedHash ||
        ack.preview !== preview
      )
        throw new Error("实际任务回执与所选完整练习不同");
      const meta = (await getTrainingSharedTask(ack.run_id)).data;
      if (!current(t)) return;
      if (!trainingSame(meta.binding, ack.binding) || meta.preview !== preview)
        throw new Error("同ID独立GET与创建锚不同");
      if (
        !accept(meta, t, {
          runId: ack.run_id,
          submissionId: selection.clinical_training_submission_id,
          objective: selection.objective,
        })
      )
        return;
      if (meta.status === "succeeded" && meta.parts_state === "available") {
        const parts = await fullParts(meta, t);
        if (parts && current(t)) {
          v.parts = parts;
          v.partsOpen = true;
        }
      } else poll(t, ack.run_id, ack.binding);
    } catch (e) {
      fail(e, t);
    } finally {
      if (current(t)) v.busy = false;
    }
  }
  async function openRun(id) {
    clear({ selection: false });
    if (!authorized.value || !trainingId(id)) return;
    const t = ticket();
    v.busy = true;
    try {
      const meta = (await getTrainingSharedTask(id)).data;
      if (!current(t)) return;
      if (!accept(meta, t, { runId: id })) return;
      if (meta.parts_state === "available" && meta.status === "succeeded") {
        const parts = await fullParts(meta, t);
        if (parts && current(t)) {
          v.parts = parts;
          v.partsOpen = true;
        }
      } else poll(t, id, meta.binding);
    } catch (e) {
      fail(e, t);
    } finally {
      if (current(t)) v.busy = false;
    }
  }
  async function openParts() {
    if (!authorized.value || v.busy || v.run?.parts_state !== "available") return;
    stop();
    v.parts = null;
    v.partsOpen = true;
    const id = v.run.run_id,
      t = ticket();
    v.busy = true;
    try {
      const meta = (await getTrainingSharedTask(id)).data;
      if (!current(t) || !v.partsOpen) return;
      if (
        !verifyTrainingTaskMetadata(meta, { runId: id }) ||
        !trainingSame(meta.binding, v.run.binding)
      )
        throw new Error("当前任务身份或来源锚已变化");
      const parts = await fullParts(meta, t);
      if (current(t) && v.partsOpen && parts) {
        v.run = meta;
        v.parts = parts;
      }
    } catch (e) {
      fail(e, t);
    } finally {
      if (current(t)) v.busy = false;
    }
  }
  function closeParts() {
    flow++;
    stop();
    v.partsOpen = false;
    v.parts = null;
    v.busy = false;
    v.feedbackComment = "";
    v.feedbackOutcome = "";
  }
  async function history(page = 1) {
    clear({ selection: false });
    if (!authorized.value) return;
    const t = ticket();
    v.busy = true;
    try {
      const row = (
        await getTrainingTasks({
          submissionId: v.selected?.clinical_training_submission_id ?? null,
          page,
        })
      ).data;
      if (!current(t)) return;
      if (!verifyTrainingTaskDirectory(row, { page })) throw new Error("独立教学任务目录无法核对");
      v.history = row;
    } catch (e) {
      fail(e, t);
    } finally {
      if (current(t)) v.busy = false;
    }
  }
  async function cancel() {
    if (
      !authorized.value ||
      session.role.value !== "super_admin" ||
      !["queued", "running"].includes(v.run?.status) ||
      v.busy
    )
      return;
    const id = v.run.run_id;
    closeParts();
    const t = ticket();
    v.busy = true;
    try {
      const ack = (await cancelTrainingSharedTask(id)).data;
      if (!current(t)) return;
      if (!verifyTrainingCancelAck(ack, { runId: id })) throw new Error("实际停止回执无法核对");
      const meta = (await getTrainingSharedTask(id)).data;
      accept(meta, t, { runId: id });
    } catch (e) {
      fail(e, t);
    } finally {
      if (current(t)) v.busy = false;
    }
  }
  async function feedback() {
    if (
      !authorized.value ||
      v.busy ||
      v.run?.status !== "succeeded" ||
      !v.parts ||
      !["accepted", "rejected", "modified"].includes(v.feedbackOutcome)
    )
      return;
    const id = v.run.run_id,
      t = ticket(),
      body = { outcome: v.feedbackOutcome, comment: v.feedbackComment };
    v.busy = true;
    try {
      const meta = (await getTrainingSharedTask(id)).data;
      if (!current(t)) return;
      if (
        !verifyTrainingTaskMetadata(meta, { runId: id }) ||
        !trainingSame(meta.binding, v.run.binding)
      )
        throw new Error("当前任务或复核绑定已变化");
      const parts = await fullParts(meta, t);
      if (!parts || !current(t) || meta.status !== "succeeded") return;
      const ack = (await recordTrainingSharedTaskFeedback(id, body)).data;
      if (!current(t)) return;
      if (!trainingKeys(ack, ["feedback_id"]) || !trainingId(ack.feedback_id))
        throw new Error("实际人工复核回执无法核对");
      v.feedbackAck = ack;
      v.parts = parts;
    } catch (e) {
      fail(e, t);
    } finally {
      if (current(t)) v.busy = false;
    }
  }
  watch(
    () => (authorized.value ? session.ticket().identity : null),
    (value) => {
      if (value !== null) configuration();
    },
    { immediate: true, flush: "post" }
  );
  const refs = computed(() => {
    try {
      return trainingCanonical(props.initialReferences ?? null);
    } catch {
      return "invalid";
    }
  });
  watch([refs, () => props.initialObjective], () => clear(), { flush: "sync" });
  watch(
    () => v.objective,
    () => {
      clear({ selection: false });
    },
    { flush: "sync" }
  );
  onActivated(() => {
    v.kept = true;
  });
  onDeactivated(() => {
    v.kept = false;
    clear({ configuration: true });
  });
  onBeforeUnmount(() => clear({ configuration: true }));
  return {
    v,
    session,
    authorized,
    configured,
    ready,
    configuration,
    select,
    practiceSelection,
    generate,
    history,
    openRun,
    openParts,
    closeParts,
    cancel,
    feedback,
    clear,
  };
}
