const test = require("node:test");
const assert = require("node:assert/strict");
const {
  taskPrompts,
  suggestTask,
  canDiscuss,
  composeQuestion,
} = require("../src/components/AIAssistant/taskGuide.js");

const review = {
  key: "record_quality",
  category: "records",
  scope: "patient",
  enabled: true,
  engine: "llm",
};
const summary = { ...review, key: "patient_summary", source_reference_keys: ["record_id"] };
const input = { record_id: "bound-record" };

test("task starters stay within enabled text services", () => {
  assert.equal(taskPrompts(review).length, 3);
  assert.notDeepEqual(taskPrompts(review), taskPrompts(summary));
  for (const unavailable of [
    null,
    { ...review, enabled: false },
    { ...summary, engine: "specialist" },
  ]) {
    assert.deepEqual(taskPrompts(unavailable), []);
    assert.equal(canDiscuss(unavailable), false);
  }
});

test("a clear intent proposes only a compatible authorized task", () => {
  const suggest = (text, items, refs = input) => suggestTask(text, review, items, refs);
  const text = "帮我梳理一下病程";
  assert.equal(suggest(text, [review, summary]), summary);
  assert.equal(suggest(text, [review]), undefined);
  assert.equal(suggest(text, [summary], { admission_id: 2 }), undefined);
  assert.equal(suggest(text, [{ ...summary, scope: "input" }]), undefined);
  assert.equal(suggest(text, [{ ...summary, enabled: false }]), undefined);
  assert.equal(suggest("检查病历，并整理患者摘要", [summary]), undefined);
  assert.equal(
    suggest("整理患者摘要及用药核对", [summary, { ...summary, key: "medication_reconciliation" }]),
    undefined
  );
});

test("follow-ups include only the chosen excerpt, never transport or source identifiers", () => {
  const quote = {
    id: "run-secret",
    title: "记录",
    text: '原始片段\n引号"与中文',
    hidden: "hidden-field",
  };
  assert.equal(composeQuestion("  独立提问  ", null), "  独立提问  ");
  const followUp = composeQuestion("请核对", quote);
  assert.match(followUp, /本次追问：请核对/);
  assert.match(followUp, /尚未核实/);
  assert.deepEqual(JSON.parse(followUp.split("\n").at(-1)), {
    title: quote.title,
    excerpt: quote.text,
  });
  assert.doesNotMatch(followUp, /run-secret|hidden-field/);
});
