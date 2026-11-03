# 前端界面与代码约定

颜色、间距、圆角和控件尺寸集中在 `vue3-new-ui/src/styles/design-tokens.scss`；页面结构集中在 `page-layout.scss`。业务页通过共享类组织内容，局部样式只处理当前业务特有的布局。

## 页面结构

| 场景 | 使用方式 |
| --- | --- |
| 查询与操作 | `page-toolbar` 内放 `page-filter-row` 和 `page-actions`；查询靠左、主操作靠右，窄屏自动换行 |
| 表单 | `dialog-form form-grid`，标签置顶；`form-grid-wide` 跨列，`form-grid-actions` 放操作 |
| 分区与指标 | `page-section`、`page-metrics`、`metric-label`、`metric-value` |
| 选择记录 | `selection-list`、`selection-card`、`selected-card` |
| 步骤页面 | `step-form`、`step-content` |
| 次要信息 | `field-help`、`text-muted`；状态使用 `text-success`、`text-warning`、`text-danger` |
| 登录与注册 | 共用 `components/AuthPanel`，系统名称读取同一配置，表单自然滚动，密码显隐按钮支持键盘 |

普通查询控件统一为 36px，表格行内的小按钮保持紧凑。主卡片使用单边框、12px 圆角和 20px 内容间距；弹窗、子表格和展开明细分别使用自身内容布局。空列表保留表头、空态与分页，主体随可用视口延展。

手机布局下，工具栏换行，表单改为单列，工作站改为上下排列；日期范围面板的两个月份上下显示，面板内部滚动。避免在业务页面重复写固定输入宽度、分页边距和整块表单的定位。

外观设置提供蓝、绿、紫三套主题，支持桌面侧栏/顶部导航以及页签和固定顶部开关。设置按支持的字段与取值解析，手机使用侧栏抽屉。

## 源码格式

在 `vue3-new-ui/` 执行：

```bash
npm run format
npm run format:check
npm run test:unit
npm run build
npm run check:bundle
```

格式化覆盖 `src/` 和 `layouts/` 的 Vue、JavaScript、CommonJS 和 Sass，统一双引号、分号、两空格缩进和 100 字符换行。工具在写入前比较 JavaScript 语法树，Vue 文件分别比较两个脚本块；格式化过程中若脚本语义结构变化会终止。自动生成文件、数据 JSON 和第三方资源由各自生成器维护。

新增页面复用已有布局类；确需独立样式时，用有业务含义的类名。删除导入、组件或接口前核对实际引用、动态路由和测试。权限导航映射仅登记页面真实使用的操作。

页面文案只用于完成当前任务、解释当前数据或给出下一步。删除重复标题、按钮释义、常驻业务规则和接口实现说明；限制通过控件选项、字段校验、操作确认与失败反馈体现。同一信息只呈现一次，数据已有标签或状态时不再附加说明段落。代码审查可运行 `node scripts/audit-interface-copy.cjs` 列出需要人工核对的常驻文案。

前端质量工作流执行格式、单元测试、生产构建和现有资源预算检查。浏览器布局检查位于 `e2e/page-layout-empty.spec.js` 与 `e2e/ui-consistency.spec.js`，验证实际渲染的控件对齐、空态、弹窗、手机布局和主题设置。
