<template>
  <div class="table-container">
    <el-card shadow="never">
      <el-input
        v-model="searchQuery"
        placeholder="搜索..."
        clearable
        style="width: 200px; margin-bottom: 10px"
      ></el-input>
      <el-table v-loading="listLoading" :data="filteredList" style="width: 100%">
        <el-table-column label="ID" prop="id" sortable />
        <el-table-column label="标题" prop="title" show-overflow-tooltip sortable />
        <el-table-column label="作者" prop="author" />
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <el-tag :type="row.status | statusFilter">
              {{ row.status }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="页面浏览量" prop="pageViews" />
        <el-table-column label="日期" prop="datetime" show-overflow-tooltip width="160" />
        <el-table-column fixed="right" label="操作" width="180">
          <template #default="{ row }">
            <el-button link type="primary" @click="handleEdit(row)">编辑</el-button>
            <el-button link type="primary" @click="handleDelete(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
      <div class="pagination-container">
        <el-pagination
          v-if="totalCount > 0"
          v-model:currentPage="listQuery.pageNo"
          background
          layout="total, sizes, prev, pager, next, jumper"
          :page-size="listQuery.pageSize"
          :page-sizes="[10, 20, 30, 50]"
          :total="totalCount"
          @size-change="handleSizeChange"
          @current-change="handleCurrentChange"
        />
      </div>
    </el-card>
  </div>
</template>

<script>
import { getList } from "@/api/table";

export default {
  name: "Table",
  filters: {
    statusFilter(status) {
      const statusMap = {
        published: "success",
        draft: "info",
        deleted: "danger",
      };
      return statusMap[status];
    },
  },
  data() {
    return {
      searchQuery: "",
      list: null,
      totalCount: 0,
      listLoading: true,
      listQuery: {
        pageNo: 1,
        pageSize: 20,
        title: undefined,
      },
    };
  },
  created() {
    this.getList();
  },
  computed: {
    filteredList() {
      if (!this.searchQuery) return this.list;
      const kw = this.searchQuery.toLowerCase();
      return this.list.filter((item) =>
        Object.values(item).some((val) =>
          String(val ?? "")
            .toLowerCase()
            .includes(kw)
        )
      );
    },
  },

  methods: {
    async getList() {
      this.listLoading = true;
      const { data, totalCount } = await getList(this.listQuery);
      this.list = data;
      this.totalCount = totalCount;
      this.listLoading = false;
    },
    handleEdit(row) {
      this.$message.info("编辑操作：" + row.title);
    },
    handleDelete(row) {
      this.$message.info("删除操作：" + row.title);
    },
    handleSizeChange(val) {
      this.listQuery.pageSize = val;
      this.getList();
    },
    handleCurrentChange(val) {
      this.listQuery.pageNo = val;
      this.getList();
    },
  },
};
</script>

<style lang="scss" scoped>
.table-container {
  padding: 20px;

  .pagination-container {
    margin-top: 20px;
    text-align: center;
  }
}
</style>
