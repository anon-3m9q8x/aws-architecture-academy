// 不正解解説の 4 段落型・複数選択の分担データ(data/qx/<試験>.exp.json)の検査: node tools/check-qxexp.mjs <json ファイル...>
// 形式は data/qx/README.md の「不正解解説(.exp.json)」。エラーが 1 件でもあれば終了コード 1。
import fs from "node:fs";
import { questions } from "../data/questions.js";
const qById = new Map(questions.map((q) => [q.id, q]));
const len = (s) => [...String(s)].length;
let errors = 0, count = 0;
const err = (f, id, m) => { errors++; console.log(`✗ ${f} ${id}: ${m}`); };
const range = (s, a, b) => typeof s === "string" && len(s) >= a && len(s) <= b;
for (const f of process.argv.slice(2)) {
  let data;
  try { data = JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { err(f, "-", "JSON として読めません: " + e.message); continue; }
  for (const [id, x] of Object.entries(data)) {
    count++;
    const q = qById.get(id);
    const E = (m) => err(f, id, m);
    if (!q) { E("問題 ID がありません"); continue; }
    const wrongIdx = q.choices.map((c, i) => (c.correct ? -1 : i)).filter((i) => i >= 0);
    const okIdx = q.choices.map((c, i) => (c.correct ? i : -1)).filter((i) => i >= 0);
    if (!x.wrong || typeof x.wrong !== "object") { E("wrong がありません"); continue; }
    const keys = Object.keys(x.wrong).map(Number).sort((a, b) => a - b);
    if (keys.join() !== wrongIdx.join()) E(`wrong のキーは不正解の選択肢番号 [${wrongIdx}] と一致させる(現在 [${keys}])`);
    for (const [k, p] of Object.entries(x.wrong)) {
      const W = (m) => E(`wrong[${k}] ${m}`);
      if (!Array.isArray(p) || p.length !== 4) { W("4 段落の配列 [何をする, 本来の使いどころ, しかし, それと比べると]"); continue; }
      if (!range(p[0], 25, 110)) W(`1 段落目は 25〜110 字(${len(p[0] || "")})`);
      if (!range(p[1], 25, 130)) W(`2 段落目は 25〜130 字(${len(p[1] || "")})`);
      if (!range(p[2], 35, 180) || !p[2].startsWith("しかし、")) W(`3 段落目は「しかし、」ではじまる 35〜180 字(${len(p[2] || "")})`);
      if (!range(p[3], 25, 140) || !p[3].startsWith("それと比べると、")) W(`4 段落目は「それと比べると、」ではじまる 25〜140 字(${len(p[3] || "")})`);
      if (p.some((t) => /選択肢\s*[0-9０-９A-Fa-f]/.test(t))) W("選択肢を番号で呼ばない(表示順は毎回変わる)。短い呼び名で書く");
    }
    if (q.selectCount > 1) {
      if (!x.alone || typeof x.alone !== "object") E("複数選択は alone(正解ごとの単独では不足する点)が必要");
      else {
        const ak = Object.keys(x.alone).map(Number).sort((a, b) => a - b);
        if (ak.join() !== okIdx.join()) E(`alone のキーは正解の選択肢番号 [${okIdx}]`);
        for (const [k, t] of Object.entries(x.alone)) if (!range(t, 25, 140)) E(`alone[${k}] は 25〜140 字`);
      }
      if (!x.role || !range(x.role.head, 2, 8) || !Array.isArray(x.role.cells) || x.role.cells.length !== q.choices.length) E("複数選択は role {head(2〜8 字), cells(選択肢と同じ個数)} が必要");
      else x.role.cells.forEach((t, i) => {
        if (!range(t, 1, 12)) E(`role.cells[${i}] は 1〜12 字`);
        if (!q.choices[i].correct && !/^(該当なし|不足|ー|—|-)$/.test(t) && !/代替できない|担えない|不足/.test(t)) E(`role.cells[${i}] 不正解は「該当なし」「不足」など`);
      });
    } else if (x.alone || x.role) E("単一選択には alone / role を付けない");
  }
}
console.log(`${count} 問を検査 ・ エラー ${errors} 件`);
process.exit(errors ? 1 : 0);
