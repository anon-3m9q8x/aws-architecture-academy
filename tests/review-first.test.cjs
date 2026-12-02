const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');

// review.js は DOM と保存領域に依存するため、pure:start 〜 pure:end の純粋関数だけを取り出して検証する
const src = readFileSync(resolve(__dirname, '..', 'review.js'), 'utf8');
const m = src.match(/\/\* pure:start[\s\S]*?\*\/([\s\S]*?)\/\* pure:end \*\//);
assert.ok(m, 'review.js に pure:start 〜 pure:end のブロックがある');
const api = new Function(`${m[1].replace(/^export /gm, '')}\nreturn { ymd, isDayFirst, dayRecords, firstOkCount, pickReview };`)();
const {ymd, isDayFirst, dayRecords, firstOkCount, pickReview} = api;

// 端末の現地時刻で作る（日付の区切りは現地日付）
const at = (d, h, mi = 0, s = 0) => new Date(2026, 10, d, h, mi, s).toISOString();
const A = (id, correct, when, extra = {}) => ({id, correct, at: when, ...extra});
const keep = (a) => a;

test('その日の1回目: 同じ日・同じ問題で at が最も早い回答の結果になる', () => {
  const atts = [
    A('q1', true, at(10, 21)), // 解き直しで正解（保存順は先でも 1 回目ではない）
    A('q1', false, at(10, 9)), // 1 回目は不正解
    A('q2', true, at(10, 9, 5)),
    A('q2', false, at(10, 22)), // 1 回目は正解、あとで不正解
    A('q1', true, at(11, 8)), // 翌日の 1 回目は正解
  ];
  const days = dayRecords(atts);
  const d10 = days.get(ymd(new Date(2026, 10, 10)));
  const by = Object.fromEntries(d10.map((r) => [r.id, r]));
  assert.equal(by.q1.firstOk, false);
  assert.equal(by.q1.last, true);
  assert.equal(by.q1.n, 2);
  assert.equal(by.q2.firstOk, true);
  assert.equal(by.q2.wrong, true);
  assert.equal(firstOkCount(d10), 1);
  assert.equal(days.get(ymd(new Date(2026, 10, 11)))[0].firstOk, true);
  assert.deepEqual([...days.keys()], [ymd(new Date(2026, 10, 11)), ymd(new Date(2026, 10, 10))]);
});

test('その日の1回目: dayFirst フィールドの有無で集計が変わらない', () => {
  const base = [A('q1', false, at(10, 9)), A('q1', true, at(10, 10)), A('q2', true, at(10, 11)), A('q2', false, at(10, 12)), A('q1', false, at(11, 7))];
  const flagged = [];
  base.forEach((a) => flagged.push({...a, dayFirst: isDayFirst(flagged, a.id, a.at)}));
  assert.deepEqual(flagged.map((a) => a.dayFirst), [true, false, true, false, true]);
  const strip = (days) => [...days.entries()].map(([d, recs]) => [d, recs.map((r) => [r.id, r.firstOk, r.last, r.n])]);
  assert.deepEqual(strip(dayRecords(flagged)), strip(dayRecords(base)));
  assert.deepEqual(strip(dayRecords([...flagged].reverse())), strip(dayRecords(base)));
});

test('その日の1回目: at が同時刻なら dayFirst: true の回答を1回目にする', () => {
  const t = at(10, 9);
  const recs = dayRecords([A('q1', true, t, {dayFirst: false}), A('q1', false, t, {dayFirst: true})]).get(ymd(new Date(t)));
  assert.equal(recs[0].firstOk, false);
});

test('復習の優先順: 1回目に不正解の全件が先頭、続いて解き直しで不正解・類題・1回目で正解の一部', () => {
  const atts = [];
  // w1〜w3: 1 回目に不正解（w1 はその日のうちに解き直して正解）
  ['w1', 'w2', 'w3'].forEach((id, i) => atts.push(A(id, false, at(10, 9, i))));
  atts.push(A('w1', true, at(10, 20)));
  // l1: 1 回目は正解、解き直しで不正解
  atts.push(A('l1', true, at(10, 9, 10)), A('l1', false, at(10, 20, 5)));
  // r1〜r12: 1 回目で正解
  for (let i = 1; i <= 12; i++) atts.push(A('r' + i, true, at(10, 10, i)));
  const recs = dayRecords(atts).get(ymd(new Date(2026, 10, 10)));
  const sim = {w1: 's1', w2: null, w3: 's3', l1: 's1'};
  const {ids, kinds} = pickReview(recs, (id) => sim[id], keep, 40);
  assert.deepEqual(ids.slice(0, 3).sort(), ['w1', 'w2', 'w3']);
  assert.equal(ids[3], 'l1');
  assert.deepEqual(ids.slice(4, 6), ['s1', 's3']);
  const rest = ids.slice(6);
  assert.equal(rest.length, 4); // 12 問の 3 分の 1
  assert.ok(rest.every((id) => kinds[id] === 'right'));
  assert.equal(kinds.w1, 'wrong'); // 最後は正解でも 1 回目が不正解なら復習対象
  assert.equal(kinds.l1, 'later');
  assert.equal(kinds.s3, 'similar');
  assert.equal(new Set(ids).size, ids.length);
});

test('復習の上限: 上限を超えるときは1回目に不正解の問題を優先する', () => {
  const recs = [];
  for (let i = 0; i < 8; i++) recs.push({id: 'w' + i, firstOk: false, wrong: true});
  for (let i = 0; i < 8; i++) recs.push({id: 'r' + i, firstOk: true, wrong: false});
  const {ids, kinds} = pickReview(recs, (id) => 's' + id, keep, 10);
  assert.equal(ids.length, 10);
  assert.equal(ids.filter((id) => kinds[id] === 'wrong').length, 8);
  assert.equal(ids.filter((id) => kinds[id] === 'similar').length, 2);
  assert.equal(pickReview(recs, () => null, keep, 5).ids.length, 5);
});
