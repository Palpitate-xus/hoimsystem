# 本地开发

要直接查看六个工作站和模拟模型，按[本地演示](local-preview.md)启动。下面的步骤用于修改代码，前端监听 8091，后端监听 8000，使用独立的 SQLite 开发库。

## 启动 API

使用 Python 3.12，在仓库根目录执行。后续 Python 命令使用同一虚拟环境。

```bash
python3.12 -m venv .venv
source .venv/bin/activate
cd fastapi_be
python -m pip install --require-hashes -r requirements-build.lock
python -m pip install --only-binary=:all: --require-hashes -r requirements.lock
cp -n .env.example .env
```

在 `fastapi_be/.env` 中确认 `ENVIRONMENT=development`、`DATABASE_URL=sqlite:///./test.db`，设置自己的 `SECRET_KEY`。使用其他前端地址时把完整来源加入 `ALLOWED_ORIGINS`。

```bash
python -m app.db_migrate
python seed_default_accounts.py
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

演示账号脚本用于开发库。生产环境的初始管理员、旧库接管和备份步骤见[部署手册](installation-guide.md)。打开[就绪检查](http://127.0.0.1:8000/health/ready)和[接口文档](http://127.0.0.1:8000/docs)。

## 启动前端

另开终端，使用 Node.js 24 和 npm，在仓库根目录执行。

```bash
cd vue3-new-ui
npm ci --legacy-peer-deps
npm run serve:rspack
```

打开 [HOIM](http://localhost:8091/)，使用[演示账号](../README.md#本地演示账号)登录。开发代理把 `/api` 转发到本机 8000。顶部「工作站」按权限打开[独立站点](hospital-apps.md)。六个站点与主站一起构建。

## 联调 AI

在另一个已激活虚拟环境的终端进入 `fastapi_be` 执行 `python -m app.ai.worker`。API 和 worker 要使用相同数据库、模型主机配置和凭据。按[管理中心配置手册](ai-admin-quickstart.md)启用任务，或用[模拟服务](../fastapi_benchmark/llm_simulator.md)复现重试。院内 Agent 使用[独立的 Python 环境](../hospital_agent/README.md)。

## 提交前

1. 修改路由或 AI 目录后按[测试指南](testing.md)检查权限矩阵与 Prompt 导出。
2. 前端运行 `npm run format:check`、`npm run test:unit`、`npm run build` 和 `npm run check:bundle`。
3. 在根目录运行 `python scripts/check_docs.py`。完整发布检查见[发布流程](release-process.md)。
