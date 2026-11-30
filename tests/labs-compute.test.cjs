// 操作型ラボ asg / sqs と障害対応 F03 / F04 のテスト(エンジンのみ)。
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {resolve} = require('node:path');
const {pathToFileURL} = require('node:url');

const root = resolve(__dirname, '..');
const load = (p) => import(pathToFileURL(resolve(root, p)).href);

const nodeIds = (lab) => new Set(lab.diagram.nodes.map((n) => n.id));
function checkShape(lab, r) {
  for (const k of ['ok', 'summary', 'metrics', 'series', 'logs', 'trace']) assert.ok(k in r, k);
  const ids = nodeIds(lab);
  for (const t of r.trace) { assert.ok(ids.has(t.from), t.from); assert.ok(ids.has(t.to), t.to); }
  assert.ok(lab.limitations.length > 0);
  assert.ok(lab.sources.length > 0 && lab.sources.every((s) => s.url.startsWith('https://docs.aws.amazon.com/')));
}

test('asg lab: 正常・Max 到達・起動失敗・評価期間・validate', async () => {
  const {LAB} = await load('engine/labs/asg.js');
  const ok = LAB.run({});
  checkShape(LAB, ok);
  assert.equal(ok.ok, true);
  assert.equal(ok.metrics.atMax, false);
  assert.equal(ok.metrics.healthy, 8);
  assert.ok(ok.metrics.cpu <= 50);
  for (const k of ['desired', 'inService', 'healthy', 'cpu', 'atMax']) assert.ok(ok.series.some((s) => s.key === k), k);
  assert.ok(ok.logs.some((l) => /Pending → InService/.test(l.msg)));

  const capped = LAB.run({max: 5});
  assert.equal(capped.ok, false);
  assert.equal(capped.metrics.atMax, true);
  assert.equal(capped.metrics.desired, 5);
  assert.equal(capped.blockedAt, 'asg');
  assert.ok(capped.logs.some((l) => l.level === 'warn' && /上限/.test(l.msg)));

  const fail = LAB.run({templateOk: false});
  assert.equal(fail.ok, false);
  assert.ok(fail.metrics.launchFailures > 0);
  assert.equal(fail.metrics.healthy, 4);
  assert.equal(fail.blockedAt, 'lt');
  assert.ok(fail.logs.some((l) => l.source === 'asg-activity' && /Failed/.test(l.msg)));
  assert.ok(fail.trace.some((t) => t.from === 'asg' && t.to === 'lt' && t.ok === false));

  // 評価期間が長いほどスケールアウトが遅れる
  const firstScale = (r) => r.series.find((s) => s.key === 'desired' && s.value > 4).t;
  const slow = LAB.run({evalMin: 15});
  assert.ok(firstScale(slow) > firstScale(ok));
  assert.ok(slow.metrics.minutesOverTarget20 > ok.metrics.minutesOverTarget20);
  assert.equal(slow.ok, false);

  // 猶予期間が短すぎると置き換えが繰り返される
  assert.ok(LAB.run({graceSec: 10}).metrics.replaced > 0);

  assert.ok(LAB.validate({min: 5, max: 3, desired: 4}).some((e) => /Min/.test(e)));
  assert.ok(LAB.validate({min: 2, max: 4, desired: 6}).some((e) => /Desired/.test(e)));
  assert.equal(LAB.validate({}).length, 0);
  const bad = LAB.run({min: 5, max: 3, desired: 4});
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.length > 0);
});

test('sqs lab: 削除・再可視化・重複・DLQ・滞留', async () => {
  const {LAB} = await load('engine/labs/sqs.js');
  const ok = LAB.run({});
  checkShape(LAB, ok);
  assert.equal(ok.ok, true);
  assert.equal(ok.metrics.deleted, 100);
  assert.equal(ok.metrics.dlq, 0);
  assert.equal(ok.metrics.duplicates, 0);
  for (const k of ['visible', 'inflight', 'deleted', 'dlq', 'duplicates', 'oldestAgeSec']) assert.ok(k in ok.metrics, k);
  assert.ok(ok.trace.some((t) => /DeleteMessage/.test(t.label) && t.ok));
  // 失敗したメッセージは削除されず再配信される
  assert.ok(ok.metrics.failures > 0 && ok.metrics.receives > 100);

  const short = LAB.run({visibilitySec: 10});
  assert.equal(short.ok, false);
  assert.ok(short.metrics.revisible > 0);
  assert.ok(short.metrics.duplicates > 0);
  assert.ok(short.metrics.dlq > 0);
  assert.ok(short.logs.some((l) => /処理中のコンシューマー/.test(l.msg)));
  assert.ok(short.trace.some((t) => t.from === 'q' && t.to === 'dlq'));

  const slow = LAB.run({consumers: 2});
  assert.equal(slow.ok, false);
  assert.ok(slow.metrics.visible > 0);
  assert.ok(slow.metrics.oldestAgeSec > 300);
  assert.equal(slow.blockedAt, 'q');

  // maxReceiveCount=1 なら 1 回失敗しただけで DLQ
  const strict = LAB.run({failRate: 30, maxReceiveCount: 1});
  assert.ok(strict.metrics.dlq > 0);
  assert.equal(strict.metrics.duplicates, 0);
  assert.equal(LAB.run({failRate: 0}).metrics.receives, 100);

  assert.ok(LAB.validate({messages: 100, sendIntervalSec: 100, durationSec: 60}).length > 0);
});

test('決定性: 同じ seed なら同じ結果、別 seed で失敗パターンが変わり得る', async () => {
  const {LAB: S} = await load('engine/labs/sqs.js');
  const {LAB: A} = await load('engine/labs/asg.js');
  const v = {failRate: 30, maxReceiveCount: 2};
  assert.deepEqual(S.run(v, {seed: 7}), S.run(v, {seed: 7}));
  assert.deepEqual(A.run({max: 5}, {seed: 3}), A.run({max: 5}, {seed: 3}));
  const fails = (seed) => S.run(v, {seed}).logs.filter((l) => /処理に失敗/.test(l.msg)).map((l) => l.msg).join('|');
  assert.ok([2, 3, 4, 5].some((s) => fails(s) !== fails(1)));
});

test('F03: broken で失敗・正しい修復で合格・安易な修復は不合格', async () => {
  const {LAB} = await load('engine/labs/asg.js');
  const {CASE} = await load('engine/faults/F03.js');
  assert.equal(CASE.lab, LAB.id);
  const go = (v) => { const r = LAB.run(v); return {r, s: CASE.score(v, r, CASE.broken)}; };
  const broken = go(CASE.broken);
  assert.equal(broken.r.ok, false);
  assert.equal(broken.s.pass, false);
  assert.equal(broken.r.metrics.atMax, true);
  const tabs = CASE.investigate(CASE.broken, broken.r);
  assert.deepEqual(tabs.map((t) => t.tab).sort(), ['メトリクス', 'ログ', '設定']);

  const fixed = go({...CASE.broken, max: 10, evalMin: 3});
  assert.equal(fixed.r.ok, true);
  assert.equal(fixed.s.pass, true);
  assert.equal(fixed.s.total, 100);
  assert.equal(fixed.s.items.reduce((a, i) => a + i.max, 0), 100);

  const huge = go({...CASE.broken, max: 100, evalMin: 3});
  assert.equal(huge.r.ok, true);
  assert.equal(huge.s.pass, false);
  assert.ok(huge.s.total < 100);

  const onlyMax = go({...CASE.broken, max: 10});
  assert.equal(onlyMax.s.pass, false);
  const cheat = go({...CASE.broken, targetCpu: 80});
  assert.equal(cheat.s.pass, false);
});

test('F04: broken で失敗・正しい修復で合格・maxReceiveCount=1 は不合格', async () => {
  const {LAB} = await load('engine/labs/sqs.js');
  const {CASE} = await load('engine/faults/F04.js');
  assert.equal(CASE.lab, LAB.id);
  const go = (v) => { const r = LAB.run(v); return {r, s: CASE.score(v, r, CASE.broken)}; };
  const broken = go(CASE.broken);
  assert.equal(broken.r.ok, false);
  assert.ok(broken.r.metrics.dlq > 0 && broken.r.metrics.duplicates > 0 && broken.r.metrics.oldestAgeSec > 180);
  assert.equal(broken.s.pass, false);
  assert.deepEqual(CASE.investigate(CASE.broken, broken.r).map((t) => t.tab).sort(), ['メトリクス', 'ログ', '設定']);

  const fixed = go({...CASE.broken, visibilitySec: 30, consumers: 10});
  assert.equal(fixed.r.ok, true);
  assert.equal(fixed.s.pass, true);
  assert.equal(fixed.s.total, 100);
  assert.equal(fixed.s.items.reduce((a, i) => a + i.max, 0), 100);

  const hide = go({...CASE.broken, visibilitySec: 30, consumers: 10, maxReceiveCount: 1});
  assert.equal(hide.s.pass, false);
  assert.ok(hide.s.total < fixed.s.total);
  const onlyVt = go({...CASE.broken, visibilitySec: 30});
  assert.equal(onlyVt.s.pass, false);
  const cheat = go({...CASE.broken, visibilitySec: 30, consumers: 10, procSec: 5});
  assert.equal(cheat.s.pass, false);
});
