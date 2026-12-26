// Synthetic 1 × 3 Part 10 data set. No clinical information.
function dicom({ implicit = false, syntax, frames = 1, bits = 16, data, extra = [] } = {}) {
  function us(value) {
    const bytes = Buffer.alloc(2);
    bytes.writeUInt16LE(value);
    return bytes;
  }
  function element(tag, vr, value) {
    const explicit = tag >>> 16 === 2 || !implicit;
    const long = explicit && ["OW", "OB", "SQ"].includes(vr);
    const bytes = typeof value === "number" ? us(value) : Buffer.from(value);
    const body =
      bytes.length % 2
        ? Buffer.concat([bytes, Buffer.from([vr === "UI" || vr === "OB" ? 0 : 32])])
        : bytes;
    const header = Buffer.alloc(long ? 12 : 8);
    header.writeUInt16LE(tag >>> 16);
    header.writeUInt16LE(tag & 65535, 2);
    if (explicit) header.write(vr, 4);
    if (long || !explicit) header.writeUInt32LE(body.length, long ? 8 : 4);
    else header.writeUInt16LE(body.length, 6);
    return Buffer.concat([header, body]);
  }
  return Buffer.concat([
    Buffer.alloc(128),
    Buffer.from("DICM"),
    element(0x00020010, "UI", syntax || (implicit ? "1.2.840.10008.1.2" : "1.2.840.10008.1.2.1")),
    element(0x00100010, "PN", "SYNTHETIC"),
    element(0x00280002, "US", 1),
    element(0x00280004, "CS", "MONOCHROME2"),
    element(0x00280008, "IS", String(frames)),
    element(0x00280010, "US", 1),
    element(0x00280011, "US", 3),
    element(0x00280100, "US", bits),
    element(0x00280101, "US", bits === 16 ? 12 : 8),
    element(0x00280102, "US", bits === 16 ? 11 : 7),
    element(0x00280103, "US", bits === 16 ? 1 : 0),
    element(0x00281050, "DS", "0\\2"),
    element(0x00281051, "DS", "4\\8"),
    element(0x00281052, "DS", "-10"),
    element(0x00281053, "DS", "2"),
    ...extra.map((item) => element(...item)),
    element(
      0x7fe00010,
      bits === 16 ? "OW" : "OB",
      data ?? (bits === 16 ? [0xfe, 0xff, 0, 0, 2, 0xf0] : [0, 5, 255])
    ),
  ]);
}
module.exports = { dicom };
