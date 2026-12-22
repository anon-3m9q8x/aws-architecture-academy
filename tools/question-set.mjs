// 出題する問題(data/question-set.json)と改良(data/improve)を、演習用のデータに反映するための共通処理。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const file = (f) => path.join(root, f);
const read = (f) => JSON.parse(fs.readFileSync(file(f), "utf8"));
export const questionSet = () => read("data/question-set.json");
export const inSet = () => new Set(Object.values(questionSet()).flat());
/** 改良した問題 { 問題id: { q, o, a, e, why, bad, src, w? } } */
export function loadImproved() {
  const dir = file("data/improve");
  return Object.assign({}, ...(fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => read(`data/improve/${f}`)) : []));
}
/** 解説の補強(data/qx)・まずい度(data/badness)から、出題しない問題を除き、改良した問題の内容を反映する */
export function pruneAssets() {
  const improved = loadImproved();
  for (const [code, ids] of Object.entries(questionSet())) {
    const keep = new Set(ids);
    const edit = (f, key) => {
      if (!fs.existsSync(file(f))) return;
      const src = fs.readFileSync(file(f), "utf8");
      const d = Object.fromEntries(Object.entries(JSON.parse(src)).filter(([id]) => keep.has(id)));
      for (const id of ids) if (key && improved[id]?.[key]) d[id] = improved[id][key];
      fs.writeFileSync(file(f), JSON.stringify(d) + (src.endsWith("\n") ? "\n" : ""));
    };
    edit(`data/badness/${code}.json`, "bad");
    edit(`data/qx/${code}.exp.json`, "w");
    edit(`data/qx/${code}.json`);
    edit(`data/qx/pool/${code}.json`);
    edit(`data/qx/pool/${code}.exp.json`);
  }
}
