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
  const { questions, poolQuestions, expandBank } = await import("../data/questions.js");
  const now = new Map([...questions, ...poolQuestions].map((q) => [q.id, q]));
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
