const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const imp = p => import(pathToFileURL(path.resolve(__dirname, "..", p)).href);

test("上位資格追加: ID・分野・選択数・解説・出典の整合性", async () => {
  const { ADVANCED_ENTRIES, ADVANCED_CORRECTION } = await imp("data/bank/advanced-readiness.js");
  const { BANK } = await imp("data/bank/index.js");
  const { questions: examQuestions, poolQuestions } = await imp("data/questions.js");
  const questions = [...examQuestions, ...poolQuestions]; // 新規問題(別枠)も bank の行なので含めて照合する
  assert.equal(Object.values(ADVANCED_ENTRIES).flat().length, 47);
  const byId = new Map(questions.map(q => [q.id, q]));
  assert.equal(byId.size, questions.length);
  for (const [code, entries] of Object.entries(ADVANCED_ENTRIES)) {
    const bank = BANK.find(b => b.code === code);
    const base = (await imp("data/bank/" + code + ".js")).default;
    assert.equal(bank.q.length, base.q.length + entries.length);
    const originalIds = new Set(base.q.map(row => row[0]));
    for (const old of originalIds) assert.ok(byId.has(old), old);
    const prompts = new Set(base.q.map(row => row[5]));
    for (const e of entries) {
      const [id, d, ti, lv, concept, prompt, opts, answer, explanation] = e.row;
      assert.ok(!originalIds.has(id), id);
      assert.ok(base.q.some(r => r[1] === d && r[2] === ti), id);
      assert.ok(!prompts.has(prompt), id);
      prompts.add(prompt);
      assert.equal(new Set(opts).size, opts.length, id);
      assert.equal(opts.length, answer.length + 3, id);
      assert.ok(answer.length >= 1 && answer.length <= 3, id);
      assert.equal(new Set(answer).size, answer.length, id);
      assert.ok(answer.every(a => Number.isInteger(a) && a >= 0 && a < opts.length), id);
      assert.ok(prompt.includes(answer.length === 1 ? "1つ選" : answer.length + " つ選"), id);
      assert.ok(concept && explanation && lv === 3, id);
      assert.ok(e.src.every(s => new URL(s).hostname === "docs.aws.amazon.com"), id);
      assert.ok(opts.every((_, i) => e.why[i][0]), id);
      const rendered = byId.get(id);
      assert.equal(rendered.selectCount, answer.length, id);
      assert.deepEqual(rendered.choices.map((c, i) => c.correct ? i : -1).filter(i => i >= 0), answer, id);
      assert.ok(rendered.choices.every(c => c.explanation), id);
      assert.equal(rendered.verification.date, "2026-12-08");
      assert.deepEqual(rendered.sources, e.src);
    }
  }
  const sap = BANK.find(b => b.code === "SAP-C03");
  assert.equal(ADVANCED_ENTRIES["SAP-C03"].filter(e => e.row[1] === 5).length, 19);
  assert.ok(sap.q.find(r => r[0] === ADVANCED_CORRECTION.row[0])[5].includes("本文は変更しません"));
  const fixed = byId.get("SAP-C03-395");
  assert.ok(fixed.prompt.includes("本文は変更しません"));
  assert.equal(fixed.selectCount, 3);
  assert.equal(fixed.verification.date, "2026-12-08");
});
