// 種類・関連機能・発展形の図(data/kind-figures/part-NN.js)の形式検査。
// 使い方: node tools/check-kind-figures.mjs        … 全 part
//         node tools/check-kind-figures.mjs 07     … part-07 だけ
//
// 書き方: export const FIGS = { サービスID: { "項目名(data/variants と完全一致)": [図, 図, …] } };  1 項目 1〜3 図
// 図は { t: 型, h: 見出し(〜26字), note?: 補足(〜90字), … }。色 tone: "ok" 緑 / "ng" 赤 / "self" 黄 / "aws" 濃緑 / "key" 紫 / "off" 灰
//  flow … lanes: [[名前〜12, 補足〜16, tone?] ×2〜4], steps: [[from, to, 主文〜18, 補足〜28|"", tone?] ×2〜6]  番号は 1 始まり。from=to はその場の処理
//  sum  … parts: [[名前〜16, 補足〜22, code?〜28] ×2〜3], op?: "＋"|"×"|"または", result: [名前〜12, 補足〜16, tone?]
//  pick … cols: [1 列目, 2 列目, 3 列目 の見出し 各〜10] 例 ["目的", "使うサービス", "できること"], rows: [[条件〜18, 補足〜22, 選ぶもの〜26, 結果〜18, tone?] ×2〜5]
//  ab   … a / b: [ラベル〜20, [箱 ×2〜5], 結末〜44, "ng"|"ok"]  箱 = 文字〜12 または [文字〜12, 補足〜14, tone?]。a と b は箱のつながりを変える
//  time … bars: [[ラベル〜14, [[開始0-100, 終了0-100, 文字, tone?], …]] ×1〜5], mark?: [位置0-100, 文字〜18]  文字は幅 10 につき 2 字まで
//  nest … root: [名前〜18, 補足〜26|"", [子…], tone?]  深さ 3 まで、子は 1〜4 個
//  net  … VPC の構成。cases: [[ラベル〜20, [[サブネット名〜12, [箱 ×1〜2], [[宛先〜14, 送り先〜14, tone?] ×1〜2]=ルートテーブル, tone?] ×1〜2], ゲートウェイ=VPC の枠線上に描く箱, 外の相手=箱, "both"|"out"|"none", 結末〜44, "ng"|"ok"] ×1〜2]  送り先の行がないときは tone "off"
//  az   … AZ 障害の比較。from: 箱, azs: [名前, 名前], nodes: [箱 ×1〜2], a: [ラベル, 結末] = 1 つの AZ だけ, b: [ラベル, 結末] = 2 つの AZ
//  どの型にも why: { h: 見出し〜26, items: [[理由〜18, 説明〜44] ×2〜3] } を足せる
//  bars … rows: [[ラベル〜14, 値0-100, 説明〜18, tone?] ×2〜5]  根拠のある大小の比較だけ
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const data = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
const only = process.argv[2];
const TONES = new Set([undefined, "ok", "ng", "self", "aws", "key", "off"]);
const SPECIAL = new Set(["iam/一時的な認証情報(AWS STS)"]); // kind-figures.js に直接書いた図
let errors = 0, items = 0, figs = 0;
const types = {};
let at = "";
const err = (m) => { errors++; console.log(`✗ ${at}: ${m}`); };
const str = (v, max, label, empty) => { if (typeof v !== "string" || (!v && !empty)) err(`${label} が文字列ではありません`); else if ([...v].length > max) err(`${label} が長すぎます(${[...v].length} > ${max}): ${v}`); else if (/==|!!/.test(v)) err(`${label} に強調記法は使えません`); };
const opt = (v, max, label) => { if (v !== undefined && v !== "") str(v, max, label); };
const tone = (t) => { if (!TONES.has(t)) err(`tone が不正(${t})`); };
const len = (a, lo, hi, label) => { if (!Array.isArray(a) || a.length < lo || a.length > hi) { err(`${label} は ${lo}〜${hi} 個`); return []; } return a; };
const num = (v, lo, hi, label) => { if (typeof v !== "number" || v < lo || v > hi) err(`${label} は ${lo}〜${hi} の数`); };
const CHECK = {
  flow(x) {
    const n = len(x.lanes, 2, 4, "lanes").length;
    (x.lanes || []).forEach(([a, b, t]) => { str(a, 12, "lane"); opt(b, 16, "lane 補足"); tone(t); });
    len(x.steps, 2, 6, "steps").forEach(([a, b, m, s, t]) => { num(a, 1, n, "from"); num(b, 1, n, "to"); str(m, 18, "step"); opt(s, 28, "step 補足"); tone(t); });
  },
  sum(x) {
    len(x.parts, 2, 3, "parts").forEach(([a, b, c]) => { str(a, 16, "part"); opt(b, 22, "part 補足"); opt(c, 28, "code"); });
    if (x.op !== undefined && !["＋", "×", "または"].includes(x.op)) err("op が不正");
    const [a, b, t] = len(x.result, 1, 3, "result"); str(a, 12, "result"); opt(b, 16, "result 補足"); tone(t);
  },
  pick(x) { len(x.cols, 3, 3, "cols").forEach((c) => str(c, 10, "列見出し")); len(x.rows, 2, 5, "rows").forEach(([a, b, c, d, t]) => { str(a, 18, "条件"); opt(b, 22, "条件 補足"); str(c, 26, "選ぶもの"); str(d, 18, "結果"); tone(t); }); },
  ab(x) {
    const sig = [x.a, x.b].map((c) => {
      const [l, ch, e, t] = len(c, 4, 4, "a / b"); str(l, 20, "ラベル"); str(e, 44, "結末"); if (!["ng", "ok"].includes(t)) err("a / b の最後は ng か ok");
      return len(ch, 2, 5, "箱").map((b) => { const [m, s, k] = Array.isArray(b) ? b : [b]; str(m, 12, "箱"); opt(s, 14, "箱 補足"); tone(k); return m; }).join();
    });
    if (sig[0] === sig[1]) err("a と b の箱が同じです");
  },
  time(x) {
    len(x.bars, 1, 5, "bars").forEach(([l, segs]) => { str(l, 14, "ラベル"); let last = 0; len(segs, 1, 5, "区間").forEach(([p, q, s, t]) => { num(p, last, 99, "開始"); num(q, p + 1, 100, "終了"); last = q; str(s, Math.max(1, Math.floor((q - p) / 5)), "帯の文字", true); tone(t); }); });
    if (x.mark) { num(x.mark[0], 0, 100, "mark"); str(x.mark[1], 18, "mark 文字"); }
  },
  nest(x) { const go = (n, d) => { if (d > 3) return err("入れ子は 3 段まで"); const [a, b, k, t] = len(n, 1, 4, "箱"); str(a, 18, "箱"); opt(b, 26, "箱 補足"); tone(t); if (k?.length) len(k, 1, 4, "子").forEach((c) => go(c, d + 1)); else if (d === 1) err("root に子がありません"); }; go(x.root, 1); },
  net(x) {
    const node = ([m, s, k]) => { str(m, 15, "箱"); opt(s, 14, "箱 補足"); tone(k); };
    len(x.cases, 1, 2, "cases").forEach(([l, subs, gate, out, link, e, t]) => {
      str(l, 20, "ラベル"); str(e, 44, "結末"); node(gate); node(out);
      if (!["both", "out", "none"].includes(link)) err("link が不正"); if (!["ng", "ok"].includes(t)) err("cases の最後は ng か ok");
      len(subs, 1, 2, "サブネット").forEach(([n, nodes, routes, k]) => { str(n, 12, "サブネット名"); tone(k); len(nodes, 1, 2, "箱").forEach(node); len(routes, 1, 2, "ルート").forEach(([d, g, r]) => { str(d, 14, "宛先"); str(g, 14, "送り先"); tone(r); }); });
    });
  },
  az(x) { str(x.from[0], 12, "from"); len(x.azs, 2, 2, "azs").forEach((n) => str(n, 6, "AZ")); len(x.nodes, 1, 2, "箱").forEach(([m, s]) => { str(m, 12, "箱"); opt(s, 14, "箱 補足"); }); [x.a, x.b].forEach(([l, e]) => { str(l, 20, "ラベル"); str(e, 44, "結末"); }); },
  bars(x) { len(x.rows, 2, 5, "rows").forEach(([l, v, s, t]) => { str(l, 14, "ラベル"); num(v, 1, 100, "値"); str(s, 18, "説明"); tone(t); }); },
};
const figures = (list) => list.forEach((x) => { figs++; if (!CHECK[x.t]) return err(`型が不正(${x.t})`); types[x.t] = (types[x.t] || 0) + 1; str(x.h, 26, "見出し"); opt(x.note, 90, "note"); if (x.why) { str(x.why.h, 26, "why 見出し"); len(x.why.items, 2, 3, "why").forEach(([a, b]) => { str(a, 18, "理由"); str(b, 44, "理由の説明"); }); } try { CHECK[x.t](x); } catch (e) { err(`形が不正: ${e.message}`); } });
for (const f of fs.readdirSync(path.join(data, "variants")).filter((x) => /^part-\d+\.js$/.test(x) && (!only || x === `part-${only}.js`)).sort()) {
  const { PART } = await import(pathToFileURL(path.join(data, "variants", f)).href);
  const file = path.join(data, "kind-figures", f);
  at = f;
  if (!Object.values(PART).some((v) => v.length)) continue;
  if (!fs.existsSync(file)) { err("図のファイルがありません"); continue; }
  const { FIGS } = await import(pathToFileURL(file).href);
  for (const [id, list] of Object.entries(PART)) {
    const names = new Set(list.map((v) => v[0]));
    for (const n of Object.keys(FIGS[id] || {})) { at = `${f} ${id}/${n}`; if (!names.has(n)) err("この名前の項目はありません"); }
    for (const n of names) {
      at = `${f} ${id}/${n}`;
      if (SPECIAL.has(`${id}/${n}`)) continue;
      items++;
      figures(len(FIGS[id]?.[n], 1, 3, "図"));
    }
  }
}
// 主な機能の図と違い(data/feature-figures/part-NN.js)。書き方: export const FF = { サービスID: { "主な機能の名前": { figs: [図 ×1〜2], vs: "混同しやすいもの・違い" } } };
// 使い方: node tools/check-kind-figures.mjs F03  … data/feature-figures/part-03.js だけ
if (!only || only.startsWith("F")) {
  const { SERVICES } = await import("../services.js");
  const { FEATURE_PART } = await import("../data/feature-figures/index.js");
  const cache = {};
  for (const s of SERVICES) {
    const names = s.features.filter(Boolean), part = FEATURE_PART[s.id];
    if (only && part !== only.slice(1)) continue;
    at = `主な機能 ${s.id}`;
    if (!names.length) { if (part) err("主な機能がないのに index にあります"); continue; }
    if (!part) { err("data/feature-figures/index.js にありません"); continue; }
    const file = path.join(data, "feature-figures", `part-${part}.js`);
    if (!fs.existsSync(file)) { err(`part-${part}.js がありません`); continue; }
    const mine = (cache[part] ??= (await import(pathToFileURL(file).href)).FF)[s.id] || {};
    for (const n of Object.keys(mine)) if (!names.includes(n)) err(`この名前の主な機能はありません: ${n}`);
    for (const n of names) {
      at = `F${part} ${s.id}/${n}`;
      items++;
      const v = mine[n];
      if (!v) { err("図がありません"); continue; }
      figures(len(v.figs, 1, 2, "図"));
      if (typeof v.vs !== "string" || [...v.vs].length < 40 || [...v.vs].length > 220) err("vs は 40〜220 字");
      else if ((v.vs.match(/==/g) || []).length % 2 || (v.vs.match(/!!/g) || []).length % 2) err("vs の強調記法が閉じていません");
    }
  }
}
console.log(`${items} 項目 / ${figs} 図 / ${JSON.stringify(types)} / エラー ${errors}`);
process.exit(errors ? 1 : 0);
