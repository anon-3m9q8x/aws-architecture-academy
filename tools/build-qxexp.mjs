// data/qx/parts-exp/<試験>-NN.json をまとめて data/qx/<試験>.exp.json を作る: node tools/build-qxexp.mjs <試験コード>
import fs from "node:fs";
const code = process.argv[2];
const dir = new URL("../data/qx/parts-exp/", import.meta.url);
const out = {};
for (const f of fs.readdirSync(dir).filter((f) => f.startsWith(code + "-") && f.endsWith(".json")).sort()) Object.assign(out, JSON.parse(fs.readFileSync(new URL(f, dir), "utf8")));
const sorted = Object.fromEntries(Object.keys(out).sort().map((k) => [k, out[k]]));
fs.writeFileSync(new URL(`../data/qx/${code}.exp.json`, import.meta.url), JSON.stringify(sorted));
console.log(Object.keys(sorted).length, "questions →", `data/qx/${code}.exp.json`);
