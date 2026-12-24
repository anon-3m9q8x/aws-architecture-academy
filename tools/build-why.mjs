// 不正解の選択肢ごとの「なぜ間違いか」と「間違いに直結する部分(下線)」を、演習用のデータにまとめる。
//   node tools/build-why.mjs
// 入力: data/why/parts/*.json({ 問題id: { 選択肢の番号: { why, mark: [...] } } }。tools/check-why.mjs で検証済みのもの)
// 出力: data/why/index.js({ 問題id: { 選択肢の番号: [理由, [下線を引く部分...]] } })
import fs from "node:fs";
import path from "node:path";
import { loadRewrites } from "./rewrite-lib.mjs";
import { inSet, loadImproved } from "./question-set.mjs";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = path.join(root, "data/why/parts");
const out = {};
let n = 0;
// 引数でファイル名を指定したときはそれだけを使う(作成途中のファイルを含めないため)
const only = process.argv.slice(2);
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".json") && (!only.length || only.includes(f))).sort()) {
  const data = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  for (const [id, entry] of Object.entries(data)) {
    out[id] = {};
    for (const [i, { why, mark }] of Object.entries(entry)) {
      out[id][i] = [why, mark];
      n++;
    }
  }
}
// 本番形式に書き直した問題(data/rewrite/*.json)は、選択肢が変わるので書き直し側の理由で置き換える
if (!only.length) {
  for (const [id, w] of Object.entries(loadRewrites())) {
    for (const i of Object.keys(out[id] || {})) n--;
    out[id] = {};
    for (const [i, { why, mark }] of Object.entries(w.why || {})) {
      out[id][i] = [why, mark];
      n++;
    }
  }
}
// 新規問題(data/added/*.json)と既存問題の改良(data/revise/*.json)の理由も加える(改良が最後に勝つ)
if (!only.length) {
  for (const sub of ["data/added", "data/revise"]) {
  const addDir = path.join(root, sub);
  for (const f of fs.existsSync(addDir) ? fs.readdirSync(addDir).filter((f) => /^[A-Z]{3}-C\d\d\.json$/.test(f)).sort() : []) {
    for (const [id, w] of Object.entries(JSON.parse(fs.readFileSync(path.join(addDir, f), "utf8")))) {
      out[id] = {};
      for (const [i, { why, mark }] of Object.entries(w.why || {})) {
        out[id][i] = [why, mark];
        n++;
      }
    }
  }
  }
}
// 演習に出す保管問題(data/pool/<試験>/<段階>.json、tools/apply-added.mjs の POOL_LIVE と同じ)の理由
if (!only.length) {
  for (const code of ["SAA-C03", "SAP-C03", "SOA-C03", "AIP-C01", "SCS-C03"])
    for (const t of ["standard", "advanced", "expert"]) {
      const f = path.join(root, "data/pool", code, `${t}.json`);
      if (!fs.existsSync(f)) continue;
      for (const [id, w] of Object.entries(JSON.parse(fs.readFileSync(f, "utf8")))) {
        out[id] = {};
        for (const [i, { why, mark }] of Object.entries(w.why || {})) {
          out[id][i] = [why, mark];
          n++;
        }
      }
    }
}
// 改良(data/improve)の理由を最後に反映し、出題しない問題(data/question-set.json に無いもの)を除く
if (!only.length) {
  for (const [id, w] of Object.entries(loadImproved())) out[id] = Object.fromEntries(Object.entries(w.why).map(([i, { why, mark }]) => [i, [why, mark]]));
  const keep = inSet();
  for (const id of Object.keys(out)) if (!keep.has(id)) delete out[id];
  n = Object.values(out).reduce((s, x) => s + Object.keys(x).length, 0);
}
fs.writeFileSync(
  path.join(root, "data/why/index.js"),
  `// 自動生成: tools/build-why.mjs(${Object.keys(out).length} 問・${n} 選択肢)。{ 問題id: { 不正解の選択肢の番号: [なぜ間違いか, [間違いに直結する部分...]] } }\n` +
    `export default ${JSON.stringify(out)};\n`,
);
console.log(`data/why/index.js: ${Object.keys(out).length} 問・${n} 選択肢`);
// 演習画面が読む data/bank-web も更新する
await import("./build-web-data.mjs");
