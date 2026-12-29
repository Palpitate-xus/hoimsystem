# 院内 Agent 与 MCP 工具

`hospital_agent/` 提供两个独立的本机 MCP 服务，复用 HOIM 当前账号的后端权限、患者范围和 AI 审核流程。

- [HIS 工作流服务](HIS.md)通过 `hoim_agent.his` 接入 1,100 个接口。可按业务目标查流程、分支和交接条件，逐项确认写入并核对结果。查看[工作流速查](WORKFLOWS.md)、[工具目录](OPERATIONS.csv)和[工作流提示词](HIS_PROMPT.md)。
- 本机定时任务可以运行 `hoim_agent.digest` 收集岗位工作单。它通过 MCP 读取状态、统计当前页并列出来源编号，无需模型。
- 值班服务用 `hoim_agent` 启动，按工作需要发现和调用工具。只读模式提供 7 个工具，另有 2 个可选的摘要工具。

[站点与岗位](../doc/hospital-apps.md#选择工作站) · [配置工具权限](../doc/permission-management.md#临床工作站与院内-agent) · [联调结果](../doc/validation/2026-12-29-full/mcp.md)

## 安装与首次运行

以下命令在 Linux 主机运行。使用 Python 3.12 和 uv 按锁文件安装 [官方 MCP Python SDK](https://py.sdk.modelcontextprotocol.io/) 及其运行依赖。

```bash
cd hospital_agent
uv sync --frozen --python 3.12
mkdir -p -m 700 "$HOME/.local/state/hoim"
export HOIM_API_BASE=https://his.example.org/api
export HOIM_AUDIT_FILE="$HOME/.local/state/hoim/mcp.jsonl"
```

将示例域名改为本机构 HOIM 地址，路径固定为 `/api`。只允许 HTTPS 和回环地址的 HTTP。进程验证 TLS 证书，禁用环境代理和跳转。建议每次连接使用一个岗位账号，配置由宿主管理。

| 环境变量 | 设置方式 |
| --- | --- |
| `HOIM_ACCESS_TOKEN` | 宿主凭据管理器注入当前登录会话的 `accesstoken`。令牌过期后，使用新的登录会话启动进程 |
| `HOIM_AUDIT_FILE` | 必填，私有目录内的绝对路径。进程新建权限为 0600 的 JSONL 文件 |
| `HOIM_API_BASE` | 必填。[本地演示](../doc/local-preview.md)在同机运行时，本机实例使用 `http://127.0.0.1:51891/api`，Compose 使用 `http://127.0.0.1:51800/api` |
| `HOIM_TOOLS` | 可选，逗号分隔的白名单，例如 `list_admissions,list_nursing_records`。省略时按账号授权发现工具 |
| `HOIM_SUMMARY_PATIENT_ID` 和 `HOIM_SUMMARY_ENCOUNTER_REF` | 仅在宿主确认本次摘要的患者 ID 和就诊标识后成对注入，见下文 |

交互式调试时可从本机终端隐藏输入当前测试会话的访问令牌。批处理请由宿主从密钥管理服务注入，避免在命令行、代码库、模型上下文和共享日志中放入令牌。

```bash
read -rs HOIM_ACCESS_TOKEN
export HOIM_ACCESS_TOKEN
.venv/bin/python -m hoim_agent.digest --limit 5 --admissions 2
unset HOIM_ACCESS_TOKEN
```

每个清单读取第一页，`--limit` 为 1 到 25，`--admissions` 为 0 到 5。后者限制继续查询医嘱和护理记录的在院人数。输出中的 `total_in_source` 为来源总数，`observed_status_counts` 只统计已读记录。每个分组保留 `request_id` 和来源编号。列表独立查询，数据可能在两次调用间更新。失败时进程以非零状态退出，不打印局部汇总。输出含院内记录标识，应交给受控终端或受限工作区。

## 常驻只读值班

注入访问令牌后，执行以下命令监测当前岗位工作单数量。

```bash
.venv/bin/python -m hoim_agent.digest --watch 60
```

- 首轮静默建立基线。每轮完成后等待 60 秒，允许的等待时间为 30 到 86400 秒。进程复用同一条 MCP 连接，前一轮结束后才开始计时。
- 监测当前有权查看的门诊病历、在院患者、影像检查、检验结果、药房处方五类来源总数。每次仅请求第一页的一条记录，桥接进程只返回总数和请求追踪信息。上游未提供分页的在院及影像接口仍需在桥内读取清单。医嘱和护理明细依赖具体住院标识，值班模式不查询这些明细。
- 只有数量变化时，标准输出才新增一行 JSON，只含工具名称与前后数量。下例表示药房清单从 4 条增加到 6 条。数量相同的记录替换、状态变化不会触发输出。

```json
{"changes":{"list_pharmacy_queue":{"previous":4,"current":6}}}
```

按 Ctrl+C 或向值班进程发送 SIGTERM 可正常停止并回收子进程。令牌失效、权限版本、数据范围或可用工具变化时，进程丢弃当前轮结果并以非零状态退出。查询和审计失败也会停止。请核对审计日志与授权，使用有效令牌重新启动，重新建立基线。`--limit` 和 `--admissions` 仅用于单次概览。

## 值班服务接入 Agent 宿主

采用 [MCP stdio](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)。宿主启动子进程，使用标准输入输出传输 MCP 消息。依照宿主支持的配置项设置以下内容，工作目录和解释器需改为实际绝对路径。

```json
{
  "mcpServers": {
    "hoim": {
      "command": "/srv/hoimsystem/hospital_agent/.venv/bin/python",
      "args": ["-m", "hoim_agent"],
      "cwd": "/srv/hoimsystem/hospital_agent"
    }
  }
}
```

在宿主的子进程环境中注入上表前三项。首次连接执行 `tools/list`。例如请求“列出我负责的在院记录，按住院记录汇总医嘱状态和来源，最多查看两人”，宿主先调用 `list_admissions`，再逐条传入原始 `patient_id` 与 `admission_id`。推荐的 Agent 工作提示见 [PROMPT.md](PROMPT.md)，服务初始化也会提供简短指令。将工具调用日志和模型输出限定在经机构批准的环境中。

| 工作区 | 工具 | 输入与返回 |
| --- | --- | --- |
| 门诊医师 | `list_outpatient_records` | 本人门诊记录编号、患者与挂号标识、时间和签名状态 |
| 在院患者 | `list_admissions` | 住院标识、患者 ID、入院时间和天数 |
| 住院医师 | `list_inpatient_orders` | 传入 `patient_id` 和 `admission_id`，返回医嘱类型、状态、优先级与时间 |
| 护理 | `list_nursing_records` | 传入相同的两个标识，返回护理记录时间与部分体征 |
| 影像 | `list_imaging_orders` | 可选状态 `status` 0–5，返回检查编号、设备类型、时间和流程状态。原图在授权工作站调阅 |
| 检验 | `list_lab_results` | 项目名称、时间、异常标记、审核状态和危急值流程状态 |
| 药房 | `list_pharmacy_queue` | 处方编号、时间、状态。0 待审核、1 已审核、2 已发药 |

列表统一接受 `page` 1 到 1000、`page_size` 1 到 25，默认首页 10 条。在院、护理和影像接口由桥接进程对上游返回值分页。每次上游响应限制为 4 MiB，超限时停止，并在可用时增加过滤条件。

## 摘要草稿

1. 超级管理员在 AI 管理中心启用并验证 `patient_summary`，配置模型服务及运行任务的 worker。权限分配中批准工具和对应后端能力。
2. 在受信的宿主确认界面选择患者和具体就诊。宿主用这对标识启动一个独立连接。若使用白名单，需同时允许 `propose_summary,read_summary`。这两个环境变量只绑定摘要工具的范围。仅需要摘要时应将白名单收窄到这两个工具。
3. 宿主对提交动作要求人工确认。调用 `propose_summary` 传入 `patient_id` 和 `encounter_ref`。系统校验匹配关系、可用就诊和能力配置，向 `POST /api/ai/runs` 提交一次固定任务。执行会写入任务队列并可能消耗模型额度。
4. 在同一个连接用原始参数和 `run_id` 调用 `read_summary`。任务成功后返回摘要、警告和待补项，需由医护人员在业务页面复核。换患者时关闭连接。进程退出后，可在 HOIM 的任务记录中核查已提交任务。

## 管理与排错

在「系统设置 → 权限分配 → 值班 MCP」按岗位或用户收窄授权。工具发现和调用均从 `GET /api/access/me` 重新取得权限，要求同时持有 `MCP <工具名>`、对应的 API 权限和适用的 AI 能力权限。后端再次执行账号及数据范围校验。撤回授权后，即使宿主缓存了列表，执行也会被拒绝。业务操作通过单独授权的 [HIS 工作流服务](HIS.md)接入。HOIM 凭据仍具备原账号权限，部署时应隔离进程和凭据，禁止模型访问宿主命令行及密钥。

审计在每次发现或调用之前和结束后追加 UTC 时间、请求 ID、工具名及结果码。上游请求使用同一 `x-request-id`。审计文件由当前用户持有，禁止组和其他用户访问，禁止符号链接。审计不可写时拒绝执行或返回数据。

| 现象 | 处理 |
| --- | --- |
| 工具列表为空 | 查看审计中的 `tools/list` 结果。核对访问令牌、白名单与岗位授权，确认后端已更新 |
| `login_required`、`access_denied` | 重新登录，或请管理员核查接口和工具授权 |
| `invalid_parameters`、`scope_mismatch` | 重新从原业务页选择患者和就诊，核对来源标识 |
| `feature_unavailable` | 检查 AI 能力启用、模型配置、验证状态 |
| `submission_unknown`、`submission_already_attempted` | 先在 HOIM 中核对任务记录，避免重复提交 |
| `rate_limited`、`upstream_unavailable` | 检查上游限流与可用性，稍后重试读取 |

## 回归

在 `hospital_agent` 目录执行。把 `BACKEND_PYTHON` 设为已安装后端依赖的 Python 3.12 路径。首组使用本机模拟上游，覆盖真实 SDK 客户端和 stdio 子进程、动态撤权、越界输入、异常返回、摘要绑定和审计。第二组使用已安装项目依赖的后端 Python，启动回环服务和临时 SQLite，以医生、护士、检验技师和药师读取合成记录，并验证患者和被撤权账号没有可用清单。摘要测试经过真实 FastAPI、任务队列和 worker，由 `httpx.MockTransport` 模拟模型首次返回 503、第二次返回有效摘要。检查任务数、请求体、重试次数与用量审计。

```bash
.venv/bin/python -m unittest discover -s tests -v
BACKEND_PYTHON="${BACKEND_PYTHON:-../fastapi_be/venv/bin/python}"
"$BACKEND_PYTHON" tests/check_his.py
"$BACKEND_PYTHON" tests/smoke_his.py
"$BACKEND_PYTHON" tests/station_his.py
"$BACKEND_PYTHON" tests/charge_his.py
"$BACKEND_PYTHON" tests/catalog_his.py
"$BACKEND_PYTHON" tests/benchmark_workflows.py
"$BACKEND_PYTHON" tests/benchmark_his.py --sessions 3 --samples 100 --cold-starts 5
```

`catalog_his.py` 按 11 个岗位验证工具、流程、输入结构、查询与预览。传入一个输出文件路径可保存结果 JSON。
`smoke_his.py` 使用临时 SQLite 复核授权、护士交班单写入、回查和撤权。`station_his.py` 验证六站事项创建、认领、办结和事件。`charge_his.py` 验证模拟收款、开票、PDF 下载、退费和票据作废。`benchmark_workflows.py` 测量流程检索和三会话读取。详见[工作流 MCP 用例和结果](../doc/validation/2026-12-29-full/mcp.md)。

`benchmark_his.py` 在独立的临时库中测量进程冷启动、工具发现、在院记录、医嘱串查、拒绝越权和多会话并行读取。每组可设 1 到 100 次采样、2 到 4 个并发会话、1 到 10 次冷启动。快速检查可用 `--sessions 2 --samples 2 --cold-starts 1`。

基准输出 JSON，包括各场景的成功率、每秒通过次数和 P50、P95、P99 毫秒值。拒绝场景仅在收到预期权限错误时通过。样本失败或审计不完整时，脚本以非零状态退出。查看[回归用例、计时口径与实测结果](../doc/validation/2026-12-29-full/mcp.md)。
