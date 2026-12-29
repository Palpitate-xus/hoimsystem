# 系统架构

HOIM 的主站和六个工作站共用 FastAPI 服务和业务数据库。站点分别构建 HTML 入口，临床记录、岗位权限和交班事件以服务端为准。

```mermaid
flowchart LR
    Main[主站] --> Web[Nginx 或开发代理]
    Sites[六个工作站] --> Web
    Web -->|/api| API[FastAPI]
    Agent[院内 Agent] --> MCP[MCP 工具]
    MCP --> API
    API --> DB[(PostgreSQL)]
    API <--> Redis[(Redis)]
    Worker[AI worker] <--> DB
    Worker --> Models[模型服务]
    Scheduler[独立调度器] <--> DB
    Scheduler --> Out[集成发件箱投递]
    Ext[LIS / PACS / 医保] --> API
```

## 浏览器入口

| 边界 | 实现 | 修改时检查 |
| --- | --- | --- |
| 主站 | [路由](../vue3-new-ui/src/router/index.js)和[导航](../vue3-new-ui/src/navigation/) | 岗位顺序、搜索、深链接与撤权后的入口 |
| 临床站点 | [站点目录](../vue3-new-ui/src/apps/sites.cjs)与[共享工作台](../vue3-new-ui/src/apps/shared/) | 独立网址、标签页、登录、工作单、手机返回路径 |
| 悬浮助手 | [助手组件](../vue3-new-ui/src/components/AIAssistant/) | 当前患者、就诊、原件、未提交草稿与迟到响应 |
| 构建与部署 | [Rspack](../vue3-new-ui/rspack.config.js)与[Nginx](../vue3-new-ui/nginx.conf) | `dist/index.html` 和 `dist/apps/<站点>/index.html` 都能直接访问 |

主站使用 hash 路由。站点在同源新标签页打开，各自保留当前工作单。更换账号或退出后其余标签页重新加载。前端按有效权限组织菜单，直接请求仍由 API 校验。

## 一次工作站操作

1. 登录后通过 `/api/userInfo` 取得当前岗位和授权。后端依据[权限策略](../fastapi_be/app/access_control.py)、[路由映射](../fastapi_be/app/access_route_map.json)及相应数据范围限制请求。
2. [工作站路由](../fastapi_be/app/routers/station.py)校验岗位，[看板](../fastapi_be/app/station_board.py)在可见业务记录中分组、计数和分页。
3. 打开详情时复核患者、站点和记录 ID，再读取[近期记录](../fastapi_be/app/station_history.py)。跳转到病历、医嘱或执行单时目标页重新核对对应原件。
4. 新增、认领、交回和结束事项在同一事务内更新[事项和事件](databaseDoc.md#临床工作站协作)。版本冲突返回 409，刷新后重新判断。完成跟进不会签署病历、执行医嘱或发药。

## AI 与 Agent

助手提交明确任务与来源。API 保存任务，[worker](../fastapi_be/app/ai/worker.py)领取任务并调用已启用的服务，结果通过任务 ID 查询。模型配置、Prompt 版本、授权和用量由超级管理员维护。参见[平台契约](ai-guide.md)和[失败恢复](ai-error-handling.md)。

[院内 Agent](../hospital_agent/README.md)通过独立的 stdio 进程接入值班工具或 [HIS 工作流](../hospital_agent/HIS.md)。工作流服务从 FastAPI 与权限矩阵[导出接口目录](../fastapi_be/scripts/export_mcp_catalog.py)，按当前会话筛选可见步骤。写入和文件下载先冻结参数，操作者通过宿主私有套接字核对并确认。原连接重新核对权限后仅提交一次，后端按业务权限、数据范围和记录状态校验。

## 数据与部署

- 开发环境可使用 SQLite。生产 Compose 使用 PostgreSQL，`migrate` 完成后启动应用。数据模型分布在[核心模型](../fastapi_be/app/models.py)、工作站、权限、住院扩展与 AI 模块。版本演进见[Alembic](../fastapi_be/alembic/versions/)。
- [生产编排](../docker-compose.yml)将 API、AI worker、定时任务分开运行。Redis 用于跨进程事件传递和回放。对接系统的回调、幂等与出站投递见[集成指南](integration-guide.md)。
- [就绪检查](monitoring.md)覆盖数据库连接、生产迁移版本和已配置的 Redis。工作站、模型服务和 Agent 分别做业务验收。

[架构决策记录](adr/README.md) · [本地开发](dev-setup.md) · [部署与回滚](installation-guide.md) · [测试指南](testing.md)
