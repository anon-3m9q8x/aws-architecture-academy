// data/service-fixes.js(サービス知識問題の査読による修正)を問題の行に当てる。
//   node tools/service-fixes.mjs   → 生成済みの data/bank/SERVICE.js にそのまま当てる(再生成せずに直すとき)
// 生成時は tools/build-service-questions.mjs からも呼ばれる。何度当てても結果は同じ(冪等)。
import fs from "node:fs";
import path from "node:path";
import FIXES from "../data/service-fixes.js";

export function applyServiceFixes(rows, pool, card) {
  const byName = new Map(pool.map((x) => [x.name, x]));
  const rep = (t) => (FIXES.replace || []).reduce((a, [from, to]) => a.split(from).join(to), t);
  const skipped = [];
  for (const r of rows) {
    r[5] = rep(r[5]);
    r[6] = r[6].map(rep);
    r[8] = rep(r[8]);
    r[10] = r[10].map(rep);
    const f = FIXES.q[r[0]] || {};
    if (f.p && r[5] !== f.p) {
      const q1 = r[5].match(/「(.+?)」/)?.[1], q2 = f.p.match(/「(.+?)」/)?.[1];
      if (q1 && q2) r[8] = r[8].split(q1).join(q2);
      r[5] = f.p;
      r[9] = [];
    }
    for (const [i, name] of Object.entries(f.o || {})) {
      if (r[6][+i] === name) continue;
      const x = byName.get(name);
      // 生成し直して選択肢の並びが変わったときは当てない(正解を誤答で上書きしないため)
      if (!x || r[7].includes(+i) || r[6].includes(name)) { skipped.push(`${r[0]} ${i}:${name}`); continue; }
      r[6][+i] = name;
      r[10][+i] = card(x);
    }
    for (const note of [FIXES.svc[r[11]], f.note].filter(Boolean)) if (!r[8].includes(note)) r[8] = `${r[8]}\n${note}`;
  }
  if (skipped.length) console.warn("service-fixes: 当てられなかった誤答の差し替え(選択肢を確かめて data/service-fixes.js を直す):", skipped);
  return rows;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const { SERVICES } = await import("../services.js");
  const end = (t) => (/[。.!?！？]$/.test(t) ? t : t + "。");
  const plain = (t) => String(t || "").replace(/==|!!/g, "").replace(/\s+/g, " ").trim();
  const card = (s) => `${s.full} は、${end(plain(s.purpose))}`;
  const file = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../data/bank/SERVICE.js");
  const src = fs.readFileSync(file, "utf8");
  const at = src.indexOf("export default ");
  const data = JSON.parse(src.slice(at + 15).trim().replace(/;$/, ""));
  applyServiceFixes(data.q, SERVICES, card);
  fs.writeFileSync(file, src.slice(0, at) + `export default ${JSON.stringify(data)};\n`);
  console.log("applied to", data.q.length, "rows");
}
