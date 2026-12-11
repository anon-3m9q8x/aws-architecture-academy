// 保管中の新規問題(data/pool/<試験>/<段階>.json)の検査: node tools/check-pool.mjs <試験コード> [ファイル...]
// 段階: standard(通常)/ advanced(上級)/ expert(最高難易度)。形式は data/pool/README.md。
// 問題本体(q/o/a/e/why/src)は tools/check-added.mjs と同じ基準、補強データ x は data/qx/README.md、
// 不正解の 4 段落 w は data/qx/<試験>.exp.json と同じ基準で検査する。エラーが 1 件でもあれば終了コード 1。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { byId } from "../services.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const code = process.argv[2];
if (!code) { console.log("使い方: node tools/check-pool.mjs <試験コード> [ファイル...]"); process.exit(2); }
const dir = path.join(root, "data/pool", code);
const files = process.argv.length > 3 ? process.argv.slice(3).map((f) => path.resolve(f)) : fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => path.join(dir, f));
const { default: bank } = await import(path.join(root, "data/bank", code + ".js"));
const TIER = {
  standard: { p: "S", lv: 2, stem: [200, 360], opt: [45, 150] },
  advanced: { p: "A", lv: 3, stem: [250, 440], opt: [55, 190] },
  expert: { p: "X", lv: 4, stem: [320, 560], opt: [65, 230] },
};
const L = (s) => [...String(s)].length;
const range = (s, a, b) => typeof s === "string" && L(s) >= a && L(s) <= b;
const errors = [];
let n = 0;
const seenStem = [];
const bigrams = (s) => { const a = new Set(); s = s.replace(/\s+/g, ""); for (let i = 0; i < s.length - 1; i++) a.add(s.slice(i, i + 2)); return a; };
const jac = (a, b) => { let k = 0; for (const x of a) if (b.has(x)) k++; return k / (a.size + b.size - k); };
const maxD = Math.max(4, ...bank.q.map((r) => r[1]));
const bankStems = bank.q.map((r) => [r[0], bigrams(r[5])]);
const maxD = Math.max(4, ...bank.q.map((r) => r[1]).filter(Number.isInteger)); // SCS は 6 分野
for (const file of files) {
  const tierName = path.basename(file).replace(/(-[0-9a-z-]+)?\.json$/, "");
  const T = TIER[tierName];
  if (!T) { errors.push(`${file}: ファイル名は standard / advanced / expert(-NN).json`); continue; }
  let data;
  try { data = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { errors.push(`${file}: JSON として読めない ${e.message}`); continue; }
  for (const [id, w] of Object.entries(data)) {
    n++;
    const E = (m) => errors.push(`${path.basename(file)} ${id}: ${m}`);
    if (!new RegExp(`^${code}-${T.p}\\d{3}$`).test(id)) E(`ID は ${code}-${T.p}001 の形`);
    if (w.tier !== tierName) E(`tier は "${tierName}"`);
    if (w.lv !== T.lv) E(`lv は ${T.lv}`);
    if (!Number.isInteger(w.d) || w.d < 1 || w.d > maxD) E(`d は 1〜${maxD} の分野番号`);
    if (!bank.topics.includes(w.t)) E(`t「${w.t}」は既存のトピック名から選ぶ`);
    if (!range(w.c, 6, 50)) E("c(論点)は 6〜50 字");
    if (!Array.isArray(w.src) || !w.src.length || w.src.some((u) => !/^https:\/\/(docs\.aws\.amazon\.com|aws\.amazon\.com)\//.test(u))) E("src は AWS 公式の URL を 1 つ以上");
    if (typeof w.q !== "string" || typeof w.e !== "string" || !Array.isArray(w.o) || !Array.isArray(w.a)) { E("形式が違う"); continue; }
    const want = { 1: 4, 2: 5, 3: 6 }[w.a.length];
    if (w.o.length !== want) E(`正解 ${w.a.length} 個なら選択肢は ${want} 個`);
    if (new Set(w.o).size !== w.o.length) E("同じ本文の選択肢がある");
    if (!w.a.length || w.a.some((i) => !(i in w.o))) E("正解の番号が不正");
    if (w.a.length > 1 && !/(2 つ|3 つ)選/.test(w.q)) E("複数選択は問題文の末尾に「(2 つ選択)」などを書く");
    if (/誤っている|適切でない|正しくない|ではないもの/.test(w.q)) E("否定形の問題は作らない");
    const sl = L(w.q);
    if (sl < T.stem[0] || sl > T.stem[1]) E(`問題文 ${sl} 字(${tierName} は ${T.stem[0]}〜${T.stem[1]} 字)`);
    if (!/(どれですか|選択してください|選んでください)/.test(w.q)) E("問いの文は「〜はどれですか」「〜を選択してください」");
    if ((w.q.match(/。/g) || []).length < 4) E("問題文は 4 文以上");
    if (L(w.e) < 120) E("解説(e)は 120 字以上");
    const ol = w.o.map(L);
    w.o.forEach((o, i) => {
      if (/\n/.test(o)) E(`[${i}] 改行を含む`);
      if (ol[i] < T.opt[0] || ol[i] > T.opt[1]) E(`[${i}] 選択肢 ${ol[i]} 字(${T.opt[0]}〜${T.opt[1]} 字)`);
      if (!/。$/.test(o)) E(`[${i}] 選択肢は「〜します。」の文で終える`);
      if (!w.a.includes(i) && /完全に|必ず|一切|絶対/.test(o)) E(`[${i}] 誇張語で誤答を作らない`);
      if (w.a.includes(i)) return;
      const y = w.why?.[i] ?? w.why?.[String(i)];
      if (!y || !y.why) return E(`[${i}] 不正解の理由がない`);
      if (!(y.mark || []).length) E(`[${i}] 下線部分(mark)がない`);
      (y.mark || []).forEach((m) => !o.includes(m) && E(`[${i}] 下線部分「${m}」が選択肢にない`));
    });
    Object.keys(w.why || {}).forEach((k) => w.a.includes(Number(k)) && E(`正解 ${k} に不正解の理由がある`));
    if (Math.max(...ol) > Math.min(...ol) * 1.5) E(`最長の選択肢が最短の 1.5 倍を超える(${Math.min(...ol)}〜${Math.max(...ol)} 字)`);
    const c = w.a.reduce((s, i) => s + ol[i], 0) / w.a.length;
    const wr = ol.filter((_, i) => !w.a.includes(i));
    const avg = wr.reduce((s, x) => s + x, 0) / wr.length;
    if (c > avg * 1.2) E(`正解だけが長い(正解 ${Math.round(c)} / 不正解平均 ${Math.round(avg)})`);
    if (c < avg * 0.8) E(`正解だけが短い(正解 ${Math.round(c)} / 不正解平均 ${Math.round(avg)})`);
    // 重複の検出(既存の問題・保管中の問題と問題文がほぼ同じもの)
    const bg = bigrams(w.q);
    for (const [oid, ob] of bankStems) if (jac(bg, ob) > 0.6) { E(`既存の問題 ${oid} と問題文がほぼ同じ`); break; }
    for (const [oid, ob] of seenStem) if (jac(bg, ob) > 0.6) { E(`保管中の ${oid} と問題文がほぼ同じ`); break; }
    seenStem.push([id, bg]);
    // 補強データ x(判断軸・比較表・選択肢ごとの構成図・おさらい)
    const x = w.x;
    if (!x) E("x(判断軸・比較表・構成図・おさらい)がない");
    else {
      if (!range(x.axis, 8, 45)) E(`x.axis は 8〜45 字`);
      if (!Array.isArray(x.reqs) || x.reqs.length < 2 || x.reqs.length > 4) E("x.reqs は 2〜4 個");
      else x.reqs.forEach((r) => !range(r, 2, 10) && E(`x.reqs「${r}」は 2〜10 字`));
      if (!Array.isArray(x.review) || x.review.length < 2 || x.review.length > 3 || x.review.some((r) => !range(r, 4, 60) || !/[?？]$/.test(r))) E("x.review は 2〜3 個の問いかけ(各 60 字以内・?で終わる)");
      if (!Array.isArray(x.choices) || x.choices.length !== w.o.length) E(`x.choices は ${w.o.length} 個(選択肢と同じ順)`);
      else x.choices.forEach((ch, i) => {
        const C = (m) => E(`x.choices[${i}] ${m}`);
        const correct = w.a.includes(i);
        if (!range(ch.label, 3, 20)) C("label は 3〜20 字");
        if (!Array.isArray(ch.cells) || ch.cells.length !== (x.reqs || []).length) return C("cells は reqs と同じ個数");
        if (!Array.isArray(ch.ok) || ch.ok.length !== x.reqs.length || ch.ok.some((v) => typeof v !== "boolean")) return C("ok は reqs と同じ個数の true/false");
        ch.cells.forEach((t) => !range(t, 1, 14) && C(`cells「${t}」は 1〜14 字`));
        if (correct && w.a.length === 1 && ch.ok.includes(false)) C("単一選択の正解は ok がすべて true");
        if (!correct && !ch.ok.includes(false)) C("不正解は ok に false が 1 つ以上");
        if (!Array.isArray(ch.nodes) || ch.nodes.length < 2 || ch.nodes.length > 8) return C("nodes は 2〜8 個");
        const ids = new Set();
        ch.nodes.forEach((nd) => {
          if (typeof nd.id !== "string" || !/^[a-z][a-z0-9]{0,9}$/.test(nd.id)) C(`node id「${nd.id}」は英小文字ではじまる 10 字以内`);
          if (ids.has(nd.id)) C(`node id「${nd.id}」が重複`);
          ids.add(nd.id);
          if (nd.svc !== null && !byId.has(nd.svc)) C(`svc「${nd.svc}」は図鑑に無い(無いものは null)`);
          if (!range(nd.label, 1, 12)) C(`node label「${nd.label}」は 1〜12 字`);
          if (/^各/.test(nd.label || "")) C(`node label「${nd.label}」: 「各○○」は 1 つにまとめず同じサービスを複数のノードで描く`);
        });
        if (!Array.isArray(ch.edges) || ch.edges.length < 1) return C("edges は 1 本以上");
        ch.edges.forEach((e) => {
          if (!ids.has(e.from) || !ids.has(e.to) || e.from === e.to) C(`edge ${e.from}>${e.to} の端が nodes に無い`);
          if (e.label != null && !range(e.label, 1, 10)) C(`edge label「${e.label}」は 10 字以内`);
          if (e.style !== "solid" && e.style !== "dashed") C("edge style は solid か dashed");
        });
        if (!Array.isArray(ch.callouts) || ch.callouts.length < 1 || ch.callouts.length > 2) return C("callouts は 1〜2 個");
        ch.callouts.forEach((k) => {
          if (!ids.has(k.at)) C(`callout at「${k.at}」が nodes に無い`);
          if (k.tone !== "ok" && k.tone !== "ng") C("callout tone は ok か ng");
          if (!range(k.text, 4, 18)) C(`callout「${k.text}」は 4〜18 字`);
        });
        if (correct && ch.callouts.some((k) => k.tone === "ng")) C("正解の callout は ok だけ");
        if (!correct && !ch.callouts.some((k) => k.tone === "ng")) C("不正解は ng の callout が 1 つ以上");
        if (!Array.isArray(ch.cross)) return C("cross は配列(無ければ [])");
        ch.cross.forEach((t) => { const [a, b] = String(t).split(">"); if (!ids.has(a) || (b !== undefined && !ids.has(b))) C(`cross「${t}」は node id か "from>to"`); });
      });
    }
    // 不正解の 4 段落 w2(=w.w)
    const p4 = w.w;
    if (!p4 || typeof p4.wrong !== "object") E("w.wrong(不正解ごとの 4 段落)がない");
    else {
      const wrongIdx = w.o.map((_, i) => i).filter((i) => !w.a.includes(i));
      const keys = Object.keys(p4.wrong).map(Number).sort((a, b) => a - b);
      if (keys.join() !== wrongIdx.join()) E(`w.wrong のキーは不正解の番号 [${wrongIdx}]`);
      for (const [k, p] of Object.entries(p4.wrong)) {
        const W = (m) => E(`w.wrong[${k}] ${m}`);
        if (!Array.isArray(p) || p.length !== 4) { W("4 段落の配列"); continue; }
        if (!range(p[0], 25, 110)) W(`1 段落目は 25〜110 字(${L(p[0] || "")})`);
        if (!range(p[1], 25, 130)) W(`2 段落目は 25〜130 字(${L(p[1] || "")})`);
        if (!range(p[2], 35, 180)) W(`3 段落目は 35〜180 字(${L(p[2] || "")})`);
        if (!range(p[3], 25, 140)) W(`4 段落目は 25〜140 字(${L(p[3] || "")})`);
        if (p.some((t) => /選択肢\s*[0-9０-９A-Fa-f]/.test(t))) W("選択肢を番号で呼ばない");
      }
      if (w.a.length > 1) {
        if (!p4.alone || Object.keys(p4.alone).map(Number).sort((a, b) => a - b).join() !== [...w.a].sort((a, b) => a - b).join()) E("複数選択は w.alone(正解ごとに単独では不足する点)");
        else for (const [k, t] of Object.entries(p4.alone)) if (!range(t, 25, 140)) E(`w.alone[${k}] は 25〜140 字`);
        if (!p4.role || !range(p4.role.head, 2, 8) || !Array.isArray(p4.role.cells) || p4.role.cells.length !== w.o.length) E("複数選択は w.role {head, cells(選択肢と同じ個数)}");
        else p4.role.cells.forEach((t, i) => { if (!range(t, 1, 12)) E(`w.role.cells[${i}] は 1〜12 字`); if (!w.a.includes(i) && !/^(該当なし|不足)$/.test(t)) E(`w.role.cells[${i}] 不正解は「該当なし」か「不足」`); });
      } else if (p4.alone || p4.role) E("単一選択には alone / role を付けない");
    }
  }
}
for (const e of errors) console.log("✗ " + e);
console.log(`保管中の問題 ${n} 問を検査 ・ エラー ${errors.length} 件`);
process.exit(errors.length ? 1 : 0);
