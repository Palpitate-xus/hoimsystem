# 本地演示

打开 [演示首页](http://localhost:51891)，登录后从顶部「工作站」在新标签页打开站点，从右下角「AI助手」试用模拟回复。使用其他电脑时，把地址中的 `localhost` 换成开发机的实际 IP，并按[局域网访问](#局域网访问)配置可信来源。

| 环境 | 已配置的本机实例 | Docker Compose |
| --- | --- | --- |
| 适用情况 | 开发机已经配置了 `.local-preview/preview-51891/manage.sh` | 在新检出的仓库初始化演示 |
| 页面 | [51891](http://localhost:51891) | [51891](http://localhost:51891) |
| API 文档 | [51891/docs](http://localhost:51891/docs) | [51800/docs](http://localhost:51800/docs) |
| 就绪检查 | [51891/health/ready](http://localhost:51891/health/ready) | [51800/health/ready](http://localhost:51800/health/ready) |
| 本机 MCP 的 `HOIM_API_BASE` | `http://127.0.0.1:51891/api` | `http://127.0.0.1:51800/api` |
| 服务管理 | [用户级 systemd 服务](#管理本机实例) | [Compose 脚本](#启动-compose-演示) |

两种环境共用页面端口 `51891`，同一台机器一次启动一套。演示构建会预填公开的测试账号，限可信开发网络和合成数据使用。

## 账号与查看顺序

| 登录账号 | 密码 | 建议先看 |
| --- | --- | --- |
| 超级管理员 `super01` | `123456` | 首页驾驶舱、系统设置 → AI 管理中心、权限分配 |
| 医生 `doctor1` | `doctor123` | [门诊医师](http://localhost:51891/apps/outpatient/)、[住院医师](http://localhost:51891/apps/inpatient/) |
| 护士 `nurse01` | `123456` | [病区护士](http://localhost:51891/apps/nursing/)的待执行项目与护理记录 |
| 检验技师 `lab01` | `123456` | [影像](http://localhost:51891/apps/imaging/)与[检验](http://localhost:51891/apps/laboratory/) |
| 药师 `pharmacist01` | `123456` | [药师工作站](http://localhost:51891/apps/pharmacy/)的处方队列 |

也可以直接点击表中链接，在工作站登录。主系统与各站点共用登录状态。请统一使用同一主机名和端口。需要同时试用不同岗位时，可用独立的浏览器配置文件。

登录页预填 `super01`，切换岗位时改填上表账号。完整的 11 个岗位见[本地演示账号](../README.md#本地演示账号)。普通前端构建默认留空，演示构建使用 `VUE_APP_LOCAL_PREVIEW=true`。

[演示初始化脚本](../fastapi_be/seed_local_preview.py)增加「模拟查房病区」四张床位和四位合成患者，覆盖六个工作站。打开「跟进中」即可看到各岗位的演示事项。用护士账号搜索 `ZY-SHIFT-01`，核对 B01 床的记录，试用[认领和交班](hospital-apps.md#新增与交班)。重复初始化会保留已操作的演示班次。

当前开发机还保留了此前的样本。部署验收时共有 20 份门诊病历、9 次在院记录、20 项影像申请、20 份检验报告和 13 张队列内处方。影像列表中的合成报告没有配套的 PACS 原片。要试调窗、缩放和翻帧，按[阅片说明](hospital-apps.md)选择本机文件。

## 试用 AI

用 `super01` 进入「系统设置 → [AI 管理中心](http://localhost:51891/#/ai/manage)」，点「模型配置」查看服务名称、模型标识、凭据状态和尝试次数。初始配置包含 3 个模拟服务，默认启用「医院数据问答」。两项临床任务使用超级管理员预览。

| 任务 | 在右下角助手中的操作 |
| --- | --- |
| 医院数据问答 | 搜索任务名，选择包含今天的日期范围，点「查看本次运营资料」，核对后输入问题并发送 |
| 患者全景摘要 | 选择「示例患者」，展开「管理员预览」，勾选「超级管理员预览」，再发送问题 |
| 门诊病历草稿 | 选择「示例患者」，核对就诊资料，勾选管理员预览并生成草稿 |

[本地模拟器](../fastapi_benchmark/llm_simulator.md)在每个模型名的前两次请求返回 503，应用最多尝试 3 次，第三次返回模拟内容。等待原任务完成即可。重启模拟器会重置计数。临床预览找不到「示例患者」时，检查「患者访问授权」中对应类别的授权期限，初始化授权为 30 天。

[助手使用步骤](ai-assistant.md#本地试用) · [AI 任务直达页](http://localhost:51891/#/ai/workbench) · [配置真实模型](ai-admin-quickstart.md) · [接入院内 Agent](../hospital_agent/README.md)

## 管理本机实例

以下命令在已配置的开发机仓库根目录运行。管理脚本、密钥、前端构建副本和数据库保存在 Git 忽略的 `.local-preview/preview-51891/`。新检出仓库请使用下方 Compose 步骤。

```bash
bash .local-preview/preview-51891/manage.sh status
curl --noproxy '*' -fsS http://127.0.0.1:51891/health/ready
```

检查 `hoim-51891-web`、`hoim-51891-pg`、`hoim-51891-worker` 和 `hoim-51891-simulator` 四个服务是否均为 `active running`。页面和 FastAPI 共用 `0.0.0.0:51891`，就绪检查应返回 `{"status":"ready"}`。PostgreSQL 和模拟器仅在回环地址监听 `51852`、`51853`。这套实例未启动 Redis 和定时调度器。

```bash
# 查看日志
tail -n 50 .local-preview/preview-51891/{web,worker,simulator,pg}.log

# 需要停机时执行
bash .local-preview/preview-51891/manage.sh stop

# 恢复已配置的实例
bash .local-preview/preview-51891/manage.sh start
```

停机保留数据库和前端构建。启动时读取 `local.env` 和现有的 `web/dist`。更新仓库前端源码后，需要同步并重新构建预览副本才能看到改动。

## 启动 Compose 演示

准备 Docker Compose、Python 3.10+ 和 Node.js 24.x，在仓库根目录执行以下命令。

```bash
npm --prefix vue3-new-ui ci --legacy-peer-deps
python scripts/local_preview.py start
```

脚本启动独立的 `hoim-preview` 项目，包含 Nginx、API、PostgreSQL、Redis、AI worker、调度器和模拟器。页面通过 Nginx 同源访问 API。前端和 API 默认绑定 `0.0.0.0`，数据库、Redis 和模拟器不发布宿主机端口。

首次运行自动生成 `.local-preview/preview.env` 和模拟器密钥，完成迁移并初始化账号。再次启动保留已有配置和数据。需要仅允许本机访问时，在该文件中设置 `PREVIEW_BIND_ADDRESS=127.0.0.1` 后重新执行启动命令。

```bash
python scripts/local_preview.py status
python scripts/local_preview.py logs
python scripts/local_preview.py stop
```

`stop` 移除演示容器与网络，保留数据卷。已有验证过的前端构建时，可用 `start --skip-frontend-build`。如需指定本地镜像，在 `.local-preview/preview.env` 设置 `PREVIEW_POSTGRES_IMAGE` 和 `PREVIEW_REDIS_IMAGE`。PostgreSQL 需 14+，主版本须与已有数据卷一致。

## 局域网访问

浏览器打开 `http://开发机IP:51891`。若页面能打开，登录或保存时提示「请求来源不受信任」，将浏览器地址栏中的协议、主机和端口加入对应配置。以下示例把 `192.168.1.10` 换成开发机 IP，并保留已有的可信来源。

| 环境 | 配置文件 | 变量 | 生效方式 |
| --- | --- | --- | --- |
| 本机实例 | `.local-preview/preview-51891/local.env` | `ALLOWED_ORIGINS` | 依次执行本机管理脚本的 `stop` 和 `start` |
| Compose | `.local-preview/preview.env` | `PREVIEW_ALLOWED_ORIGINS` | 重新执行 `python scripts/local_preview.py start` |

两种变量的值格式相同，按逗号分隔，省略路径和末尾斜杠。

```text
http://localhost:51891,http://127.0.0.1:51891,http://192.168.1.10:51891
```

使用代理时，可将开发机 IP 加入浏览器或系统代理的直连列表。无法直接访问开发机时，在自己的电脑建立 SSH 转发，然后打开 [localhost:51891](http://localhost:51891)。

```bash
ssh -L 51891:127.0.0.1:51891 用户名@开发机
```

## 验证记录

[系统回归与性能](validation/2026-12-26-full/README.md) · [工作站与影像](validation/2026-12-26-ui-performance.md) · [MCP 联调](validation/2026-12-26-mcp.md) · [早期 Compose 验证](validation/2026-10-28-preview.md)
