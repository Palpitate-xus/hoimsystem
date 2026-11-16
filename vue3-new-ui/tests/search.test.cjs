const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeSearchText, matchesSearch } = require("../src/utils/search.cjs");

test("matches words across name, identifier and category without depending on their order", () => {
  const fields = [26, "病历语义质控", "record_quality", "病历与文书"];
  assert.equal(matchesSearch("病历 26 QUALITY", fields), true);
  assert.equal(matchesSearch("QUALITY 26 病历", fields), true);
  assert.equal(matchesSearch("病历 pharmacy", fields), false);
});

test("normalizes full-width text, whitespace and English case, retaining Chinese and zero", () => {
  assert.equal(
    matchesSearch("　ＲＥＣＯＲＤ＿ＱＵＡＬＩＴＹ\t２６　", ["record_quality", 26]),
    true
  );
  assert.equal(matchesSearch("床号\n0", ["床号", 0]), true);
  assert.equal(normalizeSearchText("　ＥＭＲ　病历　"), "emr 病历");
  assert.equal(matchesSearch("\t　 ", []), true);
});

test("search treats regex and wildcard characters literally", () => {
  assert.equal(matchesSearch(".*", ["病历接口"]), false);
  assert.equal(matchesSearch("[a-z]", ["abc"]), false);
  assert.equal(matchesSearch("100%", ["100%原记录"]), true);
  assert.equal(matchesSearch("a_b", ["axb"]), false);
});

test("only indexes supplied primitive fields and does not stringify objects", () => {
  const privateObject = {
    toString() {
      throw new Error("must not inspect private payload");
    },
  };
  assert.equal(matchesSearch("hidden", [null, undefined, privateObject, true]), false);
  assert.equal(matchesSearch("patient", "patient_summary"), true);
  assert.equal(matchesSearch("", [privateObject]), true);
});
