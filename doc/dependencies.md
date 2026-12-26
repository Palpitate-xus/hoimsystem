# 依赖与镜像维护

应用使用 Python 3.12 与 Node.js 24 构建。Python、npm 和容器系统软件包分别审计，升级清单与执行结果见 [2026-10-29 依赖升级验证](validation/2026-10-29-dependency-refresh.md)。

## 可复现安装

`fastapi_be/requirements*.txt` 是依赖输入，18 份对应的 `.lock` 固定完整传递依赖和 SHA-256。`dependencies-lock-manifest.json` 同时校验输入和锁文件，修改输入后必须重新解析并审计。

```bash
cd fastapi_be
python -m pip install --require-hashes -r requirements-build.lock
python -m pip install --only-binary=:all: --require-hashes -r requirements.lock
python scripts/lock_dependencies.py
```

锁文件针对 Python 3.12、Linux x86_64 解析。数值测试另装 `requirements-test.lock`；ECG、影像、语音与规则服务各自使用对应锁文件，模型运行库不会进入普通 API 环境。

```bash
python scripts/lock_dependencies.py --update --upgrade
python scripts/audit_dependencies.py --output /tmp/hoim-dependency-audit-001
```

`--update --upgrade` 在依赖约束内重新选择版本并生成哈希锁；仅用 `--update` 会优先保留已有锁版本。解析使用官方 PyPI，以及模型输入指定的官方 PyTorch CPU 索引。

当前模型组合为 Torch 2.15.0+cpu、NumPy 2.5.4、Safetensors 0.8.0；语音使用 Faster Whisper 1.2.1、CTranslate2 4.8.4、ONNX Runtime 1.31.1、PyAV 18.1.0。PyAV 19 移除了 Faster Whisper 1.2.1 解码所用的参数，因此保留兼容的 18.x；SymPy 1.14.0 要求 `mpmath<1.4`，使用 mpmath 1.3.0。新任务使用新引擎身份，历史结果按其记录的旧组合读取。

院内 Agent 的依赖由 `hospital_agent/uv.lock` 单独锁定。进入该目录执行 `uv lock --check` 检查一致性。仓库配置 [Dependabot 的 uv 更新](https://docs.github.com/en/code-security/reference/supply-chain-security/supported-ecosystems-and-repositories)，每周检查一次。审计器会同时核对 uv 锁文件中所有平台的第三方包，保留失败和跳过原因。官方 CPU wheel 的 `+cpu` 属于本地版本标记，安全公告查询使用对应的 PyTorch 公共版本；安装版本和哈希保持原样。审计目录必须是新目录，避免覆盖旧证据。

前端 Vue 与 SFC 编译器均固定为 3.5.44，构建使用 Node.js 24.22.2 与 Babel 8。拖拽组件使用 Vue 3 对应的 vuedraggable 4.1.0。安装运行 `npm ci --legacy-peer-deps`；升级后运行 `npm run test:unit`、`npm run audit`、`npm run build` 和 `npm run check:bundle`。全局 Sass 使用 `@use`，Element Plus 样式与公开文本池由正式生成器核对。

## 镜像与媒体组件

Dockerfile 固定官方基础镜像摘要。NGINX 1.30.6 Alpine 在构建时应用发行版安全更新。PostgreSQL 保持既有主版本，Redis 保持 8.x；数据库主版本不能随依赖更新自动切换。

API 与语音镜像从 FFmpeg 官方签名源码构建 9.0.2，源码地址、SHA-256 与签名指纹保存在 `fastapi_be/ffmpeg-source.json`。运行镜像只保留音频读取和 PCM 输出所需的工具，关闭网络协议；编译工具和无关的外部图像、设备库不进入运行镜像。

`fastapi_be/scripts/smoke_audio_runtime.py` 使用六种合成音频检查实际解码、时长和协议列表。测试仅验证媒体处理工程链路。

```bash
docker run --rm --network none \
  --mount type=bind,src="$PWD/fastapi_be/tests/fixtures/audio",dst=/fixtures,readonly \
  -e SECRET_KEY=local-audio-runtime-check-at-least-32-characters \
  hoimsystem-preview-backend:local \
  python scripts/smoke_audio_runtime.py --fixtures /fixtures
```

容器层使用 Grype 单独扫描，并保存原始结果；不隐藏发行版未修复项，也不把跨 Python 分支的 CPE 匹配直接当作已修复。本轮更新与残留项见 [依赖、体验与持续负载验证](validation/2026-10-28-optimization.md)。

## 更新与发布

Dependabot 每周检查 pip、npm 与 Docker，相关更新按组提交，每类最多保留一个版本更新 PR。GitHub Actions 在 PR、master 推送、每周及手动触发时核对全部 Python 锁文件并执行 Python/npm 审计，保留报告 14 天。依赖更新在锁文件、测试和镜像审计通过后发布。

发布前运行 `python scripts/check_release.py`，同时核对版本号、依赖哈希、RBAC、80 项能力与 Prompt、前端生成数据、体积预算和 Compose。发布步骤见 [发布流程](release-process.md)。
