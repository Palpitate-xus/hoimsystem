<template>
  <div class="identity-users" :class="{ 'app-container': !embedded }">
    <div class="page-toolbar">
      <div class="page-filter-row">
        <el-input
          v-model="search"
          aria-label="搜索权限用户"
          placeholder="搜索用户名或用户ID"
          clearable
          maxlength="128"
          :disabled="!canRead"
          class="page-search-input"
          @keyup.enter="searchUsers"
          @clear="searchUsers"
        />
        <el-select
          v-model="roleFilter"
          aria-label="筛选角色"
          placeholder="全部角色"
          :disabled="!canRead"
          clearable
          @change="searchUsers"
        >
          <el-option v-for="role in roles" :key="role.key" :label="role.label" :value="role.key" />
        </el-select>
        <el-select
          v-model="statusFilter"
          aria-label="筛选状态"
          placeholder="全部状态"
          :disabled="!canRead"
          clearable
          @change="searchUsers"
        >
          <el-option label="启用" :value="true" />
          <el-option label="停用" :value="false" />
        </el-select>
        <el-button type="primary" :disabled="!canRead" @click="searchUsers">搜索</el-button>
        <el-button :disabled="!canRead" aria-label="刷新用户" @click="fetchUsers">刷新</el-button>
      </div>
      <div class="page-actions">
        <el-button
          v-if="!embedded && allowed('create')"
          type="primary"
          class="create-action"
          @click="open('create')"
        >
          新增职工账号
        </el-button>
        <el-button v-if="embedded && canRead" tag="a" href="/iam/#/users" type="primary"
          >用户管理中心</el-button
        >
      </div>
    </div>
    <record-table v-loading="loading" :current-page="page" :data="users" :empty-text="emptyText">
      <el-table-column prop="user_id" label="用户 ID" width="90" />
      <el-table-column prop="username" label="用户名" min-width="140" />
      <el-table-column label="角色" min-width="110">
        <template #default="{ row }">{{ roleLabel([row.user_role]) }}</template>
      </el-table-column>
      <el-table-column label="状态" min-width="100">
        <template #default="{ row }">
          <el-tag :type="row.enabled ? 'success' : 'info'" effect="light">
            {{ row.role_disabled ? "角色停用" : row.enabled ? "启用" : "停用" }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="操作" min-width="320">
        <template #default="{ row }">
          <el-button size="small" :disabled="!allowed('policy', row)" @click="openPermissions(row)"
            >用户权限</el-button
          >
          <el-button size="small" :disabled="!allowed('role', row)" @click="open('role', row)"
            >修改角色</el-button
          >
          <template v-if="embedded">
            <el-button
              size="small"
              :disabled="!allowed('password', row)"
              @click="open('password', row)"
              >重置密码</el-button
            >
            <el-button
              size="small"
              type="danger"
              :disabled="!allowed('delete', row)"
              @click="open('delete', row)"
              >删除</el-button
            >
          </template>
          <template v-else>
            <el-button
              size="small"
              :disabled="!allowed('status', row)"
              @click="open('status', row)"
              >{{ row.disabled ? "启用" : "停用" }}</el-button
            >
            <el-dropdown class="more-actions" trigger="click" @command="open($event, row)">
              <el-button
                size="small"
                :disabled="!secondaryActions.some((item) => allowed(item.key, row))"
                >更多</el-button
              >
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item
                    v-for="item in secondaryActions"
                    :key="item.key"
                    :command="item.key"
                    :disabled="!allowed(item.key, row)"
                    :divided="item.key === 'delete'"
                    >{{ item.label }}</el-dropdown-item
                  >
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </template>
        </template>
      </el-table-column>
    </record-table>
    <el-pagination
      v-if="total > 0"
      class="pagination-wrapper"
      v-model:current-page="page"
      :page-size="20"
      :total="total"
      layout="total, prev, pager, next"
    />
    <IdentityUserDialog
      v-if="dialog"
      :action="dialog.action"
      :row="dialog.row"
      :roles="formRoles"
      :saving="saving"
      :account-error="accountError"
      @clear-error="accountError = ''"
      @close="closeDialog"
      @submit="submit"
    />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { useStore } from "vuex";
import router from "@/router";
import {
  createStaffAccount,
  deleteUser,
  getUserList,
  resetUserPassword,
  revokeUserSessions,
  updateUserRole,
} from "@/api/user";
import { getAccessPolicy, saveAccessPolicy } from "@/api/access";
import { assignableRoles, canManageAccount, statusUpdate } from "./identityAccess.cjs";
import IdentityUserDialog from "./IdentityUserDialog.vue";
import { normalizeSearchText } from "@/utils/search.cjs";
import { roleLabel, roleOptions } from "@/utils/userPresentation";

const props = defineProps({
  embedded: Boolean,
  actor: Object,
  catalogRoles: Array,
  refreshKey: Number,
});
const emit = defineEmits(["policy"]);
const store = useStore();
const roles = computed(() => props.catalogRoles ?? roleOptions);
const currentRoles = computed(() => store.getters["user/permissions"] || []);
const actor = computed(
  () =>
    props.actor ?? {
      role: currentRoles.value.includes("super_admin") ? "super_admin" : "admin",
    }
);
function canCall(code) {
  const authorization = store.getters["user/authorization"];
  return authorization ? authorization.permission_codes.includes(code) : props.embedded;
}
const canRead = computed(
  () =>
    !!store.state.user.accessToken &&
    currentRoles.value.some((role) => ["super_admin", "admin"].includes(role)) &&
    canCall("GET /api/user/getList")
);
const identity = computed(() =>
  JSON.stringify([
    store.state.user.accessToken,
    store.getters["user/username"],
    currentRoles.value,
    canRead.value,
  ])
);
function allowed(action, row) {
  return canRead.value && canManageAccount(actor.value, row, action, canCall);
}
function openPermissions(row) {
  if (!allowed("policy", row)) return;
  if (props.embedded) emit("policy", row.user_id);
  else router.push({ path: "/permissions", query: { user_id: String(row.user_id) } });
}

const secondaryActions = [
  { key: "password", label: "重置密码" },
  { key: "revoke", label: "强制退出" },
  { key: "delete", label: "删除账号" },
];
const dialog = ref(null);
const saving = ref(false);
const accountError = ref("");
const formRoles = computed(() => assignableRoles(roles.value, actor.value, dialog.value?.action));
let controller;

function open(action, row) {
  if (dialog.value || !allowed(action, row)) return;
  dialog.value = { action, row };
}
function closeDialog() {
  controller?.abort();
  controller = null;
  dialog.value = null;
  saving.value = false;
  accountError.value = "";
}
watch(
  () => dialog.value && !allowed(dialog.value.action, dialog.value.row),
  (revoked) => {
    if (revoked) closeDialog();
  },
  { flush: "sync" }
);

async function submit(data) {
  const target = dialog.value;
  if (!target || saving.value || !allowed(target.action, target.row)) return;
  const { action, row } = target;
  if (
    ["create", "role"].includes(action) &&
    !formRoles.value.some(({ key }) => key === data.user_role)
  )
    return;
  controller = new AbortController();
  saving.value = true;
  try {
    if (action === "status") {
      const { data: policy } = await getAccessPolicy("user", row.user_id);
      if (target !== dialog.value) return;
      const update = statusUpdate(row, policy);
      if (!update) {
        ElMessage.warning("账号或权限已变更，请核对后重试");
        closeDialog();
        await fetchUsers();
        return;
      }
      await saveAccessPolicy("user", row.user_id, update);
    } else if (action === "create") {
      await createStaffAccount(data, controller.signal);
    } else if (action === "role") {
      await updateUserRole({ user_id: row.user_id, user_role: data.user_role });
    } else if (action === "password") {
      await resetUserPassword(
        { user_id: row.user_id, new_password: data.password },
        controller.signal
      );
    } else if (action === "revoke") {
      await revokeUserSessions(row.user_id);
    } else if (action === "delete") {
      await deleteUser({ user_id: row.user_id });
    }
    if (target !== dialog.value) return;
    ElMessage.success(
      {
        status: row?.disabled ? "账号已启用" : "账号已停用",
        create: "职工账号已创建",
        role: "角色已保存",
        password: "密码已重置",
        revoke: "已结束全部登录会话",
        delete: "账号已删除",
      }[action]
    );
    closeDialog();
    if (action === "create") {
      search.value = data.username;
      roleFilter.value = "";
      statusFilter.value = undefined;
      searchUsers();
    } else if (["delete", "status", "role"].includes(action)) {
      await fetchUsers();
    }
  } catch (cause) {
    if (target !== dialog.value) return;
    if (cause?.response?.status === 409) {
      if (action === "create") accountError.value = "该账号已被使用";
      else {
        closeDialog();
        await fetchUsers();
      }
    } else if (cause?.message === "密码加密失败，请稍后重试") {
      ElMessage.error(cause.message);
    }
  } finally {
    if (target === dialog.value) saving.value = false;
  }
}

const search = ref("");
const keyword = ref("");
const roleFilter = ref("");
const statusFilter = ref();
const users = ref([]);
const page = ref(1);
const total = ref(0);
const loading = ref(false);
const error = ref("");
let request = 0;
const emptyText = computed(() => {
  if (!canRead.value) return "未授权查询用户";
  if (error.value) return error.value;
  return keyword.value || roleFilter.value || typeof statusFilter.value === "boolean"
    ? "未找到匹配用户"
    : "暂无用户";
});

async function fetchUsers() {
  if (!canRead.value) return;
  const current = ++request;
  loading.value = true;
  error.value = "";
  try {
    const res = await getUserList({
      page: page.value,
      page_size: 20,
      include_status: true,
      ...(roleFilter.value ? { role: roleFilter.value } : {}),
      ...(keyword.value ? { keyword: keyword.value } : {}),
      ...(typeof statusFilter.value === "boolean" ? { enabled: statusFilter.value } : {}),
    });
    if (current !== request) return;
    users.value = res.data || [];
    total.value = res.total ?? users.value.length;
  } catch {
    if (current !== request) return;
    users.value = [];
    total.value = 0;
    error.value = "用户查询失败，请重新搜索";
  } finally {
    if (current === request) loading.value = false;
  }
}
function searchUsers() {
  keyword.value = normalizeSearchText(search.value);
  if (page.value === 1) fetchUsers();
  else page.value = 1;
}
watch([page, () => props.refreshKey], fetchUsers);
watch(
  identity,
  () => {
    request++;
    closeDialog();
    users.value = [];
    total.value = 0;
    loading.value = false;
    roleFilter.value = search.value = "";
    statusFilter.value = undefined;
    searchUsers();
  },
  { immediate: true, flush: "sync" }
);
onBeforeUnmount(() => {
  request++;
  closeDialog();
});
</script>

<style scoped>
.identity-users .page-toolbar .el-select {
  width: 148px;
}
.more-actions {
  vertical-align: middle;
}
@media (max-width: 767px) {
  .identity-users .page-toolbar {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
  }
  .identity-users .page-toolbar > div {
    display: contents;
  }
  .identity-users .page-filter-row > .page-search-input {
    grid-column: 1 / -1;
    width: 100%;
  }
  .identity-users .page-toolbar .el-select,
  .identity-users .page-actions > .el-button,
  .identity-users .page-toolbar:not(:has(.page-actions .el-button)) .el-button {
    grid-column: span 2;
    width: 100%;
  }
  .identity-users .page-toolbar .el-button {
    padding-inline: 6px;
  }
}
</style>
