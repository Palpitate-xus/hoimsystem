# 临床工作站与院内 Agent 验证记录

完整回归、逐例状态和性能复测见[系统测试报告](2026-12-26-full/README.md)。

验证日期为 2026-12-26。范围包括[六个工作站](../hospital-apps.md)、原业务页的记录定位、影像预览、助手上下文、工作单查询和 [MCP 接入](../../hospital_agent/README.md)。测试使用本地生产构建、Chromium、隔离的 FastAPI 实例、临时 SQLite 库及合成临床数据。

## 浏览器

| 覆盖范围 | 通过项 | 核对内容 |
| --- | ---: | --- |
| 业务页布局 | 267 | 131 个业务路由分别在 1440 和 390 像素下检查空数据布局，另有路由清单和展开明细等 5 项检查 |
| 工作站与影像 | 27 | 8 项入口、筛选、撤权、翻页和错误恢复，6 项患者及住院转场，6 项各工作站的助手上下文，7 项影像交互 |
| 助手、导航、图标、首页、登录、搜索、偏好及控件 | 136 | 角色导航、直达地址、撤权、搜索、键盘、手机、登录和注册表单 |
| 护理来源 | 2 | 检验来源和观测资料在切换患者后重新绑定 |

首次检查发现相关业务入口只显示箭头，修复后对所有可见链接校验非空名称。影像转场用例补齐模拟申请的 PACS 链接、原图清单，并核对查询参数。路由检查分别断言原有 125 页及六个隐藏在侧栏外的工作站。一次并发回归中的注册页等待超时后，四项登录与注册检查单独复跑通过，随后与导航用例合并复验，27 项全部通过。表中复跑项目只计一次。

助手测试向页面提供已启用的功能目录。逐项检查所选记录、患者、住院或门诊标识和资料预览请求，影像核对申请及原图列表请求。确认打开任务不会自动提交生成。测试中先切换患者再放行前一位的医嘱请求，确认旧回复和未提交草稿未进入新患者的工作区。

## 服务与构建

| 检查 | 结果 |
| --- | --- |
| FastAPI | 工作站搜索 6 项，住院与执行 7 项，权限和访问范围 123 项，相关业务回归 135 项。各组独立执行 |
| Agent | 12 项协议、配置、值班与进程回收测试，7 个真实 FastAPI 联调场景通过 |
| 依赖 | 审计脚本测试 45 项通过。对 `hospital_agent/uv.lock` 的 33 个第三方包逐一核对版本，pip-audit 未报告已知漏洞或跳过项 |
| 前端 | 456 项单元测试通过。格式检查 656 个文件，生产构建和资源预算通过。JavaScript 合计 5,508,537 字节，最大单文件 513,134 字节 |
| 发布检查 | 版本、后端依赖锁、1,093 个 RBAC 接口、80 项 AI 能力及默认提示、生成文件、资源预算和 Compose 配置通过 |

MCP 联调覆盖医生、护士、检验技师、药师、患者、撤权及绑定一次就诊的摘要。摘要实际经过任务队列与 worker，模型上游由本地模拟响应替代。影像使用合成 DICOM、测试像素及受控的 PACS 链接。真实模型、院内 PACS 和生产数据库未接入。

## 复验命令

在已安装项目依赖的仓库根目录执行。前端浏览器测试需要本机 Chromium 和后端测试环境，可用 `HOIM_E2E_PYTHON` 指定解释器。

```bash
cd fastapi_be
.venv/bin/python -m pytest -q tests/test_station_permissions.py tests/test_station_search.py \
  tests/test_inpatient_order.py tests/test_emar.py tests/test_dependency_audit.py
cd ../hospital_agent
uv sync --frozen --python 3.12
.venv/bin/python -m unittest discover -s tests -v
../fastapi_be/.venv/bin/python tests/check_his.py
cd ../vue3-new-ui
npm run format:check && npm run test:unit && npm run build && npm run check:bundle
npx playwright test e2e/station-apps.spec.js e2e/station-context.spec.js \
  e2e/station-handoff.spec.js e2e/imaging-viewport.spec.js --workers=3 --retries=0
npx playwright test e2e/page-layout-empty.spec.js --workers=4 --retries=0
cd ..
fastapi_be/.venv/bin/python scripts/check_release.py
```
