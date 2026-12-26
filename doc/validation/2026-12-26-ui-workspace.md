# 工作区与移动端界面验证

2026-12-26 · Chromium · 生产构建 · 11 种岗位

## 验证范围

| 检查 | 通过数 | 覆盖内容 |
| --- | ---: | --- |
| 前端单元测试 | 436 | 菜单授权、快捷入口、业务组件、接口和工具函数 |
| 业务页布局 | 255 | 125 个页面各以 1440 和 390 像素宽度打开，另有路由清单、医生列表、叫号、科研导出、住院医嘱明细五项检查 |
| 导航和图标 | 31 | 11 个岗位、快捷键、菜单搜索、权限变化、页签、手机抽屉 |
| 首页、登录注册、个人设置 | 31 | 首页图表和快捷入口、登录注册表单、头像与本机任务收藏 |
| 跨页交互 | 19 | 工具栏、弹窗、主题、空列表、401 和 404 返回入口、设备查询和新增权限 |
| 搜索与流程内助手 | 55 | 搜索和分页、当前患者与就诊、输入草稿、窗口操作 |
| 患者登录与院内导航 | 1 | 通过真实 FastAPI 在临时 SQLite 数据库登录，检查路线选择控件 |
| **浏览器测试合计** | **392** | 按测试用例去重，不含单元测试 |

业务页巡检在隔离的空数据库中加载授权页面并遍历可访问页签，检查页面宽度、控件对齐、空状态高度、请求失败和前端异常。有数据的列表、首页图表和部分交互使用合成数据。截图也使用合成数据。全路由检查覆盖页面展示，写入流程仅按上表所列场景验证。

## 复查方法

在 `vue3-new-ui` 目录安装锁定依赖并构建。浏览器回归需要 Chromium 和已安装项目后端依赖的 Python，可通过 `HOIM_E2E_PYTHON` 指定 Python 可执行文件。

```bash
npm ci
npm run test:unit
npm run format:check
npm run build
npm run check:bundle
npx playwright test e2e/page-layout-empty.spec.js --workers=4 --fully-parallel --retries=0
npx playwright test e2e/{ai-assistant-shell,dashboard-cockpit,icon-navigation,login-assets,medical-icons,navigation-workflow,search-experience,ui-consistency,workspace-preferences}.spec.js --workers=3 --retries=0
```

`e2e/navigation-route.spec.js` 单独使用含演示患者账号的隔离服务，运行前将 `E2E_BASE_URL` 指向该服务的前端地址。

## 构建结果

- 格式检查覆盖 637 个文件。样式清单、接口文本清单与发布检查通过。
- JavaScript 共 5,994,941 字节，单个最大脚本 653,806 字节，全部资源共 6,848,221 字节。沿用仓库已有体积上限。
- [首页](../../doc_assets/ui-workspace.png) · [医生列表](../../doc_assets/ui-doctors.png) · [手机卡片](../../doc_assets/ui-doctors-mobile.png) · [空记录](../../doc_assets/ui-empty-mobile.png)
