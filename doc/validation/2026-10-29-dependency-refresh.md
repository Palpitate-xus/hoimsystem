# 依赖升级验证 · 2026-10-29

用户确认 GitHub Dependabot 的 Open 告警为 0 后，本轮继续检查官方稳定版本，升级依赖、哈希锁与基础镜像，并重新构建本地预览。

## Vue 与前端

Vue 和 `@vue/compiler-sfc` 均为 **3.5.44**，与本次查询的最新稳定版一致；3.6.0-rc.13 为预发布。版本来源：[官方 npm 元数据](https://registry.npmjs.org/vue/latest)、[Vue 官方发布记录](https://github.com/vuejs/core/releases)。

| 直接依赖 | 原版本 | 升级版本 |
| --- | --- | --- |
| @babel/runtime | 7.29.10 | 8.0.8 |
| @babel/core | 7.29.7 | 8.0.9 |
| @babel/plugin-transform-runtime | 7.29.7 | 8.0.6 |
| @babel/preset-env | 7.29.7 | 8.0.7 |
| qs | 6.17.0 | 6.17.1 |
| vuedraggable | 2.24.3 | 4.1.0 |
| archiver | 7.0.1 | 8.0.0 |
| chalk | 4.1.2 | 6.0.1 |
| chokidar | 5.0.0 | 6.0.0 |
| sass | 1.106.1 | 1.107.0 |

同步更新 8 项 override：browserslist 4.29.5、fast-uri 4.2.3、minimatch 11.0.3、nanoid 6.0.2、postcss 8.5.32、postcss-selector-parser 7.1.7、picomatch 4.0.7、serialize-javascript 7.1.4。其中 serialize-javascript 仅更新覆盖约束，当前依赖图没有安装节点。

vuedraggable 4.1.0 属于官方 Vue 3 稳定系列，发布于 `next` 标签；其 `latest` 标签仍指向旧 Vue 2 系列。工作流编辑页改用 Vue 3 插槽接口，验证真实指针拖拽、顺序保存与重新打开、节点增删及最少一个节点限制。[上游 Vue 3 仓库](https://github.com/SortableJS/vue.draggable.next)。

Babel 8 的动态导入 AST、CommonJS 测试转换和新版 archiver/chalk API 已适配。样式热更新、文件监听、嵌套与中文路径 ZIP、自包含排除、schema-utils 正反例均通过。公开文本池重新生成并校验来源绑定，原资源预算与历史发布件保持原值。

## Python 与模型运行库

| 包 | 原版本 | 升级版本 |
| --- | --- | --- |
| SQLAlchemy | 2.0.55 | 2.1.6 |
| torch | 2.14.1+cpu | 2.15.0+cpu |
| numpy | 2.4.4 | 2.5.4 |
| ctranslate2 | 4.8.3 | 4.8.4 |
| onnxruntime | 1.31.0 | 1.31.1 |
| av | 16.1.0 | 18.1.0 |
| hf-xet | 1.7.0 | 1.7.1 |

Python 锁文件工具增加 `--update --upgrade`，在既有约束内主动重新解析全部 18 个环境。SQLAlchemy 2.1 使用显式 psycopg2 驱动处理无驱动前缀的 PostgreSQL URL；显式驱动保持原选择，会话使用 `autoflush=False` 保持现有业务刷新时机。

PyAV 19 移除了 Faster Whisper 1.2.1 解码时传入的 `metadata_errors` 参数，选用兼容的稳定版 18.1.0，并实际验证合成 WAV 解码。SymPy 1.14.0 要求 `mpmath<1.4`，mpmath 保持 1.3.0。[Faster Whisper 1.2.1 解码源码](https://github.com/SYSTRAN/faster-whisper/blob/v1.2.1/faster_whisper/audio.py)、[PyAV 19 发布记录](https://github.com/PyAV-Org/PyAV/releases/tag/v19.0.0)、[SymPy 官方依赖元数据](https://pypi.org/pypi/sympy/1.14.0/json)。

新模型服务固定使用新 Torch/NumPy 组合并生成新的运行身份；历史结果按记录中的旧组合读取。混合版本、GPU 版本和未登记版本继续拒绝。模型权重版本、文件哈希、预处理配方与历史证明文件未改写。

## 镜像与构建

- Node.js 24 基础镜像更新至 **24.22.2 / npm 11.19.1**；NGINX 1.30.6 与 Redis 8 镜像更新至本次官方摘要。
- Python 3.12、PostgreSQL 16/17 与 FFmpeg 9.0.2 的现有固定摘要或源码版本仍与对应稳定系列一致。
- 前端 Docker 构建补齐 `file:layouts` 本地依赖复制，增加锁定的 npm 缓存挂载与 `--prefer-offline`，提供显式本地预览构建参数。
- 实际 Node 24.22.2 镜像执行 `npm ci` 与生产构建通过。网络重置的下载使用锁文件 SHA-512 核对的 npm 缓存完成，TLS 校验与安装脚本均开启。

## 执行结果

| 验证 | 结果 |
| --- | --- |
| Python 全部 18 份锁文件与 npm 审计 | 0 漏洞，报告完整，无跳过包 |
| 审计与锁文件工具回归 | 41 项通过 |
| 后端完整回归 | 14,907 通过、80 条件跳过，0 失败/错误；完整收集的 14,987 节点全部覆盖 |
| 隔离 PostgreSQL 16 补测 | 75 项通过，逐节点对应全量环境的 PostgreSQL 条件跳过项 |
| 迁移与 DDL 回归 | 203 项通过 |
| benchmark 数据库回归 | 24 项通过 |
| 模型运行库定向回归 | 632 项通过，5 项需要外部权重的用例按条件跳过 |
| Node 24.22.2 前端单测 | 323 项通过 |
| 源码浏览器回归 | 22 项通过 |
| 工作流真实拖拽与保存 | 2 项通过 |
| 最终 Docker 产物页面回归 | 26 项通过 |
| 已部署 HTTP API / 浏览器检查 | 4 个 API 场景、6 项浏览器检查通过 |
| ruff、锁文件/公开契约/资源预算/Compose 发布检查 | 通过 |

实际 CPU 检查运行了 Torch 张量、ECG/影像合成 Safetensors 严格加载与前向计算、CTranslate2 CPU int8、ONNX Runtime 随包 VAD 及 Faster Whisper/PyAV 合成 WAV 解码。5 个外部权重用例需要预置固定 ASR、ECG 或影像权重，本轮未下载这些权重。

第一轮完整回归记录为 14,902 通过、80 跳过、3 失败，覆盖全部 14,985 个独立节点；1,614 份源码/夹具的前后摘要一致。3 个失败源于真实 Alembic 迁移的 `fileConfig` 修改进程日志状态，影响了后续安全日志断言。修复仅增加测试日志状态恢复及 2 项独立生命周期回归；相同诱发顺序从 24 通过/3 失败变为 27 项通过，相关整文件共 105 项通过，新增节点逆序执行也通过。

第二轮全量耗时 699.92 秒，14,907 通过、80 条件跳过，0 失败/错误。独立收集清单与 JUnit 的 14,987 个节点精确一致，无遗漏、额外或重复；1,615 份源码/夹具前后摘要均为 `f9609b65010a8a318de4ef6740bd879bbebf8a7e75ec6dfe76d2e621779ff5bf`。以同名的 75 个真实 PostgreSQL 成功节点替换本轮对应条件跳过项后，去重结果为 **14,982 通过、5 个外部权重用例跳过**，总数仍为 14,987。原失败、定向复验和最终全量分别保留。

最终 Docker 前端资源：最大 JS **662,581** 字节，全部 JS **5,939,400** 字节，全部资源 **6,885,791** 字节；上限分别保持 700,000、6,000,000、7,000,000。JS 比升级前减少 51,484 字节。

本地预览为 <http://172.20.137.133:51891>，API 端口 51800，均绑定 `0.0.0.0`。7 个服务运行，前后端、数据库、Redis、模拟器健康检查通过；worker 和调度器正常运行。实际后端为 Python 3.12.16、SQLAlchemy 2.1.6、psycopg2。HTTP 页面与最终构建的 `index.html` SHA-256 一致：`18bd94282b5eafefee19590dc0f82cf3f6b3811f1adf7d972f7901a3e13af3c7`。

API 检查使用本地模拟模型，覆盖单次 503 失败、两种重试恢复和明确为 0 的用量，任务经过实际 API 与 worker。浏览器读取真实失败任务并核对处理建议、错误码、HTTP 状态与尝试次数；页面无脚本错误。

机器记录及原始证据 SHA-256 见 [JSON](2026-10-29-dependency-refresh.json)。数据库、模型与重复复验的数量分别列出，不累加成独立全量通过数。

## 数据库版本性能对照

实际浏览器读取 6 条任务历史的三轮 HTTP 耗时为 8,202、8,777、9,046 毫秒。随后在同一运行镜像、代码、数据库和账号下，独立进程分别加载官方 SQLAlchemy 2.0.55 与当前 2.1.6，交错运行真实 `app.routers.ai.list_runs`，记录 SQL 与调用剖析。

| SQLAlchemy | 第 1 轮 / ms | 第 2 轮 / ms | 第 3 轮 / ms | 中位数 / ms |
| --- | --- | --- | --- | --- |
| 2.0.55 | 10,138.882 | 10,534.081 | 10,146.071 | 10,146.071 |
| 2.1.6 | 9,995.902 | 9,645.750 | 10,084.535 | 9,995.902 |

各轮均返回相同 6 条任务，执行 676 条 SQL，其中 599 条 SELECT、77 条既有技术 Gate 原值更新；业务 DML 与 commit 均为 0。每次事务均回滚，并核对 Gate 值保持原样。对照覆盖技术锁定、跨域定位和当前权限检查的完整列表路径，剖析计时与前述 HTTP 计时分别保留。

本次样本中新旧版本耗时接近。结合相同 SQL 数量与剖析结果，目录等待主要来自既有逐条跨域定位和权限重校验，6 条记录仍产生较多重复查询。对照期间代码与业务数据保持不变，旧运行库在独立临时目录加载，运行应用继续使用 2.1.6。

## 容器系统包扫描

Grype 0.121.0 使用构建于 2026-10-28 06:23:30 UTC 的漏洞数据库，扫描对象与三个运行容器的实际镜像 ID 逐一一致。

| 镜像 | 原始包匹配数 / 独立漏洞编号 | 严重性分布 |
| --- | --- | --- |
| 后端 | 166 / 74 | High 55、Medium 54、Low 10、Negligible 47 |
| 前端 | 3 / 1 | Medium 3 |
| Redis | 4 / 2 | Medium 3、Low 1 |

三个镜像均无 Critical 命中，也无 High 且提供修复版本的命中。后端有 112 条 `wont-fix`、47 条 `not-fixed`；另 7 条 Python CPE 匹配标记为 `fixed`，列出的修复版本均跨 Python minor 或为预发布。其中 CVE-2026-12345 的修复已包含于实际运行的 Python 3.12.16，[官方发布公告](https://blog.python.org/2026/10/python-3152-31410-31318-31216-31118/)列出了对应 gh-157579；其余 6 条继续保留。前端与 Redis 的匹配均未提供修复版本，完整条目和上游来源保存在机器记录及原始扫描中。

## 复现

```bash
python fastapi_be/scripts/lock_dependencies.py --update --upgrade
python fastapi_be/scripts/audit_dependencies.py --output dependency-refresh-audit
python scripts/check_release.py
```

前端从 `vue3-new-ui/` 执行 `npm ci --legacy-peer-deps`、`npm run test:unit`、`npm run audit`、`npm run build`、`npm run check:bundle`。Python 测试安装 `requirements-test.lock`；模型与 PostgreSQL 测试的准备步骤见 [测试指南](../testing.md)。审计输出使用新目录，保留每次运行的原始结果。
