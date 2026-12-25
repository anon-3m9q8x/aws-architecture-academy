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
for (const f of fs.readdirSync(path.join(data, "variants")).filter((x) => /^part-\d+\.js$/.test(x) && (!only || x === `part-${only}.js`)).sort()) {
  const { PART } = await import(pathToFileURL(path.join(data, "variants", f)).href);
  const file = path.join(data, "kind-figures", f);
  let at = f;
  const err = (m) => { errors++; console.log(`✗ ${at}: ${m}`); };
  if (!Object.values(PART).some((v) => v.length)) continue;
  if (!fs.existsSync(file)) { err("図のファイルがありません"); continue; }
  const { FIGS } = await import(pathToFileURL(file).href);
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
    bars(x) { len(x.rows, 2, 5, "rows").forEach(([l, v, s, t]) => { str(l, 14, "ラベル"); num(v, 1, 100, "値"); str(s, 18, "説明"); tone(t); }); },
  };
  for (const [id, list] of Object.entries(PART)) {
    const names = new Set(list.map((v) => v[0]));
    for (const n of Object.keys(FIGS[id] || {})) { at = `${f} ${id}/${n}`; if (!names.has(n)) err("この名前の項目はありません"); }
    for (const n of names) {
      at = `${f} ${id}/${n}`;
      if (SPECIAL.has(`${id}/${n}`)) continue;
      items++;
      len(FIGS[id]?.[n], 1, 3, "図").forEach((x) => { figs++; if (!CHECK[x.t]) return err(`型が不正(${x.t})`); types[x.t] = (types[x.t] || 0) + 1; str(x.h, 26, "見出し"); opt(x.note, 90, "note"); try { CHECK[x.t](x); } catch (e) { err(`形が不正: ${e.message}`); } });
    }
  }
}
console.log(`${items} 項目 / ${figs} 図 / ${JSON.stringify(types)} / エラー ${errors}`);
process.exit(errors ? 1 : 0);
