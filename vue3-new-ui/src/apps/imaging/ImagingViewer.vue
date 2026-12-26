<template>
  <section class="study">
    <div v-if="order" class="study-row">
      <div class="study-heading">
        <strong>{{ order.patient_name }}</strong>
        <span>{{ order.modality }} · {{ order.body_part }}</span>
        <span>{{ order.accession_no }}</span>
      </div>
      <a v-if="pacs" :href="pacs.href" target="_blank" rel="noopener noreferrer" class="pacs"
        >打开 PACS · {{ pacs.host }} ↗</a
      >
      <span v-else-if="pacsError" role="alert">{{ pacsError }}</span>
      <el-button
        v-if="canReview && order.status !== 5"
        type="primary"
        @click="$emit('review', source?.asset)"
      >
        {{ source?.asset ? "AI 复核所选原图" : "AI 原影像复核" }}
      </el-button>
    </div>
    <div v-if="!order || assets.length" class="study-row">
      <template v-if="!order">
        <input
          ref="file"
          hidden
          type="file"
          accept=".dcm,application/dicom,image/jpeg,image/png"
          @change="chooseFile"
        />
        <el-button type="primary" @click="file.click()">{{
          source ? "更换文件" : "选择本机文件"
        }}</el-button>
        <span>{{ source?.name || "DICOM、PNG、JPEG · 40 MiB 以内" }}</span>
      </template>
      <template v-else>
        <select
          :value="selection"
          aria-label="选择已登记原图"
          @change="selectImage($event.target.value)"
        >
          <option disabled value="">选择已登记原图</option>
          <option v-for="(asset, index) in assets" :key="asset.asset_id" :value="asset.asset_id">
            原图 {{ index + 1 }} · {{ asset.recorded_at || asset.asset_id.slice(0, 8) }} ·
            {{ asset.image_metadata.columns }} × {{ asset.image_metadata.rows }}
          </option>
        </select>
        <span v-if="truncated">最近 50 张</span>
      </template>
      <div v-if="source" class="zoom-bar" role="group" aria-label="图像缩放">
        <button
          type="button"
          title="缩小 (-)"
          aria-label="缩小"
          :disabled="zoom <= 0.25"
          @click="scale(0.8)"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="10" cy="10" r="7" />
            <path d="M7 10h6m2 5 6 6" />
          </svg>
        </button>
        <output>{{ Math.round(zoom * 100) }}%</output>
        <button
          type="button"
          title="放大 (+)"
          aria-label="放大"
          :disabled="zoom >= 12"
          @click="scale(1.25)"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="10" cy="10" r="7" />
            <path d="M7 10h6M10 7v6m5 2 6 6" />
          </svg>
        </button>
        <button type="button" title="复位 (0)" @click="reset">复位</button>
      </div>
    </div>

    <div v-if="source?.pixels" class="study-row windows">
      <select v-model="choice" aria-label="选择灰阶窗" @change="chooseWindow">
        <option value="auto">全范围</option>
        <option
          v-for="(preset, index) in source.metadata.window_presets"
          :key="index"
          :value="index"
        >
          原窗 {{ index + 1 }} · {{ preset.center }} / {{ preset.width }}
        </option>
        <option value="manual">自定义</option>
      </select>
      <label
        >窗位<input
          type="number"
          step="any"
          :value="level.center"
          @change="changeLevel('center', $event)"
      /></label>
      <label
        >窗宽<input
          type="number"
          step="any"
          :value="level.width"
          @change="changeLevel('width', $event)"
      /></label>
    </div>

    <div
      v-if="source"
      ref="stage"
      tabindex="0"
      role="group"
      aria-label="影像视口"
      aria-keyshortcuts="+ - 0 ArrowLeft ArrowRight ArrowUp ArrowDown"
      class="viewport"
      @keydown="keyAction"
      @wheel.prevent="scale($event.deltaY < 0 ? 1.15 : 1 / 1.15)"
      @pointerdown="startPan"
      @pointermove="movePan"
      @lostpointercapture="drag = null"
      @dblclick="reset"
    >
      <canvas
        ref="canvas"
        role="img"
        :aria-label="order ? '已登记原图' : '本机影像'"
        :style="{ transform: 'translate(' + pan.x + 'px,' + pan.y + 'px) scale(' + zoom + ')' }"
      />
      <span class="resolution">{{ source.metadata.columns }} × {{ source.metadata.rows }}</span>
    </div>
    <div v-else class="waiting" role="status">
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <path d="M4 12V5h7m18 0h7v7M4 28v7h7m18 0h7v-7M5 20h30" />
        <circle cx="20" cy="20" r="10" />
      </svg>
      <span v-if="busy">正在读取影像…</span>
      <span v-else-if="error" role="alert">{{ error }}</span>
      <span v-else-if="!order">本机预览</span>
      <span v-else-if="assets.length">请选择原图</span>
      <span v-else>{{ pacs ? "使用 PACS 查看检查" : "当前没有可调阅的原图" }}</span>
      <el-button v-if="error && order" @click="loadStudy">重试</el-button>
    </div>
    <div v-if="order?.report" class="report">
      <strong>{{ order.report.status_text }}</strong>
      <p v-if="order.report.findings">{{ order.report.findings }}</p>
      <p v-if="order.report.impression">{{ order.report.impression }}</p>
    </div>
  </section>
</template>

<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from "vue";
import { ElMessage } from "element-plus";
import request from "@/utils/request";
import { getImagingViewer } from "@/api/imaging";
import {
  automaticImageWindow,
  decodeImagePixels,
  renderImagePixels,
  validateWindow,
  verifyImagePixelHash,
} from "@/utils/aiImagePixels";
import { FILE_LIMIT, localDicom } from "./localDicom";
import { externalViewer, imagesForOrder, rasterPreview } from "./sources";

const props = defineProps({
  order: { type: Object, default: null },
  canReview: Boolean,
  canReadAssets: Boolean,
  canReadPacs: Boolean,
});
defineEmits(["review"]);
const assets = shallowRef([]),
  truncated = ref(false),
  selection = ref(""),
  pacs = shallowRef(null),
  pacsError = ref("");
const source = shallowRef(null),
  busy = ref(false),
  error = ref("");
const file = ref(null),
  canvas = ref(null),
  stage = ref(null);
const level = ref({}),
  choice = ref("auto"),
  zoom = ref(1),
  pan = ref({ x: 0, y: 0 });
let drag = null,
  revision = 0,
  controller = null,
  closed = false;

function clearImage() {
  revision++;
  controller?.abort();
  source.value?.bitmap?.close();
  if (canvas.value) canvas.value.width = 0;
  source.value = null;
  error.value = "";
  drag = null;
}

async function openSource(load) {
  clearImage();
  const current = revision;
  busy.value = true;
  controller = new AbortController();
  try {
    const result = await load(controller.signal);
    if (current !== revision) {
      result?.bitmap?.close();
      return;
    }
    if (!result) return;
    if (result.pixels) {
      result.autoWindow = automaticImageWindow(result.pixels, result.metadata);
      if (!result.autoWindow) throw new Error("原图没有有效灰阶像素");
    }
    source.value = result;
    await nextTick();
    if (current !== revision) return;
    canvas.value.width = result.metadata.columns;
    canvas.value.height = result.metadata.rows;
    reset();
    stage.value.focus({ preventScroll: true });
  } catch (failure) {
    if (revision === current) {
      source.value?.bitmap?.close();
      source.value = null;
      error.value =
        failure.name === "Error" ? failure.message : "无法读取影像，请检查原文件与调阅权限";
    }
  } finally {
    if (current === revision) busy.value = false;
  }
}

function chooseFile(event) {
  const item = event.target.files?.[0];
  event.target.value = "";
  if (!item) return;
  openSource(async (signal) => {
    if (item.size > FILE_LIMIT) throw new Error("文件超过 40 MiB");
    const buffer = await item.arrayBuffer();
    if (signal.aborted) return;
    const data = (await rasterPreview(buffer)) || localDicom(buffer);
    return { ...data, name: item.name };
  });
}

async function loadPacs() {
  const { imaging_order_id } = props.order;
  try {
    const response = await getImagingViewer(imaging_order_id);
    if (closed) return;
    const link = response.data?.viewer_url;
    pacs.value = externalViewer(link);
    if (link && !pacs.value) pacsError.value = "PACS 地址不可用";
  } catch {
    if (!closed) pacsError.value = "PACS 连接失败";
  }
}

function loadStudy() {
  const { patient_id, imaging_order_id } = props.order;
  if (props.canReadPacs) loadPacs();
  if (!props.canReadAssets) return;
  selection.value = "";
  assets.value = [];
  openSource(async (signal) => {
    const { data } = await request({
      url: "ai/image-assets",
      method: "get",
      params: { patient_id, imaging_order_id },
      retry: 0,
      signal,
    });
    if (signal.aborted) return;
    assets.value = imagesForOrder(data.items, props.order);
    truncated.value = !!data.truncated;
    if (assets.value.length === 1) selectImage(assets.value[0].asset_id);
  });
}

function selectImage(id) {
  selection.value = id;
  const asset = assets.value.find((item) => item.asset_id === id);
  openSource(async (signal) => {
    if (!asset) throw new Error("请选择当前申请的原图");
    const buffer = await request({
      url: "ai/image-assets/" + encodeURIComponent(id) + "/pixels",
      method: "get",
      responseType: "arraybuffer",
      timeout: 120000,
      retry: 0,
      signal,
    });
    if (signal.aborted) return;
    await verifyImagePixelHash(buffer, asset.pixel_hash);
    if (signal.aborted) return;
    const metadata = asset.image_metadata;
    return { asset, metadata, pixels: decodeImagePixels(buffer, metadata) };
  });
}

function paint() {
  const { metadata, pixels, bitmap } = source.value;
  const context = canvas.value.getContext("2d");
  if (bitmap) context.drawImage(bitmap, 0, 0);
  else
    context.putImageData(
      new ImageData(
        renderImagePixels(pixels, metadata, level.value),
        metadata.columns,
        metadata.rows
      ),
      0,
      0
    );
}

function chooseWindow() {
  if (choice.value === "manual") return;
  const { metadata, autoWindow } = source.value;
  level.value =
    choice.value === "auto"
      ? autoWindow
      : { ...metadata.window_presets[choice.value], function: metadata.voi_lut_function };
  paint();
}
function changeLevel(key, event) {
  try {
    const next = validateWindow({ ...level.value, [key]: event.target.valueAsNumber });
    choice.value = "manual";
    level.value = next;
    paint();
  } catch {
    event.target.value = level.value[key];
    ElMessage.warning("请检查窗位和窗宽");
  }
}
function reset() {
  pan.value = { x: 0, y: 0 };
  zoom.value = 1;
  if (source.value.pixels) {
    choice.value = source.value.metadata.window_presets.length ? 0 : "auto";
    chooseWindow();
  } else paint();
}
function shift(x, y) {
  const limitX = stage.value.clientWidth * zoom.value * 0.45;
  const limitY = stage.value.clientHeight * zoom.value * 0.45;
  pan.value = {
    x: Math.min(limitX, Math.max(-limitX, x)),
    y: Math.min(limitY, Math.max(-limitY, y)),
  };
}
function scale(factor) {
  const current = zoom.value;
  zoom.value = Math.min(12, Math.max(0.25, current * factor));
  const ratio = zoom.value / current;
  shift(pan.value.x * ratio, pan.value.y * ratio);
}
function startPan(event) {
  if (!event.isPrimary || event.button !== 0) return;
  drag = { x: event.clientX - pan.value.x, y: event.clientY - pan.value.y };
  stage.value.setPointerCapture(event.pointerId);
}
function movePan(event) {
  if (drag && event.isPrimary) shift(event.clientX - drag.x, event.clientY - drag.y);
}
function keyAction(event) {
  if (event.ctrlKey || event.altKey || event.metaKey) return;
  const { x, y } = pan.value;
  switch (event.key) {
    case "ArrowLeft":
      shift(x - 16, y);
      break;
    case "ArrowRight":
      shift(x + 16, y);
      break;
    case "ArrowUp":
      shift(x, y - 16);
      break;
    case "ArrowDown":
      shift(x, y + 16);
      break;
    case "=":
    case "+":
      scale(1.25);
      break;
    case "-":
      scale(0.8);
      break;
    case "0":
      reset();
      break;
    default:
      return;
  }
  event.preventDefault();
}
onMounted(() => {
  if (props.order) loadStudy();
});
onBeforeUnmount(() => {
  closed = true;
  clearImage();
});
</script>

<style lang="scss" scoped>
.study {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  color: var(--ui-text);
  overflow-wrap: anywhere;
}
.study-row,
.study-heading,
.zoom-bar,
.windows label {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  min-width: 0;
}
.study-heading {
  margin-right: auto;
}
.study-heading span,
.study-row > span {
  color: var(--ui-text-secondary);
}
.pacs {
  color: var(--el-color-primary);
  font-weight: 500;
}
.zoom-bar {
  gap: 4px;
  margin-left: auto;
}
.zoom-bar button,
.study select,
.windows input {
  box-sizing: border-box;
  min-height: 36px;
  padding: 0 10px;
  border-radius: var(--ui-radius);
  background: var(--ui-surface);
  color: inherit;
  border: 1px solid var(--ui-border);
  font: inherit;
  max-width: 100%;
}
.zoom-bar button,
.study select {
  cursor: pointer;
}
.zoom-bar button {
  display: grid;
  place-items: center;
}
.zoom-bar button:hover {
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}
.zoom-bar button:disabled {
  opacity: 0.5;
  cursor: default;
}
.zoom-bar output {
  width: 58px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
svg {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
  width: 18px;
  height: 18px;
}
.windows label {
  flex-wrap: nowrap;
  gap: 6px;
  white-space: nowrap;
}
.windows input {
  width: 98px;
  min-width: 0;
}
.viewport,
.waiting {
  background: #0b1625;
  border-radius: var(--ui-radius);
  color: #dbe6f5;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}
.viewport {
  height: clamp(260px, 56dvh, 750px);
  touch-action: none;
  cursor: grab;
}
.viewport:active {
  cursor: grabbing;
}
.viewport canvas {
  width: 100%;
  height: 100%;
  object-fit: contain;
  user-select: none;
  pointer-events: none;
}
.resolution {
  position: absolute;
  bottom: 12px;
  left: 12px;
  padding: 4px 8px;
  font-size: 12px;
  border-radius: 6px;
  background: rgb(11 22 37 / 80%);
  font-variant-numeric: tabular-nums;
}
.waiting {
  min-height: clamp(140px, 32vh, 320px);
  padding: 16px;
  gap: 14px;
  flex-direction: column;
}
.waiting svg {
  width: 44px;
  height: 44px;
  color: #89b1e8;
}
.report p {
  white-space: pre-wrap;
  margin: 6px 0 0;
}
@media (max-width: 767px) {
  .study {
    gap: 10px;
  }
  .windows select {
    width: 100%;
  }
  .windows label {
    flex: 1;
  }
  .windows input {
    width: 100%;
  }
  .viewport {
    height: clamp(220px, 45dvh, 480px);
  }
}
</style>
