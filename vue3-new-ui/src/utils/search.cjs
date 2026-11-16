function normalizeSearchText(value) {
  if (!["string", "number", "bigint"].includes(typeof value)) return "";
  return String(value).normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();
}

// Match literal words across explicit display fields. No regex or private data indexing.
function matchesSearch(query, fields) {
  const words = normalizeSearchText(query).split(" ").filter(Boolean);
  if (!words.length) return true;
  const text = (Array.isArray(fields) ? fields : [fields]).map(normalizeSearchText).join(" ");
  return words.every((word) => text.includes(word));
}

module.exports = { normalizeSearchText, matchesSearch };
