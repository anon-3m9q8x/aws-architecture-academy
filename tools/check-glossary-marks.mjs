// 用語集の重要ライン(data/glossary-marks/*.json)を検査する: node tools/check-glossary-marks.mjs [ファイル...]
// 形式: [{ id, short?:bool, body:[語句], example:[語句], exam:[語句], warn:[語句] }]
// ・語句は解説の文章にそのまま含まれていること(完全一致)・同じ欄で重ならないこと・長さ 4〜40 字
// ・線は 1 語につき合計 1〜3 本(本当に重要な所だけ)。「。」「→」をまたがない
import fs from "fs"; import path from "path";
import GLOSSARY from "../data/glossary-data.js";
import { AWS_OPERATION_TERMS } from "../data/aws-operation-terms.js";
// 操作・設定の用語のうち、解説を data/command-detail/ に分けていないものも対象にする
const DATA = [...GLOSSARY, ...AWS_OPERATION_TERMS.filter((t) => t.shard === undefined)];
const byId = new Map(DATA.map((t) => [t.id, t]));
const dir = "data/glossary-marks";
const files = process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => path.join(dir, f));
let bad = 0, n = 0; const seen = new Set();
const ng = (id, m) => { bad++; console.log("NG", id, m); };
for (const f of files) {
  let arr; try { arr = JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { ng(f, "JSON: " + e.message); continue; }
  for (const x of arr) {
    n++; const t = byId.get(x.id); if (!t) { ng(x.id, "用語がありません"); continue; }
    if (seen.has(x.id)) ng(x.id, "重複"); seen.add(x.id);
    const all = [];
    for (const k of ["body", "example", "exam", "warn"]) {
      for (const p of x[k] || []) {
        if (typeof p !== "string" || p.length < 4 || p.length > 40) ng(x.id, `${k} の長さ: ${p}`);
        if (/[。→]/.test(p)) ng(x.id, `${k} が文をまたぐ: ${p}`);
        const src = k === "warn" ? [t.body, t.example, t.exam].join("\n") : t[k] || "";
        if (!src.includes(p)) ng(x.id, `${k} に含まれない: ${p}`);
        all.push([k === "warn" ? null : k, p]);
      }
    }
    for (const k of ["body", "example", "exam"]) {
      const s = t[k] || ""; const ps = [...(x[k] || []), ...(x.warn || []).filter((p) => s.includes(p))];
      const r = ps.map((p) => [s.indexOf(p), s.indexOf(p) + p.length]).sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < r.length; i++) if (r[i][0] < r[i - 1][1]) ng(x.id, `${k} で語句が重なっています`);
    }
    if (all.length < 1 || all.length > 3) ng(x.id, `線は合計 1〜3 本: ${all.length}`);
  }
}
// 操作・設定の用語: data/command-detail/*.json の marks = { body, when, warn }(それぞれ同じ名前の欄の語句)
if (!process.argv.slice(2).length) for (const f of fs.readdirSync("data/command-detail")) {
  for (const t of JSON.parse(fs.readFileSync(path.join("data/command-detail", f), "utf8"))) {
    n++;
    const all = Object.entries(t.marks || {}).flatMap(([k, ps]) => ps.map((p) => [k, p]));
    if (all.length < 1 || all.length > 3) ng(t.term, `線は合計 1〜3 本: ${all.length}`);
    for (const [k, p] of all) {
      if (!["body", "when", "warn"].includes(k) || !t[k].includes(p)) ng(t.term, `${k} に含まれない: ${p}`);
      if (p.length < 4 || p.length > 40 || /[。→]/.test(p)) ng(t.term, `${k} の長さ・文またぎ: ${p}`);
    }
  }
}
const missing = files.length && !process.argv.slice(2).length ? DATA.filter((t) => !seen.has(t.id)).length : 0;
console.log(`${bad ? "NG" : "OK"} ${n} 語を検査、エラー ${bad} 件${missing ? `、未作成 ${missing} 語` : ""}`); process.exit(bad ? 1 : 0);
