# 2.2.0 助手与版本检查

2026-12-24 · 构建提交 `45049ad1` · [操作手册](../ai-assistant.md) · [配置手册](../ai-admin-quickstart.md) · [发布流程](../release-process.md)

## 结果

| 检查 | 本次结果 |
| --- | --- |
| 后端版本及 AI 目录相关测试 | 19 个通过，包含公开版本接口与根目录版本一致性检查 |
| 前端单元测试 | 433 个通过 |
| 助手、搜索、请求恢复及 HTTP 回归 | 86 个通过 |
| AI 专用流程与共享组件回归 | 159 个通过 |
| 生产构建 | 通过，JavaScript 共 5,975,846 字节，资源共 6,800,579 字节，最大 JS 文件 653,806 字节 |
| 发布检查 | 通过。核对前后端版本、文档、更新日志、18 份依赖锁、1,093 项权限矩阵、80 项能力与默认 Prompt、界面生成文件、资源预算和 Compose 配置 |
| 迁移头 | `20261029_session_binding` |

浏览器用例按文件分组执行，关闭失败重试。两组共 245 个不同用例，截图任务未计入。助手场景使用生产构建和模拟病例、任务回执与回复。专用流程还使用源码挂载测试。测试覆盖桌面与手机、划词草稿、输入法确认、切换任务、迟到的响应、跨患者隔离、错误就诊、引用追问、资料补充、搜索、恢复查询和防重复提交。

测试期间后端使用内存 SQLite，未设置部署密钥时生成了临时密钥。部分专用流程的构建工具输出 `ObjectRef is not unref` 警告。此次核对未启动部署容器、执行生产库迁移或评测外部模型质量。系统全量回归和压测的历史结果见[系统验证](2026-10-27/README.md)。

## 复验

先按[发布流程](../release-process.md#准备与验证)安装依赖并完成生产构建，确保已安装 Playwright Chromium。进入项目根目录运行后端检查和版本检查。

```bash
(cd fastapi_be && python -m pytest tests/test_batch4_modules.py tests/test_ai_catalog.py -q)
(cd fastapi_be && python -m alembic heads)
python scripts/check_release.py
```

在前端目录复验。临时配置继承仓库 Playwright 设置，关闭文件内并行，避免重复编译同一专用组件。

```bash
cd vue3-new-ui
npm run test:unit
(
  set -e
  config_dir=$(mktemp -d)
  trap 'rm -f "$config_dir/review.cjs" && rmdir "$config_dir"' EXIT
  cat > "$config_dir/review.cjs" <<'JS'
const path = require("node:path")
module.exports = {
  ...require(path.resolve("playwright.config.js")),
  fullyParallel: false,
  testDir: path.resolve("e2e")
}
JS
  node node_modules/@playwright/test/cli.js test -c "$config_dir/review.cjs" --workers=3 --retries=0 --reporter=line \
    'ai-assistant-shell\.spec|search-experience\.spec|ai-request-recovery\.spec|request-real-http\.spec'
  node node_modules/@playwright/test/cli.js test -c "$config_dir/review.cjs" --workers=3 --retries=0 --reporter=line \
    'ai-.*-parent\.spec|ai-(document-change|satisfaction|infection-cluster)-assistant\.spec'
)
```
