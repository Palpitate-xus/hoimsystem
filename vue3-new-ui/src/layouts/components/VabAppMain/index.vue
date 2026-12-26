<template>
  <div
    v-if="routerView"
    class="app-main-container"
    :style="{ '--page-footer-height': footerCopyright ? '40px' : '0px' }"
  >
    <transition mode="out-in" name="fade-transform">
      <keep-alive :include="cachedRoutes" :max="keepAliveMaxNum">
        <router-view :key="key" class="app-main-height" />
      </keep-alive>
    </transition>
    <footer v-show="footerCopyright" class="footer-copyright">
      <a href="https://github.com/Palpitate-xus" target="_blank" rel="noopener noreferrer">
        © {{ fullYear }} {{ copyright }}
      </a>
    </footer>
  </div>
</template>

<script>
import { mapActions, mapGetters } from "vuex";
import { copyright, footerCopyright, keepAliveMaxNum } from "@/config";
import eventBus from "@/utils/eventBus";

export default {
  name: "VabAppMain",
  data() {
    return {
      fullYear: new Date().getFullYear(),
      copyright,
      keepAliveMaxNum,
      routerView: true,
      footerCopyright,
    };
  },
  computed: {
    ...mapGetters({
      visitedRoutes: "tabsBar/visitedRoutes",
      device: "settings/device",
    }),
    cachedRoutes() {
      const cachedRoutesArr = [];
      this.visitedRoutes.forEach((item) => {
        if (!item.meta.noKeepAlive) {
          cachedRoutesArr.push(item.name);
        }
      });
      return cachedRoutesArr;
    },
    key() {
      return this.$route.path;
    },
  },
  watch: {
    $route: {
      handler(route) {
        if ("mobile" === this.device) this.foldSideBar();
      },
      immediate: true,
    },
  },
  created() {
    // 监听事件总线中的reload-router-view事件
    eventBus.on("reload-router-view", this.reloadRouterView);
  },
  beforeUnmount() {
    // 组件销毁前移除事件监听
    eventBus.off("reload-router-view", this.reloadRouterView);
  },
  methods: {
    ...mapActions({
      foldSideBar: "settings/foldSideBar",
    }),
    // 重新加载路由视图
    reloadRouterView() {
      this.routerView = false;
      this.$nextTick(() => {
        this.routerView = true;
      });
    },
  },
};
</script>

<style lang="scss" scoped>
.app-main-container {
  position: relative;
  display: flex;
  flex-direction: column;
  --page-viewport-height: 100vh;
  --page-min-height: calc(
    var(--page-viewport-height) - var(--page-chrome-height, 104px) - var(
        --page-footer-height,
        40px
      ) - var(--page-gutter, 20px) *
      2
  );
  width: 100%;
  min-width: 0;
  min-height: calc(var(--page-min-height) + var(--page-footer-height, 40px));

  @supports (height: 100dvh) {
    --page-viewport-height: 100dvh;
  }

  .vab-keel {
    margin: $base-padding;
  }

  .app-main-height {
    flex: 1;
    min-width: 0;
    min-height: max(360px, var(--page-min-height));
  }

  .footer-copyright {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: var(--page-footer-height);
    color: var(--ui-text-secondary);
    font-size: 12px;
    a {
      color: inherit;
    }
    a:hover {
      color: var(--el-color-primary);
    }
    @media (max-width: 480px) {
      justify-content: flex-start;
    }
  }
}
</style>
