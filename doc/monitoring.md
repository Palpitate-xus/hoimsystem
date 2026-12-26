# 监控与运维

## 服务检查

生产 Compose 在宿主机 `127.0.0.1:8000` 暴露后端。开发和演示环境见[端口表](local-preview.md)。

```bash
docker compose ps -a
docker compose logs --tail=100 migrate backend scheduler ai-worker
curl -fsS http://127.0.0.1:8000/health/live
curl -fsS http://127.0.0.1:8000/health/ready
curl -fsS http://127.0.0.1:8000/metrics | grep '^hoimsystem_http_' | head
```

| 路径 | 成功条件 | 失败时检查 |
| --- | --- | --- |
| `/health/live` | API 能返回 `status=ok` | 进程、监听端口、启动错误 |
| `/health/ready` | 数据库可查询，生产库迁移版本与源码一致，配置 Redis 时能连接 | PostgreSQL、迁移进程、版本表和 Redis |
| `/metrics` | 返回 Prometheus 指标 | 采集地址、网络限制、进程配置 |

[探针代码](../fastapi_be/app/routers/observability.py)会在数据库或 Redis 检查异常时返回 503。先查看两者日志，迁移问题按[部署手册](installation-guide.md)处理。`migrate` 是一次性任务，正常结束码为 0。

## 定位慢请求

[请求中间件](../fastapi_be/app/observability.py)在响应中给出 `X-Request-ID`。记录发生时间、路径模板、请求 ID、状态码及版本。排障材料使用脱敏样本，去掉令牌、患者标识、病历和模型输入。

- `hoimsystem_http_requests_total` 反映请求量和状态分布。
- `hoimsystem_http_request_duration_seconds` 反映延迟分布。按路由查看 P95 和 P99，结合吞吐和失败率判断。
- `hoimsystem_http_requests_in_progress` 反映处理中请求量。持续增长时对照连接池、数据库锁和耗时最长的路由。

## 按进程检查业务

| 现象 | 核查顺序 |
| --- | --- |
| 站点返回主站或静态资源 404 | 确认部署了完整 `dist/apps/` 和同批次资源，按[六个地址](hospital-apps.md)逐站直达 |
| 待办或交班数据未更新 | 核对登录账号与岗位，刷新列表，检查 `/api/station/board` 响应和事项版本 |
| 任务持续排队 | 在管理中心查看任务 ID、状态与尝试次数，核对 worker 使用的数据库、凭据及模型主机 |
| 外部报告未到达 | 根据外部单号核对回调和本地申请，检查[集成发件箱](integration-guide.md#出站事务发件箱)和调度器日志 |
| 值班摘要中断 | 检查独立 Agent 进程、登录会话、工具授权及 MCP 返回状态 |

[性能测试](performance.md) · [模型故障处理](ai-error-handling.md) · [故障排查](troubleshooting.md)
