const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const root = path.join(__dirname, "..");
const HINT = "node tools/build-web-data.mjs を実行してください";
test("演習画面用のデータと先読みの一覧が、元データと一致する", async () => {
  const { webData, practiceModules, MODULES_FILE } = await import("../tools/build-web-data.mjs");
  for (const [f, text] of Object.entries({ ...webData(), [MODULES_FILE]: practiceModules() }))
    assert.ok(fs.readFileSync(path.join(root, f), "utf8") === text, `${f} が古い: ${HINT}`);
});
test("分けて読み込んだ解説が、元データの解説と一致する", async () => {
  const { BANK } = await import("../data/bank/index.js");
  const { questions, expandBank } = await import("../data/questions.js");
  const now = new Map(questions.map((q) => [q.id, q]));
  for (const q of expandBank(BANK)) {
    const got = now.get(q.id);
    assert.ok(got && q.explanation, q.id);
    assert.equal(got.explanation, q.explanation, q.id);
    assert.equal(got.prompt, q.prompt, q.id);
  }
  const { expertQuestions } = await import("../data/expert-questions.js");
  const raw = new Map((await import("../data/expert/all.js")).default.map((q) => [q.id, q]));
  assert.ok(expertQuestions.length);
  for (const q of expertQuestions) {
    assert.equal(q.explanation, raw.get(q.id).explanation);
    assert.deepEqual(q.choices.map((c) => c.explanation), raw.get(q.id).choices.map((c) => c.explanation || ""));
  }
});
test("どの資格もちょうど 300 問で、出題する問題は question-set.json と一致する", async () => {
  const { questions } = await import("../data/questions.js");
  const set = JSON.parse(fs.readFileSync(path.join(root, "data/question-set.json"), "utf8"));
  const n = {}, ids = new Set(questions.map((q) => q.id));
  for (const q of questions) n[q.id.slice(0, 7)] = (n[q.id.slice(0, 7)] || 0) + 1;
  assert.equal(Object.keys(n).length, 13);
  for (const [code, c] of Object.entries(n)) assert.equal(c, 300, code);
  assert.equal(ids.size, questions.length);
  for (const id of Object.values(set).flat()) assert.ok(ids.has(id), id);
});

test("追加問題: 資格試験の問題と重ならず、展開しても答え・解説・難易度がそろう", async () => {
  const { POOL_COUNT, loadPool } = await import("../data/pool-questions.js");
  const { questions } = await import("../data/questions.js");
  const live = new Set(questions.map((q) => q.id));
  assert.deepEqual(Object.keys(POOL_COUNT), ["SAA-C03", "SAP-C03", "SOA-C03", "AIP-C01", "SCS-C03"]);
  for (const [code, n] of Object.entries(POOL_COUNT)) {
    const list = await loadPool(code);
    assert.equal(list.length, n, code);
    assert.equal(new Set(list.map((q) => q.id)).size, n, code);
    // 資格ごとの上限: 通常 300・上級 200・最高難易度 150 問
    for (const [lv, max] of [[2, 300], [3, 200], [4, 150]]) assert.ok(list.filter((q) => q.difficulty === lv).length <= max, `${code} ${lv}`);
    for (const q of list) {
      assert.ok(!live.has(q.id), q.id);
      assert.ok(q.kind === "pool" && [2, 3, 4].includes(q.difficulty) && q.exams[code], q.id);
      assert.equal(q.choices.filter((c) => c.correct).length, q.selectCount, q.id);
      assert.ok(q.explanation && q.choices.every((c) => c.correct || c.explanation), q.id);
    }
  }
});
