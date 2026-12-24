const test = require("node:test");
const assert = require("node:assert/strict");
const { pasteOriginalText } = require("../src/components/ai/pasteOriginalText.js");

function paste(text, target = {}, defaultPrevented = false) {
  const event = {
    defaultPrevented,
    target: { tagName: "TEXTAREA", value: "旧值", selectionStart: 0, selectionEnd: 2, ...target },
    clipboardData: { getData: (type) => (type === "text/plain" ? text : "") },
    preventDefault() {
      this.defaultPrevented = true;
    },
  };
  const updates = [];
  pasteOriginalText(event, (value) => updates.push(value));
  return { updates, prevented: event.defaultPrevented };
}

test("whole original paste retains BOM, CRLF, emoji and combining marks", () => {
  const original = "\ufeff甲\r\n🧪e\u0301";
  assert.deepEqual(paste(original), { updates: [original], prevented: true });
  assert.deepEqual(paste(original, { value: "", selectionEnd: 0 }), {
    updates: [original],
    prevented: true,
  });
});

test("leave ordinary edits, partial selections and protected controls to the browser", () => {
  const untouched = { updates: [], prevented: false };
  assert.deepEqual(paste("甲\n乙"), untouched);
  for (const target of [
    { selectionStart: 1 },
    { selectionEnd: 1 },
    { readOnly: true },
    { disabled: true },
    { tagName: "INPUT" },
  ])
    assert.deepEqual(paste("甲\r\n乙", target), untouched);
  assert.deepEqual(paste("甲\r\n乙", {}, true).updates, []);
});
