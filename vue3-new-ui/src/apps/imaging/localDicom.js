// Part 10 file metadata is always explicit VR little-endian. The Transfer Syntax
// UID selects the encoding of the following data set. Skip unrelated attributes
// by length, including private tags. No patient identifiers leave this reader.
// https://dicom.nema.org/medical/dicom/current/output/chtml/part10/chapter_7.html
// https://dicom.nema.org/medical/dicom/current/output/chtml/part05/chapter_7.html
import { validateImageMetadata } from "../../utils/aiImagePixels.js";

const IMPLICIT = "1.2.840.10008.1.2";
const EXPLICIT = "1.2.840.10008.1.2.1";
const LONG_VR = new Set("OB OD OF OL OV OW SQ SV UC UN UR UT UV".split(" "));
// Match the server's unsupported pixel transforms and floating point data.
const UNSUPPORTED_TAGS = new Set([
  0x00283000, 0x00283010, 0x20500010, 0x00409096, 0x00281101, 0x00281102, 0x00281103, 0x7fe00008,
  0x7fe00009,
]);
const PIXEL_DATA = 0x7fe00010;
export const FILE_LIMIT = 40 * 1024 * 1024;

function requireValue(ok, message = "DICOM 数据不完整或格式不受支持") {
  if (!ok) throw new Error(message);
}

function scan(view) {
  const elements = new Map();
  let syntax;
  const ascii = (offset, size) => {
    requireValue(size <= 512 && offset + size <= view.byteLength);
    return String.fromCharCode(...new Uint8Array(view.buffer, offset, size))
      .replace(/\0$/, "")
      .trim();
  };
  requireValue(ascii(128, 4) === "DICM", "请选择带 DICM 文件头的 DICOM 文件");
  let offset = 132;
  while (offset < view.byteLength) {
    requireValue(offset + 8 <= view.byteLength && elements.size < 25000);
    const group = view.getUint16(offset, true);
    const tag = group * 65536 + view.getUint16(offset + 2, true);
    requireValue((group === 2 || syntax) && group !== 0xfffe && !elements.has(tag));
    requireValue(!UNSUPPORTED_TAGS.has(tag), "该影像的像素格式或变换需要 PACS 调阅");
    let length;
    if (group === 2 || syntax === EXPLICIT) {
      const vr = ascii(offset + 4, 2);
      requireValue(/^[A-Z]{2}$/.test(vr));
      if (LONG_VR.has(vr)) {
        requireValue(offset + 12 <= view.byteLength && view.getUint16(offset + 6, true) === 0);
        length = view.getUint32(offset + 8, true);
        offset += 12;
      } else {
        length = view.getUint16(offset + 6, true);
        offset += 8;
      }
    } else {
      length = view.getUint32(offset + 4, true);
      offset += 8;
    }
    requireValue(length % 2 === 0 && length <= view.byteLength - offset);
    if (tag === 0x00020010) {
      syntax = ascii(offset, length);
      requireValue(syntax === IMPLICIT || syntax === EXPLICIT, "仅支持未压缩的小端 DICOM");
    }
    elements.set(tag, { offset, length });
    offset += length;
  }
  return {
    has: (tag) => elements.has(tag),
    field: (tag) => elements.get(tag),
    text(tag, fallback) {
      const entry = elements.get(tag);
      return entry ? ascii(entry.offset, entry.length) : fallback;
    },
    short(tag, signed = false) {
      const entry = elements.get(tag);
      requireValue(entry?.length === 2);
      return signed ? view.getInt16(entry.offset, true) : view.getUint16(entry.offset, true);
    },
  };
}

function decimal(input) {
  requireValue(/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(input.trim()));
  const number = Number(input);
  requireValue(Number.isFinite(number) && Math.abs(number) <= 1e12);
  return number;
}

export function localDicom(buffer) {
  requireValue(buffer.byteLength <= FILE_LIMIT, "文件超过 40 MiB");
  const view = new DataView(buffer);
  const { has, field, text, short } = scan(view);
  requireValue(
    short(0x00280002) === 1 && decimal(text(0x00280008, "1")) === 1,
    "请选择单帧灰阶影像"
  );
  const mono = text(0x00280004);
  const shape = mono === "MONOCHROME1" ? "INVERSE" : "IDENTITY";
  requireValue(
    text(0x20500020, shape) === shape && text(0x00080068, "FOR PRESENTATION") === "FOR PRESENTATION"
  );
  requireValue(has(0x00281053) === has(0x00281052) && has(0x00281050) === has(0x00281051));
  const centers = has(0x00281050) ? text(0x00281050).split("\\").map(decimal) : [];
  const widths = has(0x00281051) ? text(0x00281051).split("\\").map(decimal) : [];
  requireValue(centers.length === widths.length);
  const signed = short(0x00280103);
  requireValue(!has(0x00280121) || has(0x00280120));
  const metadata = validateImageMetadata({
    format: "dicom_i32le_v1",
    rows: short(0x00280010),
    columns: short(0x00280011),
    frames: 1,
    bits_allocated: short(0x00280100),
    bits_stored: short(0x00280101),
    high_bit: short(0x00280102),
    pixel_representation: signed,
    photometric_interpretation: mono,
    invert_display: mono === "MONOCHROME1",
    rescale_slope: decimal(text(0x00281053, "1")),
    rescale_intercept: decimal(text(0x00281052, "0")),
    voi_lut_function: text(0x00281056, "LINEAR"),
    window_presets: centers.map((center, i) => ({ center, width: widths[i] })),
    padding: has(0x00280120)
      ? {
          value: short(0x00280120, signed),
          range_limit: has(0x00280121) ? short(0x00280121, signed) : null,
        }
      : null,
  });
  const bytes = metadata.bits_allocated / 8;
  const count = metadata.rows * metadata.columns;
  const pixelData = field(PIXEL_DATA);
  const size = count * bytes;
  requireValue(
    pixelData?.length === size + (size % 2) &&
      (size % 2 === 0 || view.getUint8(pixelData.offset + size) === 0),
    "像素数量与影像尺寸不符"
  );
  const pixels = new Int32Array(count);
  const mask = (1 << metadata.bits_stored) - 1;
  const sign = signed ? 1 << (metadata.bits_stored - 1) : 0;
  for (let i = 0, pos = pixelData.offset; i < count; i++, pos += bytes) {
    const raw = bytes === 1 ? view.getUint8(pos) : view.getUint16(pos, true);
    pixels[i] = ((raw & mask) ^ sign) - sign;
  }
  return { metadata, pixels };
}
