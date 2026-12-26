# 2026-12-26 工作站与本机阅片性能

六个工作站在桌面和窄屏下完成 120 次浏览器流程，均从 2,000 条合成记录中找到并打开最后一条。2048 × 2048 灰阶影像调窗的 P50 从 **3858.4 ms** 降到 **385.5 ms**，首显从 4281.4 ms 降到 827.5 ms。

## 工作站

合并 120 次，首屏可用 1219.0 / 1644.7 ms，切换进入 767.8 / 841.7 ms，打开记录 67.1 / 119.2 ms。分别统计两类搜索，60 次分页接口查询耗时 317.5 / 336.2 ms，60 次本地筛选耗时 91.1 / 156.5 ms。以上均按 P50 / P95 排列。

单位为毫秒，每格列出 P50 / P95。每站每种视口各跑 10 次。采用最近秩法，排序后取第 5 与第 10 个样本，因此每行 P95 是该组最慢一次。最后一列为冷启动时页面和已完成资源响应体大小的中位数，使用 Resource Timing 的 `encodedBodySize`，单位 MiB。

| 工作站 | 视口 | 首屏可用 | 切换进入 | 搜索 | 打开记录 | 首屏 MiB |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 门诊医师 | 桌面 | 1363.6 / 1654.8 | 785.0 / 840.6 | 322.0 / 340.4 | 56.0 / 78.2 | 1.85 |
| 住院医师 | 桌面 | 1323.4 / 1986.8 | 777.5 / 845.8 | 103.3 / 176.8 | 92.7 / 135.3 | 2.37 |
| 病区护士 | 桌面 | 1224.9 / 1805.5 | 816.3 / 954.7 | 87.6 / 210.4 | 96.3 / 149.3 | 2.37 |
| 影像 | 桌面 | 1164.1 / 1465.3 | 766.7 / 824.0 | 84.6 / 133.1 | 64.9 / 83.8 | 2.34 |
| 检验 | 桌面 | 1127.5 / 1480.4 | 759.5 / 810.3 | 319.8 / 346.1 | 52.1 / 76.8 | 1.85 |
| 药师 | 桌面 | 1120.2 / 1272.5 | 759.5 / 815.0 | 315.5 / 328.6 | 53.0 / 71.1 | 1.85 |
| 门诊医师 | 窄屏 | 1218.1 / 1668.7 | 764.6 / 791.8 | 313.4 / 334.2 | 49.1 / 73.1 | 1.85 |
| 住院医师 | 窄屏 | 1288.9 / 1704.3 | 754.9 / 857.9 | 82.4 / 115.7 | 102.1 / 171.6 | 2.37 |
| 病区护士 | 窄屏 | 1209.7 / 1573.0 | 766.2 / 804.2 | 115.4 / 182.3 | 101.2 / 132.0 | 2.37 |
| 影像 | 窄屏 | 1167.0 / 1644.7 | 752.5 / 825.8 | 84.3 / 131.4 | 59.0 / 99.6 | 2.34 |
| 检验 | 窄屏 | 1154.5 / 1259.8 | 746.7 / 841.7 | 317.3 / 331.7 | 59.5 / 81.3 | 1.85 |
| 药师 | 窄屏 | 1171.2 / 1905.9 | 766.5 / 902.9 | 315.0 / 328.7 | 52.7 / 101.3 | 1.85 |

- 切换计时从个人中心已展开的工作站菜单点击选项开始，直到列表进入动画结束。[主视图](../../vue3-new-ui/src/layouts/components/VabAppMain/index.vue)按 `out-in` 顺序执行离开、进入动画，[每段 300 ms](../../vue3-new-ui/src/styles/variables.scss)。这是切换耗时中可直接优化的一部分。
- 门诊、检验、药师的[搜索](../../vue3-new-ui/src/apps/shared/useStationQueue.js)含 250 ms 防抖，再向本机模拟接口取结果。住院、护士、影像一次接收全部 2,000 条，在浏览器筛选。两组首屏都只渲染 40 条。接口直接返回内存中的合成数据。后端实测见[六个工作站的 HTTP 负载与权限回归](2026-12-26-station-load.md)。
- 另用 40 条数据在窄屏下对门诊和住院各执行一次，验证分页与本地两条搜索路径以及 `--aggregate` 重算结果。两项均通过，未混入 2,000 条的统计。
- 窄屏采用 390 × 844 CSS 像素，桌面采用 1440 × 900。两种视口共用相同的桌面 Chromium 和 CPU，窄屏结果反映布局变化。计时点检查文档宽度无超过 1 CSS 像素的横向溢出。

## 本机阅片

[影像渲染器](../../vue3-new-ui/src/utils/aiImagePixels.js)原先为每个像素重新读取 Vue 响应式的窗位、窗宽、函数。一张 2048 × 2048 无填充图会产生约 1,258 万次属性读取。提交 `5341735b` 将这些值在校验后按帧读取。下一次调窗会重新读取，处理填充、重标定、反转和来源校验的逻辑保持原样。

桌面和窄屏等量合并。旧版每个尺寸 8 次，新版每个尺寸 20 次，每格为 P50 / P95，单位 ms。旧版 P95 是最大值。两次测试的主机负载不同，数据用于同机复测。

| 影像尺寸 | 旧版首显 | 新版首显 | 旧版调窗 | 新版调窗 | 新版缩放至 125% |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1024 × 1024 | 1176.9 / 1398.8 | 333.1 / 521.4 | 957.0 / 1975.2 | 122.9 / 167.5 | 48.7 / 65.8 |
| 2048 × 2048 | 4281.4 / 5796.9 | 827.5 / 1129.3 | 3858.4 / 5716.7 | 385.5 / 545.8 | 49.0 / 67.6 |

新版从点击「本机阅片」到文件控件就绪耗时 121.8 / 201.1 ms（P50 / P95）。先读 1024 × 1024，再在同一窗口更换为 2048 × 2048 文件。合成 DICOM 为单帧 MONOCHROME2、显式 VR 小端、16 位容器、12 位无符号渐变灰阶，像素区分别为 2 与 8 MiB。首显含文件读取、解码、自动计算窗位和窗宽、画布绘制。文件生成与用户选择文件的时间不计入。两种尺寸均在首次绘制后和调窗后读取首个像素校验。

## 执行步骤与断言

| 编号 | 动作 | 预期结果 | 通过次数 |
| --- | --- | --- | ---: |
| UI01 | 新浏览器上下文直达工作站 | 总数 2,000，首批 40 行，加载结束 | 120/120 |
| UI02 | 打开个人中心，再用菜单进入同一工作站 | 路由匹配，首批 40 行，进入动画结束 | 120/120 |
| UI03 | 一次输入「合成02000」 | 唯一命中列表末项，检验按项目名，其余按患者名 | 120/120 |
| UI04 | 选中唯一结果 | 标题与记录匹配，住院和护士均核对各自的 8 行明细 | 120/120 |
| UI05 | 核对接口、浏览器异常及页面横向溢出 | 分页列表请求 3 次，其余 2 次，未出现未知请求或页面异常，文档宽度符合视口 | 120/120 |
| UI06 | 打开本机阅片 | 文件控件就绪 | 20/20 |
| UI07 | 依次读取两个尺寸 | 画布宽高与输入一致，首像素灰阶 0 | 40/40 |
| UI08 | 窗位改为 0 | 窗预设切换为自定义，首像素灰阶 128 | 40/40 |
| UI09 | 在阅片区触发 `=` | 缩放读数变为 125% | 40/40 |

以上通过次数只统计新版 2,000 条数据的正式样本。直接导航使用浏览器导航时间原点，其他动作从页面派发点击、输入、变更或键盘事件前开始。满足 DOM 条件后再等两次 `requestAnimationFrame`，复查条件后停止计时。因此耗时包含浏览器帧等待，未计入人工输入间隔。脚本在单个无头 Chromium 中串行运行，每次创建独立上下文并禁用 Service Worker。静态文件与合成 JSON 由回环地址上的临时进程提供，无 HTTP 压缩或额外网络限速。工作站的跨页切换保留同一上下文缓存。

## 测试环境与回归

- Linux 6.8.0-155-generic x86_64，Xeon E5-2678 v3，48 逻辑核，126 GiB 内存。Node.js 24.15.0，Playwright 1.64.1，Chromium 156.0.8078.4。
- UTC 02:39:47–02:41:43 执行旧版对照，02:42:17–02:49:32 执行新版。共享主机有并行回归任务，采样时的 1 分钟系统平均负载旧版为 72.96–89.75，新版为 77.88–109.87。
- 新版隔离构建通过 `npm run check:bundle`，全部 JavaScript 5,508,234 字节，最大单个脚本 513,178 字节，全部静态产物 6,351,334 字节。
- [图像像素](../../vue3-new-ui/tests/aiImagePixels.test.cjs)和[阅片组件](../../vue3-new-ui/tests/imagingViewport.test.cjs)单测 18/18 通过，包含独立 pydicom 结果、代理读取次数、填充、反转、像素摘要和非法文件。样式与公开文案索引 25/25 通过。重新生成的索引与原文件一致。
- 隔离构建的 Playwright 复验 27/27 通过，耗时 200.014 秒，单 worker，无重试、跳过或不稳定用例。其中[影像调阅](../../vue3-new-ui/e2e/imaging-viewport.spec.js) 7 项，[工作站导航与权限](../../vue3-new-ui/e2e/station-apps.spec.js) 8 项，[助手上下文](../../vue3-new-ui/e2e/station-context.spec.js) 6 项，[患者与记录交接](../../vue3-new-ui/e2e/station-handoff.spec.js) 6 项。

产物指纹为按相对 URL 升序依次拼接路径和文件内容的 SHA-256。

| 版本 | 产物指纹 |
| --- | --- |
| 旧版 | `d870b35d591a5d0506b3893650ed0a310ff34231f9c71b5d34560f23140c777a` |
| 新版 | `94ec7e58ab9342f4664e1fdbaaa8693c0e5e1f839bc7cf239b68496b889a2d1a` |

## 复跑

在仓库根目录准备前端依赖、Playwright Chromium 和已安装项目后端依赖的 Python。以下命令在前端目录生成生产构建。已有构建时可直接执行测量脚本，用 `UI_PERF_DIST` 指定产物目录。

```bash
set -e
export HOIM_E2E_PYTHON="${HOIM_E2E_PYTHON:-$PWD/.local-preview/dependency-refresh-20261029/models-venv/bin/python}"
out="$PWD/.local-preview/full-20261226/ui-perf"
mkdir -p "$out"
cd vue3-new-ui
npm run build
npm run check:bundle
node --test tests/aiImagePixels.test.cjs tests/imagingViewport.test.cjs
node --test --test-concurrency=1 scripts/element-plus-style-entry.test.cjs scripts/public-interface-text-pool.test.cjs
UI_PERF_OUT="$out/optimized" node scripts/measure-stations.cjs
node scripts/measure-stations.cjs --aggregate "$out/optimized/samples.jsonl"
UI_PERF_APPS=outpatient,inpatient UI_PERF_WIDTHS=390 UI_PERF_COUNT=1 \
  UI_PERF_ROWS=40 UI_PERF_OUT="$out/smoke" node scripts/measure-stations.cjs
PLAYWRIGHT_JSON_OUTPUT_FILE="$out/e2e-report.json" PLAYWRIGHT_HTML_OPEN=never \
  PLAYWRIGHT_HTML_OUTPUT_DIR="$out/e2e-html" node_modules/.bin/playwright test \
  e2e/imaging-viewport.spec.js e2e/station-{apps,context,handoff}.spec.js \
  --workers=1 --retries=0 --reporter=list,json,html
```

[测量脚本](../../vue3-new-ui/scripts/measure-stations.cjs)将每次结果写入 `samples.jsonl`，将环境、样本数和各指标的 `[P50, P95]` 写入 `summary.json`。`--aggregate` 可从原始样本重新计算各组分位数，`totals` 使用全部观测重新排序，并分别汇总分页查询和本地筛选。`UI_PERF_COUNT` 默认 10 轮，`UI_PERF_ROWS` 默认 2000 条，`UI_PERF_WIDTHS` 默认 `1440,390`，`UI_PERF_APPS` 可指定逗号分隔的工作站英文目录名。

复现旧版对照时从 `9ddbb73e` 单独构建，在上面命令的同一工作目录执行，`OLD_DIST` 指向旧产物。

```bash
UI_PERF_DIST="$OLD_DIST" UI_PERF_APPS=imaging UI_PERF_COUNT=4 \
  UI_PERF_OUT="$out/baseline" node scripts/measure-stations.cjs
node scripts/measure-stations.cjs --aggregate "$out/baseline/samples.jsonl"
```
