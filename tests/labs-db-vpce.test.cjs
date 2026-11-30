// DB フェイルオーバー / VPC エンドポイントの操作型ラボ(db-failover / vpce)と障害対応ケース(F06 / F09)のテスト
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {resolve} = require('node:path');
const {pathToFileURL} = require('node:url');

const root = resolve(__dirname, '..');
const load = (p) => import(pathToFileURL(resolve(root, p)).href);
const defaults = (lab) => Object.fromEntries(lab.params.map((p) => [p.key, p.default]));

function checkShape(lab, r) {
  const ids = new Set(lab.diagram.nodes.map((n) => n.id));
  for (const k of ['ok', 'summary', 'metrics', 'series', 'logs', 'trace']) assert.ok(k in r, k);
  for (const t of r.trace) { assert.ok(ids.has(t.from), t.from); assert.ok(ids.has(t.to), t.to); }
  if (r.blockedAt) assert.ok(ids.has(r.blockedAt), r.blockedAt);
}
function checkMeta(obj) {
  assert.ok(obj.limitations.length > 0);
  assert.ok(obj.sources.length > 0);
  for (const s of obj.sources) assert.match(s.url, /^https:\/\/docs\.aws\.amazon\.com\//);
}

test('db-failover: 正常(Aurora + クラスターエンドポイント)と障害なし', async () => {
  const {LAB} = await load('engine/labs/db-failover.js');
  checkMeta(LAB);
  const d = defaults(LAB);
  const r = LAB.run(d);
  checkShape(LAB, r);
  assert.equal(r.ok, true);
  assert.equal(r.metrics.failoverSec, 30);
  assert.ok(r.metrics.downtimeSec > 0 && r.metrics.downtimeSec <= 40, String(r.metrics.downtimeSec));
  assert.equal(r.metrics.failedWrites, r.metrics.downtimeSec);
  assert.equal(r.metrics.finalTarget, 'db2');
  assert.equal(r.metrics.promoted, 'reader-1');
  const none = LAB.run({...d, failure: false});
  assert.equal(none.ok, true);
  assert.equal(none.metrics.failedWrites, 0);
  // Multi-AZ DB インスタンスは DB エンドポイントがスタンバイに追従する
  const maz = LAB.run({...d, mode: 'multiaz', endpoint: 'instance'});
  checkShape(LAB, maz);
  assert.equal(maz.ok, true);
  assert.ok(maz.metrics.downtimeSec >= 60 && maz.metrics.downtimeSec <= 70);
  // リーダーなしの Aurora は復旧するが遅い
  const r0 = LAB.run({...d, readers: 0});
  assert.equal(r0.ok, true);
  assert.ok(r0.metrics.downtimeSec >= 600);
  // ティア: リーダー 1 のティアが 15 ならティア 1 の reader-2 が昇格
  assert.equal(LAB.run({...d, readers: 2, readerTier: 15}).metrics.promoted, 'reader-2');
  assert.equal(LAB.run({...d, readers: 2, readerTier: 0}).metrics.promoted, 'reader-1');
});

test('db-failover: 各失敗パターン', async () => {
  const {LAB} = await load('engine/labs/db-failover.js');
  const d = defaults(LAB);
  const base = LAB.run(d);
  // インスタンスエンドポイント直指定 → 旧インスタンスに接続し続け read-only
  const inst = LAB.run({...d, endpoint: 'instance'});
  checkShape(LAB, inst);
  assert.equal(inst.ok, false);
  assert.equal(inst.blockedAt, 'db1');
  assert.ok(inst.metrics.readOnlyErrors > 0);
  assert.equal(inst.metrics.finalTarget, 'db1');
  assert.match(inst.reason, /インスタンスエンドポイント/);
  // DNS キャッシュが長い → 再接続が遅れる
  const ttl = LAB.run({...d, dnsTtl: 300});
  assert.equal(ttl.ok, true);
  assert.ok(ttl.metrics.downtimeSec > base.metrics.downtimeSec + 200);
  assert.match(ttl.reason, /DNS キャッシュ/);
  const ttlLong = LAB.run({...d, dnsTtl: 1200});
  assert.equal(ttlLong.ok, false);
  // 再接続なし → 復旧しない
  const norc = LAB.run({...d, reconnect: false});
  assert.equal(norc.ok, false);
  assert.equal(norc.blockedAt, 'app');
  assert.match(norc.reason, /再接続/);
  // シングル AZ → フェイルオーバー先なし
  const single = LAB.run({...d, mode: 'single', endpoint: 'instance'});
  assert.equal(single.ok, false);
  assert.equal(single.metrics.failoverSec, null);
  // リーダーエンドポイントに書き込み → read-only
  const reader = LAB.run({...d, endpoint: 'reader', failure: false});
  assert.equal(reader.ok, false);
  assert.ok(reader.metrics.readOnlyErrors > 0);
  // SG で 3306 を許可していない
  const sg = LAB.run({...d, sgAllowApp: false});
  checkShape(LAB, sg);
  assert.equal(sg.blockedAt, 'sg');
  assert.equal(sg.metrics.okWrites, 0);
});

test('db-failover: validate', async () => {
  const {LAB} = await load('engine/labs/db-failover.js');
  const d = defaults(LAB);
  assert.deepEqual(LAB.validate(d), []);
  assert.ok(LAB.validate({...d, mode: 'multiaz', endpoint: 'cluster'}).length > 0);
  assert.ok(LAB.validate({...d, endpoint: 'reader', readers: 0}).length > 0);
  const bad = LAB.run({...d, mode: 'single', endpoint: 'reader'});
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.length > 0);
  assert.ok(LAB.run({...d, dnsTtl: -1}).errors.length > 0);
});

test('vpce: 正常(ゲートウェイ型 / インターフェイス型)', async () => {
  const {LAB} = await load('engine/labs/vpce.js');
  checkMeta(LAB);
  const d = defaults(LAB);
  const gw = LAB.run(d);
  checkShape(LAB, gw);
  assert.equal(gw.ok, true);
  assert.equal(gw.metrics.viaEndpoint, true);
  assert.equal(gw.metrics.path, 'gateway');
  assert.equal(gw.metrics.sgApplies, false);
  // ゲートウェイ型に SG は無い: SG の設定は結果に影響しない
  assert.equal(LAB.run({...d, epSg: 'none', privateDns: false}).ok, true);
  const itf = LAB.run({...d, epType: 'interface'});
  checkShape(LAB, itf);
  assert.equal(itf.ok, true);
  assert.equal(itf.metrics.path, 'interface');
  assert.equal(itf.metrics.resolvedIp, '10.0.1.200');
  // インターフェイス型はルートテーブル関連付けを使わない
  assert.equal(LAB.run({...d, epType: 'interface', rtAssociated: false}).ok, true);
});

test('vpce: 各失敗パターン', async () => {
  const {LAB} = await load('engine/labs/vpce.js');
  const d = defaults(LAB);
  const noRt = LAB.run({...d, rtAssociated: false});
  checkShape(LAB, noRt);
  assert.equal(noRt.ok, false);
  assert.equal(noRt.blockedAt, 'rt');
  // NAT があれば届くがエンドポイント経由ではない
  const nat = LAB.run({...d, rtAssociated: false, nat: true});
  assert.equal(nat.ok, true);
  assert.equal(nat.metrics.viaEndpoint, false);
  assert.equal(nat.metrics.path, 'nat');
  const noDns = LAB.run({...d, epType: 'interface', privateDns: false});
  assert.equal(noDns.ok, false);
  assert.equal(noDns.blockedAt, 'rt');
  assert.equal(noDns.metrics.resolvedIp, '52.219.0.10');
  const noSg = LAB.run({...d, epType: 'interface', epSg: 'none'});
  checkShape(LAB, noSg);
  assert.equal(noSg.blockedAt, 'vpce');
  assert.equal(noSg.metrics.symptom, 'タイムアウト');
  // ポリシー: 別バケット / 明示的 Deny
  const other = LAB.run({...d, bucket: 'logs-bucket'});
  assert.equal(other.blockedAt, 'vpce');
  assert.equal(other.metrics.symptom, '403 AccessDenied');
  const deny = LAB.run({...d, policyAllow: '*', policyDeny: 'app-data-bucket'});
  assert.equal(deny.ok, false);
  assert.match(deny.reason, /Deny/);
  assert.equal(LAB.run({...d, epType: 'interface', policyAllow: 'other-bucket'}).ok, false);
});

test('vpce: validate', async () => {
  const {LAB} = await load('engine/labs/vpce.js');
  const d = defaults(LAB);
  assert.deepEqual(LAB.validate(d), []);
  assert.ok(LAB.validate({...d, bucket: 'Bad_Bucket'}).length > 0);
  assert.ok(LAB.validate({...d, policyAllow: 'x'}).length > 0);
  assert.deepEqual(LAB.validate({...d, policyAllow: '*'}), []);
  const bad = LAB.run({...d, epType: 'other'});
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.length > 0);
});

async function checkCase(id, labPath) {
  const {CASE} = await load(`engine/faults/${id}.js`);
  const {LAB} = await load(labPath);
  checkMeta(LAB);
  assert.equal(CASE.lab, LAB.id);
  assert.ok(CASE.hints.length >= 2);
  for (const k of ['cause', 'fix', 'prevent']) assert.ok(CASE.explanation[k]);
  const br = LAB.run(CASE.broken);
  assert.equal(br.ok, false, `${id} broken は失敗する`);
  const tabs = CASE.investigate(CASE.broken, br).map((t) => t.tab);
  assert.equal(new Set(tabs).size, tabs.length, 'タブ名が重複しない');
  for (const c of CASE.cli || []) { assert.ok(c.cmd); assert.equal(typeof c.output(CASE.broken, br), 'string'); }
  const s = CASE.score(CASE.broken, br, CASE.broken);
  assert.equal(s.pass, false);
  assert.equal(s.items.reduce((a, i) => a + i.max, 0), 100);
  return {CASE, LAB};
}

test('F06: broken で失敗・正しい修復で pass・安易な修復で pass false', async () => {
  const {CASE, LAB} = await checkCase('F06', 'engine/labs/db-failover.js');
  const fixed = {...CASE.broken, endpoint: 'cluster', dnsTtl: 5};
  const s = CASE.score(fixed, LAB.run(fixed), CASE.broken);
  assert.equal(s.pass, true);
  assert.equal(s.total, 100);
  // 片方だけ直しても要件(60 秒以内)を満たさない
  const half = {...CASE.broken, endpoint: 'cluster'};
  assert.equal(CASE.score(half, LAB.run(half), CASE.broken).pass, false);
  // DB の SG を 0.0.0.0/0 に開けても直らないし pass しない
  const world = {...fixed, sgWorld: true};
  const sw = CASE.score(world, LAB.run(world), CASE.broken);
  assert.equal(sw.pass, false);
  // 障害を止めて「直った」ことにはできない
  const noFail = {...CASE.broken, failure: false};
  assert.equal(CASE.score(noFail, LAB.run(noFail), CASE.broken).pass, false);
  // 冗長構成をやめる
  const single = {...fixed, mode: 'single', endpoint: 'instance'};
  assert.equal(CASE.score(single, LAB.run(single), CASE.broken).pass, false);
});

test('F09: broken で失敗・正しい修復で pass・安易な修復で pass false', async () => {
  const {CASE, LAB} = await checkCase('F09', 'engine/labs/vpce.js');
  const fixed = {...CASE.broken, privateDns: true, epSg: 'client-sg'};
  const s = CASE.score(fixed, LAB.run(fixed), CASE.broken);
  assert.equal(s.pass, true);
  assert.equal(s.total, 100);
  // ゲートウェイ型に切り替えても有効
  const gw = {...CASE.broken, epType: 'gateway', rtAssociated: true};
  assert.equal(CASE.score(gw, LAB.run(gw), CASE.broken).pass, true);
  // NAT 経由のインターネット通信で回避
  const nat = {...CASE.broken, nat: true};
  const rn = LAB.run(nat);
  assert.equal(rn.ok, true);
  assert.equal(CASE.score(nat, rn, CASE.broken).pass, false);
  // エンドポイントポリシーを * で全許可
  const all = {...fixed, policyAllow: '*'};
  const sa = CASE.score(all, LAB.run(all), CASE.broken);
  assert.equal(sa.pass, false);
  assert.ok(sa.total < 100);
  // SG を 0.0.0.0/0 に開けると減点
  const world = {...CASE.broken, privateDns: true, epSg: 'world'};
  assert.ok(CASE.score(world, LAB.run(world), CASE.broken).total < 100);
  // 片方だけでは直らない
  const half = {...CASE.broken, privateDns: true};
  assert.equal(CASE.score(half, LAB.run(half), CASE.broken).pass, false);
});

test('決定性: 同じ設定と seed なら同じ結果', async () => {
  for (const p of ['engine/labs/db-failover.js', 'engine/labs/vpce.js']) {
    const {LAB} = await load(p);
    const d = defaults(LAB);
    for (const preset of LAB.presets) {
      const a = LAB.run({...d, ...preset.values}, {seed: 7});
      const b = LAB.run({...d, ...preset.values}, {seed: 7});
      assert.deepEqual(a, b);
    }
  }
});
