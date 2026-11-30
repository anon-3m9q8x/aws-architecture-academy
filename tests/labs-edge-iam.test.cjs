// CloudFront / IAM 操作型ラボと障害対応ケース F05 / F07 のテスト
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.join(__dirname, '..');
const load = (f) => import(pathToFileURL(path.join(root, f)).href);
const cf = async () => (await load('engine/labs/cloudfront.js')).LAB;
const iam = async () => (await load('engine/labs/iam.js')).LAB;
const defaults = (lab) => Object.fromEntries(lab.params.map((p) => [p.key, p.default]));

test('ラボの形式: limitations / sources / diagram と trace の node id', async () => {
  for (const lab of [await cf(), await iam()]) {
    assert.ok(lab.limitations.length > 0);
    assert.ok(lab.sources.length > 0 && lab.sources.every((s) => s.url.startsWith('https://docs.aws.amazon.com/')));
    const ids = new Set(lab.diagram.nodes.map((n) => n.id));
    const r = lab.run(defaults(lab));
    assert.ok(r.trace.length > 0);
    for (const t of r.trace) assert.ok(ids.has(t.from) && ids.has(t.to), `${t.from}->${t.to}`);
  }
});

test('CloudFront: 同じキーの 2 回目は HIT でオリジン通信なし、別キーは MISS', async () => {
  const lab = await cf();
  const r = lab.run({ ...defaults(lab), requests: '/a.png?v=1 @0s, /a.png?v=2 @10s, /a.png?v=1 @20s' });
  assert.deepEqual(r.requests.map((x) => x.result), ['MISS', 'MISS', 'HIT']);
  const hit = r.requests[2];
  assert.equal(r.trace.filter((t) => t.req === hit.i && (t.to === 's3' || t.from === 's3')).length, 0);
  assert.equal(r.metrics.originRequests, 2);
  // クエリをキーに含めなければ 2 件目も HIT
  const r2 = lab.run({ ...defaults(lab), queryInKey: false, requests: '/a.png?v=1 @0s, /a.png?v=2 @10s' });
  assert.deepEqual(r2.requests.map((x) => x.result), ['MISS', 'HIT']);
});

test('CloudFront: TTL 切れは再検証(304、本体を転送しない)', async () => {
  const lab = await cf();
  const r = lab.run({ ...defaults(lab), ttl: 30, requests: '0 /a.png\n10 /a.png\n45 /a.png' });
  assert.deepEqual(r.requests.map((x) => x.result), ['MISS', 'HIT', 'REVALIDATED']);
  assert.equal(r.requests[2].edgeResult, 'RefreshHit');
  assert.ok(r.trace.some((t) => t.req === 2 && t.label.includes('304')));
  assert.equal(r.metrics.originBodies, 1);
});

test('CloudFront: 無効化は完了するまで古いキャッシュが返る', async () => {
  const lab = await cf();
  const r = lab.run({ ...defaults(lab), requests: '/a.png @0s, /a.png @60s, /a.png @90s, /a.png @200s', originUpdateAt: 50, invalidateAt: 70, invalidationDuration: 60 });
  assert.deepEqual(r.requests.map((x) => [x.result, x.stale]), [['MISS', false], ['HIT', true], ['HIT', true], ['MISS', false]]);
  assert.equal(r.metrics.stale, 2);
  assert.equal(r.ok, false);
});

test('CloudFront: OAC とバケットポリシーの不一致は 403', async () => {
  const lab = await cf();
  const r = lab.run({ ...defaults(lab), policyAllowsDistribution: false });
  assert.ok(r.requests.every((x) => x.status === 403 && x.edgeResult === 'Error'));
  assert.equal(r.blockedAt, 's3');
  const r2 = lab.run({ ...defaults(lab), useOac: false });
  assert.equal(r2.metrics.errors, 3);
});

test('CloudFront: validate エラー', async () => {
  const lab = await cf();
  assert.ok(lab.validate({ ...defaults(lab), requests: 'a.png at 0' }).length > 0);
  assert.ok(lab.validate({ ...defaults(lab), ttl: -5 }).length > 0);
  assert.equal(lab.validate(defaults(lab)).length, 0);
  assert.equal(lab.run({ ...defaults(lab), requests: '' }).ok, false);
});

test('IAM: 明示的 Deny は Allow より優先', async () => {
  const lab = await iam();
  const r = lab.run({ ...defaults(lab), denyEnabled: true, denyAction: 's3:Get*', denyResource: 'arn:aws:s3:::example-bucket/*' });
  assert.equal(r.decision, 'ExplicitDeny');
  assert.equal(r.decidedBy.statement, 'Deny 文');
  assert.equal(lab.run({ ...defaults(lab), bucketPolicy: 'deny' }).decision, 'ExplicitDeny');
});

test('IAM: 暗黙の拒否・SCP・権限境界・クロスアカウント', async () => {
  const lab = await iam();
  assert.equal(lab.run(defaults(lab)).decision, 'Allow');
  const imp = lab.run({ ...defaults(lab), allowAction: 's3:PutObject' });
  assert.equal(imp.decision, 'ImplicitDeny');
  assert.equal(imp.decidedBy.policy, '暗黙の拒否');
  const scp = lab.run({ ...defaults(lab), scpAllows: false });
  assert.equal(scp.decision, 'ImplicitDeny');
  assert.equal(scp.decidedBy.policy, 'SCP');
  assert.equal(lab.run({ ...defaults(lab), boundaryAllows: false }).decidedBy.policy, '権限境界');
  assert.equal(lab.run({ ...defaults(lab), allowAction: 's3:PutObject', bucketPolicy: 'allow' }).decision, 'Allow');
  assert.equal(lab.run({ ...defaults(lab), crossAccount: true }).decision, 'ImplicitDeny');
  assert.equal(lab.run({ ...defaults(lab), crossAccount: true, bucketPolicy: 'allow' }).decision, 'Allow');
});

test('IAM: 条件(SourceIp / SecureTransport)', async () => {
  const lab = await iam();
  const base = { ...defaults(lab), conditionKey: 'aws:SourceIp', conditionTarget: 'allow', conditionValue: '203.0.113.0/24' };
  assert.equal(lab.run({ ...base, requestValue: '203.0.113.9' }).decision, 'Allow');
  assert.equal(lab.run({ ...base, requestValue: '198.51.100.1' }).decision, 'ImplicitDeny');
  const tls = { ...defaults(lab), denyEnabled: true, conditionKey: 'aws:SecureTransport', conditionTarget: 'deny', conditionValue: 'true' };
  assert.equal(lab.run({ ...tls, requestValue: 'false' }).decision, 'ExplicitDeny');
  assert.equal(lab.run({ ...tls, requestValue: 'true' }).decision, 'Allow');
});

test('IAM: バケット ARN とオブジェクト ARN の違い', async () => {
  const lab = await iam();
  assert.equal(lab.run({ ...defaults(lab), allowResource: 'arn:aws:s3:::example-bucket' }).decision, 'ImplicitDeny');
  assert.equal(lab.run({ ...defaults(lab), action: 's3:ListBucket', resource: 'arn:aws:s3:::example-bucket', allowAction: 's3:ListBucket', allowResource: 'arn:aws:s3:::example-bucket/*' }).decision, 'ImplicitDeny');
  assert.equal(lab.run({ ...defaults(lab), action: 's3:ListBucket', resource: 'arn:aws:s3:::example-bucket', allowAction: 's3:List*', allowResource: 'arn:aws:s3:::example-bucket' }).decision, 'Allow');
});

test('IAM: validate エラー', async () => {
  const lab = await iam();
  assert.ok(lab.validate({ ...defaults(lab), resource: 's3://example-bucket/x' }).length > 0);
  assert.ok(lab.validate({ ...defaults(lab), action: 's3:Foo' }).length > 0);
  assert.ok(lab.validate({ ...defaults(lab), conditionKey: 'aws:SourceIp', conditionValue: 'abc' }).length > 0);
  assert.equal(lab.validate(defaults(lab)).length, 0);
});

test('F05: broken は失敗、正しい修復で pass、安易な修復は pass false / 減点', async () => {
  const { CASE } = await load('engine/faults/F05.js');
  const lab = await cf();
  assert.equal(CASE.lab, lab.id);
  const sc = (vals) => { const r = lab.run(vals); return { r, s: CASE.score(vals, r, CASE.broken) }; };
  const b = sc(CASE.broken);
  assert.equal(b.r.ok, false);
  assert.equal(b.s.pass, false);
  assert.ok(CASE.investigate(CASE.broken, b.r).length >= 3);
  const good = sc({ ...CASE.broken, policyAllowsDistribution: true, invalidateAt: 130, invalidationDuration: 60 });
  assert.equal(good.r.ok, true);
  assert.equal(good.s.pass, true);
  assert.equal(good.s.total, 100);
  const pub = sc({ ...CASE.broken, publicRead: true, invalidateAt: 130 });
  assert.equal(pub.r.ok, true);
  assert.equal(pub.s.pass, false);
  const ttl0 = sc({ ...CASE.broken, policyAllowsDistribution: true, ttl: 0 });
  assert.equal(ttl0.r.ok, true);
  assert.ok(ttl0.s.total < good.s.total);
  for (const s of [b.s, good.s, pub.s]) assert.equal(s.items.reduce((a, i) => a + i.max, 0), 100);
});

test('F07: broken は失敗、正しい修復で pass、全許可は pass false', async () => {
  const { CASE } = await load('engine/faults/F07.js');
  const lab = await iam();
  assert.equal(CASE.lab, lab.id);
  const sc = (vals) => { const r = lab.run(vals); return { r, s: CASE.score(vals, r, CASE.broken) }; };
  const b = sc(CASE.broken);
  assert.equal(b.r.decision, 'ExplicitDeny');
  assert.equal(b.s.pass, false);
  assert.ok(CASE.investigate(CASE.broken, b.r).length >= 3);
  // Deny の条件だけ直すと、今度は ARN の誤りで暗黙の拒否
  assert.equal(lab.run({ ...CASE.broken, conditionValue: '203.0.113.0/24' }).decision, 'ImplicitDeny');
  const good = sc({ ...CASE.broken, conditionValue: '203.0.113.0/24', allowResource: 'arn:aws:s3:::reports-bucket/*' });
  assert.equal(good.r.ok, true);
  assert.equal(good.s.pass, true);
  assert.equal(good.s.total, 100);
  const lazy = sc({ ...CASE.broken, denyEnabled: false, allowAction: 's3:*', allowResource: '*' });
  assert.equal(lazy.r.ok, true);
  assert.equal(lazy.s.pass, false);
  assert.equal(lazy.s.items.find((i) => i.label === 'セキュリティ維持').got, 0);
  const noDeny = sc({ ...CASE.broken, denyEnabled: false, allowResource: 'arn:aws:s3:::reports-bucket/*' });
  assert.equal(noDeny.s.pass, false);
});

test('決定性: 同じ入力と seed なら同じ結果', async () => {
  const { CASE: F05 } = await load('engine/faults/F05.js');
  const { CASE: F07 } = await load('engine/faults/F07.js');
  const c = await cf(), i = await iam();
  assert.deepEqual(c.run(F05.broken, { seed: 3 }), c.run(F05.broken, { seed: 3 }));
  assert.deepEqual(i.run(F07.broken, { seed: 3 }), i.run(F07.broken, { seed: 3 }));
});
