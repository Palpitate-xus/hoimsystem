<template>
  <div :class="[`logo-container-${layout}`, { 'is-compact': compact, 'is-text-only': !logo }]">
    <router-link to="/" :aria-label="`HOIM · ${title}`" :title="title" class="brand-link">
      <brand-mark v-if="logo" class="logo" />
      <span class="title">HOIM</span>
    </router-link>
  </div>
</template>

<script>
import { mapGetters } from "vuex";
import BrandMark from "@/components/BrandMark/index.vue";

export default {
  name: "VabLogo",
  components: { BrandMark },
  data() {
    return { title: this.$baseTitle || "医院门诊信息管理系统" };
  },
  computed: {
    ...mapGetters({
      logo: "settings/logo",
      layout: "settings/layout",
      collapse: "settings/collapse",
      device: "settings/device",
    }),
    compact() {
      return this.layout === "vertical" && this.collapse && this.device !== "mobile";
    },
  },
};
</script>

<style lang="scss" scoped>
.logo-container-vertical,
.logo-container-horizontal {
  flex: none;
  min-width: 0;
  height: $base-logo-height;
}

.brand-link {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  height: 100%;
  padding: 0 20px;
  color: $base-title-color;
  text-decoration: none;

  &:focus-visible {
    outline: 2px solid var(--el-color-primary-light-3);
    outline-offset: -4px;
    border-radius: 8px;
  }
}

.title {
  flex: none;
  font-size: 20px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.08em;
  white-space: nowrap;
}

.logo-container-horizontal {
  height: $base-top-bar-height;

  .brand-link {
    padding: 0;
  }
}

.is-compact {
  .brand-link {
    justify-content: center;
    padding: 0;
  }

  &:not(.is-text-only) .title {
    display: none;
  }

  &.is-text-only .title {
    font-size: 14px;
    letter-spacing: 0.04em;
  }
}
</style>
