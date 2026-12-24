// Textarea.value normalizes CRLF to LF. A whole-field paste can retain the
// clipboard text for verbatim record checks without remapping selection offsets.
export function pasteOriginalText(event, update) {
  const input = event.target;
  if (
    event.defaultPrevented ||
    input.tagName !== "TEXTAREA" ||
    input.disabled ||
    input.readOnly ||
    input.selectionStart !== 0 ||
    input.selectionEnd !== input.value.length
  )
    return;

  const original = event.clipboardData?.getData("text/plain");
  if (!original?.includes("\r")) return;
  event.preventDefault();
  update(original);
}
