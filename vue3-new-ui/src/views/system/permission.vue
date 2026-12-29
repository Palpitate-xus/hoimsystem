<template>
  <div class="app-container permission-page">
    <el-alert
      v-if="!authorized"
      title="当前账号没有权限管理权限"
      type="warning"
      :closable="false"
    />
    <el-card v-else v-loading="loading">
      <el-tabs v-model="tab" @tab-change="changeTab">
        <el-tab-pane v-if="!iam" label="用户权限" name="users">
          <IdentityUsers
            v-if="actor"
            embedded
            :actor="actor"
            :catalog-roles="roles"
            :refresh-key="usersRevision"
            @policy="openPolicy('user', $event)"
          />
        </el-tab-pane>
        <el-tab-pane label="角色权限" name="roles">
          <el-table :data="roles" empty-text="暂无角色">
            <el-table-column prop="label" label="角色" />
            <el-table-column prop="key" label="标识" />
            <el-table-column label="操作" width="140"
              ><template #default="{ row }"
                ><el-button
                  size="small"
                  :disabled="!canReadPolicy"
                  @click="openPolicy('role', row.key)"
                  >{{
                    row.manageable && canCall("PUT /api/access/policies/{kind}/{key}")
                      ? "配置权限"
                      : "查看权限"
                  }}</el-button
                ></template
              ></el-table-column
            >
          </el-table>
        </el-tab-pane>
        <el-tab-pane v-if="canReadAudit" label="权限审计" name="audit">
          <el-button @click="fetchAudit">刷新记录</el-button>
          <el-table
            :data="auditRows"
            max-height="60vh"
            class="audit-table"
            empty-text="暂无权限变更记录"
          >
            <el-table-column prop="created_at" label="时间" min-width="180" />
            <el-table-column prop="actor" label="操作人" min-width="100" />
            <el-table-column prop="subject" label="对象" min-width="140" />
            <el-table-column prop="action" label="操作" min-width="130" />
            <el-table-column label="变更摘要" min-width="280"
              ><template #default="{ row }"
                ><span class="audit-summary">{{ row.change.summary }}</span></template
              ></el-table-column
            >
            <el-table-column label="详情" width="110"
              ><template #default="{ row }"
                ><el-button size="small" @click="openAudit(row)">查看详情</el-button></template
              ></el-table-column
            >
          </el-table>
          <el-pagination
            v-if="auditTotal > 0"
            class="pagination-wrapper"
            v-model:current-page="auditPage"
            :page-size="20"
            :total="auditTotal"
            layout="prev, pager, next, total"
            @current-change="fetchAudit"
          />
        </el-tab-pane>
      </el-tabs>
    </el-card>
    <el-dialog
      v-model="auditVisible"
      title="权限变更详情"
      width="min(1000px, 94vw)"
      top="6vh"
      destroy-on-close
    >
      <template v-if="auditDetail">
        <p class="audit-meta"
          >#{{ auditDetail.id }} · {{ auditDetail.actor }} · {{ auditDetail.subject }} ·
          {{ auditDetail.action }} · {{ auditDetail.created_at }}</p
        >
        <p>{{ auditDetail.change.summary }}</p>
        <el-tabs v-model="auditView">
          <el-tab-pane v-if="auditDetail.change.before" label="配置变化" name="changes">
            <div class="audit-content" aria-label="权限配置变化">
              <template v-if="auditDetail.change.before">
                <template v-if="auditDetail.change.explicit">
                  <section v-for="group in auditGroups" :key="group.label"
                    ><h4>{{ group.label }}（{{ group.codes.length }} 项）</h4>
                    <div v-for="code in group.codes" :key="code" class="audit-permission"
                      ><span>{{ permissionLabels.get(code)?.label || code }}</span
                      ><code>{{
                        permissionLabels.get(code)
                          ? `${permissionLabels.get(code).method} ${permissionLabels.get(code).path}`
                          : code
                      }}</code></div
                    >
                  </section>
                </template>
                <template v-else>
                  <section v-for="side in ['before', 'after']" :key="side"
                    ><h4
                      >{{ side === "before" ? "变更前" : "变更后" }}：{{
                        auditStrategy(auditDetail.change[side].allowed_permissions)
                      }}</h4
                    >
                    <div
                      v-for="code in auditDetail.change[side].allowed_permissions || []"
                      :key="code"
                      class="audit-permission"
                      ><span>{{ permissionLabels.get(code)?.label || code }}</span
                      ><code>{{
                        permissionLabels.get(code)
                          ? `${permissionLabels.get(code).method} ${permissionLabels.get(code).path}`
                          : code
                      }}</code></div
                    >
                  </section>
                </template>
              </template>
            </div>
          </el-tab-pane>
          <el-tab-pane label="完整审计原值" name="raw" lazy>
            <pre class="audit-content audit-raw">{{ auditDetail.change.raw }}</pre>
          </el-tab-pane>
        </el-tabs>
      </template>
      <template #footer><el-button @click="auditVisible = false">关闭详情</el-button></template>
    </el-dialog>
    <el-drawer
      v-model="policyVisible"
      :title="
        policy ? `${policy.kind === 'role' ? '角色' : '用户'}权限：${policy.label}` : '权限配置'
      "
      size="min(900px, 100vw)"
      destroy-on-close
    >
      <div v-loading="policyLoading">
        <template v-if="policy">
          <el-alert
            v-if="conflict"
            title="权限已被其他管理员修改。请重新加载后保存。"
            type="warning"
            :closable="false"
          />
          <el-form class="dialog-form" label-width="100px">
            <el-form-item label="权限来源">
              <el-radio-group v-model="inherit" :disabled="!canEdit || saving" aria-label="权限来源"
                ><el-radio :value="true"
                  >继承{{ policy.kind === "user" ? "角色" : "默认" }}权限</el-radio
                ><el-radio :value="false">自定义权限</el-radio></el-radio-group
              >
            </el-form-item>
            <el-form-item v-if="scopeOptions.length > 1" label="数据范围"
              ><el-select v-model="scope" aria-label="数据范围" :disabled="!canEdit || saving"
                ><el-option
                  v-for="item in scopeOptions"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value" /></el-select
            ></el-form-item>
            <el-form-item
              v-if="
                policy.kind === 'user' &&
                policy.effective_data_scope &&
                policy.effective_data_scope !== scope
              "
              label="当前生效范围"
              >{{ scopeLabel(policy.effective_data_scope ?? policy.data_scope) }}</el-form-item
            >
            <el-form-item v-if="policy.kind === 'user'" label="停用访问"
              ><el-switch v-model="disabled" aria-label="停用访问" :disabled="!canEdit || saving"
            /></el-form-item>
          </el-form>
          <div class="permission-controls">
            <el-radio-group
              v-if="hasMcp || hasApps"
              v-model="category"
              aria-label="权限类型"
              @change="switchCategory"
            >
              <el-radio-button value="business">业务权限</el-radio-button>
              <el-radio-button v-if="hasApps" value="apps">工作站</el-radio-button>
              <el-radio-button v-if="hasMcp" value="duty">值班 MCP</el-radio-button>
              <el-radio-button v-if="hasMcp" value="his">HIS MCP</el-radio-button>
            </el-radio-group>
            <el-select
              v-if="category !== 'apps'"
              v-model="module"
              filterable
              clearable
              placeholder="全部模块"
              aria-label="权限模块"
              @change="permissionPage = 1"
              ><el-option label="全部模块" value="" /><el-option
                v-for="item in modules"
                :key="item.key"
                :label="item.label"
                :value="item.key"
            /></el-select>
            <el-input
              v-model="search"
              aria-label="搜索接口权限"
              :placeholder="category === 'apps' ? '搜索工作站' : '搜索名称、方法或路径'"
              clearable
              @input="permissionPage = 1"
            />
          </div>
          <div class="permission-actions">
            <span v-if="category === 'apps'" class="selection-count">
              已选工作站
              {{ filteredPermissions.filter((item) => selectedCodes.has(item.code)).length }} /
              {{ filteredPermissions.length }}
            </span>
            <span v-else class="selection-count">
              {{ inherit ? "继承策略" : `已选择 ${selected.length} 项` }} · 当前匹配
              {{ filteredPermissions.length }} 项
            </span>
            <template v-if="canSelect">
              <el-button size="small" @click="selectPage(true)">选中本页</el-button>
              <el-button size="small" @click="selectPage(false)">取消本页</el-button>
            </template>
          </div>
          <div
            v-if="category === 'apps'"
            role="group"
            aria-label="工作站权限"
            class="station-grants"
          >
            <div v-for="item in pagedPermissions" :key="item.code" class="station-grant">
              <StationMark :type="item.path" />
              <div>
                <el-checkbox
                  :model-value="selectedCodes.has(item.code)"
                  :disabled="!canSelect || !canGrant(item)"
                  @change="toggleStation(item, $event)"
                  >{{ item.label }}</el-checkbox
                >
                <el-button
                  v-if="canSelect && available.has(item.code) && !canGrant(item)"
                  type="primary"
                  link
                  @click="showRequiredPermission(item)"
                  >去配置{{
                    permissionLabels.get(item.api_permission)?.label || "业务权限"
                  }}</el-button
                >
              </div>
            </div>
          </div>
          <el-checkbox-group
            v-else
            :model-value="displayedPermissions"
            class="permission-list"
            aria-label="接口权限"
            @update:model-value="updateSelection"
          >
            <el-checkbox
              v-for="item in pagedPermissions"
              :key="item.code"
              :value="item.code"
              :disabled="!canSelect || !canGrant(item)"
            >
              <span>{{ item.label }}</span>
              <small v-if="available.has(item.code) && !canGrant(item)">未选对应业务权限</small>
              <code>{{ item.method }} {{ item.path }}</code>
            </el-checkbox>
          </el-checkbox-group>
          <el-pagination
            v-if="category !== 'apps' && filteredPermissions.length > 0"
            class="pagination-wrapper"
            v-model:current-page="permissionPage"
            :page-size="40"
            :total="filteredPermissions.length"
            layout="prev, pager, next, total"
          />
        </template>
      </div>
      <template #footer
        ><el-button :disabled="!canReadPolicy || policyLoading || saving" @click="reloadPolicy"
          >重新加载</el-button
        ><el-button @click="policyVisible = false">关闭</el-button
        ><el-button
          type="primary"
          :loading="saving"
          :disabled="!canEdit || policyLoading || conflict"
          @click="submitPolicy"
          >保存权限</el-button
        ></template
      >
    </el-drawer>
  </div>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { useStore } from "vuex";
import StationMark from "@/apps/shared/StationMark.vue";
import { ElMessage, ElMessageBox } from "element-plus";
import router from "@/router";
import IdentityUsers from "./IdentityUsers.vue";
import { getAccessCatalog, getAccessPolicy, saveAccessPolicy, getAccessAudit } from "@/api/access";
import { accessAudit, strategy as auditStrategy } from "@/utils/accessAudit.cjs";
import { matchesSearch } from "@/utils/search.cjs";
const props = defineProps({ userId: [String, Number], iam: Boolean });
const store = useStore(),
  tab = ref(props.iam ? "roles" : "users"),
  loading = ref(false),
  saving = ref(false),
  roles = ref([]),
  permissions = ref([]),
  usersRevision = ref(0),
  audit = ref([]),
  auditPage = ref(1),
  auditTotal = ref(0);
const policyVisible = ref(false),
  policyLoading = ref(false),
  policy = ref(null),
  inherit = ref(true),
  selected = ref([]),
  scope = ref("existing"),
  disabled = ref(false),
  conflict = ref(false),
  category = ref("business"),
  module = ref(""),
  search = ref(""),
  permissionPage = ref(1);
let generation = 0,
  policyRequest = 0,
  auditRequest = 0,
  policyTarget;
const auditVisible = ref(false),
  auditDetail = ref(null),
  auditView = ref("changes");
const auditRows = computed(() =>
  audit.value.map((row) => ({
    ...row,
    change: accessAudit(
      row.detail,
      (key) => roles.value.find((role) => role.key === key)?.label || key
    ),
  }))
);
const permissionLabels = computed(
  () => new Map(permissions.value.map((item) => [item.code, item]))
);
const auditGroups = computed(() => [
  { label: "新增配置项", codes: auditDetail.value?.change.added || [] },
  { label: "撤销配置项", codes: auditDetail.value?.change.removed || [] },
]);
function openAudit(row) {
  if (!canReadAudit.value) return;
  auditDetail.value = row;
  auditView.value = row.change.before ? "changes" : "raw";
  auditVisible.value = true;
}
const actor = ref(null);
const identity = computed(() =>
  JSON.stringify([
    store.state.user.accessToken,
    store.getters["user/username"],
    store.getters["user/permissions"],
  ])
);
const authorized = computed(
  () =>
    !!store.state.user.accessToken &&
    (store.getters["user/permissions"] || []).some((role) =>
      ["admin", "super_admin"].includes(role)
    )
);
const canCall = (code) =>
  !store.getters["user/authorization"] ||
  store.getters["user/authorization"].permission_codes.includes(code);
const canReadAudit = computed(() => authorized.value && canCall("GET /api/access/audit"));
const canReadPolicy = computed(
  () =>
    authorized.value &&
    canCall("GET /api/access/catalog") &&
    canCall("GET /api/access/policies/{kind}/{key}")
);
const available = computed(() => new Set(policy.value?.available_permissions || []));
// Keep the custom draft intact when previewing the inherited role or default permissions.
const displayedPermissions = computed(() => {
  if (!inherit.value || !policy.value) return selected.value;
  if (policy.value.allowed_permissions === null) return policy.value.effective_permissions;
  if (policy.value.kind === "user") return policy.value.available_permissions;
  return policy.value.available_permissions.filter((code) =>
    permissionLabels.value.get(code)?.default_roles?.includes(policy.value.role)
  );
});
const selectedCodes = computed(() => new Set(displayedPermissions.value));
const hasApps = computed(() => permissions.value.some((item) => item.method === "APP"));
const hasMcp = computed(() => permissions.value.some((item) => item.method === "MCP"));
const categoryPermissions = computed(() =>
  permissions.value.filter((item) => {
    if (item.method === "APP") return category.value === "apps";
    if (item.method !== "MCP") return category.value === "business";
    return category.value === (Object.hasOwn(item, "api_permission") ? "his" : "duty");
  })
);
const modules = computed(() => [
  ...new Map(
    categoryPermissions.value.map((item) => [
      item.module,
      { key: item.module, label: item.module_label },
    ])
  ).values(),
]);
const scopeOptions = computed(
  () =>
    roles.value.find((role) => role.key === policy.value?.role || role.key === policy.value?.key)
      ?.scope_options || [{ value: "existing", label: "现有业务范围" }]
);
const scopeLabel = (value) =>
  scopeOptions.value.find((item) => item.value === value)?.label || value;
const filteredPermissions = computed(() => {
  return categoryPermissions.value.filter(
    (item) =>
      (!module.value || item.module === module.value) &&
      matchesSearch(search.value, [
        item.label,
        item.method,
        item.path,
        item.code,
        item.module_label,
      ])
  );
});
const pagedPermissions = computed(() =>
  filteredPermissions.value.slice((permissionPage.value - 1) * 40, permissionPage.value * 40)
);
const canEdit = computed(
  () =>
    canReadPolicy.value &&
    policy.value?.editable &&
    canCall("PUT /api/access/policies/{kind}/{key}")
);
const canSelect = computed(
  () => canEdit.value && !inherit.value && !saving.value && !conflict.value
);
function notify(error, fallback) {
  if (error !== "cancel" && error !== "close")
    ElMessage.error(error?.response?.data?.detail || error?.msg || fallback);
}
async function fetchAudit() {
  if (!canReadAudit.value) return;
  const serial = generation,
    request = ++auditRequest;
  try {
    const res = await getAccessAudit({ page: auditPage.value, page_size: 20 });
    if (serial === generation && request === auditRequest && canReadAudit.value) {
      audit.value = res.data.list;
      auditTotal.value = res.data.total;
    }
  } catch (error) {
    if (serial === generation) notify(error, "审计查询失败");
  }
}
function changeTab(value) {
  if (value === "audit") fetchAudit();
}
async function openPolicy(kind, key) {
  if (!canReadPolicy.value) return;
  policyTarget = [kind, key];
  policyVisible.value = true;
  policyLoading.value = true;
  policy.value = null;
  conflict.value = false;
  selected.value = [];
  category.value = "business";
  search.value = "";
  permissionPage.value = 1;
  const serial = generation,
    request = ++policyRequest;
  try {
    const { data } = await getAccessPolicy(kind, key);
    if (serial !== generation || request !== policyRequest || !canReadPolicy.value) return;
    policy.value = data;
    inherit.value = data.allowed_permissions === null;
    updateSelection(data.allowed_permissions ?? data.effective_permissions);
    scope.value = data.data_scope;
    disabled.value = data.disabled;
    module.value = "";
  } catch (error) {
    if (serial === generation && request === policyRequest) notify(error, "权限查询失败");
  } finally {
    if (request === policyRequest) policyLoading.value = false;
  }
}
function reloadPolicy() {
  if (policyTarget) openPolicy(...policyTarget);
}
function toggleStation(item, checked) {
  if (!canSelect.value || !canGrant(item)) return;
  updateSelection(
    checked ? [...selected.value, item.code] : selected.value.filter((code) => code !== item.code)
  );
}
function showRequiredPermission(item) {
  const source = permissionLabels.value.get(item.api_permission);
  if (!source) return;
  category.value = "business";
  switchCategory();
  search.value = source.path;
}
function switchCategory() {
  if (category.value === "apps") search.value = "";
  module.value = "";
  permissionPage.value = 1;
}
function canGrant(item) {
  return (
    available.value.has(item.code) &&
    (!item.api_permission || selectedCodes.value.has(item.api_permission))
  );
}
function updateSelection(codes) {
  // Removing a source API also withdraws dependent stations and MCP tools.
  const allowed = new Set(codes.filter((code) => available.value.has(code)));
  selected.value = [...allowed].filter((code) => {
    const required = permissionLabels.value.get(code)?.api_permission;
    return !required || allowed.has(required);
  });
}
function selectPage(include) {
  const codes = pagedPermissions.value.filter(canGrant).map((item) => item.code);
  updateSelection(
    include ? [...selected.value, ...codes] : selected.value.filter((code) => !codes.includes(code))
  );
}
async function submitPolicy() {
  if (!canEdit.value || conflict.value || saving.value) return;
  const serial = generation,
    request = policyRequest,
    target = policy.value;
  const allowed = inherit.value ? null : selected.value.filter((code) => available.value.has(code));
  saving.value = true;
  try {
    if (allowed?.length === 0) {
      await ElMessageBox.confirm(`将清空“${target.label}”的业务权限，确认保存？`, "清空权限", {
        type: "warning",
      });
      if (
        serial !== generation ||
        request !== policyRequest ||
        target !== policy.value ||
        !canEdit.value
      )
        return;
    }
    await saveAccessPolicy(target.kind, target.key, {
      expected_version: target.version,
      allowed_permissions: allowed,
      data_scope: scope.value,
      disabled: target.kind === "user" && disabled.value,
    });
    if (serial === generation && request === policyRequest) {
      ElMessage.success("权限已保存");
      if (target.kind === "user") usersRevision.value++;
      await openPolicy(target.kind, target.key);
    }
  } catch (error) {
    if (error === "cancel" || error === "close") return;
    if (serial === generation && request === policyRequest) {
      if (error?.response?.status === 409) conflict.value = true;
      else notify(error, "权限保存失败");
    }
  } finally {
    saving.value = false;
  }
}
watch(canReadAudit, (value) => {
  if (!value) {
    auditRequest++;
    auditVisible.value = false;
    auditDetail.value = null;
    audit.value = [];
    auditTotal.value = 0;
    if (tab.value === "audit") tab.value = props.iam ? "roles" : "users";
  }
});
watch([actor, () => props.userId, canReadPolicy], ([current, userId, canRead]) => {
  if (!current || !canRead) return;
  if (userId == null) {
    if (props.iam && policyTarget?.[0] === "user") policyVisible.value = false;
    return;
  }
  if (
    Array.isArray(userId) ||
    !/^[1-9][0-9]{0,9}$/.test(String(userId)) ||
    Number(userId) >= 2 ** 31
  ) {
    policyVisible.value = false;
    ElMessage.warning("用户编号无效");
    return;
  }
  openPolicy("user", String(userId));
});
watch(policyVisible, (value) => {
  if (!value) {
    if (props.iam && props.userId != null && policyTarget?.[0] === "user" && authorized.value) {
      router.replace({ path: "/permissions" });
    }
    policyRequest++;
    policyTarget = null;
    policy.value = null;
    policyLoading.value = false;
  }
});
watch(
  identity,
  async () => {
    const serial = ++generation;
    policyRequest++;
    policyVisible.value = false;
    auditVisible.value = false;
    auditDetail.value = null;
    policy.value = null;
    actor.value = null;
    roles.value = [];
    permissions.value = [];
    audit.value = [];
    auditTotal.value = 0;
    if (!authorized.value || !canCall("GET /api/access/catalog")) return;
    loading.value = true;
    try {
      const { data } = await getAccessCatalog();
      if (serial !== generation || !authorized.value || !canCall("GET /api/access/catalog")) return;
      actor.value = data.actor;
      roles.value = data.roles;
      permissions.value = data.permissions;
    } catch (error) {
      if (serial === generation) notify(error, "权限目录加载失败");
    } finally {
      if (serial === generation) loading.value = false;
    }
  },
  { immediate: true }
);
</script>

<style scoped>
.permission-controls .el-select,
.dialog-form .el-select {
  width: 190px;
}
.permission-controls {
  margin-top: 14px;
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
}
.permission-controls .el-input {
  flex: 1;
  min-width: 180px;
}
.station-grants {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(248px, 100%), 1fr));
  gap: 12px;
}
.station-grant {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
}
.station-grant .el-button {
  display: block;
  white-space: normal;
  text-align: left;
  margin: 0;
}
.permission-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin: 12px 0;
}
.permission-actions .el-button + .el-button {
  margin-left: 0;
}
.permission-list {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  min-height: 90px;
}
.permission-list :deep(.el-checkbox) {
  height: auto;
  min-height: 48px;
  margin: 0;
  padding: 8px 0;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.permission-list :deep(.el-checkbox__label) {
  white-space: normal;
  overflow-wrap: anywhere;
}
.permission-list small {
  margin-left: 8px;
  color: var(--el-text-color-secondary);
}
.permission-list code {
  display: block;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.selection-count {
  margin-right: auto;
  color: var(--el-text-color-secondary);
}
.audit-summary {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  line-height: 1.5;
  max-height: 4.5em;
}
.audit-content {
  height: 50vh;
  overflow: auto;
}
.audit-raw {
  margin: 0;
  white-space: pre-wrap;
  font: inherit;
  overflow-wrap: anywhere;
}
.audit-meta {
  color: var(--el-text-color-secondary);
  overflow-wrap: anywhere;
}
.audit-permission {
  padding: 8px 0;
  border-bottom: 1px solid var(--el-border-color-lighter);
  overflow-wrap: anywhere;
}
.audit-permission code {
  display: block;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.audit-content h4 {
  margin: 12px 0;
}
.permission-page :deep(.el-pagination),
:deep(.el-drawer .el-pagination) {
  margin-top: 16px;
}
@media (max-width: 440px) {
  .permission-controls .el-radio-group {
    width: 100%;
  }
  .permission-controls :deep(.el-radio-button) {
    flex: 1;
  }
  .permission-controls :deep(.el-radio-button__inner) {
    width: 100%;
    padding-inline: 4px;
    font-size: 13px;
  }
}
</style>
