// MLA-C02 の保管問題(data/pool/MLA-C02/*.json)の形式・長さ・重複を確認する。
// 使い方: node tools/check-pool-MLA.mjs [file.json ...]  (省略時は 3 段階すべて)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const POOL = path.join(ROOT, 'data/pool/MLA-C02');
const TIERS = {
  normal: { pre: 'N', lv: 2, q: [130, 300], o: [50, 170] },
  advanced: { pre: 'A', lv: 3, q: [200, 420], o: [70, 230] },
  expert: { pre: 'X', lv: 4, q: [280, 520], o: [100, 260] },
};

const bank = (await import(pathToFileURL(path.join(ROOT, 'data/bank/MLA-C02.js')).href)).default;
const topics = bank.topics;
const len = (s) => [...String(s)].length;
const grams = (s) => {
  const t = String(s).replace(/\s+/g, '');
  const g = new Set();
  for (let i = 0; i < t.length - 1; i++) g.add(t.slice(i, i + 2));
  return g;
};
const jac = (a, b) => {
  let n = 0;
  for (const x of a) if (b.has(x)) n++;
  return n / (a.size + b.size - n || 1);
};

const existing = bank.q.map((r) => ({ id: r[0], g: grams(r[5]) }));
const args = process.argv.slice(2);
const files = args.length ? args : Object.keys(TIERS).map((t) => path.join(POOL, `${t}.json`)).filter((f) => fs.existsSync(f));

let errors = 0;
let warns = 0;
const err = (id, m) => { errors++; console.log(`ERR  ${id}: ${m}`); };
const warn = (id, m) => { warns++; console.log(`WARN ${id}: ${m}`); };
const seen = [];
const stats = {};

for (const f of files) {
  const tierName = path.basename(f, '.json').replace(/[-_].*$/, '');
  const spec = TIERS[tierName];
  const data = JSON.parse(fs.readFileSync(f, 'utf8'));
  const st = (stats[tierName] ??= { n: 0, d: {}, t: {}, multi: 0, pos: {} });
  for (const [id, x] of Object.entries(data)) {
    st.n++;
    if (spec && !new RegExp(`^MLA-C02-${spec.pre}\\d{3}$`).test(id)) err(id, 'ID の形式');
    if (![1, 2, 3, 4].includes(x.d)) err(id, 'd');
    const ti = topics.indexOf(x.t);
    if (ti < 0) err(id, `t が topics にない: ${x.t}`);
    else if (Math.floor(ti / 3) + 1 !== x.d) err(id, `t と d が合わない`);
    st.d[x.d] = (st.d[x.d] || 0) + 1;
    st.t[x.t] = (st.t[x.t] || 0) + 1;
    if (spec && x.lv !== spec.lv) err(id, `lv は ${spec.lv}`);
    if (x.tier !== tierName) err(id, 'tier');
    if (!(len(x.c) >= 6 && len(x.c) <= 50)) err(id, 'c は 6〜50 字');
    if (spec && (len(x.q) < spec.q[0] || len(x.q) > spec.q[1])) warn(id, `問題文 ${len(x.q)} 字`);
    if (!Array.isArray(x.o) || ![4, 5].includes(x.o.length)) { err(id, '選択肢は 4 か 5'); continue; }
    if (!Array.isArray(x.a) || !x.a.every((i) => i >= 0 && i < x.o.length)) { err(id, 'a'); continue; }
    if (x.o.length === 5 && x.a.length !== 2) err(id, '5 択なら 2 つ選択');
    if (x.o.length === 4 && x.a.length !== 1) err(id, '4 択なら 1 つ選択');
    if (x.a.length > 1) st.multi++;
    for (const i of x.a) st.pos[i] = (st.pos[i] || 0) + 1;
    const ol = x.o.map(len);
    if (spec) ol.forEach((l, i) => { if (l < spec.o[0] || l > spec.o[1]) warn(id, `選択肢${i} ${l} 字`); });
    if (Math.max(...ol) / Math.min(...ol) > 1.6) warn(id, `選択肢の長さの差 ${Math.min(...ol)}〜${Math.max(...ol)}`);
    if (len(x.e) < 150) err(id, `e が短い (${len(x.e)})`);
    if (!x.axis || len(x.axis) < 8) err(id, 'axis');
    if (!x.table || !Array.isArray(x.table.cols) || !Array.isArray(x.table.rows) || x.table.rows.length !== x.o.length) err(id, 'table の行数');
    else if (x.table.rows.some((r) => r.length !== x.table.cols.length)) err(id, 'table の列数');
    if (!Array.isArray(x.recap) || x.recap.length < 3) err(id, 'recap は 3 つ');
    if (!Array.isArray(x.src) || !x.src.length || !x.src.every((u) => /^https:\/\/docs\.aws\.amazon\.com\//.test(u))) err(id, 'src');
    for (let i = 0; i < x.o.length; i++) {
      if (x.a.includes(i)) continue;
      const w = x.why?.[i];
      if (!w || len(w.why) < 15) err(id, `why[${i}]`);
      else if (!Array.isArray(w.mark) || !w.mark.length || !w.mark.every((m) => x.o[i].includes(m))) err(id, `why[${i}].mark が選択肢に含まれない`);
      const p = x.exp?.wrong?.[i];
      if (!Array.isArray(p) || p.length !== 4 || p.some((s) => len(s) < 25)) err(id, `exp.wrong[${i}] は 4 段落`);
    }
    if (/各[^\s、。]{1,8}(を|に|が|の)/.test(JSON.stringify(x.table || '')) ) warn(id, 'table に「各〇〇」');
    const g = grams(x.q);
    for (const e of existing) { const s = jac(g, e.g); if (s > 0.55) warn(id, `既存 ${e.id} と似ている (${s.toFixed(2)})`); }
    for (const e of seen) { const s = jac(g, e.g); if (s > 0.55) warn(id, `${e.id} と似ている (${s.toFixed(2)})`); }
    seen.push({ id, g });
  }
}

for (const [t, s] of Object.entries(stats)) {
  console.log(`\n[${t}] ${s.n} 問 / 2 つ選択 ${s.multi} / 分野 ${JSON.stringify(s.d)} / 正解位置 ${JSON.stringify(s.pos)}`);
  console.log('  小分野: ' + topics.map((x) => `${x}:${s.t[x] || 0}`).join(' '));
}
console.log(`\nエラー ${errors} 件、注意 ${warns} 件`);
process.exit(errors ? 1 : 0);
