import { MAX_IMAGE_PIXELS, validateImageMetadata } from "../../utils/aiImagePixels.js";

// Only expose PACS as an explicit outbound link. Never prefetch it with a user session.
export function externalViewer(value) {
  if (typeof value !== "string" || !/^https:\/\/[^\\/]/i.test(value) || /[\s\\]/.test(value))
    return null;
  try {
    const url = new URL(value);
    return url.username || url.password ? null : url;
  } catch {
    return null;
  }
}

export function imagesForOrder(items, order) {
  if (!Array.isArray(items) || !order?.patient_id || !order.imaging_order_id)
    throw new Error("影像申请信息不完整");
  const seen = new Set();
  return items.filter((asset) => {
    if (
      asset?.patient_id !== order.patient_id ||
      asset.imaging_order_id !== order.imaging_order_id ||
      typeof asset.asset_id !== "string" ||
      !/^[\w-]{1,64}$/.test(asset.asset_id) ||
      seen.has(asset.asset_id)
    ) {
      throw new Error("原图与申请不一致，请刷新检查列表");
    }
    seen.add(asset.asset_id);
    if (asset.status !== "ready") return false;
    validateImageMetadata(asset.image_metadata);
    return true;
  });
}

function dimensions(view) {
  if (view.byteLength < 24) return null;
  if (
    view.getUint32(0) === 0x89504e47 &&
    view.getUint32(4) === 0x0d0a1a0a &&
    view.getUint32(12) === 0x49484452
  ) {
    return [view.getUint32(16), view.getUint32(20)];
  }
  if (view.getUint16(0) !== 0xffd8) return null;
  // Limit decoded memory before passing JPEG data to the browser.
  let offset = 2;
  while (offset + 9 <= view.byteLength && view.getUint8(offset) === 0xff) {
    const marker = view.getUint8(offset + 1);
    if (marker === 0xff) {
      offset++;
      continue;
    }
    const size = view.getUint16(offset + 2);
    if (size < 2 || offset + size + 2 > view.byteLength) break;
    if ([0xc0, 0xc1, 0xc2].includes(marker) && size >= 8)
      return [view.getUint16(offset + 7), view.getUint16(offset + 5)];
    offset += size + 2;
  }
  throw new Error("JPEG 文件格式不受支持");
}

export async function rasterPreview(buffer) {
  const size = dimensions(new DataView(buffer));
  if (!size) return null;
  const [columns, rows] = size;
  if (!columns || !rows || columns > 16384 || rows > 16384 || columns * rows > MAX_IMAGE_PIXELS)
    throw new Error("图片尺寸超出预览范围");
  const bitmap = await createImageBitmap(new Blob([buffer]));
  if (bitmap.width * bitmap.height !== columns * rows) {
    bitmap.close();
    throw new Error("图片尺寸与文件头不符");
  }
  return { bitmap, metadata: { columns: bitmap.width, rows: bitmap.height } };
}
