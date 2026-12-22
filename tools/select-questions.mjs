// 各資格の出題数を 300 問に絞る問題を選び、data/question-set.json({ 試験: [残す問題id] })に書き出す。
//   node tools/select-questions.mjs   (絞り込む前の data/bank に対して 1 回だけ実行する。以後の正本は data/question-set.json)
// 選び方: 試験ガイドの配点比率で分野ごとの枠を決め、品質点(誤答の紛らわしさ・正解だけ長くないか・業務シナリオの具体性・
// 公式資料との照合・解説の厚さ・難易度)が高く、すでに選んだ問題と論点が重ならないものから順に選ぶ。
import fs from "node:fs";
import path from "node:path";
import { examByCode } from "../data/exams.js";
import { questions } from "../data/questions.js";

export const LIMIT = 300;
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const read = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(root, f), "utf8")); } catch { return d; } };
const all = questions;
const FIXED = new Set([...Object.keys(read("data/technical-review-digests.json", {})), "SAP-C03-395"]); // 個別に査読・修正済み
// 難易度(基礎/標準/応用/高難度)の目安の割合。難しい問題だけに偏らせない
const LEVEL_MIX = { Foundational: [0.2, 0.38, 0.32, 0.1], Business: [0.18, 0.38, 0.32, 0.12], Associate: [0.12, 0.38, 0.36, 0.14], Professional: [0.05, 0.3, 0.45, 0.2], Specialty: [0.08, 0.32, 0.42, 0.18] };
const isBank = (id) => /^[A-Z]{3}-C\d\d-[SAX]?\d{3}$/.test(id); // 4 桁(上位資格の追加)と Q26 は data/bank の外にあり、必ず残る
const mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const clean = (s) => s.normalize("NFKC").replace(/ある(企業|会社|組織)[はの]?|必要があります|たいと考えています|どれですか|選択してください|[\s、。()「」・:]/g, "");
const grams = (s) => { const c = clean(s), g = new Set(); for (let i = 0; i < c.length - 2; i++) g.add(c.slice(i, i + 3)); return g; };

export function quality(q, bad, medianLen) {
  const len = q.choices.map((c) => c.text.length);
  const ok = q.choices.map((c, i) => (c.correct ? len[i] : 0)).filter(Boolean), ng = q.choices.map((c, i) => (c.correct ? 0 : len[i])).filter(Boolean);
  const ratio = mean(ok) / mean(ng);
  let s = 0;
  s -= Math.max(0, ratio - 1.08) * 12 + Math.max(0, 0.85 - ratio) * 6; // 長さで正解が分かる
  if (Math.min(...ok) > Math.max(...ng)) s -= 0.8;
  s -= Math.max(0, 1 - q.prompt.length / medianLen) * 5; // 条件が薄い
  const b = Object.values(bad || {}).map((x) => x[0]);
  if (b.length) s += (2 - mean(b)) * 2; // 誤答がすぐ外せる問題を下げる
  const giveaway = q.choices.filter((c) => !c.correct && /手作業で|手動で|(だけ|のみ)(で|を)?(実現|対応|保証|確認)|すべて(公開|許可)|無効に(する|します)/.test(c.text)).length;
  s -= giveaway * 0.3;
  if (/最も|最小限|抑え|避け|変更できない|変更せず|必要がありま/.test(q.prompt)) s += 0.5;
  if (q.sources?.length) s += 0.8;
  if (q.verification?.status?.includes("照合済み")) s += 0.7;
  s += Math.min(1, q.explanation.length / 500);
  s += { 1: -0.8, 2: 0, 3: 0.5, 4: 0.3 }[q.difficulty] || 0;
  return s;
}

const out = {}, report = {};
for (const code of [...new Set(all.map((q) => q.id.slice(0, 7)))].sort()) {
  const qs = all.filter((q) => q.id.startsWith(code));
  const bad = read(`data/badness/${code}.json`, {});
  const lens = qs.map((q) => q.prompt.length).sort((a, b) => a - b), med = lens[lens.length >> 1];
  const df = new Map();
  const g = new Map(qs.map((q) => [q.id, grams(q.concept + q.concept + q.prompt + q.choices.filter((c) => c.correct).map((c) => c.text).join(""))]));
  for (const x of g.values()) for (const t of x) df.set(t, (df.get(t) || 0) + 1);
  const w = (t) => Math.log(qs.length / df.get(t));
  const norm = new Map([...g].map(([id, x]) => [id, [...x].reduce((a, t) => a + w(t), 0) || 1]));
  const sim = (a, b) => { let s = 0; for (const t of g.get(a)) if (g.get(b).has(t)) s += w(t); return s / Math.min(norm.get(a), norm.get(b)); };
  const score = new Map(qs.map((q) => [q.id, quality(q, bad[q.id], med)]));
  const dom = (q) => q.exams[code][0];
  const picked = qs.filter((q) => !isBank(q.id) || FIXED.has(q.id));
  const near = new Map(qs.map((q) => [q.id, picked.length ? Math.max(0, ...picked.filter((p) => p !== q).map((p) => sim(q.id, p.id))) : 0]));
  const chosen = new Set(picked);
  const weights = examByCode.get(code).domains.map(([, x]) => x);
  const quota = weights.map((x) => Math.floor((LIMIT * x) / 100));
  for (let i = 0; quota.reduce((a, b) => a + b) < LIMIT; i++) quota[i % quota.length]++;
  const have = quota.map((_, i) => qs.filter((q) => dom(q) === i + 1).length);
  // 在庫が足りない分野の残りは、在庫に余裕のある分野へ回す
  for (let over = 1; over; ) {
    over = 0;
    quota.forEach((n, i) => { if (n > have[i]) { over += n - have[i]; quota[i] = have[i]; } });
    for (let k = over; k > 0; ) for (let i = 0; i < quota.length && k > 0; i++) if (quota[i] < have[i]) { quota[i]++; k--; }
  }
  const mix = LEVEL_MIX[examByCode.get(code).level].map((x) => x * LIMIT);
  const lvN = [1, 2, 3, 4].map((l) => picked.filter((q) => q.difficulty === l).length);
  const topicN = new Map();
  const cnt = quota.map((_, i) => picked.filter((q) => dom(q) === i + 1).length);
  picked.forEach((q) => topicN.set(q.topic, (topicN.get(q.topic) || 0) + 1));
  while (chosen.size < LIMIT) {
    let best = null, bs = -Infinity;
    for (const q of qs) {
      if (chosen.has(q)) continue;
      const d = dom(q) - 1;
      if (cnt[d] >= quota[d] && cnt.some((n, i) => n < quota[i])) continue;
      const v = score.get(q.id) - Math.max(0, near.get(q.id) - 0.12) * 14 - (topicN.get(q.topic) || 0) * 0.035 - Math.max(0, lvN[q.difficulty - 1] / mix[q.difficulty - 1] - 0.9) * 8;
      if (v > bs) { bs = v; best = q; }
    }
    chosen.add(best);
    cnt[dom(best) - 1]++;
    lvN[best.difficulty - 1]++;
    topicN.set(best.topic, (topicN.get(best.topic) || 0) + 1);
    for (const q of qs) if (!chosen.has(q)) near.set(q.id, Math.max(near.get(q.id), sim(q.id, best.id)));
  }
  out[code] = qs.filter((q) => chosen.has(q) && isBank(q.id)).map((q) => q.id).sort();
  const c = [...chosen], rest = qs.filter((q) => !chosen.has(q));
  report[code] = { from: qs.length, to: c.length, domains: cnt.join("/"), topics: `${topicN.size}/${new Set(qs.map((q) => q.topic)).size}`, multi: c.filter((q) => q.selectCount > 1).length, lv: [1, 2, 3, 4].map((l) => c.filter((q) => q.difficulty === l).length).join("/"), kept: +mean(c.map((q) => score.get(q.id))).toFixed(2), cut: +mean(rest.map((q) => score.get(q.id))).toFixed(2), pool: c.filter((q) => /-[SAX]\d/.test(q.id)).length };
}
fs.writeFileSync(path.join(root, "data/question-set.json"), "{\n" + Object.entries(out).map(([k, v]) => ` ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n") + "\n}\n");
console.table(report);
