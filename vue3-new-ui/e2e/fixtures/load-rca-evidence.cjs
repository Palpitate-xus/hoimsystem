const crypto = require("node:crypto");
const zlib = require("node:zlib");

function packedFixture(name) {
  if (name === "business") return require("./rca-evidence/business.packed.json");
  if (name === "source") return require("./rca-evidence/source.packed.json");
  if (name === "transition-chat") return require("./rca-evidence/tasks-transition.packed.json");
  if (name.startsWith("shared-"))
    return require("./rca-evidence/tasks-shared.packed.json")[name.slice(7)];
  if (name === "tasks-chat" || name === "tasks-responses") {
    return require("./rca-evidence/tasks.packed.json")[name.slice(6)];
  }
  return require("./rca-evidence/pipeline.packed.json")[name];
}

function load(name) {
  const packet = packedFixture(name);
  if (!packet) throw new Error("Unknown actual RCA fixture");
  const raw = zlib.gunzipSync(Buffer.from(packet.gzip_base64, "base64"));
  if (
    raw.length !== packet.bytes ||
    crypto.createHash("sha256").update(raw).digest("hex") !== packet.sha256
  ) {
    throw new Error("Actual RCA fixture differs");
  }
  return JSON.parse(raw.toString("utf8"));
}

module.exports = { load };
