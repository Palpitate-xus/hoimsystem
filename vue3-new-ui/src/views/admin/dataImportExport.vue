<template>
  <div class="app-container import-export-page">
    <el-row :gutter="16" class="import-grid">
      <el-col v-for="item in entities" :key="item.key" :xs="24" :sm="12" :lg="8">
        <el-card shadow="hover" class="import-card">
          <template #header
            ><span>{{ item.label }}</span></template
          >

          <div class="actions page-actions">
            <el-button @click="download(item.key, true)">下载模板</el-button>
            <el-button type="primary" @click="chooseFile(item.key)">选择 Excel 导入</el-button>
            <el-button type="success" plain @click="download(item.key, false)">导出全部</el-button>
          </div>
          <input
            :ref="(element) => setInputRef(item.key, element)"
            type="file"
            accept=".xlsx,.xlsm"
            hidden
            @change="handleImport(item.key, $event)"
          />
        </el-card>
      </el-col>
    </el-row>
  </div>
</template>

<script setup>
import { reactive } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { downloadData, importData } from "@/api/dataImportExport";

const entities = [
  { key: "doctors", label: "医生" },
  { key: "patients", label: "患者" },
  { key: "pharmaceuticals", label: "药品" },
];
const inputRefs = reactive({});

const setInputRef = (key, element) => {
  if (element) inputRefs[key] = element;
};

const chooseFile = (key) => inputRefs[key]?.click();

const saveBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
};

const download = async (entity, template) => {
  try {
    const blob = await downloadData(entity, template);
    saveBlob(blob, `${entity}${template ? "_template" : ""}.xlsx`);
  } catch (error) {
    ElMessage.error(error.msg || "下载失败");
  }
};

const handleImport = async (entity, event) => {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  try {
    await ElMessageBox.confirm(
      `导入文件“${file.name}”？任一行校验失败将取消整次导入。${["doctors", "patients"].includes(entity) ? "新建账号的初始密码为123456。" : ""}`,
      "导入确认",
      { type: "warning", confirmButtonText: "导入", cancelButtonText: "取消" }
    );
    const response = await importData(entity, file);
    const result = response.data || {};
    if (response.code === 200) ElMessage.success(`导入成功，共${result.imported}行`);
    else ElMessage.error(`导入失败：${(result.errors || []).join("；")}`);
  } catch (error) {
    if (error === "cancel" || error === "close") return;
    ElMessage.error(error.msg || "导入失败");
  }
};
</script>

<style scoped>
.import-grid > .el-col {
  display: flex;
  min-width: 0;
}
.import-card {
  flex: 1;
  min-width: 0;
}
</style>
