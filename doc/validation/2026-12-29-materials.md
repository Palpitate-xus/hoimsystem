# 工作区材质与导航验收

2026-12-29 在 Linux 上使用生产构建、Playwright 1.64.1 和合成数据执行。两个浏览器引擎都通过了本地预览的登录和跨站检查。手机尺寸由浏览器模拟。

| 轻透 | 实色 |
| --- | --- |
| ![轻透驾驶舱](../../doc_assets/ui-workspace.png) | ![同一组数据的实色驾驶舱](../../doc_assets/ui-workspace-solid.png) |

## 结果

| 测试 | 通过 | 覆盖范围 |
| --- | ---: | --- |
| 前端单元测试 | 473 | 偏好解析、预览、取消、保存、主题与页面逻辑 |
| Chromium 材质 | 6 | 滚动、实底指标卡、减少透明度、增强对比度、强制颜色、减少动态效果及触控 |
| Chromium 导航与业务交互 | 147 | 登录、图标、菜单、驾驶舱、列表、弹窗、助手、权限、工作站与交班 |
| Chromium 空数据布局 | 267 | 131 个业务页面各测 1440×1000 和 390×844，另测路由覆盖、医生列表、叫号、科研导出与住院医嘱。401 和 404 由业务交互组单独验收 |
| WebKit 27.2 | 17 | 登录注册、材质切换、键盘、减弱动效、触控区域、药师跟进与阅片 |
| 岗位访问 | 458 | 11 个岗位、134 条路径，分别核对可用页面与拒绝访问 |
| 身份与权限 | 8 组 | 在临时数据库复测开户、授权、停用、撤销会话、跨站登录与退出 |
| 51891 预览 | 每个引擎 9 个入口 | 用户中心两页、主站、六站。管理员和医生分别只登录一次，逐页检查导航可见并启用模糊 |

Chromium 三组共 420 项。WebKit 复测同一批交互中的 17 项。岗位和身份验证另用实际 API。生产构建的静态资源共 6,745,870 字节，最大 JavaScript 文件为 512,730 字节。

## 关键操作

| 操作 | 验收结果 |
| --- | --- |
| 打开[主题配置](../../doc_assets/ui-theme.png)，改变配色与材质，再按 Esc | 预览只影响当前页，关闭后还原。其他站点保留原设置 |
| 同时打开主站、用户中心和工作站，保存「实色」后刷新 | 三处均沿用实色，保存「轻透」后同步恢复，账号保持登录 |
| 开启多标签页，打开业务页后再关闭 | 仅首页时收起页签栏，有多个页面时可通过页签切换 |
| 用 320、375、390 和 768 像素宽的触控视口查看主站 | 顶栏按钮保留独立点击区域，账号菜单仍可用 |
| 打开系统减少透明度、增强对比度或强制颜色 | 支持该偏好的浏览器改用实底。恢复后再次应用用户选择 |
| 在工作站选患者、切换任务、返回工作单 | 顶栏与主站材质一致，列表、记录及影像保持实底 |

首次在 WebKit 验证时，浏览器支持背景模糊，但合并取反的媒体查询未匹配。改为独立匹配各项辅助功能偏好后，两个引擎均能在默认设置下显示轻透效果。模拟 API 的用例关闭 Service Worker，避免请求绕过测试数据。直接访问 51891 时保持浏览器默认行为。

修复媒体查询后，Chromium 重新运行了材质、工作站和界面一致性三个文件，43 项全部通过，已包含在上表。首次 147 项组合测试的进程退出时出现 3 条 `ObjectRef is not unref` 警告，与[此前测试记录](2026-12-24-code-review.md)一致。43 项复测未出现这条警告，引用来源仍待定位。

## 复跑

按[开发指南](../dev-setup.md)准备前后端依赖。以下命令从仓库根目录执行，使用已激活的后端测试环境和 Bash。WebKit 需安装相应的浏览器和系统运行库。

```bash
export HOIM_E2E_PYTHON="$(command -v python)"
cd vue3-new-ui
npm run test:unit
npm run format:check
npm run build
npm run check:bundle
npx playwright test -c playwright.acceptance.config.cjs \
  e2e/{login-assets,icon-navigation,navigation-workflow,medical-icons,ui-consistency,ai-assistant-shell,dashboard-cockpit,station-apps,station-context,station-handoff,permission-management,materials,page-layout-empty}.spec.js
npx playwright test -c playwright.acceptance.config.cjs --browser=webkit \
  e2e/{materials,ui-consistency,login-assets,station-apps}.spec.js \
  --grep '滚动时|减少动态|小屏触控|材质|主题颜色|横向布局|表单资源|手机|调阅指定检查|本机阅片'
cd ..
python tests/frontend/check_pages.py
python tests/frontend/check_pages.py --identity
python scripts/check_release.py
```
