const { expect } = require("@playwright/test");

// Simulate the text/plain payload delivered by a Windows clipboard in Chromium.
async function pasteOriginalText(input, original) {
  await input.focus();
  await input.selectText();
  await input.evaluate((textarea, value) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", value);
    textarea.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true })
    );
  }, original);
  await expect(input).toHaveValue(original.replace(/\r\n?/g, "\n"));
}

module.exports = { pasteOriginalText };
