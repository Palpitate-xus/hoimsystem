# 前端回归 · 2026-12-29

从 Git 导出 `d4021f22b822` 独立快照，构建后再次核对前端源码。复测期间调整了四处浏览器测试脚本，业务代码与构建配置保持不变。独立的 `scripts/measure-stations.cjs` 将工作站性能结果的默认目录改为 `.local-preview/ui-perf`，与本页测试分开运行。浏览器运行使用这次构建的静态资源和源码夹具。详见 [Playwright 逐例结果](browser.csv)。

| 检查 | 结果 | 核对内容 |
| --- | ---: | --- |
| [Node 单元测试](unit.csv) | 458 / 458 | 0 跳过，0 取消 |
| 格式校验 | 637 / 637 | 无需格式化，脚本语义校验通过 |
| Rspack 生产构建 | 通过 | 34.70 秒，Rspack 2.2.9 |
| 资源体积 | 通过 | 三项均低于仓库限定值 |
| Chromium 连接临时 FastAPI | 92 / 92 | 25 个文件，合成账号及 SQLite |
| Chromium 隔离用例 | 4426 / 4426 | 260 个文件，独立页面夹具或拦截业务请求 |
| Chromium 总计 | 4518 / 4518 | 285 个文件，Playwright ID 去重核对 |

浏览器覆盖登录、岗位导航和权限、门诊与住院流程、检查检验、收费与医保、护理与手术、药房、院内工作站、AI 助手及异常状态。权限管理新增用例验证“值班 MCP”和“HIS MCP”独立筛选、缺少业务接口时禁止选择、取消业务接口后联动撤销，以及公开路由独立授权。

## 生产资源体积

| 资源 | 实际字节 | 上限字节 |
| --- | ---: | ---: |
| 最大 JavaScript 文件 | 512,686 | 700,000 |
| 全部 JavaScript | 5,533,760 | 6,000,000 |
| 全部静态资源 | 6,698,657 | 7,000,000 |

## 首跑与复测

首轮 4500 项通过，18 项失败。复测覆盖 6 个出现失败的文件，全部通过。按文件分配 8 个隔离进程，文件内顺序执行，共用编译结果。真实后端组由 1 个独立进程执行。所有批次关闭自动重试，默认超时 120 秒，保留用例自己的断言和等待时限。

- `ai-aki-entry.spec.js` 的 9 项和 `ai-bed-entry.spec.js` 的 5 项在静态服务就绪前发起页面导航，收到连接拒绝。就绪后按完整文件复测，批次 `retry-static` 的 14 项全部通过。
- 培训来源用例在详情请求发出前就核对列表。修正 `c31f8cfe` 等到页面技术头已显示、原件按钮可用，再核对准确的两次请求和私有内容隐藏状态。`retry-training` 全文件 15/15 通过。
- 感染监测配置表单在加载期间被误判为文本框。修正 `fb40170d` 等待控件挂载、按角色选择输入方式，继续核对完整提交内容与启用状态。`retry-infection` 两个共用夹具的文件合计 21/21 通过。
- 运维治理用例仍要求普通管理员发起三次管理请求，原样复测 `retry-operations` 为 8/9。组件要求超级管理员身份，普通管理员直接挂载组件时应跳过这些请求。修正 `48ae4c1a` 后检查目录已挂载、受限入口隐藏且管理及来源请求均为零，`retry-operations-guard` 全文件 9/9 通过。
- 工作站文件结束时，静态服务记录到 1 条未被夹具拦截的 `GET /api/events/stream`。这条错误计在该文件最后一例。原样复测 `retry-station` 为 13/13。修正 `50adcd69` 后，夹具在解除请求拦截前退出应用页面，避免事件流重连与页面清理相撞。保留文件结束时的零漏接检查，`retry-station-teardown` 为 13/13。

CSV 中的“首次主跑”保留原结果。首跑出现失败的文件，仅在整份复测文件的 ID 集合与清单完全一致时更新，最终结果与耗时取自“取证批次”列指定的那次运行。清单、首跑和最终结果逐个 ID 对照，修订测试脚本前后的文件名、ID 与用例标题一致，未跳过、遗漏或重复计数。

## 复现

本次使用 Node.js 24.15.0、Playwright 1.64.1、Chromium 156.0.8078.4 和 Python 3.12。按[测试指南](../../testing.md)准备依赖和浏览器，在仓库根目录激活后端测试虚拟环境。前端各组都需要先构建。

```bash
cd vue3-new-ui
npm run test:unit
npm run format:check
npm run build
npm run check:bundle
node_modules/.bin/playwright test -c playwright.acceptance.config.cjs --list
```

在另一个已激活同一虚拟环境的终端，从仓库根目录启动临时站点。以下脚本在回环地址提供同源页面和 API，创建 11 个合成账号。退出时临时目录自动清理。

```bash
python - <<'PY'
import os, secrets, sys, tempfile
from pathlib import Path
import uvicorn
from fastapi.staticfiles import StaticFiles

root = Path.cwd()
sys.path.insert(0, str(root / "fastapi_be"))
with tempfile.TemporaryDirectory() as tmp:
    os.chdir(tmp)
    os.environ.update(
        DATABASE_URL=f"sqlite:///{tmp}/browser.db",
        ENVIRONMENT="development", SECRET_KEY=secrets.token_urlsafe(48),
        AUTO_CREATE_SCHEMA="true", SCHEDULER_ENABLED="false",
        ALLOWED_ORIGINS="http://127.0.0.1:59848", REDIS_URL="",
        LIS_OUTBOUND_URL="", PACS_OUTBOUND_URL="",
        MEDICAL_INSURANCE_OUTBOUND_URL="", PAYMENT_OUTBOUND_URL=""
    )
    from app.main import app as api
    from app.database import engine
    from seed_default_accounts import seed_default_accounts

    assert str(engine.url) == os.environ["DATABASE_URL"]
    seed_default_accounts()
    assets = StaticFiles(directory=root / "vue3-new-ui/dist", html=True)

    async def site(scope, receive, send):
        backend = scope["type"] == "lifespan" or scope.get("path", "").startswith("/api/")
        await (api if backend else assets)(scope, receive, send)

    uvicorn.run(site, host="127.0.0.1", port=59848)
PY
```

在 `vue3-new-ui` 目录另启静态服务 `python -m http.server 59847 --bind 127.0.0.1 --directory dist`。等两个端口都能返回首页，再在前端终端执行下列命令。资源较少的主机可降低并发数。

```bash
export NO_PROXY=127.0.0.1,localhost no_proxy=127.0.0.1,localhost
export HOIM_E2E_PYTHON="$(command -v python)" HOIM_TEST_PYTHON="$(command -v python)"
export E2E_BASE_URL=http://127.0.0.1:59848
E2E_SUITE=live node_modules/.bin/playwright test -c playwright.acceptance.config.cjs --workers=1
export E2E_BASE_URL=http://127.0.0.1:59847
E2E_SUITE=isolated node_modules/.bin/playwright test -c playwright.acceptance.config.cjs --workers=8
```
