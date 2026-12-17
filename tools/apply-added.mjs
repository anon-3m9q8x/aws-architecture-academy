// 新規問題(data/added/<試験>.json)を問題データ(data/bank/<試験>.js)の末尾に加え、
// 既存問題の改良(data/revise/<試験>.json: 書き直しと同じ形式 { 問題id: { q, o, a, e, why } })をその問題だけに反映する。
//   node tools/apply-added.mjs   何度実行しても同じ結果になる。
// 注意: tools/apply-rewrite.mjs は bank 全体を書き直すので、bank を手で直した箇所が戻る。改良は data/revise とこのツールで行う。
// bank には added: { 問題id: { lv, src } } を持たせ、演習画面で「高難度・新規(独立査読前)」として扱う。
import fs from "node:fs";
import path from "node:path";
import { evidenceLines, buildIdf } from "./question-lines.mjs";
import { root } from "./rewrite-lib.mjs";

const bankDir = path.join(root, "data/bank");
const addDir = path.join(root, "data/added");
// 保管問題(data/pool/<試験>/<段階>.json)のうち、演習に出す資格。補強データ x・4 段落 w は tools/build-pool-qx.mjs が data/qx/pool/ に書き出す
export const POOL_LIVE = ["SAA-C03", "SAP-C03", "SOA-C03"];
const POOL_TIERS = ["standard", "advanced", "expert"];
const poolOf = (code) => {
  if (!POOL_LIVE.includes(code)) return {};
  const out = {};
  for (const t of POOL_TIERS) {
    const f = path.join(root, "data/pool", code, `${t}.json`);
    if (fs.existsSync(f)) Object.assign(out, JSON.parse(fs.readFileSync(f, "utf8")));
  }
  return out;
};
const files = fs.readdirSync(bankDir).filter((f) => /^[A-Z]{3}-C\d\d\.js$/.test(f)).sort();
const banks = files.map((f) => {
  const file = path.join(bankDir, f);
  const src = fs.readFileSync(file, "utf8");
  const at = src.indexOf("export default ");
  return { file, head: src.slice(0, at), data: JSON.parse(src.slice(at + 15).trim().replace(/;$/, "")) };
});
const KEYS = "ABCDEFGH";
const toQ = (r) => ({ question: r[5], options: Object.fromEntries(r[6].map((o, i) => [KEYS[i], o])), answer: r[7].map((i) => KEYS[i]), explanation: r[8] });
let n = 0, nr = 0;
const RV = {};
for (const f of fs.existsSync(path.join(root, "data/revise")) ? fs.readdirSync(path.join(root, "data/revise")).filter((f) => f.endsWith(".json")).sort() : [])
  Object.assign(RV, JSON.parse(fs.readFileSync(path.join(root, "data/revise", f), "utf8")));
for (const b of banks) {
  delete b.data.revised;
  for (const r of b.data.q) {
    const w = RV[r[0]];
    if (!w) continue;
    [r[5], r[6], r[7], r[8]] = [w.q, w.o, w.a, w.e];
    (b.data.revised ||= {})[r[0]] = { src: w.src || [] };
    nr++;
  }
  // 前回加えた問題をいったん外す
  const prev = b.data.added || {};
  b.data.q = b.data.q.filter((r) => !prev[r[0]]);
  delete b.data.added;
  const f = path.join(addDir, `${b.data.code}.json`);
  const pool = poolOf(b.data.code);
  if (!fs.existsSync(f) && !Object.keys(pool).length) continue;
  const add = { ...(fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {}), ...Object.fromEntries(Object.entries(pool).map(([id, w]) => [id, { ...w, date: w.date ?? "2026-12-17" }])) };
  b.data.added = {};
  for (const [id, w] of Object.entries(add).sort(([a], [c]) => a.localeCompare(c))) {
    const ti = b.data.topics.indexOf(w.t);
    if (ti < 0) throw new Error(`${id}: topic ${w.t}`);
    b.data.q.push([id, w.d, ti, Math.min(w.lv, 3), w.c, w.q, w.o, w.a, w.e, []]);
    b.data.added[id] = { lv: w.lv, src: w.src, ...(w.date ? { date: w.date } : {}) };
    n++;
  }
}
const idf = buildIdf(banks.flatMap((b) => b.data.q.map(toQ)));
for (const b of banks) {
  for (const r of b.data.q) if (b.data.added?.[r[0]] || RV[r[0]]) r[9] = evidenceLines(toQ(r), idf);
  fs.writeFileSync(b.file, b.head + `export default ${JSON.stringify(b.data)};\n`);
}
console.log(`新規問題 ${n} 問・既存問題の改良 ${nr} 問を反映`);
await import("./build-why.mjs");
await import("./build-pool-qx.mjs");
