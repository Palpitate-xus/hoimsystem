# 独立工作站验证 · 2026-12-26

本次覆盖 [六个独立工作站](../hospital-apps.md) 以及主系统进入工作站的路径。前端单测 458 项、浏览器用例 71 项全部通过。生产构建、演示构建、格式和发布检查通过。生产静态资源合计 6,715,084 字节，预算 7,000,000 字节。

## 浏览器用例

| 用例文件 | 通过数 | 操作和检查 |
| --- | ---: | --- |
| station-apps | 11 | 从主系统点链接，确认新标签页、原页地址、刷新和跨页登出。检查旧书签、撤权直达、跨站路由和工作单操作 |
| station-context | 6 | 选择记录并打开助手，检查任务关联和患者切换 |
| station-handoff | 6 | 从工作单打开业务页，检查目标记录、重新授权和迟到响应 |
| imaging-viewport | 7 | 检查阅片、原图绑定和不匹配数据拦截 |
| login-assets | 4 | 检查桌面及手机的登录与注册表单、键盘操作和资源加载 |
| page-layout-empty | 14 | 在 1440 和 390 像素宽度下检查六站和护理业务页的空数据布局 |
| navigation-workflow | 23 | 检查主系统各岗位的菜单、搜索、旧链接、撤权与键盘导航 |

## 预览服务复验

使用 [演示账号](../local-preview.md#账号与查看顺序) 访问 51891 端口的已部署页面和本地 API。逐站点击第一条合成记录，切换为手机宽度，再刷新检查工作单。下表为本次演示库返回的记录数。

| 账号 | 站点和记录数 |
| --- | --- |
| doctor1 | 门诊 12、住院 5 |
| nurse01 | 病区护理 5 |
| lab01 | 影像 12、检验 12 |
| pharmacist01 | 药师 9 |
| super01 | 影像 12、检验 12、药师 9 |

另用全新浏览器会话直达门诊站，登录后显示门诊工作单。医生访问药师站进入 401 页，打开带参数的旧住院书签后进入住院站首页，地址不携带原参数。

## 浏览器性能抽测

Chromium 156，Node 24.15，生产构建和本地模拟 HTTP 接口。每站 2,000 条合成记录，1440 × 900 和 390 × 844 各跑一轮。直达用新浏览器上下文，从主系统新开时浏览器已访问过该站。两种计时均截至首批 40 条记录渲染。搜索计时包含输入防抖。

| 操作 | 样本数 | 中位数（毫秒） | 最大值（毫秒） |
| --- | ---: | ---: | ---: |
| 首次直达 | 12 | 640.7 | 761.6 |
| 从主系统新开 | 12 | 707.0 | 822.2 |
| 分页搜索 | 6 | 302.0 | 318.1 |
| 本地筛选 | 6 | 58.6 | 77.5 |
| 选择记录 | 12 | 50.7 | 98.1 |

## 复测

在已安装前端依赖和 Playwright Chromium 的环境下，从仓库根目录运行。性能结果写入 `/tmp/hoim-sites` 的 `samples.jsonl` 和 `summary.json`。

```bash
cd vue3-new-ui
npm run build
npm run check:bundle
npm run format:check
npm run test:unit
npx playwright test -c playwright.acceptance.config.cjs --workers=3 'station-(context|handoff|apps)\.spec|imaging-viewport\.spec|login-assets\.spec'
npx playwright test -c playwright.acceptance.config.cjs --workers=2 'page-layout-empty\.spec' -g 'Station|工作站'
npx playwright test -c playwright.acceptance.config.cjs --workers=2 'navigation-workflow\.spec'
UI_PERF_COUNT=1 UI_PERF_OUT=/tmp/hoim-sites node scripts/measure-stations.cjs
```
