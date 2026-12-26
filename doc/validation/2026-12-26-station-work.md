# 六站岗位看板与交班验证 · 2026-12-26

在本地 PostgreSQL 演示服务、独立 SQLite 测试库和 Chromium 生产构建上验证。此次变更覆盖六站看板、业务资料、协作事项与相关权限。合成班次的操作步骤见[使用手册](../hospital-apps.md#岗位待办)。

## 测试记录

| 检查 | 结果 | 重点 |
| --- | ---: | --- |
| 工作站、数据范围、权限目录、权限漂移及迁移链 | 131 通过 | 数据库降级再升级、同一次住院匹配、分页与撤权 |
| 演示班次 | 1 通过 | 初始化两次、班次和事件数量、原有记录以及六站到达性 |
| RBAC 接口权限矩阵 | 639 通过 | 未登录、允许岗位和拒绝岗位 |
| 前端单元测试 | 458 通过 | 权限快照、路由、助手上下文、阅片等 |
| 工作站、登录和阅片浏览器用例 | 36 通过 | 标签页、移动端新增跟进、认领、结果校验、记录不匹配时阻止打开 |
| 工作站和护理业务页空数据布局 | 14 通过 | 1440 和 390 像素宽度 |
| 发布检查 | 通过 | 1,098 个路由方法、80 项 AI 能力及默认任务提示、依赖锁、前端资源与 Compose 配置 |

前端生产资源共 6,736,924 字节，预算 7,000,000 字节。构建和格式检查通过。

## 实机用例

| 操作 | 实际结果 |
| --- | --- |
| 从主系统打开六个站点，在看板上点「跟进中」并打开第一行 | 医生、护士、检验技师及药师均进入对应业务记录，切换为手机宽度后仍能查看详情 |
| 医生独立进入住院站，检查 B01 床记录 | 显示当前住院号、床旁观察临时医嘱、最近病程与查房事项 |
| 选择护士站 B03 床，新建跟进并认领，备注后交回 | 进入待认领状态，返回的版本为 3 |
| 同一演示会话对同一事项版本并行提交两次认领 | 一次 HTTP 200，一次 HTTP 409 |
| 刷新后完成事项，先留空再填写结果 | 空结果不能提交，提交成功后该事项移出未结束列表，操作记录包含创建、认领、交回、认领、完成 |
| 切换为 390 像素宽度，返回列表再进入岗位待办 | 页面内容宽度与窗口均为 390 像素 |

自动化测试另用两个不同账号验证了认领人限制、交回后由另一账号接手、结束后允许再次创建和原执行单状态不变。测试分别撤销来源读取、相关业务读取与跟进查看权限，并验证工作站拒绝访问或隐藏相关数据。

## 本地读取性能

在 `127.0.0.1:51891` 单进程预览服务上运行。演示库样本包括 20 份门诊病历、9 次住院、20 项影像检查、20 份检验报告和 13 张队列内处方。四个岗位账号先分别登录，每站预热一次。随后每站查询 40 次，在默认分组、跟进中、我认领的和已超时之间轮换，计时包括响应解析与数据结构检查。

| 请求 | 并发 | 成功 | 请求/秒 | P50 | P95 | 最大 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| GET /api/station/board | 12 | 240 / 240 | 28.9 | 412.4 ms | 546.7 ms | 683 ms |

这是小样本演示库的看板读取基线。医院容量规划还需要使用目标数据规模、峰值班次和实际网络延迟复测。

## 复测命令

先按[本地演示](../local-preview.md)初始化，以下命令从仓库根目录运行。最后一条命令使用四个本地演示账号读取已部署的看板。

```bash
cd fastapi_be
python -m pytest -q tests/test_station*.py tests/test_access*.py tests/test_rbac_drift.py tests/test_ai_native_expanded_integration.py::test_expanded_histories_and_additive_domains_preserve_all_twelve_artifact_domains
python -m pytest -q tests/test_rbac_matrix.py
cd ../vue3-new-ui
npm run test:unit
npm run build
npm run check:bundle
npm run format:check
npx playwright test -c playwright.acceptance.config.cjs --workers=4 'station-(apps|context|handoff)\.spec|imaging-viewport\.spec|login-assets\.spec'
npx playwright test -c playwright.acceptance.config.cjs --workers=2 'page-layout-empty\.spec' -g 'Station|工作站'
node scripts/measure-station-boards.cjs --local-preview
```
