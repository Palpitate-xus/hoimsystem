# 发布流程

`master` 保存已验收的发布版本，功能在工作分支上按小功能提交。版本采用 `MAJOR.MINOR.PATCH`，项目根目录 `VERSION`、后端 `/api/version` 和前端 npm 元数据保持一致；发布记录写入 `CHANGELOG.md`。

## 版本来源

从根目录的 [VERSION](../VERSION) 读取应用版本。当前版本的变更、升级要求和操作文档见[更新日志](../CHANGELOG.md)和[验证记录](validation/2026-12-26-full/README.md)。

1. 以独立提交记录功能、修复和对应测试。先将面向使用者的变更写入 `CHANGELOG.md` 的 `Unreleased` 区域。
2. 发布时将本批变更归入带日期的版本标题，保留空的 `Unreleased`。同步 `VERSION`、后端 `app/routers/version.py` 的 `APP_VERSION`、前端 `package.json`、`package-lock.json` 的顶层与根包版本、两份 README 徽章和适用版本说明。
3. 在前端目录更新生成文件。锁文件的内容摘要也参与界面数据校验，单独更新包版本后同样需要重新生成。
4. 核对[助手操作手册](ai-assistant.md)、[管理中心配置手册](ai-admin-quickstart.md)、[用户手册](user-manual.md)、[软件说明书](software-manual.md)和[部署手册](installation-guide.md)中的入口、截图、升级步骤及标签。保留历史验证报告的原始版本信息。

## 文档与生成文件

从根目录运行 `python scripts/check_docs.py` 核对中英文首页统计、相对链接、图片、标题锚点和业务流程中的接口。表结构变化时运行 `python fastapi_be/scripts/export_schema_docs.py` 更新[字段清单](schema.md)。功能变化同步[操作手册](user-manual.md)、[工作站](hospital-apps.md)、中英文首页和对应测试用例。截图使用合成数据。

## 准备与验证

使用 Python 3.12、Node.js 24 和 Docker Compose。先按 [依赖维护](dependencies.md) 安装锁定依赖，再运行：

```bash
python fastapi_be/scripts/audit_dependencies.py --output /tmp/hoim-release-audit-001
cd vue3-new-ui
npm ci --legacy-peer-deps
node scripts/generate-element-plus-style-entry.cjs
node scripts/generate-public-interface-text-pool.cjs
npm run test:unit
npm run build
npm run check:bundle
cd ..
python scripts/check_release.py
```

后端全量回归、PostgreSQL 事务检查、浏览器业务验收及持续压测按 [测试指南](testing.md) 执行。保存收集清单、失败与整文件复验；结果按测试节点去重，不能将重跑数量累加为通过数。模型质量评估独立于工程回归。

发布检查核对前后端版本、README 徽章、五份手册的适用版本、更新日志、依赖锁、权限矩阵、AI 目录、界面生成文件、资源预算及 Compose 配置。运行前需完成生产构建。检查只解析 Compose 配置，不会启动容器。

## 归档与版本管理

先将验收通过的功能分支快进合入 `master`。已经在 `master` 工作时，核对下列命令的输出，确认工作区干净、待发布的提交范围正确且同名标签不存在。

```bash
tag="v$(cat VERSION)"
git status --short --branch
git log --oneline "$(git describe --tags --abbrev=0)..HEAD"
git tag --list "$tag"
```

创建带说明的本地标签，核对其提交号与当前提交一致。

```bash
git tag -a "$tag" -m "Release $tag"
git show --no-patch "$tag"
git rev-parse HEAD "$tag^{commit}"
```

维护者确认发布时，只推送目标分支和本次标签。在仓库根目录执行。

```bash
git push --atomic origin master "refs/tags/v$(cat VERSION)"
```

已发布的标签保留原提交。修复已发布版本时递增补丁版本，重新生成、核对和打标签。

## 部署与回滚

安装步骤见[部署手册](installation-guide.md#六升级发布)。[本地演示](local-preview.md)的页面端口为 `51891`，本机实例使用同端口的 API，Compose 演示单独发布 API 端口 `51800`。部署前备份独立数据库、Redis 数据和私有环境文件，保持数据库主版本与数据卷一致。

生产部署先构建并记录镜像 ID，再运行迁移、API、worker、调度器和前端。以就绪探针、版本接口、角色登录和关键业务写入核对实际运行版本。镜像安全审计结果与业务验收分开归档。

回滚优先恢复上一版已验证的应用镜像和配置。数据库不执行盲目降级；涉及不可逆数据变化时，恢复备份到独立数据库并核对后切换，保留原数据供排查。
