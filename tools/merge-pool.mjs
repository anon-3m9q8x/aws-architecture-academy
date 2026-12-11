// data/pool/<試験>/parts/<段階>-NN.json を段階ごとに data/pool/<試験>/<段階>.json へまとめる: node tools/merge-pool.mjs <試験コード>
import fs from "node:fs";
const code = process.argv[2];
const dir = new URL(`../data/pool/${code}/`, import.meta.url);
const parts = new URL("parts/", dir);
for (const tier of ["standard", "advanced", "expert"]) {
  const out = {};
  if (fs.existsSync(parts)) for (const f of fs.readdirSync(parts).filter((f) => f.startsWith(tier + "-") && f.endsWith(".json")).sort()) Object.assign(out, JSON.parse(fs.readFileSync(new URL(f, parts), "utf8")));
  const sorted = Object.fromEntries(Object.keys(out).sort().map((k) => [k, out[k]]));
  fs.writeFileSync(new URL(`${tier}.json`, dir), JSON.stringify(sorted, null, 1) + "\n");
  console.log(`${code} ${tier}: ${Object.keys(sorted).length} 問`);
}
