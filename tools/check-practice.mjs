// data/practice の検査: 全サービス(図示用 user/internet/onprem を除く)に項目があり、形式と文字数が正しいこと。
// 使い方: node tools/check-practice.mjs [part番号]   (part を指定するとそのファイルの担当分だけ検査)
import { pathToFileURL, fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { SERVICES } = await import(pathToFileURL(join(root, "services.js")).href);
const part = process.argv[2];
const data = part ? (await import(pathToFileURL(join(root, `data/practice/part-${part}.js`)).href)).default : (await import(pathToFileURL(join(root, "data/practice/index.js")).href)).PRACTICE;
const ids = new Set(SERVICES.map((s) => s.id));
const errs = [];
const len = (t) => [...String(t || "")].length;
for (const [id, v] of Object.entries(data)) {
  if (!ids.has(id)) { errs.push(`${id}: services.js に無い ID`); continue; }
  if (len(v.need) < 60 || len(v.need) > 200) errs.push(`${id}: need は 60〜200 字(${len(v.need)})`);
  if (!Array.isArray(v.scenes) || v.scenes.length < 2 || v.scenes.length > 3) errs.push(`${id}: scenes は 2〜3 件`);
  else v.scenes.forEach((x, i) => {
    if (len(x.who) < 4 || len(x.who) > 40) errs.push(`${id}: scenes[${i}].who は 4〜40 字(${len(x.who)})`);
    if (len(x.how) < 40 || len(x.how) > 160) errs.push(`${id}: scenes[${i}].how は 40〜160 字(${len(x.how)})`);
  });
  if (len(v.ops) < 30 || len(v.ops) > 160) errs.push(`${id}: ops は 30〜160 字(${len(v.ops)})`);
  const extra = Object.keys(v).filter((k) => !["need", "scenes", "ops"].includes(k));
  if (extra.length) errs.push(`${id}: 余分な項目 ${extra.join(",")}`);
}
if (!part) {
  const miss = SERVICES.filter((s) => !["user", "internet", "onprem"].includes(s.id) && !data[s.id]).map((s) => s.id);
  if (miss.length) errs.push(`未作成 ${miss.length} 件: ${miss.join(" ")}`);
}
console.log(`${Object.keys(data).length} 件 / エラー ${errs.length}`);
errs.forEach((e) => console.log(" - " + e));
process.exit(errs.length ? 1 : 0);
