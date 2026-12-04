// 問題の補強データ(判断軸・比較表・選択肢ごとの構成図)の検査: node tools/check-qx.mjs <json ファイル...>
// 形式は data/qx/README.md。エラーが 1 件でもあれば終了コード 1。
import fs from "node:fs";
import { questions } from "../data/questions.js";
import { byId } from "../services.js";
const qById = new Map(questions.map((q) => [q.id, q]));
const len = (s) => [...String(s)].length;
let errors = 0, count = 0;
const err = (f, id, m) => { errors++; console.log(`✗ ${f} ${id}: ${m}`); };
for (const f of process.argv.slice(2)) {
  let data;
  try { data = JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { err(f, "-", "JSON として読めません: " + e.message); continue; }
  for (const [id, x] of Object.entries(data)) {
    count++;
    const q = qById.get(id);
    const E = (m) => err(f, id, m);
    if (!q) { E("問題 ID がありません"); continue; }
    if (typeof x.axis !== "string" || len(x.axis) < 8 || len(x.axis) > 45) E(`axis は 8〜45 字(現在 ${len(x.axis || "")})`);
    if (!Array.isArray(x.reqs) || x.reqs.length < 2 || x.reqs.length > 4) { E("reqs は 2〜4 個"); continue; }
    x.reqs.forEach((r) => (typeof r !== "string" || len(r) < 2 || len(r) > 10) && E(`reqs「${r}」は 2〜10 字`));
    if (!Array.isArray(x.choices) || x.choices.length !== q.choices.length) { E(`choices は ${q.choices.length} 個(問題と同じ順)`); continue; }
    if (!Array.isArray(x.review) || x.review.length < 2 || x.review.length > 3 || x.review.some((r) => typeof r !== "string" || len(r) > 60 || !/[?？]$/.test(r))) E("review は 2〜3 個の問いかけ(各 60 字以内・?で終わる)");
    x.choices.forEach((c, i) => {
      const C = (m) => E(`choices[${i}] ${m}`);
      const correct = q.choices[i].correct;
      if (typeof c.label !== "string" || len(c.label) < 3 || len(c.label) > 20) C(`label は 3〜20 字`);
      if (!Array.isArray(c.cells) || c.cells.length !== x.reqs.length) return C("cells は reqs と同じ個数");
      if (!Array.isArray(c.ok) || c.ok.length !== x.reqs.length || c.ok.some((v) => typeof v !== "boolean")) return C("ok は reqs と同じ個数の true/false");
      c.cells.forEach((t) => (typeof t !== "string" || len(t) < 1 || len(t) > 14) && C(`cells「${t}」は 1〜14 字`));
      if (correct && q.selectCount === 1 && c.ok.includes(false)) C("単一選択の正解は ok がすべて true");
      if (!correct && !c.ok.includes(false)) C("不正解は ok に false が 1 つ以上必要");
      if (!Array.isArray(c.nodes) || c.nodes.length < 2 || c.nodes.length > 8) return C("nodes は 2〜8 個");
      const ids = new Set();
      c.nodes.forEach((n) => {
        if (typeof n.id !== "string" || !/^[a-z][a-z0-9]{0,9}$/.test(n.id)) C(`node id「${n.id}」は英小文字ではじまる 10 字以内`);
        if (ids.has(n.id)) C(`node id「${n.id}」が重複`);
        ids.add(n.id);
        if (n.svc !== null && !byId.has(n.svc)) C(`svc「${n.svc}」は services.txt に無い(無いものは null)`);
        if (typeof n.label !== "string" || len(n.label) < 1 || len(n.label) > 12) C(`node label「${n.label}」は 1〜12 字`);
      });
      if (!Array.isArray(c.edges) || c.edges.length < 1) return C("edges は 1 本以上");
      c.edges.forEach((e) => {
        if (!ids.has(e.from) || !ids.has(e.to) || e.from === e.to) C(`edge ${e.from}>${e.to} の端が nodes に無い`);
        if (e.label != null && (typeof e.label !== "string" || len(e.label) > 10)) C(`edge label「${e.label}」は 10 字以内`);
        if (e.style !== "solid" && e.style !== "dashed") C("edge style は solid か dashed");
      });
      if (!Array.isArray(c.callouts) || c.callouts.length < 1 || c.callouts.length > 2) return C("callouts は 1〜2 個");
      c.callouts.forEach((k) => {
        if (!ids.has(k.at)) C(`callout at「${k.at}」が nodes に無い`);
        if (k.tone !== "ok" && k.tone !== "ng") C("callout tone は ok か ng");
        if (typeof k.text !== "string" || len(k.text) < 4 || len(k.text) > 18) C(`callout「${k.text}」は 4〜18 字`);
      });
      if (correct && c.callouts.some((k) => k.tone === "ng")) C("正解の callout は ok だけ");
      if (!correct && !c.callouts.some((k) => k.tone === "ng")) C("不正解は ng の callout が 1 つ以上必要");
      if (!Array.isArray(c.cross)) return C("cross は配列(無ければ [])");
      c.cross.forEach((t) => {
        const [a, b] = String(t).split(">");
        if (!ids.has(a) || (b !== undefined && !ids.has(b))) C(`cross「${t}」は node id か "from>to"`);
      });
    });
  }
}
console.log(`${count} 問を検査 ・ エラー ${errors} 件`);
process.exit(errors ? 1 : 0);
