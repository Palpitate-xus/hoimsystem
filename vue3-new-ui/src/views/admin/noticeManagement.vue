<template>
  <div class="app-container">
    <el-card>
      <div class="page-toolbar">
        <div class="page-filter-row">
          <el-input
            v-model="searchQuery"
            placeholder="搜索公告"
            aria-label="搜索公告"
            maxlength="128"
            @keyup.enter="searchNotices"
            @clear="searchNotices"
            clearable
            class="page-search-input"
          ></el-input>
          <el-button type="primary" @click="searchNotices">搜索</el-button>
        </div>
        <div class="page-actions">
          <el-button type="primary" @click="handleAdd">发布公告</el-button>
        </div>
      </div>
      <el-table
        :data="list"
        v-loading="loading"
        border
        :empty-text="listError || (appliedSearch ? '未找到匹配公告' : '暂无记录')"
      >
        <el-table-column prop="title" label="标题" sortable />
        <el-table-column prop="content" label="内容" show-overflow-tooltip />
        <el-table-column
          prop="isemergency"
          label="紧急"
          width="80"
          :formatter="(row) => (row.isemergency ? '是' : '否')"
          sortable
        />
        <el-table-column label="目标人群">
          <template #default="{ row }">{{ audienceLabels(row.towho) }}</template>
        </el-table-column>
        <el-table-column prop="sendtime" label="发送时间" sortable />
        <el-table-column prop="expiredtime" label="过期时间" sortable />
        <el-table-column prop="writer" label="发布人" />
        <el-table-column label="操作" width="180">
          <template #default="{ row }">
            <el-button size="small" @click="handleEdit(row)">编辑</el-button>
            <el-button size="small" type="danger" @click="handleDelete(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
      <el-pagination
        :current-page="currentPage"
        :page-size="pageSize"
        :page-sizes="[10, 20, 50, 100]"
        layout="total, sizes, prev, pager, next, jumper"
        :total="total"
        class="pagination-wrapper"
        @current-change="changePage"
        @size-change="changePageSize"
      />
    </el-card>

    <el-dialog v-model="dialogVisible" :title="isEdit ? '编辑通知' : '新增通知'" width="600px">
      <el-form :model="form" label-width="100px" class="dialog-form">
        <el-form-item label="标题">
          <el-input v-model="form.title" maxlength="12" />
        </el-form-item>
        <el-form-item label="内容">
          <el-input v-model="form.content" type="textarea" :rows="4" />
        </el-form-item>
        <el-form-item label="是否紧急">
          <el-switch v-model="form.isemergency" :active-value="1" :inactive-value="0" />
        </el-form-item>
        <el-form-item label="目标人群">
          <el-checkbox-group v-model="form.towho">
            <el-checkbox v-for="role in recipients" :key="role" :value="role">
              {{ recipientLabel(role) }}
            </el-checkbox>
          </el-checkbox-group>
        </el-form-item>
        <el-form-item label="过期时间">
          <el-date-picker
            v-model="form.expiredtime"
            type="datetime"
            value-format="YYYY-MM-DD HH:mm:ss"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :disabled="!canSubmit" @click="submit">确定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, ref, onMounted } from "vue";
import { useDirectory } from "@/composables/useDirectory";
import { ElMessage, ElMessageBox } from "element-plus";
import { getNoticeList, createNotice, updateNotice, deleteNotice } from "@/api/admin";

const {
  list,
  total,
  loading,
  listError,
  searchQuery,
  appliedSearch,
  currentPage,
  pageSize,
  fetchList,
  changePage,
  changePageSize,
  search: searchNotices,
} = useDirectory(getNoticeList);
const dialogVisible = ref(false);
const isEdit = ref(false);
const recipients = [
  "all",
  "医生",
  "病人",
  "科室主任",
  "护士",
  "药剂师",
  "挂号",
  "收费",
  "医技",
  "导诊",
];
const recipientLabel = (role) => (role === "all" ? "所有人" : role);

// The directory contains legacy single labels, CSV, Python lists and JSON arrays.
function parseAudience(value) {
  if (Array.isArray(value)) return [...value];
  return String(value || "")
    .replace(/[\[\]'"]/g, "")
    .split(",")
    .map((role) => role.trim())
    .filter(Boolean);
}

function audienceLabels(value) {
  return parseAudience(value).map(recipientLabel).join("、");
}

function noticeForm(row = {}) {
  return {
    title: row.title || "",
    content: row.content || "",
    isemergency: row.isemergency || 0,
    towho: parseAudience(row.towho),
    expiredtime: row.expiredtime || "",
    ...(row.uuid ? { notice_id: row.uuid } : {}),
  };
}

const form = ref(noticeForm());
const canSubmit = computed(() => {
  const { title, content, towho } = form.value;
  return Boolean(title.trim() && content.trim() && towho.length);
});

const handleAdd = () => {
  isEdit.value = false;
  form.value = noticeForm();
  dialogVisible.value = true;
};

const handleEdit = (row) => {
  isEdit.value = true;
  form.value = noticeForm(row);
  dialogVisible.value = true;
};

const submit = async () => {
  if (!canSubmit.value) return;
  const save = isEdit.value ? updateNotice : createNotice;
  // Send an explicit empty string when clearing the date. Axios omits null fields.
  try {
    await save({ ...form.value, expiredtime: form.value.expiredtime || "" });
  } catch {
    // The request interceptor already displayed the error. Keep the draft open.
    return;
  }
  ElMessage.success("操作成功");
  dialogVisible.value = false;
  await fetchList();
};

const handleDelete = (row) => {
  ElMessageBox.confirm("确认删除该通知？", "提示", { type: "warning" })
    .then(async () => {
      await deleteNotice({ notice_id: row.uuid });
      ElMessage.success("删除成功");
      fetchList();
    })
    .catch(() => {});
};

onMounted(fetchList);
</script>
