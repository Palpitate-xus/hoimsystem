<template>
  <section aria-label="事件RCA未核实假设与完整证明">
    <p v-if="v.error" role="alert">{{ v.error }}</p
    ><el-button v-if="v.closed && active" @click="v.reopen">显式重新核对RCA结果</el-button
    ><p v-if="v.busy" role="status">正在核对事件资料与调查草稿。</p
    ><el-button v-if="v.busy" @click="v.close">关闭RCA核验并清除</el-button>
    <template v-if="v.value && v.authorized"
      ><el-button @click="v.close">关闭并清除RCA结果</el-button>
      <p aria-label="RCA实际用量"
        >输入 {{ shown(v.value.run.input_tokens) }} / 输出
        {{ shown(v.value.run.output_tokens) }}；回执
        {{ v.value.run.usage_receipt_status }}；模型调用
        {{ attempt(v.value.run.usage_receipt?.model_call_attempted) }}。未知不补零。</p
      >
      <p
        >本次资料 {{ v.value.parts.source.items.length }} 件；人工时间线
        {{ v.value.parts.source.timeline.length }} 条。</p
      >
      <details v-if="v.value.parts.result"
        ><summary>任务摘要原文</summary
        ><p v-if="noticeText(v.value.parts.result.summary)">{{
          noticeText(v.value.parts.result.summary)
        }}</p></details
      ><p v-else>尚未收到模型草稿。</p>
      <ol aria-label="RCA未核实假设列表"
        ><li v-for="(h, index) in v.visible" :key="(v.page - 1) * 8 + index"
          ><p>未核实候选：{{ h.hypothesis }}</p
          ><div v-for="(q, i) in [...h.supporting_quotes, ...h.conflicting_quotes]" :key="i"
            ><p>{{ i < h.supporting_quotes.length ? "支持引文" : "冲突引文" }}</p
            ><details
              ><summary>查看引文及上下文</summary>
              <div v-if="v.quote(q)">
                <pre
                  aria-label="RCA逐字引文定位">{{v.quote(q).before}}<mark>{{v.quote(q).quote}}</mark>{{v.quote(q).after}}</pre>
              </div>
            </details></div
          ><p>尚需证据：{{ h.evidence_needed.join("；") || "本候选未列出支持引文" }}</p
          ><p>待调查问题：{{ h.investigation_questions.join("；") || "本候选未列出冲突引文" }}</p
          ><p>人工时间线引用：{{ h.timeline_entry_ids.join("；") || "未引用" }}</p></li
        ></ol
      >
      <el-pagination
        v-if="v.hypotheses.length > 8"
        v-model:current-page="v.page"
        :page-size="8"
        :total="v.hypotheses.length"
        layout="prev,pager,next"
        aria-label="RCA全部候选分页"
      />
      <ul v-if="v.value.parts.result"
        ><li v-for="q in v.value.parts.result.rca_evidence_draft.clarification_questions" :key="q"
          >待澄清：{{ q }}</li
        ></ul
      >
      <el-button @click="v.showSource = !v.showSource">{{
        v.showSource ? "收起完整模型所见资料" : "显式展开完整模型所见资料"
      }}</el-button
      ><pre v-if="v.showSource" aria-label="RCA完整模型所见资料">{{
        pretty(v.value.parts.source)
      }}</pre>
      <el-button @click="v.showPrivate = !v.showPrivate">{{
        v.showPrivate ? "收起完整私有Case" : "显式展开完整私有Case"
      }}</el-button
      ><pre v-if="v.showPrivate" aria-label="RCA完整私有Case">{{ pretty(v.value.parts.case) }}</pre>
      <template v-if="v.value.trace"
        ><el-button @click="v.showTrace = !v.showTrace">{{
          v.showTrace ? "收起原任务JSON审计" : "显式展开原任务JSON审计"
        }}</el-button
        ><pre v-if="v.showTrace" aria-label="RCA完整原任务JSON审计">{{
          pretty(v.value.trace.raw_frozen_json)
        }}</pre>
      </template>
    </template>
  </section>
</template>
<script setup>
import { noticeText, noticeList } from "@/utils/noticeText.cjs";
import { reactive } from "vue";
import { useRcaEvidenceFindings } from "./useRcaEvidenceFindings";
const props = defineProps({
    run: { default: null },
    parts: { default: null },
    trace: { default: null },
    expectedRunId: { default: null },
    expectedCaseId: { default: null },
    auditOnly: { type: Boolean, default: false },
    configRevision: { default: null },
    active: { type: Boolean, default: true },
  }),
  emit = defineEmits(["invalidate", "close", "reload"]),
  v = reactive(useRcaEvidenceFindings(props, emit)),
  pretty = (v) => JSON.stringify(v, null, 2),
  shown = (v) => (v === null ? "未知" : String(v)),
  attempt = (v) => (v === true ? "实际有调用回执" : v === false ? "明确未调用" : "未知");
defineExpose({ state: v });
</script>
<style scoped>
p,
li {
  line-height: 1.7;
  overflow-wrap: anywhere;
}
pre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 45vh;
  overflow: auto;
}
.el-button {
  margin: 6px;
}
mark {
  background: #ffe38b;
}
</style>
