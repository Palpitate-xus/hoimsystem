import { computed, ref, toRaw } from "vue";
import { useClinicalTrainingSession } from "./useClinicalTrainingSession";
import { trainingCanonical, trainingSame, trainingId } from "@/api/ai/clinicalTrainingCore";
import {
  getTrainingDirectory,
  verifyTrainingDirectory,
  getTrainingLesson,
  getTrainingLessonPart,
  verifyTrainingLessonMetadata,
  verifyTrainingLessonParts,
  getTrainingReview,
  getTrainingReviewPart,
  verifyTrainingReviewMetadata,
  verifyTrainingReviewPart,
  getTrainingReferenceCandidates,
  trainingReferenceCandidate,
  trainingRequestValid,
  createTrainingLesson,
  verifyTrainingLessonCreation,
  reviewTrainingLesson,
  revokeTrainingLesson,
  revokeTrainingReview,
  verifyTrainingRevocation,
} from "@/api/ai/clinicalTrainingSources";

export function useClinicalTrainingSources(props, emit) {
  const list = ref(null),
    kind = ref("lessons"),
    busy = ref(false),
    error = ref(""),
    detail = ref(null),
    parts = ref(null),
    reviewBody = ref(null),
    detailOpen = ref(false),
    form = ref(null),
    candidates = ref([]),
    ack = ref(null);
  let rows = new WeakMap(),
    flow = 0;
  function closeDetail() {
    flow++;
    busy.value = false;
    detailOpen.value = false;
    detail.value = null;
    parts.value = null;
    reviewBody.value = null;
  }
  function closeForm() {
    flow++;
    form.value = null;
    candidates.value = [];
    busy.value = false;
  }
  function reset() {
    closeDetail();
    closeForm();
    list.value = null;
    rows = new WeakMap();
    busy.value = false;
    error.value = "";
    ack.value = null;
    emit("invalidate");
  }
  const session = useClinicalTrainingSession(props, reset),
    allowed = computed(() => session.allowed.value && session.role.value === "super_admin");
  const current = (t, n) => allowed.value && session.current(t) && flow === n;
  async function directory(next = kind.value, page = 1) {
    session.advance();
    reset();
    kind.value = next;
    if (!allowed.value) return;
    const t = session.ticket(),
      n = flow;
    busy.value = true;
    try {
      const v = (await getTrainingDirectory(next, { page })).data;
      if (!current(t, n)) return;
      if (!verifyTrainingDirectory(v, next, { page })) throw new Error("完整技术目录无法核对");
      rows = new WeakMap(v.items.map((x) => [x, trainingCanonical(x)]));
      list.value = v;
    } catch (e) {
      if (current(t, n)) error.value = e.message || "当前治理目录不可读";
    } finally {
      if (current(t, n)) busy.value = false;
    }
  }
  async function inspect(row) {
    if (
      !allowed.value ||
      busy.value ||
      rows.get(toRaw(row)) !== trainingCanonical(row) ||
      kind.value === "submissions"
    )
      return;
    session.advance();
    closeDetail();
    const t = session.ticket(),
      n = flow;
    detailOpen.value = true;
    busy.value = true;
    try {
      const v = (
        await (kind.value === "lessons"
          ? getTrainingLesson(row.lesson_id)
          : getTrainingReview(row.review_id))
      ).data;
      if (!current(t, n) || !detailOpen.value) return;
      const valid =
        kind.value === "lessons"
          ? verifyTrainingLessonMetadata(v)
          : verifyTrainingReviewMetadata(v);
      if (!valid || !trainingSame(v, row))
        throw new Error("目录与完整当前技术头不同，请重新读取目录");
      detail.value = v;
    } catch (e) {
      if (current(t, n) && detailOpen.value) {
        closeDetail();
        error.value = e.message || "当前来源不可读";
      }
    } finally {
      if (current(t, n)) busy.value = false;
    }
  }
  async function readLesson(meta, t, n) {
    const loaded = Object.fromEntries(
      await Promise.all(
        ["private", "public", "references"].map(async (k) => [
          k,
          await getTrainingLessonPart(meta.lesson_id, k),
        ])
      )
    );
    if (!current(t, n)) return null;
    if (!(await verifyTrainingLessonParts(meta, loaded, { current: () => current(t, n) })))
      throw new Error("完整私有课程、无答案投影或全部参考摘要不同");
    return loaded;
  }
  async function expand() {
    if (!allowed.value || !detail.value || busy.value || !detailOpen.value) return;
    const t = session.ticket(),
      n = flow;
    busy.value = true;
    try {
      let lesson = detail.value,
        review = null;
      if (detail.value.review_id) {
        review = (await getTrainingReview(detail.value.review_id)).data;
        if (
          !current(t, n) ||
          !verifyTrainingReviewMetadata(review) ||
          !trainingSame(review, detail.value)
        )
          throw new Error("当前独立复核版本不同");
        lesson = (await getTrainingLesson(review.lesson_id)).data;
        if (
          !current(t, n) ||
          !verifyTrainingLessonMetadata(lesson) ||
          !verifyTrainingReviewMetadata(review, { lesson })
        )
          throw new Error("独立复核与原课程绑定不同");
      } else {
        lesson = (await getTrainingLesson(detail.value.lesson_id)).data;
        if (!current(t, n) || !trainingSame(lesson, detail.value))
          throw new Error("当前课程版本不同");
      }
      const loaded = await readLesson(lesson, t, n);
      if (!current(t, n) || !detailOpen.value || !loaded) return;
      let body = null;
      if (review) {
        body = await getTrainingReviewPart(review.review_id);
        if (
          !current(t, n) ||
          !(await verifyTrainingReviewPart(review, body, { lesson, current: () => current(t, n) }))
        )
          throw new Error("完整独立复核原文与SHA不同");
      }
      if (current(t, n) && detailOpen.value) {
        parts.value = loaded;
        reviewBody.value = body;
      }
    } catch (e) {
      if (current(t, n) && detailOpen.value) {
        parts.value = null;
        reviewBody.value = null;
        error.value = e.message || "完整原件或当前授权不可用";
      }
    } finally {
      if (current(t, n)) busy.value = false;
    }
  }
  async function beginCreate() {
    session.advance();
    closeForm();
    if (!allowed.value) return;
    const t = session.ticket(),
      n = flow;
    error.value = "";
    busy.value = true;
    try {
      const v = (await getTrainingReferenceCandidates()).data;
      if (!current(t, n)) return;
      if (!Array.isArray(v)) throw new Error("当前有限参考候选目录无效");
      candidates.value = v
        .filter(trainingReferenceCandidate)
        .map((v) => Object.freeze(structuredClone(v)));
      form.value = {
        kind: "create",
        body: {
          version_label: "",
          title: "",
          scenario_text: "",
          learning_objectives: [],
          questions: [],
          synthetic_material_declared: false,
        },
      };
    } catch (e) {
      if (current(t, n)) error.value = e.message || "当前候选不可读";
    } finally {
      if (current(t, n)) busy.value = false;
    }
  }
  function addQuestion() {
    if (!form.value || form.value.kind !== "create" || form.value.body.questions.length >= 64)
      return;
    form.value.body.questions.push({
      question_id: crypto.randomUUID(),
      selection: null,
      stem: "",
      options: [
        { option_id: crypto.randomUUID(), text: "" },
        { option_id: crypto.randomUUID(), text: "" },
      ],
      correct_option_ids: [],
      reviewed_rationale: "",
      reference_ids: [],
    });
  }
  function addOption(q) {
    if (q.options.length < 16) q.options.push({ option_id: crypto.randomUUID(), text: "" });
  }
  function beginReview() {
    if (
      !allowed.value ||
      busy.value ||
      !detail.value?.lesson_id ||
      detail.value.review_id ||
      detail.value.status !== "active" ||
      !parts.value
    )
      return;
    closeForm();
    const m = detail.value;
    form.value = {
      kind: "review",
      before: structuredClone(toRaw(m)),
      body: {
        expected_lesson_revision: m.revision,
        expected_private_sha256: m.private_hash,
        expected_public_sha256: m.public_hash,
        expected_references_sha256: m.references_hash,
        decision: null,
        synthetic_material_checked: false,
        answer_key_checked: false,
        reference_applicability_checked: false,
        model_processing_allowed: false,
        basis: "",
      },
    };
  }
  function beginRevoke() {
    if (!allowed.value || busy.value || !detail.value || detail.value.status === "revoked") return;
    closeForm();
    form.value = {
      kind: detail.value.review_id ? "revoke-review" : "revoke-lesson",
      before: structuredClone(toRaw(detail.value)),
      body: { revision: detail.value.revision, reason: "" },
    };
  }
  const formValid = computed(() => {
    const f = form.value;
    if (!f || !allowed.value || busy.value) return false;
    if (f.kind === "create")
      return (
        trainingRequestValid("TrainingLessonCreate", f.body) &&
        f.body.questions.every((q) =>
          q.reference_ids.every((id) => candidates.value.some((r) => r.document_id === id))
        )
      );
    if (f.kind === "review") return trainingRequestValid("TrainingLessonReview", f.body);
    return trainingRequestValid("TrainingSourceRevoke", f.body);
  });
  async function save() {
    if (!formValid.value) return;
    const f = structuredClone(toRaw(form.value)),
      body = structuredClone(toRaw(f.body)),
      t = session.ticket(),
      n = flow;
    busy.value = true;
    try {
      let result;
      if (f.kind === "create") {
        result = (await createTrainingLesson(body)).data;
        if (
          !current(t, n) ||
          !(await verifyTrainingLessonCreation(result, body, { current: () => current(t, n) }))
        )
          throw new Error("实际创建回执与完整原请求不同");
        const fresh = (await getTrainingLesson(result.lesson_id)).data;
        if (!current(t, n) || !trainingSame(result, fresh))
          throw new Error("独立GET与实际创建回执不同");
      } else if (f.kind === "review") {
        result = (await reviewTrainingLesson(f.before.lesson_id, body)).data;
        if (!current(t, n) || !verifyTrainingReviewMetadata(result, { lesson: f.before }))
          throw new Error("实际独立复核回执与原课程不同");
        const fresh = (await getTrainingReview(result.review_id)).data;
        if (!current(t, n) || !trainingSame(result, fresh))
          throw new Error("独立GET与复核回执不同");
        const literal = await getTrainingReviewPart(result.review_id);
        if (
          !current(t, n) ||
          !(await verifyTrainingReviewPart(result, literal, {
            lesson: f.before,
            current: () => current(t, n),
          })) ||
          !trainingSame(literal.value.proposal, body)
        )
          throw new Error("实际复核完整依据、决定或版本不同");
      } else {
        const kind = f.kind === "revoke-lesson" ? "lessons" : "reviews",
          id = kind === "lessons" ? f.before.lesson_id : f.before.review_id;
        result = (
          await (kind === "lessons"
            ? revokeTrainingLesson(id, body)
            : revokeTrainingReview(id, body))
        ).data;
        if (!current(t, n) || !verifyTrainingRevocation(f.before, result, kind, body.reason))
          throw new Error("实际撤回回执与原版本不同");
        const fresh = (await (kind === "lessons" ? getTrainingLesson(id) : getTrainingReview(id)))
          .data;
        if (!current(t, n) || !trainingSame(result, fresh))
          throw new Error("独立GET与撤回回执不同");
      }
      if (current(t, n)) {
        closeForm();
        closeDetail();
        ack.value = result;
        list.value = null;
        rows = new WeakMap();
        emit("source-changed");
        emit("invalidate");
      }
    } catch (e) {
      if (current(t, n)) {
        closeDetail();
        closeForm();
        error.value = e.message || "当前登记或治理未能核对";
        emit("invalidate");
      }
    } finally {
      if (current(t, n)) busy.value = false;
    }
  }
  return {
    list,
    kind,
    busy,
    error,
    detail,
    parts,
    reviewBody,
    detailOpen,
    form,
    candidates,
    ack,
    allowed,
    formValid,
    directory,
    inspect,
    expand,
    beginCreate,
    addQuestion,
    addOption,
    beginReview,
    beginRevoke,
    save,
    closeDetail,
    closeForm,
  };
}
