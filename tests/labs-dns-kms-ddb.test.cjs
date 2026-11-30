// Route 53 / KMS / DynamoDB 操作型ラボと障害対応ケース F11 / F12 / F13 のテスト
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.join(__dirname, '..');
const load = (f) => import(pathToFileURL(path.join(root, f)).href);
const lab = async (id) => (await load(`engine/labs/${id}.js`)).LAB;
const defaults = (l) => Object.fromEntries(l.params.map((p) => [p.key, p.default]));

test('ラボの形式: limitations / sources / diagram と trace の node id', async () => {
  for (const id of ['route53', 'kms', 'dynamodb']) {
    const l = await lab(id);
    assert.equal(l.id, id);
    assert.ok(l.limitations.length > 0);
    assert.ok(l.sources.length > 0 && l.sources.every((s) => s.url.startsWith('https://docs.aws.amazon.com/')));
    assert.equal(l.validate(defaults(l)).length, 0);
    const ids = new Set(l.diagram.nodes.map((n) => n.id));
    const r = l.run(defaults(l));
    assert.equal(r.ok, true, `${id}: ${r.reason}`);
    assert.ok(r.trace.length > 0 && r.logs.length > 0);
    for (const t of r.trace) assert.ok(ids.has(t.from) && ids.has(t.to), `${id}: ${t.from}->${t.to}`);
  }
});

test('Route 53: TTL が長いとキャッシュが古い応答を返す', async () => {
  const l = await lab('route53');
  const r = l.run({ ...defaults(l), ttl: 3600 });
  assert.equal(r.ok, false);
  assert.ok(r.metrics.staleAnswers > 0);
  assert.equal(r.blockedAt, 'resolver');
  // キャッシュを無効にすれば同じ TTL でも切り替わる
  assert.equal(l.run({ ...defaults(l), ttl: 3600, resolverCache: false }).ok, true);
  // 正常系: 障害後に切り替わり、セカンダリへ到達
  const ok = l.run(defaults(l));
  assert.ok(ok.queries.some((q) => q.endpoint === 'secondary' && q.success));
  assert.ok(ok.queries.filter((q) => q.t < 120).every((q) => q.endpoint === 'primary'));
});

test('Route 53: ヘルスチェック未関連付け・シンプル・監視対象違い・パス不一致', async () => {
  const l = await lab('route53');
  const noHc = l.run({ ...defaults(l), healthCheckAssociated: false });
  assert.equal(noHc.ok, false);
  assert.ok(noHc.queries.every((q) => q.endpoint === 'primary'));
  assert.equal(l.run({ ...defaults(l), routing: 'simple' }).ok, false);
  assert.equal(l.run({ ...defaults(l), hcTarget: 'secondary' }).ok, false);
  const path404 = l.run({ ...defaults(l), hcPath: '/healthz' });
  assert.equal(path404.ok, false);
  assert.equal(path404.metrics.falseFailover, 1);
  assert.equal(path404.healthCheckConfigOk, false);
  // 加重: 重み 0 のプライマリは返さない
  const w = l.run({ ...defaults(l), routing: 'weighted', weightPrimary: 0, weightSecondary: 10 });
  assert.ok(w.queries.every((q) => q.endpoint === 'secondary'));
  // エイリアスは TTL 60 に固定
  assert.equal(l.run({ ...defaults(l), recordType: 'ALIAS', recordName: 'apex', ttl: 3600 }).metrics.effectiveTtl, 60);
});

test('Route 53: validate(CNAME はゾーン頂点に置けない ほか)', async () => {
  const l = await lab('route53');
  assert.ok(l.validate({ ...defaults(l), recordType: 'CNAME', recordName: 'apex' }).some((e) => e.includes('ゾーン頂点')));
  assert.equal(l.validate({ ...defaults(l), recordType: 'CNAME', recordName: 'www' }).length, 0);
  assert.ok(l.validate({ ...defaults(l), hcPath: 'health' }).length > 0);
  assert.ok(l.validate({ ...defaults(l), routing: 'weighted', weightPrimary: 0, weightSecondary: 0 }).length > 0);
  assert.ok(l.validate({ ...defaults(l), ttl: -1 }).length > 0);
  assert.equal(l.run({ ...defaults(l), recordType: 'CNAME', recordName: 'apex' }).ok, false);
});

test('KMS: エンベロープ暗号化の流れと各失敗パターン', async () => {
  const l = await lab('kms');
  const ok = l.run(defaults(l));
  assert.deepEqual(ok.steps.map((s) => s.step), ['GenerateDataKey', '暗号化して保存', 'Decrypt(新規データ)', 'Decrypt(既存データ)']);
  assert.ok(ok.trace.some((t) => t.from === 'app' && t.to === 's3' && t.label.includes('暗号化済みデータキー')));
  const cases = [
    [{ keyPolicyAllowsIam: false }, 'AccessDeniedException', 'kms'],
    [{ iamDecrypt: false }, 'AccessDeniedException', 'iam'],
    [{ iamResource: 'otherKey' }, 'AccessDeniedException', 'iam'],
    [{ keyState: 'Disabled' }, 'DisabledException', 'kms'],
    [{ keyState: 'PendingDeletion' }, 'KMSInvalidStateException', 'kms'],
    [{ encContextDecrypt: 'app=other' }, 'InvalidCiphertextException', 'kms'],
    [{ clientRegion: 'us-east-1' }, 'NotFoundException', 'kms'],
  ];
  for (const [o, err, at] of cases) {
    const r = l.run({ ...defaults(l), ...o });
    assert.equal(r.ok, false, JSON.stringify(o));
    assert.equal(r.error, err, JSON.stringify(o));
    assert.equal(r.blockedAt, at, JSON.stringify(o));
  }
  // 暗号化コンテキストは順序を問わない
  assert.equal(l.run({ ...defaults(l), encContextEncrypt: 'a=1,b=2', encContextDecrypt: 'b=2, a=1' }).ok, true);
  // グラント・キーポリシーでの直接許可
  assert.equal(l.run({ ...defaults(l), keyPolicyAllowsIam: false, grantOps: 'both' }).ok, true);
  assert.equal(l.run({ ...defaults(l), keyPolicyAllowsIam: false, grantOps: 'Decrypt' }).ok, false);
  assert.equal(l.run({ ...defaults(l), keyPolicyAllowsIam: false, keyPolicyDirectRole: true }).ok, true);
  // 作り直したキーでは既存データが復号できない
  const re = l.run({ ...defaults(l), recreateKey: true });
  assert.equal(re.ok, false);
  assert.equal(re.metrics.decryptedNew, 1);
  assert.equal(re.metrics.decryptedLegacy, 0);
});

test('KMS: validate', async () => {
  const l = await lab('kms');
  assert.ok(l.validate({ ...defaults(l), encContextEncrypt: 'app' }).length > 0);
  assert.ok(l.validate({ ...defaults(l), keyState: 'Foo' }).length > 0);
  assert.ok(l.validate({ ...defaults(l), recreateKey: true, keyState: 'Disabled' }).length > 0);
  assert.equal(l.validate({ ...defaults(l), encContextEncrypt: '', encContextDecrypt: '' }).length, 0);
});

test('DynamoDB: ホットキーはテーブル容量が足りてもスロットリング', async () => {
  const l = await lab('dynamodb');
  const r = l.run({ ...defaults(l), writeRate: 1500, wcu: 3000, hotKeyPct: 70 });
  assert.equal(r.ok, false);
  assert.ok(r.metrics.hotThrottled > 0);
  assert.equal(r.blockedAt, 'phot');
  // 分散すれば同じ容量で成功
  const s = l.run({ ...defaults(l), writeRate: 1500, wcu: 2000, hotKeyPct: 30 });
  assert.equal(s.ok, true);
  assert.equal(s.metrics.throttled, 0);
});

test('DynamoDB: 容量不足・再試行・オンデマンド・Auto Scaling', async () => {
  const l = await lab('dynamodb');
  const noRetry = l.run({ ...defaults(l), writeRate: 1200, wcu: 1000, hotKeyPct: 0, maxRetries: 0 });
  assert.equal(noRetry.ok, false);
  assert.equal(noRetry.metrics.retries, 0);
  assert.equal(noRetry.metrics.failed, noRetry.metrics.throttled);
  const retry = l.run({ ...defaults(l), writeRate: 1200, wcu: 1000, hotKeyPct: 0, maxRetries: 3 });
  assert.ok(retry.metrics.retries > 0);
  assert.ok(retry.metrics.failed < noRetry.metrics.failed);
  assert.equal(l.run({ ...defaults(l), writeRate: 1200, capacityMode: 'on-demand', hotKeyPct: 0 }).ok, true);
  const as = l.run({ ...defaults(l), writeRate: 1200, wcu: 1000, hotKeyPct: 0, autoScaling: true, maxRetries: 5 });
  assert.ok(as.metrics.finalWcu > 1000);
  assert.equal(as.metrics.lastMinuteThrottles, 0);
  assert.ok(as.logs.some((x) => x.source === 'as'));
  // 一時的な超過は再試行で吸収できる(小さな超過)
  const small = l.run({ ...defaults(l), writeRate: 1020, wcu: 1000, hotKeyPct: 0, maxRetries: 3, autoScaling: true, maxCapacity: 2000 });
  assert.ok(small.metrics.throttled > 0);
});

test('DynamoDB: validate', async () => {
  const l = await lab('dynamodb');
  assert.ok(l.validate({ ...defaults(l), capacityMode: 'on-demand', autoScaling: true }).length > 0);
  assert.ok(l.validate({ ...defaults(l), autoScaling: true, maxCapacity: 10 }).length > 0);
  assert.ok(l.validate({ ...defaults(l), hotKeyPct: 120 }).length > 0);
  assert.equal(l.run({ ...defaults(l), rcu: 0 }).ok, false);
});

const faults = [
  { id: 'F11', lab: 'route53',
    good: { healthCheckAssociated: true, hcPath: '/health', ttl: 60 },
    lazy: [{ routing: 'weighted', weightPrimary: 0, weightSecondary: 1, ttl: 60 }, { primaryFailAt: -1 }],
    deduct: { healthCheckAssociated: true, hcPath: '/health', ttl: 0 } },
  { id: 'F12', lab: 'kms',
    good: { keyPolicyAllowsIam: true, iamDecrypt: true },
    lazy: [{ keyPolicyPrincipalStar: true }, { recreateKey: true, iamDecrypt: true }],
    deduct: { keyPolicyAllowsIam: true, iamDecrypt: true, iamResource: '*' } },
  { id: 'F13', lab: 'dynamodb',
    good: { hotKeyPct: 30, wcu: 2000, maxRetries: 3 },
    lazy: [{ wcu: 40000, hotKeyPct: 30, maxRetries: 3 }, { writeRate: 500, maxRetries: 3 }, { hotKeyPct: 30, wcu: 2000 }],
    deduct: null },
];

for (const f of faults) {
  test(`${f.id}: broken は失敗、正しい修復で pass、安易な修復は pass false / 減点、配点 100`, async () => {
    const { CASE } = await load(`engine/faults/${f.id}.js`);
    const l = await lab(f.lab);
    assert.equal(CASE.id, f.id);
    assert.equal(CASE.lab, l.id);
    assert.ok(CASE.requirements.length && CASE.hints.length && CASE.explanation.cause && CASE.explanation.fix);
    const sc = (vals) => { const r = l.run(vals); return { r, s: CASE.score(vals, r, CASE.broken) }; };
    const b = sc(CASE.broken);
    assert.equal(b.r.ok, false);
    assert.equal(b.s.pass, false);
    const inv = CASE.investigate(CASE.broken, b.r);
    assert.ok(inv.length >= 3);
    const tabs = inv.map((x) => x.tab);
    assert.equal(new Set(tabs).size, tabs.length, `タブ名の重複: ${tabs}`);
    for (const c of CASE.cli || []) { assert.ok(c.cmd.startsWith('aws ') || c.cmd.startsWith('dig ')); assert.equal(typeof c.output(CASE.broken, b.r), 'string'); }
    const good = sc({ ...CASE.broken, ...f.good });
    assert.equal(good.r.ok, true, good.r.reason);
    assert.equal(good.s.pass, true, good.s.feedback);
    assert.equal(good.s.total, 100);
    const all = [b.s, good.s];
    for (const lz of f.lazy) {
      const x = sc({ ...CASE.broken, ...lz });
      assert.equal(x.s.pass, false, JSON.stringify(lz));
      assert.ok(x.s.total < 100);
      all.push(x.s);
    }
    if (f.deduct) {
      const d = sc({ ...CASE.broken, ...f.deduct });
      assert.equal(d.r.ok, true);
      assert.ok(d.s.total < good.s.total);
      all.push(d.s);
    }
    for (const s of all) {
      assert.equal(s.items.reduce((a, i) => a + i.max, 0), 100);
      assert.deepEqual(s.items.map((i) => i.max), [40, 20, 20, 10, 10]);
    }
  });
}

test('決定性: 同じ入力と seed なら同じ結果', async () => {
  for (const f of faults) {
    const { CASE } = await load(`engine/faults/${f.id}.js`);
    const l = await lab(f.lab);
    assert.deepEqual(l.run(CASE.broken, { seed: 7 }), l.run(CASE.broken, { seed: 7 }));
    assert.deepEqual(l.run({ ...CASE.broken, ...f.good }, { seed: 7 }), l.run({ ...CASE.broken, ...f.good }, { seed: 7 }));
  }
  const r = await lab('route53');
  const w = { ...defaults(r), routing: 'weighted', weightPrimary: 50, weightSecondary: 50, ttl: 0 };
  assert.deepEqual(r.run(w, { seed: 3 }).queries, r.run(w, { seed: 3 }).queries);
});
