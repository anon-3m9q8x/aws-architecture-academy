// 演習に出す保管問題の補強データ(x)と不正解の 4 段落(w)を、qx.js が読む形に書き出す。
//   node tools/build-pool-qx.mjs   (tools/apply-added.mjs の最後にも実行される)
// 出力: data/qx/pool/<試験>.json({ 問題id: x })と data/qx/pool/<試験>.exp.json({ 問題id: w })
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const outDir = path.join(root, "data/qx/pool");
fs.mkdirSync(outDir, { recursive: true });
for (const code of ["SAA-C03", "SAP-C03", "SOA-C03", "AIP-C01", "SCS-C03"]) {
  const x = {}, w = {};
  for (const t of ["standard", "advanced", "expert"]) {
    const f = path.join(root, "data/pool", code, `${t}.json`);
    if (!fs.existsSync(f)) continue;
    for (const [id, q] of Object.entries(JSON.parse(fs.readFileSync(f, "utf8")))) {
      if (q.x) x[id] = q.x;
      if (q.w) w[id] = q.w;
    }
  }
  fs.writeFileSync(path.join(outDir, `${code}.json`), JSON.stringify(x));
  fs.writeFileSync(path.join(outDir, `${code}.exp.json`), JSON.stringify(w));
  console.log(`data/qx/pool/${code}: 補強 ${Object.keys(x).length} 問・4 段落 ${Object.keys(w).length} 問`);
}
