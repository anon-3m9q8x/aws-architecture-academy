// 「追加問題」タブ用のデータ(data/pool-web)を作る。資格試験の問題(data/question-set.json)に選ばれていない保管問題(SAA・SAP・SOA・AIP・SCS)のうち、data/pool-set.json に載せた問題が対象。
// 資格ごとの上限は通常 300・上級 200・最高難易度 150 問。
//   node tools/build-pool-web.mjs   (tools/apply-added.mjs の最後にも実行される)
// 出力: <試験>.js(問題・解説・選択肢の理由)、<試験>.qx.json / .exp.json(構成図・4 段落解説)、index.js(問題数と読み込み口)。
// 演習を開いたときには index.js だけを読み、本体は資格を選んだときに読み込む。
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { evidenceLines, buildIdf } from "./question-lines.mjs";
import { questionSet } from "./question-set.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NOTE = "// 自動生成: tools/build-pool-web.mjs(直接編集しない)\n";
const KEYS = "ABCDEFGH";
const toQ = (r) => ({ question: r[5], options: Object.fromEntries(r[6].map((o, i) => [KEYS[i], o])), answer: r[7].map((i) => KEYS[i]), explanation: r[8] });
const out = path.join(root, "data/pool-web");
fs.mkdirSync(out, { recursive: true });
const set = questionSet();
const show = JSON.parse(fs.readFileSync(path.join(root, "data/pool-set.json"), "utf8"));
const LIMIT = { standard: 300, advanced: 200, expert: 150 };
const lines = [];
for (const code of ["SAA-C03", "SAP-C03", "SOA-C03", "AIP-C01", "SCS-C03"]) {
  const bank = fs.readFileSync(path.join(root, `data/bank/${code}.js`), "utf8");
  const { topics } = JSON.parse(bank.slice(bank.indexOf("export default ") + 15).trim().replace(/;$/, ""));
  const keep = new Set(set[code]), shown = new Set(show[code]);
  const d = { code, topics, q: [], added: {} }, why = {}, x = {}, w = {}, lv = {};
  for (const t of ["standard", "advanced", "expert"]) {
    let n = 0;
    for (const [id, p] of Object.entries(JSON.parse(fs.readFileSync(path.join(root, `data/pool/${code}/${t}.json`), "utf8")))) {
      if (keep.has(id) || !shown.has(id)) continue;
      if (++n > LIMIT[t]) throw new Error(`${code} ${t}: ${LIMIT[t]} 問を超えています(data/pool-set.json)`);
      const ti = topics.indexOf(p.t);
      if (ti < 0) throw new Error(`${id}: topic ${p.t}`);
      d.q.push([id, p.d, ti, Math.min(p.lv, 3), p.c, p.q, p.o, p.a, p.e, []]);
      d.added[id] = { lv: p.lv, src: p.src, date: p.date ?? "2026-12-17" };
      why[id] = Object.fromEntries(Object.entries(p.why || {}).map(([i, y]) => [i, [y.why, y.mark]]));
      if (p.x) x[id] = p.x;
      if (p.w) w[id] = p.w;
      lv[p.lv] = (lv[p.lv] || 0) + 1;
    }
  }
  const idf = buildIdf(d.q.map(toQ));
  for (const r of d.q) r[9] = evidenceLines(toQ(r), idf);
  const text = `${NOTE}export default ${JSON.stringify({ bank: d, why })};\n`;
  fs.writeFileSync(path.join(out, `${code}.js`), text);
  fs.writeFileSync(path.join(out, `${code}.qx.json`), JSON.stringify(x));
  fs.writeFileSync(path.join(out, `${code}.exp.json`), JSON.stringify(w));
  lines.push(`  "${code}": { n: ${d.q.length}, load: () => import("./${code}.js?v=${crypto.createHash("sha256").update(text).digest("hex").slice(0, 10)}") },`);
  console.log(`data/pool-web/${code}: ${d.q.length} 問`, lv);
}
fs.writeFileSync(path.join(out, "index.js"), `${NOTE}export const POOL = {\n${lines.join("\n")}\n};\n`);
