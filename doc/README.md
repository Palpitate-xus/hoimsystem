# HOIM 医院信息系统文档

[项目首页](../README.md) · [English](../README.en.md) · [更新日志](../CHANGELOG.md)

## 使用系统

| 要做什么 | 从哪里开始 |
| --- | --- |
| 第一次登录 | [本地演示与账号](local-preview.md) · [软件说明书](software-manual.md) |
| 按岗位查找操作 | [用户手册](user-manual.md) · [移动端](mobile-web-guide.md) · [院内导航](navigation-guide.md) |
| 接诊、查房、护理、阅片、检验或审方 | [六个工作站](hospital-apps.md) · [待办与交班](hospital-apps.md#新增与交班) |
| 核查病历、引用结果或继续追问 | [AI 助手](ai-assistant.md) · [模型报错与恢复](ai-error-handling.md) |
| 职工开户、调岗、跨站登录和强制退出 | [统一用户管理](identity.md) |
| 配置岗位和个人权限 | [权限管理](permission-management.md) · [默认接口权限矩阵](api-rbac-matrix.md) |
| 查看患者就医路径 | [就医流程图](../doc_assets/PatientAccessFlow.png) · [分业务流程图](flowcharts/README.md) · [术语表](glossary.md) |

## 配置 AI 和院内 Agent

- [管理中心](ai-admin-quickstart.md)介绍模型服务、任务开关、授权、Prompt 版本和用量。
- [能力清单](ai-capabilities.md)与[默认 Prompt](ai-prompts.json)由代码导出。专用模型、来源和任务接口见[平台指南](ai-guide.md)和[科研任务](ai-research.md)。
- [模拟服务](../fastapi_benchmark/llm_simulator.md)用于本地生成和重试测试。
- [HIS 工作流 MCP](../hospital_agent/HIS.md)介绍流程检索、按接口授权、人工审批、回查和交接。另见[流程速查](../hospital_agent/WORKFLOWS.md)、[工具目录](../hospital_agent/OPERATIONS.csv)和[工作流提示词](../hospital_agent/HIS_PROMPT.md)。
- [院内 Agent](../hospital_agent/README.md)介绍身份配置、交班摘要和值班监测。另见[值班提示词](../hospital_agent/PROMPT.md)。

## 开发与集成

| 主题 | 文档 |
| --- | --- |
| 系统设计 | [需求与验收](demandDoc.md) · [架构](architecture.md) · [架构决策](adr/README.md) |
| 开发环境 | [本地开发](dev-setup.md) · [前端](../vue3-new-ui/README.md) · [Frontend](../vue3-new-ui/README.en.md) |
| 编码与协作 | [编码规范](coding-standards.md) · [界面规范](ui-design.md) · [Git 工作流](git-workflow.md) · [贡献指南](../CONTRIBUTING.md) |
| 接口 | [API](apiDoc.md) · [LIS、PACS 和医保联调](integration-guide.md) |
| 数据 | [数据库与迁移](databaseDoc.md) · [完整字段清单](schema.md) · [业务数据字典](data-dictionary.md) |

## 部署与运维

[安装、备份与升级](installation-guide.md) · [上线核查](security-launch-checklist.md) · [安全基线](security-baseline-checklist.md) · [安全问题上报](../SECURITY.md)

[监控](monitoring.md) · [故障排查](troubleshooting.md) · [依赖与镜像](dependencies.md) · [版本发布](release-process.md)

## 测试与性能

[运行测试](testing.md) · [岗位巡检](validation/2026-12-29-full/roles.md) · [系统回归报告](validation/2026-12-29-full/README.md) · [用例与预期](validation/2026-12-29-full/cases.md) · [HTTP 场景](validation/2026-12-29-full/http.md)

| 专项 | 验证记录 |
| --- | --- |
| 工作站 | [业务入口与授权](validation/2026-12-26-clinical-stations.md) · [独立站点](validation/2026-12-26-station-sites.md) · [岗位看板和交班](validation/2026-12-26-station-work.md) |
| 主站和助手 | [桌面与手机布局](validation/2026-12-26-ui-workspace.md) · [悬浮助手](validation/2026-12-24-assistant.md) · [代码审查](validation/2026-12-24-code-review.md) |
| 接口与并发 | [工作流与值班 MCP](validation/2026-12-29-full/mcp.md) · [逐项检查](validation/2026-12-29-full/mcp-operations.csv) · [并发写入](validation/2026-12-29-full/http.md#并发写入) |
| 性能 | [测试方法](performance.md) · [混合负载](validation/2026-12-29-full/performance.md) · [工作站接口](validation/2026-12-29-full/station-load.md) · [工作站与阅片](validation/2026-12-29-full/station-ui.md) |
