// 新規問題(data/added/<試験コード>.json)と既存問題の改良(data/revise/<試験コード>.json)を検証する:
//   node tools/check-added.mjs [ファイルのパス...](省略時は両方のフォルダのすべて)
// 改良(revise)は既存の問題 ID に対する { q, o, a, e, why }(src は任意)。d / t / lv / c は不要。
//   { "<試験>-3NN": { d: 分野番号, t: トピック名(既存の topics から), lv: 4, c: 論点, q: 問題文, o: [選択肢], a: [正解の番号],
//                    e: 解説, why: { 不正解の番号: { why, mark: [...] } }, src: [AWS 公式ドキュメントの URL] } }
// 問題文・選択肢の基準は tools/check-rewrite.mjs と同じ(試験レベルの文字数・「〜します。」・正解だけ長い/短いの禁止)。
import fs from "node:fs";
import path from "node:path";
import { root, TARGET, levelOf } from "./rewrite-lib.mjs";
import { examByCode } from "../data/exams.js";
import { inSet } from "./question-set.mjs";

const L = (s) => [...s].length;
const args = process.argv.slice(2).map((f) => path.resolve(f));
const files = args.length
  ? args
  : ["data/added", "data/revise"].flatMap((d) => (fs.existsSync(path.join(root, d)) ? fs.readdirSync(path.join(root, d)).filter((f) => /^[A-Z]{3}-C\d\d\.json$/.test(f)).map((f) => path.join(root, d, f)) : []));
const { BANK } = await import(path.join(root, "data/bank/index.js"));
const bankBy = new Map(BANK.map((b) => [b.code, b]));
const errors = [];
const active = inSet(); // 出題から外した問題は検査しない
let n = 0;
for (const file of files) {
  const f = path.basename(file);
  const revise = path.basename(path.dirname(file)) === "revise";
  const code = f.replace(".json", "");
  const bank = bankBy.get(code), exam = examByCode.get(code);
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  const origIds = new Set(bank.q.filter((r) => !bank.added?.[r[0]]).map((r) => r[0]));
  for (const [id, w] of Object.entries(data)) {
    if (!active.has(id)) continue;
    n++;
    const E = (m) => errors.push(`${id}: ${m}`);
    const t = TARGET[levelOf(code)];
    if (revise) { if (!origIds.has(id)) E("改良の対象の問題 ID が既存にない"); }
    else {
    if (!new RegExp(`^${code}-[3-9]\\d\\d$`).test(id)) E(`ID は ${code}-301〜999`);
    if (origIds.has(id)) E("既存の問題 ID と衝突");
    if (!Number.isInteger(w.d) || w.d < 1 || w.d > exam.domains.length) E(`d は 1〜${exam.domains.length} の分野番号`);
    if (!bank.topics.includes(w.t)) E(`t「${w.t}」は既存のトピック名から選ぶ: ${bank.topics.join(" / ")}`);
    if (![3, 4, 5].includes(w.lv)) E("lv は 3(通常)・4(上級)・5(最高難易度)");
    if (typeof w.c !== "string" || L(w.c) < 6 || L(w.c) > 50) E("c(論点)は 6〜50 字");
    if (!Array.isArray(w.src) || !w.src.length || w.src.some((u) => !/^https:\/\/(docs\.aws\.amazon\.com|aws\.amazon\.com)\//.test(u))) E("src は AWS 公式の URL を 1 つ以上");
    }
    if (typeof w.q !== "string" || typeof w.e !== "string" || !Array.isArray(w.o) || !Array.isArray(w.a)) { E("形式が違う"); continue; }
    const want = { 1: 4, 2: 5, 3: 6 }[w.a.length];
    if (w.o.length !== want) E(`正解 ${w.a.length} 個なら選択肢は ${want} 個`);
    if (new Set(w.o).size !== w.o.length) E("同じ本文の選択肢がある");
    if (!w.a.length || w.a.some((i) => !(i in w.o))) E("正解の番号が不正");
    if (w.a.length > 1 && !/(2 つ|3 つ)選/.test(w.q)) E("複数選択は問題文の末尾に「(2 つ選択)」などを書く");
    if (/誤っている|適切でない|正しくない|ではないもの/.test(w.q)) E("否定形の問題は作らない");
    const sl = L(w.q);
    if (sl < t.stem[0] || sl > t.stem[1]) E(`問題文 ${sl} 字(目安 ${t.stem[0]}〜${t.stem[1]} 字)`);
    if (!/(どれですか|選択してください|選んでください)/.test(w.q)) E("問いの文は「〜はどれですか」「〜を選択してください」");
    if ((w.q.match(/。/g) || []).length < 4 && levelOf(code) !== "foundational") E("問題文は状況・課題・数値条件・要件・制約・問いの 4 文以上");
    if (L(w.e) < 120) E("解説(e)は 120 字以上");
    const ol = w.o.map(L);
    w.o.forEach((o, i) => {
      if (/\n/.test(o)) E(`[${i}] 改行を含む`);
      if (ol[i] < (levelOf(code) === "foundational" ? 4 : t.opt[0]) || ol[i] > t.opt[1]) E(`[${i}] 選択肢 ${ol[i]} 字(目安 ${t.opt[0]}〜${t.opt[1]} 字)`);
      if (levelOf(code) !== "foundational" && !/。$/.test(o)) E(`[${i}] 選択肢は「〜します。」の文で終える`);
      if (levelOf(code) !== "foundational" && !w.a.includes(i) && /完全に|必ず|一切|絶対/.test(o)) E(`[${i}] 誇張語(完全に・必ず など)で誤答を作らない`);
      if (w.a.includes(i)) return;
      const y = w.why?.[i] ?? w.why?.[String(i)];
      if (!y || !y.why) return E(`[${i}] 不正解の理由がない`);
      if (!(y.mark || []).length) E(`[${i}] 下線部分(mark)がない`);
      (y.mark || []).forEach((m) => !o.includes(m) && E(`[${i}] 下線部分「${m}」が選択肢にない`));
    });
    Object.keys(w.why || {}).forEach((k) => w.a.includes(Number(k)) && E(`正解 ${k} に不正解の理由がある`));
    if (Math.max(...ol) > Math.min(...ol) * 1.5) E(`最長の選択肢が最短の 1.5 倍を超える(${Math.min(...ol)}〜${Math.max(...ol)} 字)`);
    const c = w.a.reduce((s, i) => s + ol[i], 0) / w.a.length;
    const wr = ol.filter((_, i) => !w.a.includes(i));
    const avg = wr.reduce((s, x) => s + x, 0) / wr.length;
    if (c > avg * 1.2) E(`正解だけが長い(正解 ${Math.round(c)} 字 / 不正解の平均 ${Math.round(avg)} 字)`);
    if (c < avg * 0.8) E(`正解だけが短い(正解 ${Math.round(c)} 字 / 不正解の平均 ${Math.round(avg)} 字)`);
  }
}
for (const e of errors) console.log("✗ " + e);
console.log(`新規・改良 ${n} 問を検査 ・ エラー ${errors.length} 件`);
process.exit(errors.length ? 1 : 0);
