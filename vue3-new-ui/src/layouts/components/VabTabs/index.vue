<template>
  <div id="tabs-container" class="tabs-container">
    <el-tabs
      v-model="tabActive"
      class="tabs-content"
      type="card"
      @tab-click="handleTabClick"
      @tab-remove="handleTabRemove"
    >
      <el-tab-pane
        v-for="item in visitedRoutes"
        :key="item.path"
        :closable="!isAffix(item)"
        :name="item.path"
      >
        <template #label>
          <span class="tab-label">
            <el-icon v-if="getTabIcon(item)" class="tab-icon">
              <component :is="getTabIcon(item)"></component>
            </el-icon>
            <span class="tab-title">{{ getTabTitle(item) }}</span>
          </span>
        </template>
      </el-tab-pane>
    </el-tabs>

    <el-dropdown @command="handleCommand" trigger="click">
      <button type="button" class="tabs-more-trigger" aria-label="更多操作">
        <span>更多操作</span>
        <el-icon><arrow-down /></el-icon>
      </button>
      <template #dropdown>
        <el-dropdown-menu class="tabs-more">
          <el-dropdown-item command="closeOtherstabs">
            <el-icon><circle-close /></el-icon>
            关闭其他
          </el-dropdown-item>
          <el-dropdown-item command="closeLefttabs">
            <el-icon><back /></el-icon>
            关闭左侧
          </el-dropdown-item>
          <el-dropdown-item command="closeRighttabs">
            <el-icon><right /></el-icon>
            关闭右侧
          </el-dropdown-item>
          <el-dropdown-item command="closeAlltabs">
            <el-icon><remove /></el-icon>
            关闭全部
          </el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
  </div>
</template>

<script>
import path from "path";
import { faToElIcon } from "@/utils/vab";
import { findNavigationTrail } from "@/navigation";
import { mapGetters } from "vuex";
import { ArrowDown, CircleClose, Back, Right, Remove } from "@element-plus/icons-vue";

export default {
  name: "VabTabs",
  components: {
    ArrowDown,
    CircleClose,
    Back,
    Right,
    Remove,
  },
  data() {
    return {
      affixtabs: [],
      tabActive: "",
    };
  },

  computed: {
    ...mapGetters({
      visitedRoutes: "tabsBar/visitedRoutes",
      routes: "routes/routes",
      navigation: "routes/navigation",
    }),
  },
  watch: {
    $route: {
      handler(route) {
        this.inittabs();
        this.addtabs();
        let tabActive = "";
        this.visitedRoutes.forEach((item, index) => {
          if (item.path === this.$route.path) {
            tabActive = item.path;
          }
        });
        this.tabActive = tabActive;
      },
      immediate: true,
    },
  },
  methods: {
    getTabTitle(item) {
      return findNavigationTrail(this.navigation, item).at(-1)?.meta.title || item.meta.title;
    },
    async handleTabRemove(tabActive) {
      let view;
      this.visitedRoutes.forEach((item, index) => {
        if (tabActive == item.path) {
          view = item;
        }
      });
      const { visitedRoutes } = await this.$store.dispatch("tabsBar/delRoute", view);
      if (this.isActive(view)) {
        this.toLastTag(visitedRoutes, view);
      }
    },
    handleTabClick(tab) {
      const route = this.visitedRoutes.filter((item, index) => {
        if (tab.index == index) return item;
      })[0];
      if (this.$route.path !== route.path) {
        this.$router.push({
          path: route.path,
          query: route.query,
          fullPath: route.fullPath,
        });
      } else {
        return false;
      }
    },
    isActive(route) {
      return route.path === this.$route.path;
    },
    isAffix(tag) {
      return tag.meta && tag.meta.affix;
    },
    filterAffixtabs(routes, basePath = "/") {
      let tabs = [];
      routes.forEach((route) => {
        if (route.meta && route.meta.affix) {
          const tagPath = path.resolve(basePath, route.path);
          tabs.push({
            fullPath: tagPath,
            path: tagPath,
            name: route.name,
            meta: { ...route.meta },
          });
        }
        if (route.children) {
          const temptabs = this.filterAffixtabs(route.children, route.path);
          if (temptabs.length >= 1) {
            tabs = [...tabs, ...temptabs];
          }
        }
      });
      return tabs;
    },
    inittabs() {
      const affixtabs = (this.affixtabs = this.filterAffixtabs(this.routes));
      for (const tag of affixtabs) {
        if (tag.name) {
          this.$store.dispatch("tabsBar/addVisitedRoute", tag);
        }
      }
    },
    addtabs() {
      const { name } = this.$route;
      if (name) {
        this.$store.dispatch("tabsBar/addVisitedRoute", this.$route);
      }
      return false;
    },
    handleCommand(command) {
      switch (command) {
        case "closeOtherstabs":
          this.closeOtherstabs();
          break;
        case "closeLefttabs":
          this.closeLefttabs();
          break;
        case "closeRighttabs":
          this.closeRighttabs();
          break;
        case "closeAlltabs":
          this.closeAlltabs();
          break;
      }
    },
    async closeSelectedTag(view) {
      const { visitedRoutes } = await this.$store.dispatch("tabsBar/delRoute", view);
      if (this.isActive(view)) {
        this.toLastTag(visitedRoutes, view);
      }
    },
    async closeOtherstabs() {
      const view = await this.toThisTag();
      await this.$store.dispatch("tabsBar/delOthersRoutes", view);
    },
    async closeLefttabs() {
      const view = await this.toThisTag();
      await this.$store.dispatch("tabsBar/delLeftRoutes", view);
    },
    async closeRighttabs() {
      const view = await this.toThisTag();
      await this.$store.dispatch("tabsBar/delRightRoutes", view);
    },
    async closeAlltabs() {
      const view = await this.toThisTag();
      const { visitedRoutes } = await this.$store.dispatch("tabsBar/delAllRoutes");
      if (this.affixtabs.some((tag) => tag.path === view.path)) {
        return;
      }
      this.toLastTag(visitedRoutes, view);
    },
    toLastTag(visitedRoutes, view) {
      const latestView = visitedRoutes.slice(-1)[0];
      if (latestView) {
        this.$router.push(latestView);
      } else {
        this.$router.push("/");
      }
    },
    async toThisTag() {
      return this.visitedRoutes.find((item) => item.path === this.$route.path) || this.$route;
    },
    getTabIcon(item) {
      const icon = findNavigationTrail(this.navigation, item).at(-1)?.meta.icon || item.meta?.icon;
      return icon ? faToElIcon(icon) : null;
    },
  },
};
</script>

<style lang="scss" scoped>
.tabs-container {
  display: flex;
  align-items: center;
  gap: 12px;
  height: var(--nav-tabs-height);
  box-sizing: border-box;
  padding: 0 var(--page-gutter);
  border-top: 1px solid var(--ui-border-soft);
}
.tabs-content {
  flex: 1;
  min-width: 0;
  height: 100%;
}
.tab-label {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  vertical-align: middle;
}
.tab-icon {
  flex: none;
  font-size: 16px;
}
.tab-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tabs-more-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 36px;
  height: 34px;
  padding: 0 6px;
  border: 0;
  border-radius: var(--ui-radius);
  background: transparent;
  color: var(--ui-text-secondary);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
  &:hover {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
  }
  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
  }
}

.tabs-content.el-tabs--card :deep() {
  .el-tabs__header {
    margin: 0;
    border: none;
  }
  .el-tabs__nav {
    border: none;
    border-radius: 0;
  }
  .el-tabs__item {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    box-sizing: border-box;
    height: 33px;
    margin: 5px 3px;
    border-radius: 11px;
    padding: 0 13px;
    border: none;
    color: var(--ui-text-secondary);
    font-size: 13px;
    font-weight: 500;
    transition: background-color 120ms;
    &:hover {
      color: var(--el-color-primary);
      background: var(--el-fill-color-light);
    }
    &.is-active {
      color: var(--el-color-primary);
      background: var(--ui-surface);
      box-shadow:
        0 0 0 1px rgb(24 67 123 / 6%),
        0 1px 4px rgb(24 67 123 / 10%);
      font-weight: 600;
    }
    &:focus-visible {
      outline: 2px solid var(--el-color-primary);
      outline-offset: -2px;
    }
    .is-icon-close {
      flex: none;
      margin: 0;
      width: 18px;
      height: 18px;
      color: inherit;
      &:hover {
        background: var(--el-color-primary-light-8);
        color: var(--el-color-primary-dark-2);
      }
    }
  }
  .el-tabs__nav-next,
  .el-tabs__nav-prev {
    line-height: var(--nav-tabs-height);
    color: var(--ui-text-secondary);
  }
}
@media (max-width: 767px) {
  .tabs-container {
    gap: 6px;
  }
  .tabs-more-trigger span {
    display: none;
  }
  .tabs-content.el-tabs--card :deep(.el-tabs__item) {
    gap: 4px;
    padding: 0 8px;
    .is-icon-close {
      width: 24px;
      height: 26px;
    }
  }
}
</style>
