// 教材の品質検証(IMP-14)。問題データの形式・整合性を検査し、試験ごとの集計を出す。
// 使い方: node tools/validate-content.mjs [--json out.json] [--quiet]
//   error(重大): 終了コード 1。tools/validate-allowlist.json に列挙した既知異常は許容する。
//   warning(軽微): 報告のみ。
// 対象: data/bank/<試験>.js(index.js 経由)、data/bank/SERVICE.js、data/expert/all.js、data/*.js 中の URL
// 既存の check-*.mjs(variants/why/scenes/balance/rewrite/glossary-marks)とは対象が重ならない。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const jsonOut = args.includes("--json") ? args[args.indexOf("--json") + 1] : null;
const quiet = args.includes("--quiet");
const imp = (p) => import(pathToFileURL(path.join(root, p)).href);

let allow = { errors: [] };
try { allow = JSON.parse(fs.readFileSync(path.join(root, "tools/validate-allowlist.json"), "utf8")); } catch {}
const allowed = new Set((allow.errors || []).map((e) => `${e.rule}|${e.id}`));

const errors = [], warnings = [], allowedHits = [];
const stats = {};
const st = (exam) => (stats[exam] ??= { exam, count: 0, multi: 0, pos: {}, longestCorrect: 0, longestBase: 0, expectedLongest: 0, warnings: 0, errors: 0, unverified: 0 });
function error(exam, id, rule, msg) {
  const e = { exam, id, rule, msg };
  if (allowed.has(`${rule}|${id}`)) { allowedHits.push(e); return; }
  errors.push(e); st(exam).errors++;
}
function warn(exam, id, rule, msg) { warnings.push({ exam, id, rule, msg }); st(exam).warnings++; }

const blank = (v) => v == null || (typeof v === "string" && !v.trim());
const norm = (s) => String(s).normalize("NFKC").replace(/[\s、。，．,.「」『』（）()・:：!?！？]/g, "").toLowerCase();
const KANJI = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5 };
function selectN(prompt) {
  const m = String(prompt).normalize("NFKC").match(/([0-9]+|[一二三四五])\s*つ(?:を)?選/);
  return m ? (KANJI[m[1]] ?? Number(m[1])) : null;
}

const seenIds = new Map();
const seenPrompts = new Map();
// 共通の 1 問検査。q = {exam, id, prompt, options:[string], answer:[index], explanation, source}
function check(q) {
  const s = st(q.exam);
  s.count++;
  const { exam, id } = q;
  if (blank(id)) { error(exam, `${exam}#${s.count}`, "missing-id", "ID がありません"); }
  else if (seenIds.has(id)) error(exam, id, "duplicate-id", `ID が重複(${seenIds.get(id)} と)`);
  else seenIds.set(id, exam);
  if (blank(q.prompt)) error(exam, id, "missing-prompt", "問題文がありません");
  if (blank(q.explanation)) error(exam, id, "missing-explanation", "解説がありません");
  if (!Array.isArray(q.options) || !q.options.length) return error(exam, id, "missing-options", "選択肢がありません");
  if (q.options.length < 2) error(exam, id, "too-few-options", `選択肢が ${q.options.length} 個`);
  q.options.forEach((o, i) => { if (blank(o)) error(exam, id, "blank-option", `選択肢 ${i} が空`); });
  const ns = q.options.map(norm);
  const dup = ns.findIndex((o, i) => ns.indexOf(o) !== i);
  if (dup >= 0) error(exam, id, "duplicate-option", `選択肢 ${ns.indexOf(ns[dup])} と ${dup} が同一`);
  const ans = q.answer;
  if (!Array.isArray(ans) || !ans.length) return error(exam, id, "missing-answer", "正解がありません");
  if (ans.some((a) => !Number.isInteger(a) || a < 0 || a >= q.options.length)) return error(exam, id, "answer-out-of-range", `正解 ${JSON.stringify(ans)} が選択肢 0..${q.options.length - 1} の範囲外`);
  if (new Set(ans).size !== ans.length) error(exam, id, "duplicate-answer", `正解番号が重複 ${JSON.stringify(ans)}`);
  const n = selectN(q.prompt);
  if (n != null && n !== ans.length) error(exam, id, "select-count-mismatch", `問題文は「${n} つ選択」だが正解数 ${ans.length}`);
  else if (n == null && ans.length > 1) error(exam, id, "select-count-mismatch", `正解数 ${ans.length} だが問題文に「N つ選択」がない`);
  if (q.selectCount != null && q.selectCount !== ans.length) error(exam, id, "select-count-mismatch", `selectCount ${q.selectCount} と正解数 ${ans.length} が不一致`);
  // 問題文の重複(正規化後一致)
  if (!blank(q.prompt)) {
    const k = norm(q.prompt);
    if (seenPrompts.has(k)) warn(exam, id, "duplicate-prompt", `問題文が ${seenPrompts.get(k)} と同一(正規化後)`);
    else seenPrompts.set(k, id);
  }
  if (!q.source) s.unverified++;
  // 統計(単一選択のみ)
  if (ans.length > 1) { s.multi++; return; }
  const key = `${q.options.length}択`;
  (s.pos[key] ??= Array(q.options.length).fill(0))[ans[0]]++;
  const lens = q.options.map((o) => [...String(o)].length);
  const max = Math.max(...lens);
  s.longestBase++;
  s.expectedLongest += 1 / q.options.length;
  if (lens[ans[0]] === max && lens.filter((l) => l === max).length === 1) s.longestCorrect++;
}

// 1) 資格問題(data/bank)
const { BANK } = await imp("data/bank/index.js");
for (const b of BANK) for (const r of b.q) {
  const [id, , , , , prompt, options, answer, explanation, , , source] = r;
  check({ exam: b.code, id, prompt, options, answer, explanation, source: b.sources?.[id] ?? source });
}
// まずい度は任意。評価がある場合は現行の不正解に対応すること。
for (const b of BANK) {
  const file = path.join(root, "data/badness", b.code + ".json");
  if (!fs.existsSync(file)) continue;
  const ratings = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const [id, , , , , , options, answer] of b.q) {
    for (const [key, rating] of Object.entries(ratings[id] || {})) {
      const index = Number(key);
      if (!Number.isInteger(index) || String(index) !== key || index < 0 || index >= options.length || answer.includes(index)) {
        error(b.code, id, "rating-option-mismatch", `評価の選択肢 ${key} が現行の不正解に対応していません`);
      }
      if (!Array.isArray(rating) || ![1, 2, 3].includes(rating[0]) || typeof rating[1] !== "string" || !rating[1].trim()) {
        error(b.code, id, "invalid-option-rating", `選択肢 ${key} の評価には段階と理由が必要です`);
      }
    }
  }
}
// 2) サービス知識問題
const svc = (await imp("data/bank/SERVICE.js")).default;
for (const r of svc.q) {
  const [id, , , , , prompt, options, answer, explanation] = r;
  check({ exam: "SERVICE", id, prompt, options, answer, explanation, source: svc.sources?.[id] });
}
// 3) 上級チャレンジ
const expert = (await imp("data/expert/all.js")).default;
for (const x of expert) {
  const ch = x.choices || [];
  check({ exam: "EXPERT", id: x.id, prompt: x.prompt, options: ch.map((c) => c.text), answer: ch.map((c, i) => (c.correct ? i : -1)).filter((i) => i >= 0), explanation: x.explanation, selectCount: x.selectCount, source: x.source || x.sources });
}

// 4) URL 形式(data/ 配下の .js / .json 全体)
// URL は ASCII の URL 文字までを取る(日本語の句読点・全角括弧で終わる)。テンプレート(${...})は対象外。
const URL_RE = /https?:\/\/[A-Za-z0-9\-._~:/?#@!$&*+,;=%{}]+/g;
let urlCount = 0;
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(js|json)$/.test(e.name)) {
      const text = fs.readFileSync(p, "utf8");
      for (const m of text.matchAll(URL_RE)) {
        urlCount++;
        const u = m[0], rel = path.relative(root, p);
        if (u.includes("${")) continue;
        let bad = null;
        try { const x = new URL(u); if (!x.hostname.includes(".") && x.hostname !== "localhost") bad = "ホスト名が不正"; } catch { bad = "URL として解釈できない"; }
        if (!bad && /[.,;:]$/.test(u)) bad = "末尾に句読点";
        if (!bad && u.startsWith("http://") && !/localhost|127\.0\.0\.1|example\./.test(u)) bad = "https ではない";
        if (bad) warn("URL", rel, "url-format", `${bad}: ${u.slice(0, 120)}`);
      }
    }
  }
})(path.join(root, "data"));

// 偏りの判定
for (const s of Object.values(stats)) {
  for (const [k, arr] of Object.entries(s.pos)) {
    const total = arr.reduce((a, b) => a + b, 0);
    if (total < 20) continue;
    const exp = total / arr.length;
    const chi = arr.reduce((a, o) => a + (o - exp) ** 2 / exp, 0);
    // 自由度 n-1、有意水準 0.001 の臨界値
    const crit = { 1: 10.83, 2: 13.82, 3: 16.27, 4: 18.47, 5: 20.52 }[arr.length - 1] ?? 25;
    s.chi2 = { ...(s.chi2 || {}), [k]: Math.round(chi * 10) / 10 };
    if (chi > crit) warn(s.exam, "*", "answer-position-bias", `${k} の正解位置が偏っている ${JSON.stringify(arr)}(χ²=${chi.toFixed(1)} > ${crit})`);
  }
  if (s.longestBase) {
    s.longestRate = s.longestCorrect / s.longestBase;
    s.longestExpected = s.expectedLongest / s.longestBase;
    if (s.longestBase >= 20 && s.longestRate > Math.max(0.4, s.longestExpected * 1.6)) warn(s.exam, "*", "longest-correct", `正解が最長選択肢である割合 ${(s.longestRate * 100).toFixed(1)}%(一様なら約 ${(s.longestExpected * 100).toFixed(0)}%)`);
  }
  if (s.unverified) warn(s.exam, "*", "unverified", `出典(sources)未登録 = 未検証 ${s.unverified}/${s.count} 問`);
}

// 出力
const pct = (v) => (v == null ? "-" : (v * 100).toFixed(1) + "%");
const rows = Object.values(stats).map((s) => {
  const p = Object.entries(s.pos).map(([k, a]) => `${k}:${a.map((x) => Math.round((x / a.reduce((m, n) => m + n, 0)) * 100)).join("/")}`).join(" ");
  return { 試験: s.exam, 件数: s.count, 複数選択: s.multi, "正解位置%(A/B/C/D…)": p, 正解最長率: pct(s.longestRate), 未検証: s.unverified, error: s.errors, warning: s.warnings };
});
if (!quiet) {
  console.table(rows);
  const byRule = (list) => Object.entries(list.reduce((m, e) => ((m[e.rule] = (m[e.rule] || 0) + 1), m), {})).map(([r, c]) => `${r}=${c}`).join(", ");
  console.log(`\nwarning ${warnings.length} 件 (${byRule(warnings) || "なし"})`);
  const shown = {};
  for (const w of warnings) if ((shown[w.rule] = (shown[w.rule] || 0) + 1) <= 5) console.log(`  ⚠ [${w.rule}] ${w.exam} ${w.id}: ${w.msg}`);
  if (allowedHits.length) console.log(`\n許容済みの既知異常 ${allowedHits.length} 件 (tools/validate-allowlist.json)`);
  console.log(`\nerror ${errors.length} 件 (${byRule(errors) || "なし"})`);
  for (const e of errors.slice(0, 50)) console.log(`  ✗ [${e.rule}] ${e.exam} ${e.id}: ${e.msg}`);
  console.log(`\nURL ${urlCount} 件を検査`);
}
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ generatedAt: new Date().toISOString(), summary: rows, stats, errors, warnings, allowed: allowedHits }, null, 2));
process.exit(errors.length ? 1 : 0);
