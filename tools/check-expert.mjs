// 上級チャレンジの追加問題(data/expert/added/<試験>.json)の検査: node tools/check-expert.mjs [ファイル...]
// 形式は data/expert/all.js の 1 問と同じ { id, domain, topic, concept, why, prompt, selectCount, choices[{text, correct, explanation}], explanation } に src(公式 URL の配列)を足したもの。
import fs from "node:fs";
import path from "node:path";
import raw from "../data/expert/all.js";
import { examByCode } from "../data/exams.js";
const dir = new URL("../data/expert/added/", import.meta.url).pathname;
const files = process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => path.join(dir, f));
const have = new Set(raw.map((q) => q.id));
const errs = [];
let n = 0;
const seen = new Set();
for (const f of files) {
  const j = JSON.parse(fs.readFileSync(f, "utf8"));
  for (const [id, q] of Object.entries(j)) {
    n++;
    const e = (m) => errs.push(`${id}: ${m}`);
    const code = id.split("-").slice(0, 2).join("-");
    const ex = examByCode.get(code);
    if (!/^[A-Z]{3}-C\d\d-X\d\d$/.test(id) || !ex) e("ID の形式");
    if (q.id !== id) e("id とキーが違う");
    if (have.has(id) || seen.has(id)) e("ID の重複");
    seen.add(id);
    if (ex && !(q.domain >= 1 && q.domain <= ex.domains.length)) e("domain の範囲");
    for (const k of ["topic", "concept", "why", "prompt", "explanation"]) if (typeof q[k] !== "string" || !q[k].trim()) e(`${k} がない`);
    if ((q.prompt || "").length < 150) e("問題文が短い(150 字以上)");
    if ((q.explanation || "").length < 150) e("解説が短い(150 字以上)");
    const ch = q.choices || [];
    const sc = q.selectCount || 1;
    if (ch.length < 4 || ch.length > 6) e("選択肢は 4〜6");
    if (ch.filter((c) => c.correct).length !== sc) e("正解の数と selectCount が違う");
    if (sc > 1 && !q.prompt.includes(`${sc} つ選択`)) e(`問題文に「${sc} つ選択」がない`);
    ch.forEach((c, i) => {
      if (!c.text || c.text.length < 20) e(`選択肢 ${i} が短い`);
      if (!c.correct && (!c.explanation || c.explanation.length < 30)) e(`誤答 ${i} の理由がない・短い`);
    });
    const lens = ch.map((c) => c.text.length);
    if (Math.max(...lens) / Math.min(...lens) > 1.8) e("選択肢の長さの差が大きい(最長/最短 1.8 以下)");
    if (!Array.isArray(q.src) || !q.src.length || q.src.some((u) => !/^https:\/\/(docs\.aws\.amazon\.com|aws\.amazon\.com)\//.test(u))) e("src(公式 URL)");
  }
}
errs.forEach((x) => console.log(x));
console.log(`${n} 問を検査 ・ エラー ${errs.length} 件`);
process.exit(errs.length ? 1 : 0);
