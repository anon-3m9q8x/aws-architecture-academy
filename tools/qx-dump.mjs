// 問題の補強データ(data/qx)を作るための入力を書き出す: node tools/qx-dump.mjs <試験コード> <出力先> <1 ファイルの問題数>
import fs from "node:fs";
import { questions } from "../data/questions.js";
import { SERVICES } from "../services.js";
const [code, out, per = "26"] = process.argv.slice(2);
const bad = JSON.parse(fs.readFileSync(new URL(`../data/badness/${code}.json`, import.meta.url)));
const qs = questions.filter((q) => q.id.startsWith(code));
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(`${out}/services.txt`, SERVICES.map((s) => `${s.id}\t${s.name}`).join("\n"));
const n = Number(per);
for (let i = 0, p = 1; i < qs.length; i += n, p++) {
  const batch = qs.slice(i, i + n).map((q) => ({
    id: q.id, concept: q.concept, prompt: q.prompt, explanation: q.explanation, selectCount: q.selectCount,
    choices: q.choices.map((c, k) => ({ index: k, correct: c.correct, text: c.text, whyWrong: c.explanation || undefined, marks: c.marks?.length ? c.marks : undefined, badReason: bad[q.id]?.[k]?.[1] })),
  }));
  fs.writeFileSync(`${out}/in-${String(p).padStart(2, "0")}.json`, JSON.stringify(batch, null, 1));
}
console.log(qs.length, "questions");
