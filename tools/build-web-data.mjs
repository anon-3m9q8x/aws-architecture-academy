// 演習画面が読み込む問題データを、元データ(data/bank/<試験>.js・data/expert/all.js)から作る。
//   node tools/build-web-data.mjs   何度実行しても同じ結果になる(tools/build-why.mjs の最後にも実行される)
// 解説は回答後にしか使わないため、問題(<試験>.js)と解説(<試験>.exp.js)に分けて data/bank-web/ に書き出す。
// あわせて practice.js が静的に読み込むモジュールの一覧(data/practice-modules.js)を作る。script.js がまとめて先読みする。
// data/bank・data/expert、または演習のモジュールの import を変えたら実行する(tests/web-data.test.cjs で一致を確認)。
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const NOTE = "// 自動生成: tools/build-web-data.mjs(直接編集しない)\n";
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const parse = (s) => JSON.parse(s.slice(s.indexOf("export default ") + 15).trim().replace(/;$/, ""));
const body = (d) => `${NOTE}export default ${JSON.stringify(d)};\n`;
const v = (s) => crypto.createHash("sha256").update(s).digest("hex").slice(0, 10);

/** 書き出すファイル { パス: 内容 }(practice-modules.js を除く) */
export function webData() {
  const out = {};
  const url = (name, text) => { out[`data/bank-web/${name}`] = text; return `./${name}?v=${v(text)}`; };
  const codes = fs.readdirSync(path.join(root, "data/bank")).filter((f) => /^[A-Z]{3}-C\d\d\.js$/.test(f)).sort().map((f) => f.slice(0, -3));
  const main = [], exp = [];
  for (const code of codes) {
    const d = parse(read(`data/bank/${code}.js`));
    exp.push(url(`${code}.exp.js`, body(Object.fromEntries(d.q.map((r) => [r[0], r[8]])))));
    for (const r of d.q) r[8] = "";
    main.push(url(`${code}.js`, body(d)));
  }
  // 上級チャレンジ: 解説と選択肢ごとの理由を分ける。src は画面で使わない
  const raw = parse(read("data/expert/all.js"));
  const expertExp = url("expert.exp.js", body(Object.fromEntries(raw.map((q) => [q.id, [q.explanation, q.choices.map((c) => c.explanation || "")]]))));
  const expert = url("expert.js", body(raw.map(({ src, explanation, ...q }) => ({ ...q, choices: q.choices.map(({ explanation: _, ...c }) => c) }))));
  out["data/bank-web/index.js"] = NOTE +
    main.map((u, i) => `import e${i} from "${u}";\n`).join("") +
    `export { default as expertRaw } from "${expert}";\n` +
    `export const RAW = [${main.map((_, i) => `e${i}`).join(", ")}];\n` +
    `/** 解説 { 問題id: 解説 }。上級チャレンジは { 問題id: [解説, 選択肢ごとの理由] } */\n` +
    `export const loadExp = () => Promise.all([\n${exp.map((u) => `  import("${u}"),\n`).join("")}]).then((m) => Object.assign({}, ...m.map((x) => x.default)));\n` +
    `export const loadExpertExp = () => import("${expertExp}").then((m) => m.default);\n`;
  return out;
}
/** practice.js から静的 import でたどれるモジュールの URL(?v= 付き、ルートからの相対) */
export function practiceModules() {
  const start = read("script.js").match(/import\("\.\/(practice\.js[^"]*)"\)/)[1];
  const seen = new Set([start]);
  const re = /(?:^|[\n;])\s*(?:import|export)\s*(?:[^"';()]*?\sfrom\s*|[^"';()]*?\}\s*from\s*)?["'](\.[^"']+)["']/g;
  for (const u of seen) {
    const file = u.split("?")[0];
    for (const m of read(file).matchAll(re)) seen.add(path.posix.join(path.posix.dirname(file), m[1]));
  }
  return `${NOTE}export default ${JSON.stringify([...seen], null, 1)};\n`;
}
export const MODULES_FILE = "data/practice-modules.js";
export function writeWebData() {
  fs.mkdirSync(path.join(root, "data/bank-web"), { recursive: true });
  for (const [f, text] of Object.entries(webData())) fs.writeFileSync(path.join(root, f), text);
  fs.writeFileSync(path.join(root, MODULES_FILE), practiceModules());
  console.log("演習画面用の問題データ(data/bank-web)を更新");
}
if (!process.env.NODE_TEST_CONTEXT) writeWebData();
