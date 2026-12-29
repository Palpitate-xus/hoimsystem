# HIS 工作流 MCP

[安装依赖](README.md#安装与首次运行) · [管理员授权](../doc/permission-management.md#临床工作站与院内-agent) · [宿主提示词](HIS_PROMPT.md) · [测试报告](../doc/validation/2026-12-29-full/mcp.md)

`hoim_agent.his` 是独立的本机 stdio 服务。它将 [HIS 权限矩阵](../fastapi_be/rbac_matrix.json)中的 1,100 个方法和路径模板映射到 MCP，涵盖 489 个 GET、586 个 POST、21 个 PUT 和 4 个 DELETE。保留的 `hoim_agent` 值班服务继续使用原有 9 个工具及独立授权。

## 查询工具与流程

- `staff_account` 流程先核对目标职工，按办理事项选择开户或强制退出，最后核对权限和审计。开户由宿主提供整个请求体。调整工作站权限时使用 `permissions` 流程。
- [48 条流程速查](WORKFLOWS.md)可按业务名称定位步骤、前置条件、分支和复核要求。
- [1,100 个接口对应的工具目录](OPERATIONS.csv)可按模块、操作、确认方式和工作流筛选。列出必填参数、宿主输入、文件回执和对应授权码。当前账号可调用的范围以 `his_find` 和 `his_describe` 为准。

## 首次接入

1. 在[用户中心](../doc/identity.md)选择角色或账号。先确认「业务权限」包含要用的接口，再在「HIS MCP」勾选对应方法和路径。普通岗位默认关闭 HIS MCP。超级管理员默认能访问 1,092 项，另外 8 项有特定岗位要求。
2. 在可信宿主中配置 `HOIM_API_BASE`、`HOIM_ACCESS_TOKEN`、`HOIM_AUDIT_FILE`，方法见[安装与首次运行](README.md#安装与首次运行)。建议先用测试账号和少量模块。新服务独立配置，请从该进程的环境移除值班专用的 `HOIM_TOOLS` 和 `HOIM_WATCH`。
3. 宿主用下面的配置启动子进程。替换项目绝对路径，向子进程注入上述环境变量。将 [HIS_PROMPT.md](HIS_PROMPT.md) 加入此连接的宿主指令。禁止模型访问宿主终端、私有目录、审批套接字和进程环境。
4. 连接后执行 `tools/list`，再试“看一下办理入院的流程，列出我有权限核对的环节”。只需查询时可以省略审批套接字。

```json
{
  "mcpServers": {
    "hoim-his": {
      "command": "/srv/hoimsystem/hospital_agent/.venv/bin/python",
      "args": ["-m", "hoim_agent.his"],
      "cwd": "/srv/hoimsystem/hospital_agent",
      "env": {
        "HOIM_HIS_MODULES": "admission,inpatient_order,nursing,shift_handover"
      }
    }
  }
}
```

同一台主机上的多个登录账号分别启动进程，分别设置审批路径。每次发现、执行和批准后提交均通过 `GET /api/access/me` 取得当前授权。宿主白名单、HIS MCP 授权和原业务权限取交集。公开 HTTP 路由也需要登录会话和独立 MCP 授权。后端继续校验患者范围、字段权限、AI 能力及业务状态。

## 工作流调用

默认 `HOIM_HIS_EXPOSE=compact`。无任何授权时列表为空。有授权时显示四个工具，配置人工审批且存在需确认操作后增加 `his_commit`。

| 工具 | 传入 | 返回和下一步 |
| --- | --- | --- |
| `his_find` | `text` 支持空格分词，可传 `module_id`、`offset`、`limit` | 查找业务流程、模块和授权操作。按 `next_offset` 翻页 |
| `his_guide` | `workflow` | 核对步骤号、前置条件 `requires`、分支 `when` 和结果 `check`。遇到 `handoff` 转交有权限的岗位 |
| `his_describe` | `operation` | 取得输入结构、必填字段、附件、宿主依赖和可用流程。支持方法与路径模板或独立工具名 |
| `his_call` | `operation`、`workflow`、`step`、`arguments` | 查询返回 `result` 和 `guidance`。需要确认的操作先返回预览状态 |
| `his_commit` | 仅 `review_id` | 提交已批准的原请求。按 `guidance.current.check` 核对结果，随后从 `after_check` 选择适用分支 |

[专门流程](hoim_agent/workflows.py)覆盖门诊、入院、医嘱、床旁给药、危急值、影像复核、交班、出院、收费、药房、设备、质控及 AI 管理等场景。另有 137 个模块流程。比如 `module:admission` 第 1 步从 `choose_read` 选择核对方式，第 2 步从 `choose_one` 选择目标操作，第 3 步按编号复查。没有合适查询时向负责岗位索取回执。

携带流程标识时，服务核对接口与步骤是否匹配。同一路径在流程中多次出现时必须指定 `step`。前置条件、分支和回执由操作者及 Agent 结合当前数据核对，业务状态转换由原接口控制。服务不会自动串行提交整个流程。

如需每个接口独立注册，设置 `HOIM_HIS_EXPOSE=direct`。流程入口仍可用，`tools/list` 每页最多 32 项，按 `nextCursor` 继续获取。独立工具使用 `input_schema` 直接传参，例如 `his_get_admission_get_list` 接受 `{"query":{"page":1,"page_size":10}}`。只有一种匹配步骤时响应带出后续指引，多个流程共用时先选流程。

### 查询范围

收费核对、编码和满意度病例目录的筛选字段相互关联。`his_describe` 返回的 `input_schema.properties.query.anyOf` 列出可用组合，普通查询必须在选定范围内进行。

| 目录 | 传入 `arguments.query` 的内容 |
| --- | --- |
| `GET /api/ai/charge-reconciliation/cases`、`GET /api/ai/coding-evidence/cases` | 同一就诊的 `patient_id` 和 `admission_id` |
| `GET /api/ai/satisfaction-sources/cases` | `scope_kind`、`date_from`、`date_to`。指定 `explicit_doctor_cohort` 时提供升序、去重的 `doctor_ids`。全院范围使用 `hospital_reviews` |
| `GET /api/healthRecord/getProfile` 和 `GET /api/healthRecord/getVisits` | 使用关联患者档案的本人会话 |

仅超级管理员审计上述病例目录时可显式传 `{"audit_only":true}`。业务查询缺少范围时先补充信息。

## 示例一　护士核对交班单

用 `his_find` 传 `{"text":"交班"}`，再用 `his_guide` 传 `{"workflow":"shift_handover"}`。按病区逐一核对本次住院的护理记录和待执行项。交班护士确认实际班次和待办内容后，用 `his_describe` 查看 `POST /api/shiftHandover/create`。

以下是隔离测试使用的 `his_call` 参数。实际工作时沿用当前流程返回的步骤和操作者核实的内容。

```json
{
  "workflow": "shift_handover",
  "step": 4,
  "operation": "POST /api/shiftHandover/create",
  "arguments": {
    "body": {"shift_type": "模拟白班", "content": "模拟病区交班单，等待接班护士核对。"}
  }
}
```

1. `pending_review` 时显示确认编号。操作者按下节在宿主终端核对并批准。
2. 宿主通知已批准后，在原连接用 `his_commit` 提交 `{"review_id":"本次确认编号"}`。保留 `result.data.handover_id` 并核对状态。
3. 按 `guidance.after_check` 指向的第 5 步查询待接班记录，匹配相同交班单号、班次和交班护士。由实际接班护士登录本人账号核实并签收。

```json
{
  "workflow": "shift_handover",
  "step": 5,
  "operation": "GET /api/shiftHandover/list",
  "arguments": {"query": {"status": 0}}
}
```

## 示例二　工作站认领与办结

以下为[六站交接](WORKFLOWS.md#station_handoff)的护士用例。调用 `his_guide` 时传 `{"workflow":"station_handoff"}`，随后每次 `his_call` 沿用该标识。步骤 2、4、6 都查询上下文，调用时保留步骤号。

1. 查询护士工作单。默认返回第一个非空分组，需要下一组时从 `lanes` 选择 `lane`。从同一条 `items` 记录读取业务编号与患者编号。
2. 取 `station`、`record_id` 和 `patient_id` 作为 `arguments.body`，调用 `POST /api/station/context`。已存在合适的待办时直接转第 4 步。
3. 经办人要求新增时，从 `kinds` 选类型，增加 `kind`、`priority`、`minutes`。批准后保存新任务 `id`。
4. 重读上下文，按 `id` 定位任务，读取 `version`、`owner`、`actions`。
5. 只有 `actions` 含 `claim` 且经办人决定接手时才申请认领。用最新版本提交。办结时重新获取允许动作和版本，提交 `finish` 和实际完成情况 `note`。
6. 每次变更后重读上下文核对 `tasks` 和 `events`。认领后核对负责人，办结后核对完成事件。

```json
{
  "workflow": "station_handoff",
  "step": 1,
  "operation": "GET /api/station/board",
  "arguments": {"query": {"station": "nursing"}}
}
```

## 示例三　收费与票据核对

收费员可先查 `charge`，退款时另查 `refund`。沿用收费列表中的同一个 `id`。下表是[收费联调用例](tests/charge_client.py)中各步需要的字段。

| 步骤 | 操作 | 传参与回查 |
| --- | --- | --- |
| `charge` 1–3 | 查看原单、收款、核对到账 | 按患者及关联单据核对金额和状态 0。收款传 `body.id`，随后重查原单，确认状态 1 |
| `charge` 4–5 | 患者需要发票时检查并开票 | 按 `charge_id` 排除重复开票。开票传 `body.charge_id`，用返回的 `invoice_no` 和金额回查发票 |
| `module:charge` 2 | 领取 PDF | 在宿主配置下载目录。用发票列表的 `id` 填写 `GET /api/invoice/pdf/{invoice_id}` 的 `path.invoice_id`。确认后按 `artifact` 取文件 |
| `refund` 1–4 | 经办人确认退款后核对原单和支付流水 | 退款传 `body.charge_id` 与 `body.reason`，核对原收费单状态 2、支付状态 3 和实际退款结果。原发票作废 |

## 人工审批

所有 POST、PUT、DELETE 以及文件下载都需要人工确认。省略 `HOIM_HIS_REVIEW_SOCKET` 时仅能预览，返回 `preview_only`，没有可提交的确认编号。

在 Linux 宿主为该连接创建私有目录，将同一条套接字路径配置给 MCP 子进程和独立的操作者终端。目录应归运行用户所有，权限为 0700。启动服务前设置路径，每个进程独占一个路径。

```bash
cd /srv/hoimsystem/hospital_agent
mkdir -p -m 700 "$HOME/.local/state/hoim"
export HOIM_HIS_REVIEW_SOCKET="$HOME/.local/state/hoim/ward-1.sock"
```

收到确认编号后，由操作者在独立终端运行下列命令。核对服务地址、操作、步骤、目标记录、参数和附件摘要。确认无误后按提示输入完整编号，其他输入会拒绝请求。

```bash
read -r REVIEW_ID
.venv/bin/python -m hoim_agent.review "$REVIEW_ID"
```

请求在本连接内存保留 5 分钟。待确认请求最多 16 个，队列有总量限制。相同预览复用编号。确认只批准原参数，提交前重新检查权限版本、数据范围及附件摘要。确认编号在发出请求前即消耗，连接结束后作废。审批终端和本机套接字属于可信宿主，模型只能调用 MCP 工具。

## 附件和外部系统

| 配置 | 用法 |
| --- | --- |
| `HOIM_HIS_MODULES` | 可选。以逗号分隔 `his_find` 返回的模块标识 |
| `HOIM_HIS_OPERATIONS` | 可选。以逗号分隔准确的方法和路径模板，如 `GET /api/admission/getList,GET /api/admission/detail`。同时配置模块时取交集 |
| `HOIM_HIS_ATTACHMENTS` | JSON 对象，将附件别名映射到宿主绝对路径。传入的文件名使用别名，保留原扩展名。心电的 `.hea` 和 `.dat` 名字须与头文件匹配 |
| `HOIM_HIS_DOWNLOADS` | 宿主自有 0700 目录的绝对路径。14 个文件类响应按随机回执名保存为 0600 文件，包括 JSON 发布包。模型收到 `artifact`、大小、类型和 SHA-256 |
| `HOIM_HIS_PRIVATE_BODIES` | 由凭据管理器按完整 `operation` 注入账号操作的完整请求体，包括登录、注册、医生注册、职工开户、密码重置。模型不传这些请求体。`POST /api/userInfo` 自动使用本连接会话 |
| `HOIM_HIS_INTEGRATION_KEYS` | 由宿主按完整回调操作注入对应集成凭据，仅用于 LIS、PACS、支付、医保回调。每个键对应一条路径模板 |

例如宿主设置 `HOIM_HIS_ATTACHMENTS` 为 `{"report.pdf":"/srv/hoim/import/report.pdf"}`。调用 `POST /api/upload/report` 时传 `{"body":{"file":"report.pdf"}}` 作为 `arguments`。附件合计上限 64 MiB，具体格式和业务大小限制由原接口校验。单个文件响应上限 64 MiB，普通响应上限 32 MiB。请求参数按序列化后 8 MiB 限制。

模型配置可引用后端允许的 `api_key_env` 环境变量名。修改时显式保留原引用或确认清空。新密钥由管理员在受信配置界面录入。登录操作返回结果会移除令牌，切换账号需由宿主重建连接。

`GET /api/events/stream` 每次读取最多 2 秒、20 条事件。可传 `last_event_id` 续读，历史查询使用 `GET /api/events/recent`。

## 排错与维护

| 结果 | 处理 |
| --- | --- |
| `invalid_parameters` | 按 `validation.field`、`missing` 和 `rule` 检查字段，再查 `his_describe` |
| `workflow_mismatch`、`step_required` | 查 `his_guide`，使用当前接口所在的步骤号 |
| `approval_required` | 保持连接，等待操作者决定 |
| `review_unavailable`、`submission_unknown` | 按原编号查询业务记录和审计，结果不明时停止重提 |
| `permissions_changed`、`access_denied` | 重新发现工具，核对岗位、账号、原业务权限和模块范围 |
| `state_conflict` | 重查最新状态后重新判断分支 |
| `attachment_changed` | 核对附件来源和摘要，重新准备待审操作 |

审计按 `request_id` 关联工具、操作和结果，批准记录通过确认编号关联。接口目录从 FastAPI、权限矩阵和现有请求模型生成。旧接口中有 163 个开放字典，静态可识别的字段名会显示在结构中，未声明的类型、必填及跨字段条件由原业务接口校验。

在仓库根目录用后端 Python 执行 `python fastapi_be/scripts/export_mcp_catalog.py` 更新 [operations.json](hoim_agent/operations.json)。变更流程时同步修改 [workflows.py](hoim_agent/workflows.py) 和[流程用例](tests/test_workflows.py)。在 `hospital_agent/` 执行 `python -m hoim_agent.reference` 更新速查表和工具目录。发布检查会校验生成结果、流程步骤、条件和接口引用。测试命令见[本轮报告](../doc/validation/2026-12-29-full/mcp.md)。
