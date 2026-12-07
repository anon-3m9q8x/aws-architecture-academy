// 既存問題の現在の内容を、改良(data/revise)と同じ形式で出力する: node tools/dump-question.mjs <問題id...>
//   { 問題id: { q, o, a, e, why: { 不正解の番号: { why, mark } }, meta: { exam, domain, topic, difficulty, concept } } }
// meta は参考情報(改良ファイルには入れない)。
import { questions } from "../data/questions.js";
const by = new Map(questions.map((q) => [q.id, q]));
const out = {};
for (const id of process.argv.slice(2)) {
  const q = by.get(id);
  if (!q) { console.error("no such id", id); continue; }
  out[id] = {
    q: q.prompt, o: q.choices.map((c) => c.text), a: q.choices.map((c, i) => (c.correct ? i : -1)).filter((i) => i >= 0), e: q.explanation,
    why: Object.fromEntries(q.choices.map((c, i) => [i, c]).filter(([, c]) => !c.correct).map(([i, c]) => [i, { why: c.explanation, mark: c.marks }])),
    meta: { exam: Object.keys(q.exams)[0], domain: Object.values(q.exams)[0][0], topic: q.topic, difficulty: q.difficulty, concept: q.concept },
  };
}
console.log(JSON.stringify(out, null, 1));
