<template>
  <section aria-label="条款草稿抽取原文选择">
    <el-alert
      v-if="!v.referencesValid"
      title="原文引用范围无效"
      description="这里只接受原文ID；不接受患者、住院、居家、问题或其他来源引用。"
      type="error"
      :closable="false"
    />
    <el-alert
      v-else-if="!v.authorized"
      title="仅当前超级管理员可核对抽取原文"
      type="info"
      :closable="false"
    />
    <p v-if="v.error" role="alert">{{ v.error }}</p>
    <template v-if="v.authorized">
      <el-alert
        title="选择未核实逐字草稿抽取的原文"
        description="请选择已发布、已完成隐私和原意审核的原文。"
        type="info"
        :closable="false"
      />
      <details
        ><summary>原文容量与核验详情</summary
        ><p>原文登记上限4MiB，模型任务的完整请求和结果按65535字节存储上限检查。</p></details
      >
      <el-button :loading="v.busy" @click="v.loadPage(1)">刷新原文目录并清除选择</el-button>
      <p v-if="v.preset"
        >预置原文ID：<code>{{ v.preset }}</code>
        <el-button :disabled="v.busy" @click="v.selectPreset">核对预置原件</el-button
        >；预置引用尚未自动建立选择。</p
      >
      <el-table
        :data="v.directory?.items || []"
        :empty-text="v.directory ? '本页暂无原件' : '尚未读取目录'"
        aria-label="抽取原文元数据目录"
      >
        <el-table-column prop="title" label="声明标题" min-width="200" /><el-table-column
          prop="version"
          label="声明版本"
          width="120"
        /><el-table-column label="治理状态" width="140"
          ><template #default="{ row }">{{
            documentEvidenceStates[row.status]
          }}</template></el-table-column
        >
        <el-table-column label="操作" width="180"
          ><template #default="{ row }"
            ><el-button
              :disabled="v.busy || row.status !== 'published'"
              @click="v.select(row.original_id, row)"
              >选择并核对完整原件</el-button
            ></template
          ></el-table-column
        >
      </el-table>
      <el-pagination
        v-if="v.directory"
        :current-page="v.directory.page"
        :page-size="v.directory.page_size"
        :total="v.directory.total"
        layout="prev,pager,next,total"
        :disabled="v.busy"
        @current-change="v.loadPage"
      />
      <el-button v-if="v.original || v.busy" @click="v.clear">清除并关闭原件核对</el-button>
      <div v-if="v.original" aria-label="已核对抽取原件">
        <p role="status"
          >原件已完整核对；仅建立原件引用，仍须由服务器核对完整任务容量与当前权限。</p
        >
        <p
          >声明标题与版本：{{ v.original.snapshot.metadata.title }} /
          {{ v.original.snapshot.metadata.version }}</p
        >
        <details
          ><summary>原件核验详情</summary
          ><p
            >原文ID：<code>{{ v.original.snapshot.original_id }}</code
            >；原UTF8 {{ v.original.snapshot.raw_bytes_length }}字节；Unicode codepoint
            {{ v.original.snapshot.codepoint_length }}。</p
          >
          <p
            >原字节SHA256：<code>{{ v.original.snapshot.raw_bytes_hash }}</code
            >；原件SHA256：<code>{{ v.original.content_hash }}</code
            >；治理SHA256：<code>{{ v.original.governance_hash }}</code
            >。</p
          >
          <p
            >登记UTC：{{ v.original.snapshot.recorded_at }}；实际审核UTC：{{
              v.original.governance.reviewed_at
            }}。原可得UTC：{{ v.original.snapshot.metadata.source_available_at ?? "未记录" }}。</p
          ></details
        >
        <el-alert
          v-if="v.largeOriginal"
          title="原文较长，可能超出任务容量"
          description="提交前会检查完整任务大小；超限时会拒绝提交，保留完整原文。容量限制见核验详情。"
          type="warning"
          :closable="false"
        />
        <el-button v-if="!v.rawOpen" @click="v.rawOpen = true">展开已核对完整原文</el-button>
        <pre v-if="v.rawOpen" aria-label="抽取所选完整原文">{{ v.original.snapshot.text }}</pre>
      </div>
    </template>
  </section>
</template>
<script setup>
import { reactive } from "vue";
import { documentEvidenceStates } from "@/api/ai/documentEvidence";
import { useDocumentExtractionInput } from "./useDocumentExtractionInput";
const props = defineProps({
    active: { type: Boolean, default: true },
    initialReferences: { type: Object, default: () => ({}) },
  }),
  emit = defineEmits(["selection-change"]),
  v = reactive(useDocumentExtractionInput(props, emit));
</script>
<style scoped>
.el-alert {
  margin: 10px 0;
}
.el-pagination {
  margin-top: 12px;
}
pre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 45vh;
  overflow: auto;
  padding: 12px;
  border: 1px solid #dcdfe6;
}
code {
  overflow-wrap: anywhere;
}
[role="alert"] {
  color: #b42318;
}
</style>
