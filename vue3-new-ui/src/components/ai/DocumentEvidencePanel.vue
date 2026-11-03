<template>
  <section class="document-evidence" aria-label="原文证据与条款治理">
    <el-alert
      v-if="!v.authorized"
      title="仅当前超级管理员可管理原文证据，请核对登录权限"
      type="info"
      :closable="false"
    />
    <p v-if="v.error" role="alert">{{ v.error }}</p>
    <template v-if="v.authorized">
      <el-alert
        title="原文与条款人工审核基座"
        description="登记原文和版本，在业务助手生成条款草稿；逐条审核后可保存为知识候选。"
        type="info"
        :closable="false"
      />
      <p>支持直接输入文字或上传 txt、md 原文；候选条款须人工审核。</p
      ><details
        ><summary>资料核验详情</summary
        ><p
          >仅UTF8 txt、md或直接文字；原文≤4MiB。Unicode codepoint半开区间
          [开始,结束)，保留BOM、CRLF、emoji与组合字符。每段知识原UTF8≤65535字节，超限整段拒绝。</p
        ></details
      >
      <el-button type="primary" :disabled="v.busy || !v.options" @click="v.openOriginal"
        >登记原文草稿</el-button
      ><el-button :loading="v.loading" @click="v.refresh">刷新原件目录</el-button>
      <p v-if="v.notice" role="status">{{ v.notice }}</p>
      <el-tabs v-model="v.tab" @tab-change="v.changeTab"
        ><el-tab-pane label="原始文档" name="originals" /><el-tab-pane
          label="条款候选"
          name="candidates" /><el-tab-pane label="知识发布" name="publications"
      /></el-tabs>
      <el-table
        :data="v.directories[v.tab]?.items || []"
        :empty-text="v.directories[v.tab] ? '尚无登记记录' : '尚未读取目录'"
        :aria-label="'原文证据目录 ' + v.tab"
      >
        <el-table-column label="原件" min-width="220"
          ><template #default="{ row }">{{
            row.title || row.candidate_id || row.publication_id
          }}</template></el-table-column
        >
        <el-table-column label="版本与范围" min-width="160"
          ><template #default="{ row }">{{
            row.version || (v.tab === "candidates" ? `[${row.start},${row.end})` : "完整发布链")
          }}</template></el-table-column
        >
        <el-table-column label="治理状态" width="130"
          ><template #default="{ row }">{{
            v.documentEvidenceStates[row.status]
          }}</template></el-table-column
        >
        <el-table-column label="操作" width="150"
          ><template #default="{ row }"
            ><el-button :disabled="v.busy" @click="v.inspect(v.tab, row)"
              >核对完整原件</el-button
            ></template
          ></el-table-column
        >
      </el-table>
      <el-pagination
        v-if="v.directories[v.tab]"
        :current-page="v.directories[v.tab].page"
        :page-size="v.directories[v.tab].page_size"
        :total="v.directories[v.tab].total"
        layout="prev,pager,next,total"
        @current-change="(page) => v.loadPage(v.tab, page)"
      />
    </template>
    <el-dialog
      v-model="v.originalOpen"
      title="登记不可变UTF8原文"
      width="820px"
      destroy-on-close
      :close-on-click-modal="false"
    >
      <template v-if="v.authorized"
        ><el-form label-position="top">
          <el-form-item v-for="[key, label] in originalFields" :key="key" :label="label"
            ><el-input
              v-model="v.originalForm[key]"
              :aria-label="label"
              :type="key.endsWith('_note') ? 'textarea' : 'text'"
          /></el-form-item>
          <el-form-item label="文档类型"
            ><el-select v-model="v.originalForm.document_kind" aria-label="文档类型"
              ><el-option
                v-for="(label, value) in v.documentKinds"
                :key="value"
                :label="label"
                :value="value" /></el-select
          ></el-form-item>
          <el-form-item label="本次输入方法"
            ><el-radio-group
              v-model="v.inputKind"
              aria-label="本次输入方法"
              @change="v.inputChanged"
              ><el-radio value="direct_text">直接文字</el-radio
              ><el-radio value="utf8_file">原UTF8文件</el-radio></el-radio-group
            ></el-form-item
          >
          <template v-if="v.inputKind === 'direct_text'"
            ><p>直接文字按本次提交值登记；需保留原文件换行或BOM时请选择原文件。</p
            ><el-input
              v-model="v.originalForm.text"
              aria-label="原文正文"
              type="textarea"
              :rows="10"
          /></template>
          <template v-else
            ><input
              aria-label="UTF8原文件"
              type="file"
              accept=".txt,.md"
              @change="v.selectFile"
            /><p>{{
              v.fileContent ? "已核对原文件字节：" + v.fileContent.filename : "尚未选择完整原文件"
            }}</p></template
          > </el-form
        ><p v-if="v.formError" role="alert">{{ v.formError }}</p></template
      >
      <template #footer
        ><el-button @click="v.originalOpen = false">取消登记</el-button
        ><el-button
          type="primary"
          :loading="v.busy"
          :disabled="!v.authorized"
          @click="v.submitOriginal"
          >核对字节并登记草稿</el-button
        ></template
      >
    </el-dialog>
    <el-dialog
      v-model="v.detailOpen"
      title="完整原文、定位与治理核对"
      width="960px"
      destroy-on-close
      :close-on-click-modal="false"
    >
      <template v-if="v.authorized && v.detail">
        <p
          >状态：{{ v.documentEvidenceStates[v.detail.row.governance.status] }} · 治理修订
          {{ v.detail.row.governance.revision }} · 临床验证未提供</p
        >
        <p v-if="!v.detail.row.eligible" role="status"
          >当前不具备下游使用条件：{{
            v.detail.row.ineligibility_reasons
              .map((reason) => reasonLabels[reason] || reason)
              .join("；")
          }}</p
        >
        <p
          >完整内容SHA256：<code>{{ v.detail.row.content_hash }}</code></p
        >
        <template v-if="v.detail.original"
          ><p
            >声明标题/版本：{{ v.detail.original.snapshot.metadata.title }} /
            {{ v.detail.original.snapshot.metadata.version }}</p
          ><p
            >声明出处：{{
              v.detail.original.snapshot.metadata.declared_source_uri
            }}；仅为提交方声明，不访问外部地址。</p
          ><p
            >原可得UTC：{{
              v.detail.original.snapshot.metadata.source_available_at ?? "未记录"
            }}；服务器登记UTC：{{ v.detail.original.snapshot.recorded_at }}</p
          ><p
            >原UTF8字节 {{ v.detail.original.snapshot.raw_bytes_length }}；Unicode codepoint
            {{ v.detail.original.snapshot.codepoint_length }}；原字节SHA256：<code>{{
              v.detail.original.snapshot.raw_bytes_hash
            }}</code></p
          ><p>适用范围：{{ v.detail.original.snapshot.metadata.applicability_note }}</p
          ><p>授权说明：{{ v.detail.original.snapshot.metadata.authorization_note }}</p
          ><el-button @click="v.downloadOriginal">下载原UTF8字节</el-button
          ><details
            ><summary>展开完整原文</summary
            ><pre aria-label="完整原文字节对应文本">{{ v.detail.original.snapshot.text }}</pre>
          </details></template
        >
        <template v-if="v.detail.candidate"
          ><p>候选标题：{{ v.detail.candidate.snapshot.proposal.proposed_heading }}</p
          ><details
            ><summary>引文位置</summary
            ><p
              >codepoint区间 [{{ v.detail.candidate.snapshot.proposal.start }},{{
                v.detail.candidate.snapshot.proposal.end
              }})</p
            ></details
          ><pre aria-label="精确条款引文">{{ v.detail.candidate.snapshot.proposal.quote }}</pre>
        </template>
        <template v-if="v.detail.kind === 'publications'"
          ><p
            >知识标题/版本：{{ v.detail.row.snapshot.knowledge.title }} /
            {{ v.detail.row.snapshot.knowledge.version }}</p
          ><p
            >实际发布UTC（保留微秒）：{{
              v.detail.row.snapshot.published_at
            }}；旧知识表登记UTC（整秒存储）：{{
              v.detail.row.snapshot.knowledge_recorded_at
            }}。此精度政策不改变原件与候选时钟。</p
          ><p
            >真实知识当前状态：{{
              knowledgeStates[v.detail.row.knowledge_current.status]
            }}；已逐字段比对冻结发布件与真实当前知识。</p
          ></template
        >
        <p v-if="v.detail.row.governance.reviewed_at"
          >隐私审核：{{ reviewLabels[v.detail.row.governance.privacy_review] }}；原意审核：{{
            reviewLabels[v.detail.row.governance.faithfulness_review]
          }}；原审核UTC：{{ v.detail.row.governance.reviewed_at }}</p
        ><p v-if="v.detail.row.governance.review_basis_note"
          >审核依据：{{ v.detail.row.governance.review_basis_note }}</p
        ><p v-if="v.detail.row.governance.revoke_reason"
          >撤销依据：{{ v.detail.row.governance.revoke_reason }}</p
        >
        <fieldset
          v-if="v.detail.kind !== 'publications' && v.detail.row.governance.status === 'draft'"
          ><legend>逐项人工审核</legend
          ><el-select
            v-model="v.reviewForm.decision"
            aria-label="审核决定"
            placeholder="明确批准或拒绝"
            ><el-option label="批准" value="approve" /><el-option
              label="拒绝"
              value="reject" /></el-select
          ><el-select
            v-model="v.reviewForm.privacy_review"
            aria-label="隐私审核"
            placeholder="明确隐私审核"
            ><el-option label="已核对隐私与允许披露范围" value="confirmed" /><el-option
              label="隐私或披露范围未确认"
              value="not_confirmed" /></el-select
          ><el-select
            v-model="v.reviewForm.faithfulness_review"
            aria-label="原意审核"
            placeholder="明确原意审核"
            ><el-option label="已核对原文与适用条件" value="confirmed" /><el-option
              label="原意或适用条件未确认"
              value="not_confirmed" /></el-select
          ><el-input
            v-model="v.reviewForm.basis_note"
            type="textarea"
            aria-label="逐项审核依据"
          /><el-button :loading="v.busy" @click="v.mutate('review')"
            >提交逐项审核</el-button
          ></fieldset
        >
        <template v-if="v.detail.kind === 'originals' && v.detail.row.eligible"
          ><el-button @click="v.editorMode = v.editorMode === 'candidate' ? '' : 'candidate'"
            >登记精确区间候选</el-button
          ><fieldset v-if="v.editorMode === 'candidate'"
            ><legend>未审核条款候选草稿</legend
            ><el-input
              v-model="v.candidateForm.proposed_heading"
              aria-label="候选标题"
              placeholder="待审核候选标题"
            /><el-select v-model="v.candidateForm.clause_kind" aria-label="条款类型"
              ><el-option
                v-for="(label, value) in v.documentClauseKinds"
                :key="value"
                :value="value"
                :label="label" /></el-select
            ><el-input
              v-model="v.candidateForm.start"
              aria-label="开始codepoint"
              placeholder="开始，可明确为0"
            /><el-input
              v-model="v.candidateForm.end"
              aria-label="结束codepoint"
              placeholder="结束，不含此位"
            /><p>按原区间提取，不能编辑引文：</p
            ><pre aria-label="候选区间预览">{{ v.candidateQuote }}</pre
            ><el-button :loading="v.busy" @click="v.submitCandidate"
              >登记候选草稿</el-button
            ></fieldset
          ></template
        >
        <template v-if="v.detail.kind === 'candidates' && v.detail.row.eligible"
          ><el-button @click="v.editorMode = v.editorMode === 'publish' ? '' : 'publish'"
            >明确发布为知识版本</el-button
          ><fieldset v-if="v.editorMode === 'publish'"
            ><legend>显式知识发布，不建立临床规则或启用功能</legend
            ><el-input
              v-for="[key, label] in knowledgeFields"
              :key="key"
              v-model="v.knowledgeForm[key]"
              :aria-label="label"
              :placeholder="label"
              :type="key === 'basis_note' ? 'textarea' : 'text'"
            /><el-select v-model="v.knowledgeForm.category" aria-label="知识类别"
              ><el-option
                v-for="(label, value) in categories"
                :key="value"
                :label="label"
                :value="value" /></el-select
            ><el-select
              v-model="v.knowledgeForm.feature_keys"
              aria-label="知识适用功能"
              multiple
              filterable
              ><el-option
                v-for="item in v.options.knowledge_features"
                :key="item.key"
                :label="item.name"
                :value="item.key" /></el-select
            ><el-button type="primary" :loading="v.busy" @click="v.mutate('publish')"
              >显式发布完整引文</el-button
            ></fieldset
          ></template
        >
        <fieldset v-if="v.detail.row.governance.status !== 'revoked'"
          ><legend>撤销本件</legend><p>保留原文与原签署，使依赖本件的知识失去使用资格。</p
          ><el-input v-model="v.revokeNote" aria-label="撤销依据" type="textarea" /><el-button
            type="danger"
            :loading="v.busy"
            @click="v.mutate('revoke')"
            >按当前版本撤销</el-button
          ></fieldset
        ><p v-if="v.formError" role="alert">{{ v.formError }}</p> </template
      ><template #footer
        ><el-button @click="v.detailOpen = false">关闭原件核对</el-button></template
      >
    </el-dialog>
  </section>
</template>
<script setup>
import { reactive } from "vue";
import { useDocumentEvidence } from "./useDocumentEvidence";
const props = defineProps({ active: { type: Boolean, default: true } }),
  emit = defineEmits(["knowledge-published"]),
  v = reactive(useDocumentEvidence(props, emit));
const originalFields = [
    ["title", "原文标题"],
    ["version", "提交方声明的版本"],
    ["declared_source_uri", "声明出处（仅保存，不访问外部地址）"],
    ["declared_publisher", "声明发布方（未记录留空）"],
    ["source_available_at", "原可得UTC（未记录留空）"],
    ["applicability_note", "适用范围原说明"],
    ["authorization_note", "授权使用说明"],
  ],
  knowledgeFields = [
    ["title", "知识标题"],
    ["version", "知识版本"],
    ["department_id", "知识科室ID（可选）"],
    ["effective_from", "知识生效UTC（仅整秒，可选）"],
    ["effective_to", "知识失效UTC（仅整秒，可选）"],
    ["basis_note", "知识发布依据"],
  ],
  categories = {
    clinical: "临床知识",
    drug: "药品资料",
    hospital: "院内服务",
    operations: "运维",
    training: "模拟培训",
  },
  knowledgeStates = { published: "已发布", retired: "已停用", draft: "草稿" },
  reviewLabels = { unknown: "未审核", confirmed: "已明确确认", not_confirmed: "未确认" },
  reasonLabels = {
    original_not_published: "原文尚未发布或已撤销",
    original_not_current: "原文或原审核版本已失效",
    candidate_not_approved: "条款候选未批准或已失效",
    publication_revoked: "知识发布件已撤销",
    knowledge_not_published: "真实知识已停用或未发布",
    knowledge_changed: "真实知识内容或元数据已改变",
  };
</script>
<style scoped>
.document-evidence {
  min-width: 0;
}
.el-alert {
  margin-bottom: 12px;
}
.el-select,
.el-input {
  margin: 6px 0;
  width: 100%;
}
pre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 45vh;
  overflow: auto;
  border: 1px solid #dcdfe6;
  padding: 12px;
}
code {
  overflow-wrap: anywhere;
}
fieldset {
  border: 1px solid #dcdfe6;
  padding: 12px;
  margin: 12px 0;
}
[role="alert"] {
  color: #b42318;
}
.el-pagination {
  margin-top: 12px;
}
</style>
