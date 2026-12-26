# 编码规范

> 本文档定义项目的代码风格、命名约定、注释规则、文件组织等约定。
> 所有提交的代码应遵循本规范，PR 评审时也会以此为依据。

---

## 一、通用原则

1. **代码可读性 > 简短性** — 别人能看懂的代码胜过短小精悍但难懂的代码
2. **一致性 > 个人喜好** — 全项目代码风格保持一致，避免风格混乱
3. **明确意图** — 变量、函数、类的名字应该清楚表达"是什么/做什么"
4. **避免过度抽象** — 多处实现需要一起修改、一起测试时，提取共用逻辑
5. **不写废注释** — 代码已经清晰表达的内容，不需要注释重复
6. **错误显式处理** — 区分用户取消、校验失败和服务异常。日志中排除令牌、患者资料和模型原文

---

## 二、后端 Python 规范

### 2.1 代码风格

使用 [Ruff 配置](../fastapi_be/pyproject.toml) 检查并格式化 Python。当前行宽为 200 字符。复杂的条件和长表达式优先分解为有业务含义的局部变量或函数。格式化和行为变更分开提交，方便审查。

### 2.2 命名约定

| 类型 | 规则 | 示例 |
|:----:|:----|:----|
| 模块/文件 | 小写下划线 | `inpatient_order.py` |
| 类 | 大驼峰 | `class OrderExecution` |
| 函数/方法 | 小写下划线 | `def get_patient_list()` |
| 变量 | 小写下划线 | `patient_id = 1` |
| 常量 | 全大写下划线 | `MAX_RETRY_COUNT = 3` |
| 私有 | 单下划线前缀 | `_internal_helper()` |
| 数据库表 | `hoimsystem_` 前缀 + 小写下划线 | `hoimsystem_operation_log` |

### 2.3 类型注解

**必须使用类型注解**，特别是函数签名：

```python
# ✅ 正确
def get_patient(patient_id: int, db: Session) -> Patient | None:
    return db.query(Patient).filter(Patient.patient_id == patient_id).first()

# ❌ 不推荐
def get_patient(patient_id, db):
    return db.query(Patient).filter(Patient.patient_id == patient_id).first()
```

Pydantic 模型使用 v2 语法：

```python
class PatientCreateRequest(BaseModel):
    name: str
    sex: int  # 0=女 1=男
    phone: str | None = None
    birthday: datetime.date | None = None
```

### 2.4 FastAPI 路由约定

- 路由通过依赖获取用户和数据库会话。在查询和写入前校验接口权限、数据范围和字段权限。
- 用 Pydantic 声明输入类型、长度和日期格式。更新时显式列出可写字段，区分省略、清空和保留旧值。
- 列表先应用权限和搜索条件，再按稳定顺序分页。排序字段可能重复时，追加唯一主键。对关联的展示字段使用联表查询或预加载。

[管理目录](../fastapi_be/app/routers/admin.py) 和 [目录回归测试](../fastapi_be/tests/test_directory_search.py) 展示了上述约定。

### 2.5 SQLAlchemy 模型约定

```python
class Patient(Base):
    __tablename__ = "hoimsystem_patient"

    patient_id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(50), nullable=False)
    sex = Column(Integer, default=0, comment="0=女 1=男")
    birthday = Column(Date, nullable=True)
    create_time = Column(DateTime, default=datetime.datetime.now)

    # 关联
    appointments = relationship("Appointment", back_populates="patient")
```

**字段约定：**
- 主键：`{表名}_id`，使用 Integer + autoincrement
- 时间字段：`create_time` / `update_time`
- 状态字段：`status`（Integer），用注释或常量映射含义
- 软删除：不推荐，需要时用 `is_deleted = Column(Integer, default=0)`

### 2.6 响应结构

管理目录接口同时接收 `page` 和 `page_size` 时，将总数放在响应顶层。保留旧调用方省略分页参数时的响应结构。

```json
{"code": 200, "msg": "success", "data": [{"id": 1, "name": "示例"}], "total": 32}
```

既有业务错误沿用接口的 `code` 和 `msg`。保留 HTTP 状态的语义，未认证返回 401，无权限返回 403，参数验证失败返回 422。

### 2.7 注释规范

**何时写注释：**
- 复杂业务逻辑（解释 *为什么*，不是 *做什么*）
- 非显而易见的状态码、魔数（如 `status=0` 是什么状态）
- 字段含义不明（用 `comment` 参数或文档字符串）

**何时不写注释：**
- 显而易见的变量赋值
- 已经被命名清楚表达的函数

```python
# ✅ 好的注释
# 三次违约自动暂停 30 天，参考违约处理需求 PRD-2024-A
breach_threshold = 3
suspend_days = 30

# ❌ 废话注释
# 获取患者ID
patient_id = req.patient_id
```

---

## 三、前端 Vue 规范

### 3.1 代码风格

- 使用 **Prettier** 格式化
- 缩进：**2 空格**
- 字符串：**双引号**
- 行末分号：**保留**
- 行长度：**100** 字符

### 3.2 命名约定

| 类型 | 规则 | 示例 |
|:----:|:----|:----|
| 组件文件 | 小驼峰或大驼峰 | `inpatientOrder.vue` 或 `InpatientOrder.vue` |
| 组件名称 | 大驼峰（PascalCase） | `<el-table>`、`<AIAssistant>` |
| 变量/函数 | 小驼峰 | `const patientList = ref([])` |
| 常量 | 全大写 | `const MAX_PAGE_SIZE = 100` |
| CSS 类名 | 小写连字符 | `.page-toolbar` |
| 路由 path | 小驼峰 | `/patient/healthRecord` |
| API 函数 | 小驼峰 | `getPatientList()` |

### 3.3 服务端分页

[useDirectory](../vue3-new-ui/src/composables/useDirectory.js) 管理搜索、翻页、请求顺序和加载状态。页面使用接口返回的当前页和总数。远程选择器使用独立的 `useDirectoryPicker`，避免覆盖主表查询。

```vue
<template>
  <div class="app-container">
    <el-card>
      <div class="page-toolbar">
        <div class="page-filter-row">
          <el-input
            v-model="searchQuery"
            class="page-search-input"
            aria-label="搜索患者"
            placeholder="搜索患者"
            maxlength="128"
            clearable
            @keyup.enter="search"
            @clear="search"
          />
          <el-button type="primary" @click="search">搜索</el-button>
        </div>
      </div>
      <el-table
        v-loading="loading"
        :data="list"
        :empty-text="listError || (appliedSearch ? '未找到匹配患者' : '暂无记录')"
      >
        <el-table-column prop="name" label="姓名" />
      </el-table>
      <el-pagination
        class="pagination-wrapper"
        layout="total, sizes, prev, pager, next"
        :current-page="currentPage"
        :page-size="pageSize"
        :page-sizes="[10, 20, 50, 100]"
        :total="total"
        @current-change="changePage"
        @size-change="changePageSize"
      />
    </el-card>
  </div>
</template>

<script setup>
import { onMounted } from "vue";
import { getPatientList } from "@/api/admin";
import { useDirectory } from "@/composables/useDirectory";

const {
  list, total, loading, listError, appliedSearch, searchQuery,
  currentPage, pageSize, fetchList, search, changePage, changePageSize,
} = useDirectory(getPatientList);

onMounted(fetchList);
</script>
```

### 3.4 页面与表单

- 页面直接展示当前任务的控件和数据。省去重复标题和常驻规则说明。
- 区分加载中、暂无记录、搜索无匹配和查询失败。用控件限制、字段校验、操作确认与失败反馈体现规则。
- 只展示用户有权执行的操作。提交时列出可写字段，排除脱敏值、只读信息和界面临时状态。
- 选择关联记录时展示可辨认的名称，用稳定标识提交。

### 3.5 全局样式工具类

```scss
.page-toolbar              // 页面顶部操作栏
.page-search-input         // 搜索输入框
.pagination-wrapper        // 分页容器（右对齐）
.form-full-width           // 表单元素 100% 宽度
.dialog-form               // 对话框表单统一样式
```

参见 [页面布局](../vue3-new-ui/src/styles/page-layout.scss) 和 [全局样式](../vue3-new-ui/src/styles/vab.scss)。

### 3.6 API 调用约定

[管理接口](../vue3-new-ui/src/api/admin.js) 接受搜索词与分页对象。调用示例为 `getPatientList(keyword, { page: 1, page_size: 10 })`。

[请求拦截器](../vue3-new-ui/src/utils/request.js) 负责校验目标服务、添加登录凭据和显示错误。会话变更后取消旧请求的重试，丢弃迟到响应。写请求只有显式提供幂等键才允许自动重试，使用前确认后端支持该键。提交结果未知时，先查询已有记录。

---

## 四、数据库规范

### 4.1 表命名

- 统一前缀：`hoimsystem_`
- 单数形式：`hoimsystem_patient`（不是 patients）
- 全小写下划线：`hoimsystem_inpatient_order`

### 4.2 字段命名

- 主键：`{表名简称}_id`（如 `patient_id`、`doctor_id`）
- 外键：与被引用表的主键同名
- 时间：`{动词}_time`（如 `create_time`、`audit_time`）
- 状态：`status`（Integer），用文档说明含义
- 状态文本：`status_text`（仅用于 API 响应，不入库）

### 4.3 状态码约定

参考主流业务系统：
- `0` — 初始/待处理
- `1` — 已审核/进行中/启用
- `2` — 已完成/结束
- `3` — 已取消/废弃
- `4+` — 业务自定义

具体含义在模型类的 `comment` 字段或 `schemas.py` 中说明。

---

## 五、Git 规范

### 5.1 Commit Message

遵循 [Conventional Commits](https://www.conventionalcommits.org/zh-hans/v1.0.0/)：

```
<type>: <description>

[可选 body]

[可选 footer，含 Co-Authored-By 等]
```

**type 取值：**
- `feat` — 新功能
- `fix` — 修复 bug
- `docs` — 文档变更
- `style` — 格式调整（不影响逻辑）
- `refactor` — 重构（既非新功能也非修复）
- `perf` — 性能优化
- `test` — 测试相关
- `chore` — 构建/工具/依赖等杂项

**示例：**

```
feat: 新增手术麻醉管理模块

实现手术申请、排台、麻醉记录的完整流程，
包含 12 个 API 和 3 个前端页面。

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
```

### 5.2 分支命名

- `feature/xxx` — 新功能开发
- `fix/xxx` — bug 修复
- `docs/xxx` — 仅文档变更
- `refactor/xxx` — 重构
- `hotfix/xxx` — 紧急生产修复

详细 Git 工作流见 [git-workflow.md](git-workflow.md)。

---

## 六、自动化检查

仓库根目录运行 `python scripts/check_docs.py`，检查仓库路径、标题锚点和文档中的接口引用。更改模型后用 `python fastapi_be/scripts/export_schema_docs.py` 更新表字段清单。发布时按[生成文件与版本检查](release-process.md)核对全部契约。

### 6.1 后端

```bash
cd fastapi_be
ruff check app
ruff format --check app
python -m pytest -q tests/test_admin.py tests/test_directory_search.py
```

按变更范围补充权限、任务队列或其他模块回归。

### 6.2 前端

```bash
cd vue3-new-ui
npm run format:check
npm run test:unit
npm run build
node scripts/check-bundle-size.cjs
npx playwright test e2e/search-experience.spec.js --workers=2
```

使用生产构建的浏览器测试会读取 `dist`，改动源码后先重新构建。涉及组件样式或接口文本的改动，分别用 `node scripts/generate-element-plus-style-entry.cjs` 和 `node scripts/generate-public-interface-text-pool.cjs` 更新生成文件。

---

## 七、Code Review Checklist

PR 评审时，评审人应至少确认：

- [ ] 代码风格符合本规范
- [ ] 提交信息符合 Conventional Commits
- [ ] 新增 API 已添加到 `apiDoc.md` 或本身自描述
- [ ] 新增表已更新 `databaseDoc.md`
- [ ] 前端页面有 `v-loading` 和 `empty-text`
- [ ] 无敏感信息硬编码（密码、token）
- [ ] 无 console.log / print 调试残留
- [ ] 测试通过（pytest）
- [ ] 不影响现有功能（手动验证关键流程）

---

## 八、重构边界

同一类权限判断、分页状态或结果字段在多个位置一起变化时，提取共享逻辑。保留有差异的业务校验和授权步骤，用测试覆盖有效输入、拒绝路径、并发响应顺序和写入失败回滚。

---

## 九、参考资料

- [PEP 8 Python 风格指南](https://peps.python.org/pep-0008/)
- [Vue 3 风格指南](https://vuejs.org/style-guide/)
- [Conventional Commits](https://www.conventionalcommits.org/zh-hans/)
- [FastAPI 最佳实践](https://github.com/zhanymkanov/fastapi-best-practices)
