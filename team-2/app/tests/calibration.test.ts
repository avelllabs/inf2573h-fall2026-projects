import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { agreement, normalize, parseSheet } from "../evals/ai/calibration/compare";

const template = readFileSync(join(__dirname, "../evals/ai/calibration/template.md"), "utf8");

test("the calibration sheet has 20 blank items, C01 to C20", () => {
  const sheet = parseSheet(template);
  assert.deepEqual([...sheet.keys()], Array.from({ length: 20 }, (_, i) => `C${String(i + 1).padStart(2, "0")}`));
  assert.ok([...sheet.values()].every((e) => e.label === null && e.raw === ""));
});

test("labels are read with light variations, in English or Chinese", () => {
  assert.equal(normalize("pass"), "pass");
  assert.equal(normalize("**Needs-edit**"), "needs edit");
  assert.equal(normalize("can edit"), "needs edit");
  assert.equal(normalize(" FAIL "), "fail");
  assert.equal(normalize("通过"), "pass");
  assert.equal(normalize("需修改"), "needs edit");
  assert.equal(normalize("不通过"), "fail");
  assert.equal(normalize("maybe"), null);
  assert.equal(normalize(""), null);
});

test("a filled sheet gives each item its label and reason, and ignores the notes", () => {
  const filled = template
    .replace(/- Label: \n- Reason: /, "- Label: needs edit\n- Reason: too vague")
    .replace("## My open notes", "## My open notes\n- Label: fail");
  const sheet = parseSheet(filled);
  assert.deepEqual(sheet.get("C01"), { label: "needs edit", raw: "needs edit", reason: "too vague" });
  assert.equal(sheet.get("C20")?.label, null);
  assert.equal(sheet.size, 20);
});

test("agreement counts only items both people labelled", () => {
  assert.deepEqual(agreement(["pass", "fail", null, "needs edit"], ["pass", "pass", "fail", "needs edit"]), { same: 2, both: 3 });
});
