// data/qx/parts/<試験コード>-NN.json をまとめて data/qx/<試験コード>.json を作る: node tools/build-qx.mjs
import fs from "node:fs";
const dir = new URL("../data/qx/parts/", import.meta.url);
const out = {};
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) {
  const code = f.replace(/-\d+\.json$/, "");
  Object.assign((out[code] ||= {}), JSON.parse(fs.readFileSync(new URL(f, dir), "utf8")));
}
for (const [code, data] of Object.entries(out)) {
  fs.writeFileSync(new URL(`../data/qx/${code}.json`, import.meta.url), JSON.stringify(data));
  console.log(code, Object.keys(data).length, "問");
}
