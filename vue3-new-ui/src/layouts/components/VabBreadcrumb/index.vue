<template>
  <el-breadcrumb class="breadcrumb-container" separator="/">
    <el-breadcrumb-item v-for="item in list" :key="item.path">
      {{ item.meta.title }}
    </el-breadcrumb-item>
  </el-breadcrumb>
</template>

<script>
import { findNavigationTrail } from "@/navigation";

export default {
  name: "VabBreadcrumb",
  computed: {
    list() {
      const trail = findNavigationTrail(this.$store.getters["routes/navigation"], this.$route);
      if (trail.length) return trail;
      return this.$route.matched.filter((item) => item.name && item.meta.title);
    },
  },
};
</script>

<style lang="scss" scoped>
.breadcrumb-container {
  display: flex;
  min-width: 0;
  font-size: 14px;
  line-height: 1.5;
  :deep(.el-breadcrumb__item) {
    display: flex;
    min-width: 0;
    .el-breadcrumb__inner {
      color: var(--ui-text-secondary);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .el-breadcrumb__separator {
      margin: 0 10px;
      color: var(--ui-text-muted);
      font-weight: 400;
    }
    &:last-child .el-breadcrumb__inner {
      color: var(--ui-text);
      font-size: 15px;
      font-weight: 600;
    }
  }
  @media (max-width: 767px) {
    :deep(.el-breadcrumb__item:not(:last-child)) {
      display: none;
    }
  }
}
</style>
