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

    <el-dropdown @command="handleCommand">
      <button type="button" class="tabs-more-trigger" aria-label="更多操作">
        更多操作
        <el-icon class="el-icon--right"><arrow-down /></el-icon>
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
      const view = this.visitedRoutes.filter((item, index) => {
        if (item.path === this.$route.fullPath) {
          return item;
        }
      })[0];
      if (this.$route.path !== view.path) this.$router.push(view);
      return view;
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
  gap: 16px;
  height: 54px;
  box-sizing: border-box;
  padding: 0 $base-padding;
  border-bottom: 1px solid var(--ui-border);
  background: var(--ui-surface);
}
.tabs-content {
  flex: 1;
  min-width: 0;
  height: $base-tag-item-height;
}
.tab-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  vertical-align: middle;
}
.tab-icon {
  flex: none;
  font-size: 15px;
}
.tab-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tabs-more-trigger {
  display: inline-flex;
  align-items: center;
  flex: none;
  gap: 4px;
  padding: 6px 0;
  border: 0;
  background: transparent;
  color: var(--ui-text-secondary);
  font: inherit;
  cursor: pointer;
}
.tabs-more-trigger:hover {
  color: var(--el-color-primary);
}
.tabs-more-trigger:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 3px;
}
.tabs-content :deep(.el-tabs__header) {
  margin: 0;
  border: 0;
}
.tabs-content :deep(.el-tabs__nav) {
  border: 0;
}
.tabs-content :deep(.el-tabs__item) {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  box-sizing: border-box;
  height: $base-tag-item-height;
  margin-right: 8px;
  padding: 0 12px;
  border: 1px solid var(--ui-border);
  border-radius: var(--ui-radius);
  background: var(--ui-surface);
  color: var(--ui-text-secondary);
}
.tabs-content :deep(.el-tabs__item:hover),
.tabs-content :deep(.el-tabs__item.is-active) {
  border-color: var(--el-color-primary-light-5);
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}
.tabs-content :deep(.el-tabs__item .is-icon-close) {
  flex: none;
  margin-left: 0;
  color: inherit;
}
.tabs-content :deep(.el-tabs__item .is-icon-close:hover) {
  background: var(--el-color-primary-light-8);
  color: var(--el-color-primary);
}
.tabs-content :deep(.el-tabs__nav-next),
.tabs-content :deep(.el-tabs__nav-prev) {
  line-height: $base-tag-item-height;
  color: var(--ui-text-secondary);
}
@media (max-width: 767px) {
  .tabs-container {
    gap: 12px;
    padding: 0 12px;
  }
  .tabs-content :deep(.el-tabs__item) {
    padding: 0 10px;
  }
}
</style>
