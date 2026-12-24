# HOIM 前端

**中文** | [English](README.en.md)

HOIM 医院信息管理系统的 Web 前端，位于 [hoimsystem](https://github.com/Palpitate-xus/hoimsystem) 仓库的 `vue3-new-ui/` 目录，与 `fastapi_be/` 中的 FastAPI 后端配合使用。

页面覆盖门诊挂号与医生工作站、住院与护理、药房药库、检查检验、体检、收费、患者服务、运营报表和系统管理。菜单与操作根据登录角色和业务权限展示。

左侧菜单首页置顶，业务分组按岗位调整顺序，系统设置集中在后部。支持中文菜单搜索、深链分组展开、重复入口合并和手机选页后收起。导航投影位于 `src/navigation/`，输入为当前授权路由；旧地址继续使用原路由与权限守卫。完整岗位顺序和测试见[导航验证](../doc/validation/2026-10-29-navigation.md)。

医疗业务图标位于 `src/components/medicalIcons.js`，统一使用 24px 网格、1.75px 圆角描边；`src/utils/icons.js` 显式注册，供路由、分组、页签及驾驶舱共用。相关检查见[医疗图标验证](../doc/validation/2026-10-29-medical-icons.md)。

左上角 HOIM 医疗标记和浏览器 favicon 共用 `public/medical-cross.svg`，标记随蓝、绿、紫主题配色，折叠侧栏保留图形。

页面共用配色、间距、控件尺寸和响应式布局；查询与操作分组、表单标签置顶、弹窗和空列表使用统一样式。开发时复用 `page-toolbar`、`form-grid` 等公共类，规则见[界面与代码约定](../doc/ui-design.md)。

314 项浏览器回归、源码检查和本地预览结果见[界面与源码验证](../doc/validation/2026-11-03-ui-refinement.md)。

## 技术栈与目录

| 用途 | 技术 |
| --- | --- |
| 页面与组件 | Vue 3.5、Element Plus 2、Sass |
| 路由与状态 | Vue Router 5、Vuex 4 |
| 接口与图表 | Axios、ECharts 6 |
| 开发与构建 | Rspack 2、Vue Loader、Babel |
| 测试 | Node.js 内置测试运行器、Playwright |

具体依赖版本及命令见 [package.json](package.json)，安装版本由 [package-lock.json](package-lock.json) 记录。

```text
vue3-new-ui/
├── src/
│   ├── views/          # 按业务划分的页面、AI 任务页与管理中心
│   ├── components/     # 业务组件、共享助手及各领域 AI 面板
│   ├── api/            # 接口封装与来源、结果契约
│   ├── router/         # 路由与角色元数据
│   ├── navigation/     # 授权菜单的业务分组、岗位排序与搜索
│   ├── store/          # 登录会话和页面状态
│   ├── config/         # 标题、端口、接口等配置
│   ├── layouts/        # 导航、页签、主题和页面外壳
│   └── styles/         # 设计变量和公共布局
├── layouts/            # 构建与权限工具
├── public/             # HTML 模板与静态文件
├── tests/              # Node.js 测试
├── scripts/            # 构建检查、数据生成及 Node.js 测试
├── e2e/                # Playwright 用例与隔离测试夹具
└── rspack.config.js    # 构建、开发服务与代理配置
```

## 本地启动

推荐 Node.js 24.22.2，支持 `^22.22.0 || ^24.11.0 || >=26.0.0`，配合 npm 10 或以上版本。Vue 与 SFC 编译器固定为 3.5.44。

```bash
git clone https://github.com/Palpitate-xus/hoimsystem.git
cd hoimsystem/vue3-new-ui
npm ci --legacy-peer-deps
npm run serve:rspack
```

访问 <http://localhost:8091>。后端环境、数据库迁移与 API 启动步骤见[项目说明](../README.md)和[部署手册](../doc/installation-guide.md)。AI 异步任务由后端独立 worker 处理，启动步骤见 [AI 使用指南](../doc/ai-guide.md)。

### 端口与 API 配置

| 配置 | 当前值与位置 |
| --- | --- |
| 开发端口 | [setting.config.js](src/config/setting.config.js) 的 `devPort: "8091"`，由 Rspack 开发服务使用 |
| 路由模式 | 同文件中的 `routerMode: "hash"` |
| API 前缀 | [net.config.js](src/config/net.config.js) 的 `baseURL: "/api"`，开发和生产均使用此值 |
| 开发代理 | [rspack.config.js](rspack.config.js) 的 `devServer.proxy` 将 `/api` 请求转发到 `http://localhost:8000`，保留原路径 |
| 构建输出 | `setting.config.js` 的 `outputDir: "dist"` |

连接其他后端时，修改开发代理的 `target`；修改本地端口时，调整 `devPort`。生产环境将 `dist/` 交给静态 Web 服务，并为同源 `/api` 配置后端反向代理。部署示例见[部署手册](../doc/installation-guide.md)。

开发 Mock 通过命令行显式开启：

```bash
VUE_APP_MOCK_ENABLE=true npm run serve:rspack
```

该开关由 [rspack.js](rspack.js) 和开发服务中间件读取，默认值为 `false`。日常联调使用默认启动命令连接 FastAPI。

## AI 业务入口与悬浮助手

[助手操作手册](../doc/ai-assistant.md) · [管理中心配置手册](../doc/ai-admin-quickstart.md)

日常从业务按钮或右下角 AI 助手进入任务。助手使用非模态窗口，保持当前业务页面可操作，支持最小化和展开。

功能选择框展开后提供显式搜索，支持名称、编号、英文标识、业务关键词和常用简称，兼容全角输入、英文大小写及空格分隔的组合词。搜索只筛选当前入口已授权的功能，保留当前任务、患者和输入。管理中心另提供能力、模型、Prompt 版本、知识及患者授权搜索。

| 入口 | 用法 |
| --- | --- |
| 业务记录行 | 病历“检查病历”、处方“核查处方”、药房“核查用药”、手术“术前评估”等入口，携带当前记录及患者、就诊范围 |
| 右下角 AI 助手 | 在当前页面选择授权能力、核对患者或业务范围、填写问题，查看任务结果和依据 |
| 运营与资料页面 | 床位、库存、运营报表、说明书及科研等页面提供相应来源的选择、核对和分析入口 |
| 系统管理 → AI 管理中心（`/#/ai/manage`） | `super_admin` 配置功能、模型、Prompt、知识、来源与授权，并查看任务、用量和审计 |
| `/#/ai/workbench` | 直接访问任务页面 |

住院医嘱、住院病历、护理工作站、住院费用和出院办理页的助手默认带入明确选中的患者与住院记录；未选择患者时不预填。业务行按钮继续绑定该行的原记录和来源。

最小化保留本次输入；关闭、切换页面或患者、变更登录身份或授权时销毁本次上下文。生成内容经人工核对后，通过原业务页面编辑、签名和提交。

[80 项能力目录](../doc/ai-capabilities.md)涵盖文本整理与诊疗参考、文书草稿、用药核查、患者沟通、语音、影像、心电、风险规则、运营预测、科研及教学等任务。具体任务按角色、功能配置和当前资料用途提供，结果页展示依据、资料缺口与人工复核事项。

### 超级管理员管理

左侧菜单仅在超级管理员的“系统管理”中提供 AI 管理入口。管理中心提供 41 个入口，按四组组织，可通过“查找管理入口”搜索：

| 分组 | 管理内容 |
| --- | --- |
| 功能与模型 | 能力启用、角色与额度、Prompt 版本、文本模型和专用服务 |
| 知识与数据 | 知识审核、临床与运营来源、说明书、科研、运维、教学及其他领域资料治理 |
| 任务与用量 | 全局技术任务、任务与反馈、调用统计 |
| 权限与审计 | 患者访问授权、配置审计、反馈脱敏审核 |

使用时先配置实际模型服务与用途范围，再准备并审核知识或领域来源，在“能力与启用”中选择角色、模型、Prompt、额度和验证记录后启用。来源目录、发布件和任务正文按各自权限核对。详细步骤见 [AI 使用指南](../doc/ai-guide.md)。

### 文书栏目复核与复制

门诊病历、入院记录、病程、出院小结和影像报告草稿将“文书正文”与摘要、警示、资料缺口分开呈现。点击“复制文书正文”后，选择栏目并逐项核对；存在警示或缺项时，确认已复核再复制。剪贴板保留所选栏目的原文及顺序，后续编辑、签名和业务提交由原业务页面完成。

教学入口按“选择课程 → 作答并提交 → 查看成绩与解析 → 获取 AI 讲解”使用；固定成绩与模型反馈分别展示。

## 构建与检查

以下命令均在 `vue3-new-ui/` 中执行：

| 命令 | 用途 |
| --- | --- |
| `npm run serve:rspack` | 启动开发服务 |
| `npm run build` | 重新生成 `dist/` 生产资源 |
| `npm run audit` | 按 `low` 等级执行 npm 依赖审计 |
| `npm run check:bundle` | 检查已有 `dist/` 的单个 JS、JS 总量和总资源大小预算 |
| `npm run verify` | 依次执行依赖审计、生产构建和资源预算检查 |
| `npm run build:zip` | 构建并生成 `dist/dist.zip` |
| `npm run test:e2e -- <用例路径>` | 运行指定 Playwright 用例 |
| `npm run test:unit` | 运行 Node.js 单元检查 |
| `npm run format` | 统一手写源码格式，写入前核对脚本语法树 |
| `npm run format:check` | 检查源码格式漂移 |

Node.js 测试位于 `tests/` 和 `scripts/`，可以按文件运行，也可以执行两处测试集合：

```bash
node --test tests/aiManagementNavigation.test.cjs scripts/ai-document-draft.test.cjs
node --test tests/*.test.cjs scripts/*.test.cjs
```

Playwright 配置见 [playwright.config.js](playwright.config.js)。先安装 Chromium，再按修改范围选择用例：

```bash
npx playwright install chromium
npm run test:e2e -- --list
npm run test:e2e -- e2e/ai-management-navigation.spec.js --workers=1
```

部分用例使用夹具启动隔离页面；访问完整应用的用例使用 `E2E_BASE_URL`，默认地址为 `http://localhost:8091`。这类用例运行前先启动前端，或指向已提供构建资源的服务，例如：

```bash
E2E_BASE_URL=http://localhost:8091 npm run test:e2e -- e2e/ai-workbench.spec.js --workers=1
npx playwright show-report
```

## 相关文档与来源

- [项目说明与后端启动](../README.md)
- [AI 使用与配置指南](../doc/ai-guide.md)
- [AI 能力目录](../doc/ai-capabilities.md)
- [部署手册](../doc/installation-guide.md)

前端布局基础源自 [Vue Admin Better](https://github.com/zxwk1998/vue-admin-better)，在此基础上实现 HOIM 医院业务与 AI 平台。保留上游 MIT 许可和版权声明，见本目录的 [LICENSE](LICENSE)。
