# 测试指南

按任务查[系统测试报告](validation/2026-12-29-full/README.md)与[验收用例](validation/2026-12-29-full/cases.md)。测试使用合成数据，模型回复由本地模拟。真实模型测试需要另行准备权重。

[工作区材质与导航验收](validation/2026-12-29-materials.md)覆盖轻透与实色切换、系统显示偏好、键盘和手机操作，以及主站、用户中心和六站的同步。

[统一用户管理与单点登录验收](validation/2026-12-29-identity.md)覆盖同源登录、跨站退出、工作站独立授权、职工开户和权限委派。用后端测试环境运行 `python tests/frontend/check_pages.py --identity` 即可在临时数据库复测。

六站岗位看板、跟进交班、数据范围、并发认领和读取性能见[工作站协作验证](validation/2026-12-26-station-work.md)。

六个独立站点的登录、标签页联动、授权、移动端布局及启动耗时见[独立工作站验证](validation/2026-12-26-station-sites.md)。

[工作流与值班 MCP 验收](validation/2026-12-29-full/mcp.md)覆盖 11 个岗位、1,098 个接口、六站交接、收费、发票、退费、摘要重试、即时撤权和三会话性能。

工作站和院内 Agent 的浏览器检查、权限、分页、队列及 MCP 联调见 [2026-12-26 工作站验证](validation/2026-12-26-clinical-stations.md)。

[后端逐项结果](validation/2026-12-29-full/backend.csv) · [浏览器逐项结果](validation/2026-12-29-full/browser.csv) · [前端与 MCP 单测](validation/2026-12-29-full/unit.csv) · [岗位巡检](validation/2026-12-29-full/roles.md) · [业务接口与并发写入](validation/2026-12-29-full/http.md)

[驾驶舱与业务页面](validation/2026-12-26-ui-workspace.md) · [工作站和阅片性能](validation/2026-12-29-full/station-ui.md) · [助手与文书](validation/2026-12-24-assistant.md)

界面与源码约定见[界面与代码约定](ui-design.md)。修改前端后执行 `npm run format:check`、`npm run test:unit`、`npm run build` 与 `npm run check:bundle`；共享布局改动还需运行 `e2e/page-layout-empty.spec.js` 和 `e2e/ui-consistency.spec.js`，检查桌面、手机、实际控件对齐及外观设置持久化。

## 维护回归 · 2026-12-26

本轮核对模板清理、建库入口和全新检出后的构建。前端从 Git 导出源码，使用 Node.js 24 和锁文件重新安装。测试后端使用 Python 3.12 与隔离数据库。

| 检查 | 结果 | 复测范围 |
| --- | --- | --- |
| 后端 | 673 项通过 | 工作站、迁移、RBAC 授权矩阵 |
| 前端单测 | 458 项通过 | 路由、组件样式、权限、工作站、助手与其余单测 |
| Chromium | 54 项通过 | 各角色导航、工作站入口、患者上下文、业务跳转、图表和拖拽 |
| 构建 | 通过 | 主站和六个站点、静态资源体积限制 |

首次干净构建发现布局加载器引用了空主题目录，已清除。测试后端曾依赖本机临时环境，现使用显式解释器或项目环境。编译型浏览器测试退出时出现过 `ObjectRef is not unref` 警告，复测断言均通过。完整系统与压力测试的测量日期和范围见上方报告。

从仓库根目录激活已安装测试依赖的 Python 环境后复测。

```bash
(cd fastapi_be && DATABASE_URL=sqlite:///:memory: python -m pytest -q tests/test_station_*.py tests/test_db_migrate.py tests/test_rbac_matrix.py)
cd vue3-new-ui
npm run test:unit
npm run build
npm run check:bundle
npx playwright test e2e/navigation-workflow.spec.js e2e/station-*.spec.js e2e/chart-rendering.spec.js e2e/workflow-dragging.spec.js --workers=3 --reporter=list
```

## 依赖安全

GitHub Actions 在 PR、`master` 推送、每周及手动触发时检查 18 份后端锁文件及院内 Agent 的 uv 锁文件，运行 Python/npm 审计。依赖包无需安装，独立模型权重也不参与下载。报告缺失、包版本不匹配或跳过包会使检查失败。

```bash
python fastapi_be/scripts/audit_dependencies.py --output dependency-audit
python -m pytest fastapi_be/tests/test_dependency_audit.py
```

审计输出目录使用新目录。`summary.json` 记录各环境的包数、漏洞、跳过项、报告完整性与工具退出码；具体通告位于对应环境的 JSON 报告中。GitHub 告警的定位需要包名、依赖文件路径和 GHSA/CVE，逐条核对后更新清单并重建哈希锁文件。

主动升级 Python 依赖时运行 `python fastapi_be/scripts/lock_dependencies.py --update --upgrade`，随后重新审计和测试。只使用 `--update` 会优先保留已有锁版本；`--upgrade` 在既有兼容约束内重新选取最新版本。模型和数据库兼容上限须结合实际运行验证调整。

## 后端

后端依赖包含 pytest、pytest-asyncio 和 httpx：

```bash
cd fastapi_be
python -m pip install --require-hashes -r requirements-build.lock
python -m pip install --require-hashes -r requirements-test.lock
python -m pytest tests --junitxml=pytest-results.xml
```

`tests/conftest.py` 在导入应用前固定使用内存 SQLite，并将请求依赖和中间件数据库会话指向同一个测试引擎。`seed_data` 创建合成业务记录和各角色用户；管理员身份通过测试夹具生成，不通过公开注册接口创建。

完整套件适合在独立进程中按文件分片，保持文件内测试及夹具完整。每片使用独立临时目录、数据库、私有文件目录和缓存。开始前保存收集清单，结束后核对节点没有重复或遗漏；不要在同一个进程中并发共享内存 SQLite 会话。

修改后的业务文件可先完整复验：

```bash
python -m pytest tests/test_business_flows.py tests/test_payment_integration.py
python -m pytest tests/test_all_protected_routes.py tests/test_openapi_schema.py
ruff check app tests
python scripts/generate_rbac_matrix.py --check
```

`test_all_protected_routes.py` 实际请求所有需登录的路由并验证 401，再为每个受角色限制的路由选择真实的禁止角色验证 403。它验证拒绝路径；业务成功流程仍由各模块测试负责。

## PostgreSQL 事务与并发

SQLite 回归用于业务规则和协议；并发结论使用独立 PostgreSQL 实例。以下测试显式要求本机专用库，未配置时真实 PostgreSQL 项会跳过：

```bash
export HOIM_TEST_POSTGRES_URL='postgresql+psycopg2://benchmark:benchmark-local-only@127.0.0.1:18427/hoimsystem_benchmark'
python -m pytest tests/test_postgresql_write_gates.py tests/test_ai_surgery_postgresql.py
export HOIM_TEST_POSTGRES_DDL_URL="$HOIM_TEST_POSTGRES_URL"
python -m pytest tests/test_sql_json.py tests/test_sql_text.py tests/test_sql_counts.py
```

测试在唯一临时 schema 或回滚事务中执行，并清理自身创建的对象。生产业务库不能用作压测目标。

真实 HTTP 并发验收使用 [concurrency_acceptance.py](../fastapi_benchmark/concurrency_acceptance.py)，检查响应和数据库最终状态：

```bash
BENCHMARK_DATABASE_URL='postgresql://benchmark:benchmark-local-only@127.0.0.1:18427/hoimsystem_benchmark' \
BENCHMARK_MODE=load \
python ../fastapi_benchmark/concurrency_acceptance.py \
  --host http://127.0.0.1:18127 --concurrency 20 --output /tmp/hoim-concurrency.json
```

输出文件必须不存在。每次使用新合成账号，验证账号能登录目标 API 后才执行业务写入。验收覆盖最后号源、重复预约和挂号、并行取消、支付、退费、床位占用、入院编号、发药及扫码给药。

分级负载使用 [隔离压测 Compose](../fastapi_benchmark/docker-compose.yml) 和 `locust_final.py`。小、中、大档分别包含 1,000 / 10,000 / 100,000 名患者及各 5,000 / 50,000 / 500,000 条处方、费用和病历历史。患者账号使用有界家庭，预约目标绑定实际授权令牌。每轮使用新令牌、实际有效的业务标识，HTTP 成功且业务 `code=200` 才计为成功。

记录实际数据库版本、镜像、源文件摘要、CPU/内存限额、worker 数、数据增量、测量时间窗、RPS、P50/P95/P99、失败率和资源采样。带思考时间的用户数不等于同时在途请求数；单轮短测也不能代替持续负载或生产容量规划。

## HIS 工作流和院内 Agent

先安装后端测试依赖，使用 Linux、Python 3.12 与 uv。按[完整复跑命令](validation/2026-12-29-full/mcp.md#复跑)分别执行 SDK、模拟传输和临时库联调。脚本独立启动回环服务，无需填写现有账号、审批套接字或模型地址。

| 想验证什么 | 从仓库根目录执行 |
| --- | --- |
| 每个岗位能看到哪些步骤，哪些需要交接 | `python hospital_agent/tests/catalog_his.py` |
| 护士交班单、审批和连接存活期间撤权 | `python hospital_agent/tests/smoke_his.py` |
| 六站任务从工作单到办结，检查版本与事件 | `python hospital_agent/tests/station_his.py` |
| 窗口收费、开票、PDF、退款和作废 | `python hospital_agent/tests/charge_his.py` |
| 角色清单、摘要任务和 503 重试 | `python hospital_agent/tests/check_his.py` |

工具清单按[接口映射](../hospital_agent/OPERATIONS.csv)过滤，结果按[逐项实测](validation/2026-12-29-full/mcp-operations.csv)核对。修改接口或流程后执行 `python scripts/check_release.py`，检查路由目录、权限、[工作流手册](../hospital_agent/WORKFLOWS.md)和接口表是否同步。

## 文本模型模拟与重试

不连接真实模型时，使用 [本地模拟 LLM](../fastapi_benchmark/llm_simulator.md)。它提供真正的本机 HTTP 接口，支持 Chat Completions 和 Responses，回复明确标记为模拟，并能注入前几次 429、503 或断连。

模拟验证仍走应用原有的 Prompt、闭集结构、来源和引用校验。63 次网关调用与 63 条完整业务任务是不同层级；完整任务还要验证创建、claim、worker、结果读取、反馈和业务记录未被意外改写。

超级管理员在模型服务中配置“最多尝试次数（含首次）”。文本服务只对明确的临时 HTTP 错误和连接建立失败执行有限重试，总耗时服从原超时预算。鉴权、配置、结构、引用失败和已经开始交付的回复不自动重发；曾发生 HTTP 重试但无法证明完整用量时保留未知，不用末次 token 数冒充总量。

## 专用模型与可选运行时

普通回归不要求安装 Torch 或下载权重。数值和真实 CPU 推理测试在准备好对应依赖、固定权重后另行执行：

```bash
HOIM_IMAGING_REAL_MODEL=/path/to/verified-imaging-model \
python -m pytest tests/test_ai_imaging_preprocessing.py tests/test_ai_imaging_model.py

HOIM_IMAGING_REAL_MODEL_DIR=/path/to/verified-imaging-model \
python -m pytest tests/test_ai_local_imaging_real.py

HOIM_ECG_REAL_MODEL_DIR=/path/to/verified-ecg-model \
python -m pytest tests/test_ai_local_ecg_real.py

HOIM_SPEECH_REAL_MODEL_DIR=/path/to/verified-speech-model \
python -m pytest tests/test_ai_local_speech_real.py
```

仅用合成图像、波形或语音验证工程链路。推理执行成功不能作为疾病识别准确率、临床适用性或运营收益的证据。

## 前端

导航与空列表验收会启动独立的 Python 测试后端。在仓库根目录按[开发指南](dev-setup.md)准备虚拟环境并安装后端测试依赖。运行 Playwright 前激活该环境，或设置 `export HOIM_E2E_PYTHON="$PWD/.venv/bin/python"`。测试优先使用显式路径，随后查找已激活的环境、仓库根目录和 `fastapi_be` 下的 `.venv`，最后使用系统 Python。

```bash
cd vue3-new-ui
npm ci --legacy-peer-deps
npm run test:unit
npm run audit
npm run build
npm run check:bundle
npx playwright test -c playwright.acceptance.config.cjs --list
```

浏览器验收分为实际业务 API 场景和独立页面夹具场景。前者需要独立测试数据库、合成账号及生产构建的静态代理；后者由各 spec 的 helper 启动自己的页面，仍需真实浏览器。

[验收配置](../vue3-new-ui/playwright.acceptance.config.cjs)按文件调度，共用同一编译服务器的用例顺序执行，默认 2 个工作进程、零自动重试。真实服务需先初始化合成账号。将 E2E_BASE_URL 设置为同源本机测试站点。

```sh
E2E_SUITE=live npx playwright test -c playwright.acceptance.config.cjs
E2E_SUITE=isolated npx playwright test -c playwright.acceptance.config.cjs
cd ..
python tests/frontend/check_pages.py
```

最后一条命令使用已生成的 `dist`，自动迁移临时库、创建合成账号并启动同源测试服务。巡检结果默认写到 `.local-preview/roles`。可设置 `PAGE_ROLES=doctor,nurse` 缩小范围，或用 `PAGE_REPORT` 指定输出目录。

部分完整页面夹具需要先编译三千余模块。`source-harness-setup.cjs` 只为编译型 `beforeAll` 设置独立准备预算；业务测试、动作和断言保持原预算。报告同时保留原准备超时、实际冷编译耗时和预算修正后的整文件结果。

修改 Prompt、公开界面文案或来源协议后，执行相应正式生成器并检查漂移。与后端摘要绑定的 Main/JWT 夹具应重新执行真实捕获流程，不能只替换 SHA 值来让测试通过。

## 结果归档

每次完整验证保存版本、收集清单、JUnit/Playwright JSON、覆盖率、失败与跳过原因、修复提交、整文件复验、真实服务及模拟服务的区别。发布报告附原始证据摘要和校验值；敏感配置、密钥、数据库文件及私有上传不进入版本管理。

## 持续负载入口

`soak` 数据配置包含 10 万患者、各 50 万条处方/费用/病历、50 万条审计日志，以及 20 名医生的完整周排班。预约池按家庭成员与不同医生日期组合生成，避免长测中目标耗尽后悄悄改变读写比例。

```bash
BENCHMARK_PROFILE=soak python fastapi_benchmark/run_load.py \
  --host http://127.0.0.1:51902 --users 100 --seconds 1800 \
  --output /tmp/hoim-soak-001
```

目标必须运行隔离压测入口，`/benchmark/info` 要匹配专用 PostgreSQL 数据库名、数据配置和负载模式。准备、登录、升压与预热不计入测量；请求在发出前标记所属时间窗，结束后限时排空在途请求。HTTP 和业务错误均保留，写入目标耗尽或请求未记账会判定结果无效；有请求失败时严格返回非零退出码。

[20 和 50 用户混合负载](validation/2026-12-29-full/performance.md) · [100 用户持续压测](validation/2026-12-26-full/performance.md) · [并发写入与数据库终态](validation/2026-12-29-full/http.md#并发写入) · [六站 HTTP 负载](validation/2026-12-29-full/station-load.md)
