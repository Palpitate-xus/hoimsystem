import request from "@/utils/request";
import {
  trainingCanonical as canonical,
  trainingDigest as digest,
  trainingTextHash as textHash,
  trainingBytes as bytes,
  trainingId as id,
  trainingHash as hash,
  trainingKeys as keys,
  trainingSame as same,
  trainingPositive as positive,
  trainingClock as clock,
  trainingSchema as schema,
  trainingWhole as whole,
  trainingFixed as policy,
  trainingPick as pick,
  trainingScalar as scalar,
  decodeTrainingPart,
  decodeTrainingResponse,
  parseTrainingJson,
} from "./clinicalTrainingCore";
export { trainingFormSchema as clinicalTrainingFormSchema } from "./clinicalTrainingCore";
export const trainingStaffRoles = Object.freeze([...policy.staff_roles]);
const BASE = "/ai/clinical-training",
  HEADER = policy.headers,
  nullable = (v, f) => v === null || f(v),
  bounded = (v, n) => Number.isSafeInteger(v) && v >= 1 && v <= n,
  distinct = (a) => Array.isArray(a) && new Set(a).size === a.length;
function state(v, initial, at) {
  if (
    !positive(v.creation_event_id) ||
    !["active", "published", "rejected", "revoked"].includes(v.status)
  )
    return false;
  if (v.status === initial)
    return (
      v.revision === 1 &&
      v.revoked_by === null &&
      v.revoked_at === null &&
      v.revocation_event_id === null &&
      v.revoke_reason === ""
    );
  return (
    v.status === "revoked" &&
    v.revision === 2 &&
    positive(v.revoked_by) &&
    clock(v.revoked_at) &&
    v.revoked_at >= at &&
    positive(v.revocation_event_id) &&
    v.revocation_event_id !== v.creation_event_id &&
    scalar(v.revoke_reason) &&
    Array.from(v.revoke_reason).length >= 1 &&
    Array.from(v.revoke_reason).length <= 1000
  );
}
export function verifyTrainingLessonMetadata(v) {
  try {
    return (
      keys(v, [
        ...HEADER.clinical_training_registry.ORIGIN_COLUMNS,
        ...HEADER.clinical_training_registry.STATE_COLUMNS,
      ]) &&
      id(v.lesson_id) &&
      v.schema_version === "clinical_training_private_lesson_v1" &&
      [v.title, v.version_label].every(
        (x) => scalar(x) && Array.from(x).length >= 1 && Array.from(x).length <= 300
      ) &&
      positive(v.created_by) &&
      ["private", "public", "references"].every(
        (k) => hash(v[k + "_hash"]) && bounded(v[k + "_bytes"], 8388608)
      ) &&
      hash(v.reference_ids_hash) &&
      hash(v.reference_state_hash) &&
      bounded(v.reference_ids_bytes, 131072) &&
      v.author_role === "super_admin" &&
      nullable(v.author_epoch, clock) &&
      clock(v.created_at) &&
      state(v, "active", v.created_at)
    );
  } catch {
    return false;
  }
}
export function verifyTrainingReviewMetadata(v, { lesson = null } = {}) {
  try {
    return (
      keys(v, [
        ...HEADER.clinical_training_reviews.ORIGIN_COLUMNS,
        ...HEADER.clinical_training_registry.STATE_COLUMNS,
      ]) &&
      id(v.review_id) &&
      id(v.lesson_id) &&
      ["private", "public", "references"].every((k) => hash(v["lesson_" + k + "_hash"])) &&
      hash(v.review_hash) &&
      positive(v.reviewed_by) &&
      v.reviewer_role === "super_admin" &&
      nullable(v.reviewer_epoch, clock) &&
      clock(v.reviewed_at) &&
      ["published", "rejected"].includes(v.review_decision) &&
      HEADER.clinical_training_reviews.FLAGS.every((k) => v[k] === 0 || v[k] === 1) &&
      (v.review_decision === "published"
        ? HEADER.clinical_training_reviews.FLAGS.slice(0, 3).every((k) => v[k] === 1)
        : v.model_processing_allowed === 0) &&
      state(v, v.review_decision, v.reviewed_at) &&
      (lesson === null ||
        (verifyTrainingLessonMetadata(lesson) &&
          v.lesson_id === lesson.lesson_id &&
          v.reviewed_by !== lesson.created_by &&
          v.creation_event_id !== lesson.creation_event_id &&
          v.reviewed_at >= lesson.created_at &&
          ["private", "public", "references"].every(
            (k) => v["lesson_" + k + "_hash"] === lesson[k + "_hash"]
          )))
    );
  } catch {
    return false;
  }
}
export function verifyTrainingPracticeMetadata(
  v,
  { directory = false, reviewId = null, lessonId = null } = {}
) {
  try {
    return (
      keys(v, [
        "submission_id",
        "review_id",
        "lesson_id",
        "submitted_at",
        "creation_event_id",
        "record_kind",
        "model_attempted",
        "assessment_claim",
        ...(directory ? ["requested_by"] : []),
      ]) &&
      ["submission_id", "review_id", "lesson_id"].every((k) => id(v[k])) &&
      clock(v.submitted_at) &&
      positive(v.creation_event_id) &&
      v.record_kind === "server_recorded_deterministic_practice" &&
      v.model_attempted === false &&
      v.assessment_claim === "practice_record_only_not_clinical_competence_or_credential" &&
      (!directory || positive(v.requested_by)) &&
      (reviewId === null || v.review_id === reviewId) &&
      (lessonId === null || v.lesson_id === lessonId)
    );
  } catch {
    return false;
  }
}
export function verifyTrainingPublishedRow(v) {
  return (
    keys(v, [
      "review_id",
      "lesson_id",
      "title",
      "version_label",
      "public_source_sha256",
      "model_processing_allowed",
    ]) &&
    id(v.review_id) &&
    id(v.lesson_id) &&
    hash(v.public_source_sha256) &&
    typeof v.model_processing_allowed === "boolean" &&
    [v.title, v.version_label].every(
      (x) => scalar(x) && Array.from(x).length >= 1 && Array.from(x).length <= 300
    )
  );
}
export function verifyTrainingDirectory(v, kind, { page = 1, size = 20 } = {}) {
  try {
    const test = {
        lessons: verifyTrainingLessonMetadata,
        reviews: verifyTrainingReviewMetadata,
        published: verifyTrainingPublishedRow,
        submissions: (x) => verifyTrainingPracticeMetadata(x, { directory: true }),
        "own-submissions": (x) => verifyTrainingPracticeMetadata(x, { directory: true }),
      }[kind],
      key = {
        lessons: "lesson_id",
        reviews: "review_id",
        published: "review_id",
        submissions: "submission_id",
        "own-submissions": "submission_id",
      }[kind];
    return (
      !!test &&
      keys(v, ["items", "page", "size", "has_more", "next_page", "pagination_basis"]) &&
      bounded(page, 100000) &&
      bounded(size, 50) &&
      v.page === page &&
      v.size === size &&
      typeof v.has_more === "boolean" &&
      v.next_page === (v.has_more ? page + 1 : null) &&
      v.pagination_basis === "current_opaque_candidates_not_inferred_total" &&
      Array.isArray(v.items) &&
      v.items.length <= size &&
      distinct(v.items.map((x) => x[key])) &&
      v.items.every((x) => test(x)) &&
      whole(v, 1048576)
    );
  } catch {
    return false;
  }
}
function questions(v, privateMode = false) {
  if (
    !Array.isArray(v.questions) ||
    !distinct(v.questions.map((q) => q.question_id)) ||
    !distinct(v.questions.flatMap((q) => q.options.map((o) => o.option_id)))
  )
    return false;
  return v.questions.every(
    (q) =>
      distinct(q.options.map((o) => o.option_id)) &&
      (!privateMode ||
        (distinct(q.correct_option_ids) &&
          q.correct_option_ids.every((x) => q.options.some((o) => o.option_id === x)) &&
          (q.selection !== "single" || q.correct_option_ids.length === 1) &&
          distinct(q.reference_ids)))
  );
}
export function projectTrainingLesson(v) {
  if (
    !schema("PrivateTrainingLesson", v) ||
    !clock(v.created_at) ||
    !questions(v, true) ||
    !whole(v)
  )
    return null;
  return {
    schema_version: "clinical_training_public_lesson_v1",
    ...pick(v, ["lesson_id", "version_label", "title", "scenario_text", "learning_objectives"]),
    questions: v.questions.map((q) => pick(q, ["question_id", "selection", "stem", "options"])),
    intended_use: v.intended_use,
    answer_visibility: "released_feedback_only_after_server_authorized_submission",
  };
}
function partValid(p) {
  return (
    keys(p, ["raw", "value", "wire"]) &&
    keys(p.wire, ["parts_wire", "public_source_sha256", "review_id"]) &&
    p.wire.parts_wire === "canonical_json_body_no_envelope" &&
    same(decodeTrainingPart(p.raw).value, p.value) &&
    canonical(p.value) === p.raw
  );
}
export async function verifyTrainingPublicPart(
  p,
  { reviewId, lessonId = null, publicHash = null, current = () => true } = {}
) {
  try {
    return (
      current() &&
      id(reviewId) &&
      partValid(p) &&
      schema("PublicTrainingLesson", p.value) &&
      questions(p.value) &&
      p.wire.review_id === reviewId &&
      hash(p.wire.public_source_sha256) &&
      (lessonId === null || p.value.lesson_id === lessonId) &&
      (publicHash === null || p.wire.public_source_sha256 === publicHash) &&
      (await textHash(p.raw)) === p.wire.public_source_sha256 &&
      current()
    );
  } catch {
    return false;
  }
}
export async function verifyTrainingPublicLesson(p, row, { current = () => true } = {}) {
  return (
    verifyTrainingPublishedRow(row) &&
    (await verifyTrainingPublicPart(p, {
      reviewId: row.review_id,
      lessonId: row.lesson_id,
      publicHash: row.public_source_sha256,
      current,
    })) &&
    p.value.title === row.title &&
    p.value.version_label === row.version_label
  );
}
async function verifyReferences(v, { lessonId, privateLesson = null, current = () => true } = {}) {
  if (
    !current() ||
    !schema("TrainingReferenceSnapshot", v) ||
    v.lesson_id !== lessonId ||
    !clock(v.captured_at) ||
    !distinct(v.references.map((r) => r.metadata.document_id)) ||
    !same(
      v.references.map((r) => r.metadata.document_id),
      v.references.map((r) => r.metadata.document_id).sort()
    )
  )
    return false;
  for (const r of v.references) {
    const m = r.metadata,
      features = parseTrainingJson(m.feature_keys_json, 65535);
    if (
      !Array.isArray(features) ||
      !features.length ||
      features.length > 80 ||
      !distinct(features) ||
      !features.every((x) => scalar(x) && x.length > 0) ||
      !features.includes("clinical_training") ||
      m.source_uri.toLowerCase().startsWith("hoim://clinical-pathway/") ||
      m.source_uri.toLowerCase().startsWith("hoim://document-evidence/") ||
      !["reviewed_at", "create_time"].every((k) => clock(m[k])) ||
      !["effective_from", "effective_to"].every((k) => nullable(m[k], clock)) ||
      !nullable(r.author.token_invalid_before, clock) ||
      !nullable(r.reviewer.token_invalid_before, clock) ||
      r.author.user_id !== m.created_by ||
      r.reviewer.user_id !== m.reviewed_by ||
      m.reviewed_at < m.create_time ||
      m.reviewed_at > v.captured_at ||
      (m.effective_from !== null && m.effective_from > v.captured_at) ||
      (m.effective_to !== null && m.effective_to <= v.captured_at) ||
      (m.effective_from !== null &&
        m.effective_to !== null &&
        m.effective_from >= m.effective_to) ||
      bytes(r.content) < 1 ||
      bytes(r.content) > 65535 ||
      (await textHash(r.content)) !== r.content_utf8_sha256 ||
      (await digest(r.content)) !== m.content_hash ||
      !current()
    )
      return false;
  }
  return (
    privateLesson === null ||
    (v.captured_by === privateLesson.created_by &&
      v.captured_at === privateLesson.created_at &&
      same(
        [...new Set(privateLesson.questions.flatMap((q) => q.reference_ids))].sort(),
        v.references.map((r) => r.metadata.document_id)
      ))
  );
}
export async function verifyTrainingLessonParts(metadata, parts, { current = () => true } = {}) {
  try {
    if (
      !current() ||
      !verifyTrainingLessonMetadata(metadata) ||
      metadata.status !== "active" ||
      !keys(parts, ["private", "public", "references"]) ||
      !Object.values(parts).every(partValid)
    )
      return false;
    for (const name of ["private", "public", "references"])
      if (
        bytes(parts[name].raw) !== metadata[name + "_bytes"] ||
        (await textHash(parts[name].raw)) !== metadata[name + "_hash"] ||
        !current()
      )
        return false;
    const v = parts.private.value,
      projected = projectTrainingLesson(v),
      refs = parts.references.value;
    return (
      projected !== null &&
      same(projected, parts.public.value) &&
      same(
        pick(v, [
          "lesson_id",
          "schema_version",
          "title",
          "version_label",
          "created_by",
          "created_at",
        ]),
        pick(metadata, [
          "lesson_id",
          "schema_version",
          "title",
          "version_label",
          "created_by",
          "created_at",
        ])
      ) &&
      (await verifyReferences(refs, { lessonId: metadata.lesson_id, privateLesson: v, current })) &&
      (await digest(refs.references.map((x) => pick(x, ["metadata", "author", "reviewer"])))) ===
        metadata.reference_state_hash &&
      (await digest(refs.references.map((x) => x.metadata.document_id))) ===
        metadata.reference_ids_hash &&
      bytes(canonical(refs.references.map((x) => x.metadata.document_id))) ===
        metadata.reference_ids_bytes &&
      current()
    );
  } catch {
    return false;
  }
}
export async function verifyTrainingReviewPart(
  metadata,
  p,
  { lesson = null, current = () => true } = {}
) {
  try {
    const v = p.value,
      proposal = v.proposal;
    return (
      current() &&
      verifyTrainingReviewMetadata(metadata, { lesson }) &&
      metadata.status !== "revoked" &&
      partValid(p) &&
      schema("TrainingReviewedLesson", v) &&
      clock(v.reviewed_at) &&
      same(
        pick(v, ["review_id", "lesson_id", "reviewed_by", "reviewed_at"]),
        pick(metadata, ["review_id", "lesson_id", "reviewed_by", "reviewed_at"])
      ) &&
      proposal.expected_lesson_revision === 1 &&
      ["private", "public", "references"].every(
        (k) => proposal["expected_" + k + "_sha256"] === metadata["lesson_" + k + "_hash"]
      ) &&
      metadata.review_decision === (proposal.decision === "publish" ? "published" : "rejected") &&
      HEADER.clinical_training_reviews.FLAGS.every((k) => Number(proposal[k]) === metadata[k]) &&
      (proposal.decision !== "publish" ||
        HEADER.clinical_training_reviews.FLAGS.slice(0, 3).every((k) => proposal[k] === true)) &&
      (proposal.decision !== "reject" || proposal.model_processing_allowed === false) &&
      (await textHash(p.raw)) === metadata.review_hash &&
      current()
    );
  } catch {
    return false;
  }
}
export function trainingRequestValid(model, v) {
  try {
    if (
      ![
        "TrainingLessonCreate",
        "TrainingLessonReview",
        "TrainingSourceRevoke",
        "PracticeCreate",
      ].includes(model) ||
      !schema(model, v) ||
      !whole(v)
    )
      return false;
    if (model === "TrainingLessonCreate")
      return v.synthetic_material_declared === true && questions(v, true);
    if (model === "TrainingLessonReview")
      return v.decision === "publish"
        ? HEADER.clinical_training_reviews.FLAGS.slice(0, 3).every((k) => v[k] === true)
        : v.model_processing_allowed === false;
    if (model === "PracticeCreate")
      return (
        distinct(v.submission.answers.map((x) => x.question_id)) &&
        v.submission.answers.every((x) => distinct(x.selected_option_ids)) &&
        bytes(canonical(v.submission)) <= 131072
      );
    return true;
  } catch {
    return false;
  }
}
export function verifyTrainingSubmission(v, publicLesson) {
  try {
    return (
      schema("LessonSubmission", v) &&
      schema("PublicTrainingLesson", publicLesson) &&
      questions(publicLesson) &&
      distinct(v.answers.map((a) => a.question_id)) &&
      same(
        v.answers.map((a) => a.question_id).sort(),
        publicLesson.questions.map((q) => q.question_id).sort()
      ) &&
      v.lesson_id === publicLesson.lesson_id &&
      v.answers.every((a) => {
        const q = publicLesson.questions.find((q) => q.question_id === a.question_id);
        return (
          distinct(a.selected_option_ids) &&
          a.selected_option_ids.every((o) => q.options.some((x) => x.option_id === o)) &&
          (q.selection !== "single" || a.selected_option_ids.length <= 1)
        );
      }) &&
      bytes(canonical(v)) <= 131072
    );
  } catch {
    return false;
  }
}
export async function verifyTrainingPracticeParts(
  metadata,
  parts,
  { publicLesson, submitted = null, current = () => true } = {}
) {
  try {
    if (
      !current() ||
      !verifyTrainingPracticeMetadata(metadata) ||
      !keys(parts, ["submission", "feedback", "references"]) ||
      !Object.values(parts).every(partValid) ||
      !verifyTrainingSubmission(parts.submission.value, publicLesson) ||
      parts.submission.value.public_source_sha256 !== (await digest(publicLesson)) ||
      (submitted !== null && !same(submitted, parts.submission.value))
    )
      return false;
    const s = parts.submission.value,
      f = parts.feedback.value,
      refs = parts.references.value;
    if (
      !schema("PracticeFeedback", f) ||
      f.lesson_id !== s.lesson_id ||
      f.public_source_sha256 !== s.public_source_sha256 ||
      f.submission_sha256 !== (await textHash(parts.submission.raw)) ||
      f.question_count !== publicLesson.questions.length ||
      f.questions.length !== f.question_count ||
      !same(
        f.questions.map((q) => q.question_id),
        publicLesson.questions.map((q) => q.question_id)
      ) ||
      !keys(refs, ["schema_version", "lesson_id", "references"]) ||
      refs.schema_version !== "clinical_training_model_references_v1" ||
      refs.lesson_id !== s.lesson_id ||
      !Array.isArray(refs.references) ||
      refs.references.length < 1 ||
      refs.references.length > 2048 ||
      !distinct(refs.references.map((r) => r.document_id))
    )
      return false;
    let match = 0,
      diff = 0,
      missing = 0;
    for (const row of f.questions) {
      const answer = s.answers.find((a) => a.question_id === row.question_id),
        q = publicLesson.questions.find((q) => q.question_id === row.question_id);
      if (
        !same(row.selected_option_ids, answer.selected_option_ids) ||
        !distinct(row.correct_option_ids) ||
        !row.correct_option_ids.every((k) => q.options.some((o) => o.option_id === k)) ||
        (q.selection === "single" && row.correct_option_ids.length !== 1) ||
        !distinct(row.reference_ids)
      )
        return false;
      const outcome =
        answer.selected_option_ids.length === 0
          ? "explicitly_unanswered"
          : same([...answer.selected_option_ids].sort(), [...row.correct_option_ids].sort())
            ? "matches_reviewed_key"
            : "differs_from_reviewed_key";
      if (row.outcome !== outcome) return false;
      if (outcome === "explicitly_unanswered") missing++;
      else if (outcome === "matches_reviewed_key") match++;
      else diff++;
    }
    const selected = [...new Set(f.questions.flatMap((q) => q.reference_ids))].sort();
    if (
      !same(
        selected,
        refs.references.map((r) => r.document_id)
      )
    )
      return false;
    for (const r of refs.references)
      if (
        !keys(r, ["document_id", "title", "version", "content", "content_utf8_sha256"]) ||
        !id(r.document_id) ||
        !scalar(r.title) ||
        !r.title ||
        Array.from(r.title).length > 200 ||
        !scalar(r.version) ||
        !r.version ||
        Array.from(r.version).length > 80 ||
        !scalar(r.content) ||
        !r.content ||
        bytes(r.content) > 65535 ||
        !hash(r.content_utf8_sha256) ||
        (await textHash(r.content)) !== r.content_utf8_sha256 ||
        !current()
      )
        return false;
    return (
      f.matching_count === match &&
      f.differing_count === diff &&
      f.unanswered_count === missing &&
      metadata.lesson_id === s.lesson_id &&
      current()
    );
  } catch {
    return false;
  }
}
function uuid(v) {
  if (!id(v)) throw new Error("请明确规范培训版本UUID");
  return v;
}
const read = (p) =>
  request({ url: BASE + p, method: "get", responseType: "arraybuffer", retry: 0 }).then(
    decodeTrainingResponse
  );
function write(p, model, value) {
  if (!trainingRequestValid(model, value)) throw new Error("请核对完整培训输入、参考和版本");
  return request({
    url: BASE + p,
    method: "post",
    data: canonical(value),
    headers: { "Content-Type": "application/json" },
    responseType: "arraybuffer",
    retry: 0,
  }).then(decodeTrainingResponse);
}
function part(p) {
  let wire;
  return request({
    url: BASE + p,
    method: "get",
    responseType: "arraybuffer",
    retry: 0,
    transformResponse: [
      (data, headers) => {
        wire = {
          parts_wire: headers["x-ai-parts-wire"] ?? null,
          public_source_sha256: headers["x-ai-public-source-sha256"] ?? null,
          review_id: headers["x-ai-training-review-id"] ?? null,
        };
        return data;
      },
    ],
  }).then((raw) => Object.freeze({ ...decodeTrainingPart(raw), wire: Object.freeze(wire) }));
}
export function getTrainingDirectory(kind, { page = 1, size = 20 } = {}) {
  const paths = {
    lessons: "lessons",
    reviews: "reviews",
    published: "published-lessons",
    submissions: "submission-management",
    "own-submissions": "submissions",
  };
  if (!Object.hasOwn(paths, kind) || !bounded(page, 100000) || !bounded(size, 50))
    throw new Error("请明确培训目录分页");
  return request({
    url: BASE + "/" + paths[kind],
    method: "get",
    params: { page, size },
    responseType: "arraybuffer",
    retry: 0,
  }).then(decodeTrainingResponse);
}
export const createTrainingLesson = (v) => write("/lessons", "TrainingLessonCreate", v);
export const getTrainingLesson = (id) => read("/lessons/" + uuid(id));
export function getTrainingLessonPart(id, name) {
  if (!["private", "public", "references"].includes(name))
    throw new Error("课程仅接受三个完整分件");
  return part("/lessons/" + uuid(id) + "/parts/" + name);
}
export const reviewTrainingLesson = (id, v) =>
  write("/lessons/" + uuid(id) + "/reviews", "TrainingLessonReview", v);
export const revokeTrainingLesson = (id, v) =>
  write("/lessons/" + uuid(id) + "/revoke", "TrainingSourceRevoke", v);
export const getTrainingReview = (id) => read("/reviews/" + uuid(id));
export const getTrainingReviewPart = (id) => part("/reviews/" + uuid(id) + "/body");
export const revokeTrainingReview = (id, v) =>
  write("/reviews/" + uuid(id) + "/revoke", "TrainingSourceRevoke", v);
export const getTrainingPublishedLesson = (id) => part("/published-lessons/" + uuid(id));
export const submitTrainingPractice = (v) => write("/submissions", "PracticeCreate", v);
export const getTrainingPractice = (id) => read("/submissions/" + uuid(id));
export function getTrainingPracticePart(id, name) {
  if (!["submission", "feedback", "references"].includes(name))
    throw new Error("作答仅接受三个完整分件");
  return part("/submissions/" + uuid(id) + "/parts/" + name);
}
// This legacy Super list is only a finite candidate page. It cannot establish
// current reference publication, native-FK absence or actual author authority;
// the Source writer independently checks all of those before capturing bodies.
export function trainingReferenceCandidate(v) {
  return (
    v !== null &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    id(v.document_id) &&
    [v.title, v.version, v.source_uri].every(scalar) &&
    v.title.length > 0 &&
    Array.from(v.title).length <= 200 &&
    v.version.length > 0 &&
    Array.from(v.version).length <= 80 &&
    v.category === "training" &&
    v.status === "published" &&
    v.department_id === null &&
    v.source_kind === null &&
    v.source_reference_id === null &&
    v.document_evidence_bound === false &&
    v.source_state === "unlinked" &&
    hash(v.content_hash) &&
    Array.isArray(v.feature_keys) &&
    distinct(v.feature_keys) &&
    v.feature_keys.every((x) => scalar(x) && x.length > 0) &&
    v.feature_keys.includes("clinical_training") &&
    !v.source_uri.toLowerCase().startsWith("hoim://clinical-pathway/") &&
    !v.source_uri.toLowerCase().startsWith("hoim://document-evidence/")
  );
}
export const getTrainingReferenceCandidates = () =>
  request({
    url: "/ai/admin/knowledge",
    method: "get",
    responseType: "arraybuffer",
    retry: 0,
  }).then(decodeTrainingResponse);
export async function verifyTrainingLessonCreation(metadata, body, { current = () => true } = {}) {
  try {
    if (
      !current() ||
      !verifyTrainingLessonMetadata(metadata) ||
      metadata.status !== "active" ||
      !trainingRequestValid("TrainingLessonCreate", body)
    )
      return false;
    const expected = {
        schema_version: "clinical_training_private_lesson_v1",
        lesson_id: metadata.lesson_id,
        ...pick(body, [
          "version_label",
          "title",
          "scenario_text",
          "learning_objectives",
          "questions",
        ]),
        created_by: metadata.created_by,
        created_at: metadata.created_at,
        material_basis: "author_declared_synthetic_not_independently_verified_by_contract",
        intended_use: "education_only_not_patient_treatment_or_credentialing",
      },
      publicLesson = projectTrainingLesson(expected),
      ids = [...new Set(body.questions.flatMap((q) => q.reference_ids))].sort();
    return (
      publicLesson !== null &&
      (await digest(expected)) === metadata.private_hash &&
      bytes(canonical(expected)) === metadata.private_bytes &&
      (await digest(publicLesson)) === metadata.public_hash &&
      bytes(canonical(publicLesson)) === metadata.public_bytes &&
      (await digest(ids)) === metadata.reference_ids_hash &&
      bytes(canonical(ids)) === metadata.reference_ids_bytes &&
      current()
    );
  } catch {
    return false;
  }
}
export function verifyTrainingRevocation(before, after, kind, reason) {
  try {
    const test =
        kind === "lessons"
          ? verifyTrainingLessonMetadata
          : kind === "reviews"
            ? verifyTrainingReviewMetadata
            : null,
      key = kind === "lessons" ? "lesson_id" : "review_id";
    return (
      !!test &&
      test(before) &&
      test(after) &&
      before.status !== "revoked" &&
      before.revision === 1 &&
      after.status === "revoked" &&
      after.revision === 2 &&
      after[key] === before[key] &&
      after.revoke_reason === reason &&
      same(
        pick(
          before,
          Object.keys(before).filter(
            (k) => !HEADER.clinical_training_registry.STATE_COLUMNS.includes(k)
          )
        ),
        pick(
          after,
          Object.keys(after).filter(
            (k) => !HEADER.clinical_training_registry.STATE_COLUMNS.includes(k)
          )
        )
      ) &&
      after.creation_event_id === before.creation_event_id
    );
  } catch {
    return false;
  }
}
