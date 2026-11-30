// 操作型ラボ alb / lambda と障害対応 F02 / F08 のテスト(エンジンのみ)。
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {resolve} = require('node:path');
const {pathToFileURL} = require('node:url');

const root = resolve(__dirname, '..');
const load = (p) => import(pathToFileURL(resolve(root, p)).href);

function checkShape(lab, r) {
  for (const k of ['ok', 'summary', 'metrics', 'series', 'logs', 'trace']) assert.ok(k in r, k);
  const ids = new Set(lab.diagram.nodes.map((n) => n.id));
  for (const t of r.trace) { assert.ok(ids.has(t.from), t.from); assert.ok(ids.has(t.to), t.to); }
  assert.ok(lab.limitations.length > 0);
  assert.ok(lab.sources.length > 0 && lab.sources.every((s) => s.url.startsWith('https://docs.aws.amazon.com/')));
}
function checkCase(c, lab) {
  const r = lab.run(c.broken);
  const tabs = c.investigate(c.broken, r).map((x) => x.tab);
  assert.equal(new Set(tabs).size, tabs.length, 'investigate のタブ名が重複');
  for (const x of c.cli || []) { assert.match(x.cmd, /^(aws|curl) /); assert.equal(typeof x.output(c.broken, r), 'string'); }
  const s = c.score(c.broken, r, c.broken);
  assert.equal(r.ok, false);
  assert.equal(s.pass, false);
  assert.equal(s.items.reduce((a, i) => a + i.max, 0), 100);
  assert.deepEqual(s.items.map((i) => i.max), [40, 20, 20, 10, 10]);
}
const grade = (c, lab, v) => c.score(v, lab.run(v), c.broken);

test('alb lab: 正常・ヘルスチェックのパス・SG・ルール・成功コード・validate', async () => {
  const {LAB} = await load('engine/labs/alb.js');
  const ok = LAB.run({});
  checkShape(LAB, ok);
  assert.equal(ok.ok, true);
  assert.equal(ok.metrics.healthy, 2);
  assert.equal(ok.metrics.successRate, 100);
  for (const k of ['healthy', 'unhealthy', 'success', 'requests']) assert.ok(ok.series.some((s) => s.key === k), k);

  const path = LAB.run({hcPath: '/health'});
  assert.equal(path.ok, false);
  assert.equal(path.metrics.healthy, 0);
  assert.ok(path.metrics.targetHealth.every((t) => t.reason === 'Target.ResponseCodeMismatch' && t.lastCode === 404));
  assert.ok(path.metrics.failOpenRequests > 0); // 全台 unhealthy のフェイルオープン
  assert.equal(path.blockedAt, 'tg');

  const sg = LAB.run({sgPortFrom: 80, sgPortTo: 80});
  assert.equal(sg.ok, false);
  assert.ok(sg.metrics.targetHealth.every((t) => t.reason === 'Target.Timeout'));
  assert.ok(sg.metrics.codes[504] > 0);
  assert.equal(sg.blockedAt, 'sg');
  assert.ok(sg.trace.some((t) => t.kind === 'healthCheck' && t.ok === false));

  const port = LAB.run({appPort: 3000});
  assert.equal(port.ok, false);
  assert.ok(port.metrics.codes[502] > 0);

  const rule = LAB.run({requestPath: '/api/users'});
  assert.equal(rule.ok, false);
  assert.equal(rule.blockedAt, 'alb');
  assert.ok(rule.metrics.codes[404] > 0);
  assert.equal(LAB.run({requestPath: '/api/users', defaultAction: 'forward', appPaths: '/api/*,/healthz'}).ok, true);

  // 成功コードに 404 を含めると異常が隠れる(ラボとしては healthy になる)
  assert.equal(LAB.run({hcPath: '/health', hcMatcher: '200-499'}).metrics.healthy, 2);
  // 正常のしきい値が大きいほど healthy になるのが遅い
  const first = (r) => r.series.find((s) => s.key === 'healthy' && s.value === 2).t;
  assert.ok(first(LAB.run({healthyThreshold: 6})) > first(ok));

  assert.ok(LAB.validate({hcMatcher: '200-599'}).length > 0);
  assert.ok(LAB.validate({hcTimeout: 10, hcInterval: 10}).some((e) => /タイムアウト/.test(e)));
  assert.ok(LAB.validate({sgPortFrom: 9000, sgPortTo: 8000}).length > 0);
  assert.ok(LAB.validate({hcPort: 'abc'}).length > 0);
  assert.equal(LAB.validate({}).length, 0);
  const bad = LAB.run({hcMatcher: 'x'});
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.length > 0);
});

test('lambda lab: 正常・タイムアウト・スロットリング・権限・送信先・validate', async () => {
  const {LAB} = await load('engine/labs/lambda.js');
  const ok = LAB.run({});
  checkShape(LAB, ok);
  assert.equal(ok.ok, true);
  assert.equal(ok.metrics.succeeded, ok.metrics.arrived);
  assert.equal(ok.metrics.throttles, 0);
  assert.equal(ok.metrics.durationMs, 2500);
  for (const k of ['ConcurrentExecutions', 'Invocations', 'Errors', 'Throttles']) assert.ok(ok.series.some((s) => s.key === k), k);
  assert.ok(ok.logs.some((l) => /^REPORT/.test(l.msg)));

  // メモリに反比例
  assert.equal(LAB.run({memoryMb: 512}).metrics.durationMs, 5000);

  const to = LAB.run({timeoutSec: 2});
  assert.equal(to.ok, false);
  assert.equal(to.metrics.succeeded, 0);
  assert.equal(to.metrics.retries, to.metrics.arrived * 2);
  assert.equal(to.metrics.sentToDestination, to.metrics.arrived);
  assert.ok(to.logs.some((l) => /Task timed out after 2.00 seconds/.test(l.msg)));
  assert.equal(LAB.run({timeoutSec: 2, destination: 'none'}).metrics.dropped, to.metrics.arrived);
  assert.equal(LAB.run({timeoutSec: 2, retryAttempts: 0}).metrics.retries, 0);

  const th = LAB.run({reservedConcurrency: 2});
  assert.equal(th.ok, false);
  assert.ok(th.metrics.throttles > 0);
  assert.equal(th.metrics.peakConcurrency, 2);
  assert.ok(th.logs.some((l) => /TooManyRequestsException/.test(l.msg)));

  const den = LAB.run({rolePutItem: false});
  assert.equal(den.ok, false);
  assert.equal(den.blockedAt, 'iam');
  assert.ok(den.logs.some((l) => /AccessDeniedException/.test(l.msg)));
  assert.ok(den.trace.some((t) => t.to === 'iam' && t.ok === false));

  const nolog = LAB.run({roleLogs: false});
  assert.equal(nolog.metrics.logsWritable, false);
  assert.ok(!nolog.logs.some((l) => l.source === 'cloudwatch-logs'));

  // 最大経過時間を短くするとスロットリングされたイベントが期限切れになる
  assert.ok(LAB.run({reservedConcurrency: 1, maxEventAgeSec: 60}).metrics.expired > 0);

  assert.ok(LAB.validate({reservedConcurrency: 950}).some((e) => /100/.test(e)));
  assert.equal(LAB.validate({reservedConcurrency: 950, reservedEnabled: false}).length, 0);
  assert.equal(LAB.validate({}).length, 0);
  const bad = LAB.run({reservedConcurrency: 950});
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.length > 0);
});

test('F02: broken は失敗・正しい修復で合格・安易な修復は不合格', async () => {
  const {LAB} = await load('engine/labs/alb.js');
  const {CASE} = await load('engine/faults/F02.js');
  assert.equal(CASE.lab, 'alb');
  checkCase(CASE, LAB);
  const r = LAB.run(CASE.broken);
  const th = CASE.cli[0].output(CASE.broken, r);
  assert.match(th, /Target.Timeout/);
  assert.match(CASE.cli[3].output(CASE.broken, r), /404/);

  const fixed = {...CASE.broken, hcPath: '/healthz', sgPortFrom: 8080, sgPortTo: 8080};
  const good = grade(CASE, LAB, fixed);
  assert.equal(good.pass, true);
  assert.equal(good.total, 100);

  // 片方だけ直しても不合格
  assert.equal(grade(CASE, LAB, {...CASE.broken, sgPortFrom: 8080, sgPortTo: 8080}).pass, false);
  assert.equal(grade(CASE, LAB, {...CASE.broken, hcPath: '/healthz'}).pass, false);
  // SG を 0.0.0.0/0 の全ポートに開放
  const open = {...CASE.broken, hcPath: '/healthz', sgSource: '0.0.0.0/0', sgPortFrom: 0, sgPortTo: 65535};
  assert.equal(LAB.run(open).ok, true);
  assert.equal(grade(CASE, LAB, open).pass, false);
  // 成功コードを 200-499 にして 404 を隠す
  const hide = {...CASE.broken, sgPortFrom: 8080, sgPortTo: 8080, hcMatcher: '200-499'};
  assert.equal(LAB.run(hide).ok, true);
  assert.equal(grade(CASE, LAB, hide).pass, false);
  // アプリのポートを 80 に変えて合わせる(構成変更)
  assert.equal(grade(CASE, LAB, {...CASE.broken, hcPath: '/healthz', tgPort: 80, appPort: 80}).pass, false);
});

test('F08: broken は失敗・正しい修復で合格・安易な修復は不合格', async () => {
  const {LAB} = await load('engine/labs/lambda.js');
  const {CASE} = await load('engine/faults/F08.js');
  assert.equal(CASE.lab, 'lambda');
  checkCase(CASE, LAB);
  const r = LAB.run(CASE.broken);
  assert.ok(r.metrics.timeouts > 0 && r.metrics.throttles > 0); // 複数原因
  assert.match(CASE.cli[1].output(CASE.broken, r), /"ReservedConcurrentExecutions": 2/);
  assert.match(CASE.cli[3].output(CASE.broken, r), /Task timed out/);

  const fixed = {...CASE.broken, memoryMb: 1024, timeoutSec: 10, reservedConcurrency: 10};
  const good = grade(CASE, LAB, fixed);
  assert.equal(good.pass, true);
  assert.equal(good.total, 100);
  assert.equal(grade(CASE, LAB, {...CASE.broken, timeoutSec: 10, reservedConcurrency: 12}).pass, true);

  // 片方だけ直しても不合格
  assert.equal(grade(CASE, LAB, {...CASE.broken, memoryMb: 1024, timeoutSec: 10}).pass, false);
  assert.equal(grade(CASE, LAB, {...CASE.broken, reservedConcurrency: 10}).pass, false);
  // タイムアウトを最大にするだけ
  assert.equal(grade(CASE, LAB, {...CASE.broken, timeoutSec: 900}).pass, false);
  // タイムアウト最大 + 予約同時実行を外す(アカウント枠を食い潰す)
  const lazy = {...CASE.broken, timeoutSec: 900, reservedEnabled: false};
  assert.equal(LAB.run(lazy).ok, true);
  assert.equal(grade(CASE, LAB, lazy).pass, false);
  // 予約同時実行を必要以上に大きく
  assert.equal(grade(CASE, LAB, {...fixed, reservedConcurrency: 800}).pass, false);
  // 全権限の付与
  assert.equal(grade(CASE, LAB, {...fixed, roleAdmin: true}).pass, false);
});

test('決定性: 同じ値と seed なら同じ結果', async () => {
  for (const [p, v] of [['engine/labs/alb.js', {hcPath: '/health'}], ['engine/labs/lambda.js', {memoryMb: 512, timeoutSec: 3, reservedConcurrency: 2}]]) {
    const {LAB} = await load(p);
    assert.deepEqual(LAB.run(v, {seed: 7}), LAB.run(v, {seed: 7}));
    assert.deepEqual(LAB.run({}), LAB.run({}));
  }
});
