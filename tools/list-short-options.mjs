// 選択肢が試験レベルの目安より短い問題を、短い順に一覧する(選択肢を伸ばす作業の対象選び用)。
//   node tools/list-short-options.mjs [試験コード] [件数]
// 目安は本番形式の選択肢 1 つの平均字数(TARGET_AVG)。改良済み(data/revise)と新規(data/added)は除く。
import fs from "node:fs";
import path from "node:path";
import { root } from "./rewrite-lib.mjs";

export const TARGET_AVG = { "SAA-C03": 100, "SOA-C03": 100, "DVA-C03": 100, "DEA-C01": 100, "MLA-C02": 100, "SCS-C03": 100, "ANS-C01": 105, "AIP-C01": 140, "DOP-C02": 150, "SAP-C03": 170 };
const [only, limitArg] = process.argv.slice(2);
const limit = Number(limitArg) || 20;
const L = (s) => [...s].length;
for (const code of Object.keys(TARGET_AVG).filter((c) => !only || c === only)) {
  const bank = (await import(path.join(root, "data/bank", `${code}.js`))).default;
  const revFile = path.join(root, "data/revise", `${code}.json`);
  const rev = fs.existsSync(revFile) ? JSON.parse(fs.readFileSync(revFile, "utf8")) : {};
  const rows = bank.q
    .filter((r) => !rev[r[0]] && !bank.added?.[r[0]])
    .map((r) => ({ id: r[0], avg: Math.round(r[6].reduce((s, o) => s + L(o), 0) / r[6].length) }))
    .filter((r) => r.avg < TARGET_AVG[code])
    .sort((a, b) => a.avg - b.avg);
  console.log(`${code}: 目安 ${TARGET_AVG[code]} 字未満 ${rows.length} 問`);
  if (only) rows.slice(0, limit).forEach((r) => console.log(`  ${r.id} ${r.avg}`));
}
