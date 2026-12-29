<template>
  <el-dropdown @command="handleCommand" trigger="click">
    <button type="button" aria-label="账户菜单" class="avatar-container">
      <div class="avatar-wrapper">
        <img
          v-if="showAvatar"
          :src="avatar"
          alt="用户头像"
          class="user-avatar"
          referrerpolicy="no-referrer"
          @error="avatarFailed = true"
        />
        <span v-else class="user-avatar avatar-fallback" role="img" aria-label="用户头像">{{
          initial
        }}</span>
      </div>
      <div class="user-info">
        <div class="username">{{ username }}</div>
        <div class="user-role">{{ userRole }}</div>
      </div>
      <ArrowDown class="avatar-dropdown-icon" />
    </button>

    <template #dropdown>
      <el-dropdown-menu class="custom-dropdown">
        <div class="dropdown-header">
          <img
            v-if="showAvatar"
            :src="avatar"
            alt="用户头像"
            class="header-avatar"
            referrerpolicy="no-referrer"
            @error="avatarFailed = true"
          />
          <span v-else class="header-avatar avatar-fallback" role="img" aria-label="用户头像">{{
            initial
          }}</span>
          <div class="header-info">
            <div class="header-username">{{ username }}</div>
            <div class="header-role">{{ userRole }}</div>
          </div>
        </div>

        <el-dropdown-item command="personalCenter" class="dropdown-item">
          <User class="dropdown-icon" />
          <span>个人中心</span>
        </el-dropdown-item>

        <el-dropdown-item v-if="canOpenIdentity" command="identity" class="dropdown-item">
          <UserFilled class="dropdown-icon" />
          <span>用户与权限</span>
        </el-dropdown-item>

        <el-dropdown-item v-if="canManageSystem" command="settings" class="dropdown-item">
          <Setting class="dropdown-icon" />
          <span>系统设置</span>
        </el-dropdown-item>

        <el-divider></el-divider>

        <el-dropdown-item command="logout" class="dropdown-item logout-item">
          <SwitchButton class="dropdown-icon" />
          <span>退出登录</span>
        </el-dropdown-item>
      </el-dropdown-menu>
    </template>
  </el-dropdown>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { useStore } from "vuex";
import { useRouter } from "vue-router";
import { identityPages } from "@/apps/identity";
import { roleLabel, userInitial } from "@/utils/userPresentation";
import { ArrowDown, User, UserFilled, Setting, SwitchButton } from "@element-plus/icons-vue";

defineOptions({
  name: "VabAvatar",
});

const store = useStore();
const router = useRouter();
const canOpenIdentity = computed(() => identityPages(store).length > 0);

const avatar = computed(() => store.getters["user/avatar"]);
const username = computed(() => store.getters["user/username"]);
const avatarFailed = ref(false);
const showAvatar = computed(
  () => typeof avatar.value === "string" && avatar.value.trim() && !avatarFailed.value
);
const initial = computed(() => userInitial(username.value));
watch(avatar, () => {
  avatarFailed.value = false;
});
const canManageSystem = computed(() =>
  (store.getters["user/permissions"] || []).some((role) => ["super_admin", "admin"].includes(role))
);

const userRole = computed(() => roleLabel(store.getters["user/permissions"]));

const handleCommand = (command) => {
  switch (command) {
    case "logout":
      store.dispatch("user/logout");
      break;
    case "identity":
      window.open("/iam/", "_blank", "noopener,noreferrer");
      break;
    case "personalCenter":
      personalCenter();
      break;
    case "settings":
      settings();
      break;
  }
};

const personalCenter = () => {
  router.push({ name: "Account" });
};

const settings = () => {
  router.push({ name: "Config" });
};
</script>

<style lang="scss" scoped>
.avatar-container {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 6px 8px;
  border: 0;
  border-radius: var(--ui-radius);
  background: transparent;
  color: var(--ui-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.avatar-container:hover {
  background: var(--el-fill-color-light);
}
.avatar-container:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 2px;
}
.avatar-wrapper {
  display: flex;
  flex: none;
}
.user-avatar {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  object-fit: cover;
}
.avatar-fallback {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font-size: 16px;
  font-weight: 600;
}
.user-info {
  min-width: 0;
  max-width: 160px;
}
.username {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 500;
}
.user-role {
  margin-top: 3px;
  color: var(--ui-text-secondary);
  font-size: 12px;
}
.avatar-dropdown-icon {
  width: 14px;
  height: 14px;
  color: var(--ui-text-secondary);
}
.custom-dropdown {
  min-width: 220px;
  padding: 4px;
  background: var(--ui-surface);
}
.dropdown-header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  margin-bottom: 4px;
  border-bottom: 1px solid var(--ui-border);
  color: var(--ui-text);
}
.header-avatar {
  width: 40px;
  height: 40px;
  flex: none;
  border-radius: 50%;
  object-fit: cover;
}
.header-info {
  min-width: 0;
}
.header-username {
  font-size: 14px;
  font-weight: 500;
  overflow-wrap: anywhere;
}
.header-role {
  margin-top: 4px;
  color: var(--ui-text-secondary);
  font-size: 12px;
}
.dropdown-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
}
.dropdown-icon {
  width: 16px;
  height: 16px;
  flex: none;
}
.logout-item {
  color: var(--el-color-danger);
}
.custom-dropdown .el-divider {
  margin: 4px 0;
}
@media (max-width: 767px) {
  .user-info {
    display: none;
  }
  .avatar-container {
    gap: 6px;
    padding: 4px;
  }
}
</style>
