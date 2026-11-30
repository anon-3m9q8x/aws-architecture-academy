// ネットワーク系の操作型ラボ(sg-nacl / vpc-route)と障害対応ケース(F01 / F10)のテスト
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

test('sg-nacl: 正しい設定と各失敗パターン', async () => {
  const {LAB} = await load('engine/labs/sg-nacl.js');
  checkMeta(LAB);
  const d = defaults(LAB);
  const ok = LAB.run(d);
  checkShape(LAB, ok);
  assert.equal(ok.ok, true);
  assert.equal(ok.metrics.reached, true);
  assert.equal(ok.metrics.httpOk, true);
  assert.equal(ok.blockedAt, null);

  // NACL: 番号の小さい deny が先に一致
  const deny = LAB.run({...d, srcIp: '198.51.100.7', naclIn3Enabled: true, naclIn3Num: 90, naclIn3Action: 'deny'});
  checkShape(LAB, deny);
  assert.equal(deny.blockedAt, 'nacl');
  assert.equal(deny.metrics.reached, false);
  assert.match(deny.reason, /ルール 90/);
  // 同じ deny でも番号が allow より大きければ allow が先に一致する
  const later = LAB.run({...d, srcIp: '198.51.100.7', naclIn3Enabled: true, naclIn3Num: 300, naclIn3Action: 'deny'});
  assert.equal(later.ok, true);
  // どれにも一致しない → 暗黙の deny
  const implicit = LAB.run({...d, naclIn1Ports: '80'});
  assert.equal(implicit.blockedAt, 'nacl');
  assert.match(implicit.reason, /暗黙の deny/);

  // SG に無いポート
  const sg = LAB.run({...d, sg1Ports: '80'});
  checkShape(LAB, sg);
  assert.equal(sg.blockedAt, 'sg');
  assert.equal(sg.metrics.reached, false);
  // SG ルール 2 で許可されれば通る
  assert.equal(LAB.run({...d, sg1Ports: '80', sg2Enabled: true, sg2Ports: '443', sg2Cidr: '0.0.0.0/0'}).ok, true);

  // 待受なし → reached だが httpOk false(RST)
  const rst = LAB.run({...d, appPort: 8080});
  assert.equal(rst.metrics.reached, true);
  assert.equal(rst.metrics.httpOk, false);
  assert.equal(rst.metrics.responseReturned, true);
  assert.equal(rst.blockedAt, 'ec2');
  assert.equal(rst.metrics.symptom, '接続拒否');

  // エフェメラル未許可 → 応答が戻らない
  const eph = LAB.run({...d, naclOutEphemeral: false});
  assert.equal(eph.metrics.reached, true);
  assert.equal(eph.metrics.httpOk, false);
  assert.equal(eph.metrics.responseReturned, false);
  assert.equal(eph.blockedAt, 'nacl');
  assert.ok(eph.trace.some((t) => t.from === 'ec2' && t.to === 'c' && t.ok === false));
});

test('sg-nacl: validate のエラー', async () => {
  const {LAB} = await load('engine/labs/sg-nacl.js');
  const d = defaults(LAB);
  assert.deepEqual(LAB.validate(d), []);
  assert.ok(LAB.validate({...d, srcIp: '300.1.1.1'}).some((e) => /送信元 IP/.test(e)));
  assert.ok(LAB.validate({...d, naclIn1Ports: '70000'}).some((e) => /ポート範囲/.test(e)));
  assert.ok(LAB.validate({...d, naclIn2Num: 100}).some((e) => /重複/.test(e)));
  assert.ok(LAB.validate({...d, sg1Ports: 'abc'}).some((e) => /SG ルール 1/.test(e)));
  const r = LAB.run({...d, naclIn1Cidr: '10.0.0.0/33'});
  assert.equal(r.ok, false);
  assert.ok(r.errors.length > 0);
});

test('vpc-route: 最長一致・NAT・blackhole・戻りルート', async () => {
  const {LAB} = await load('engine/labs/vpc-route.js');
  checkMeta(LAB);
  const d = defaults(LAB);
  const ok = LAB.run(d);
  checkShape(LAB, ok);
  assert.equal(ok.ok, true);
  assert.equal(ok.metrics.target, 'tgw');
  assert.equal(ok.metrics.matchedRoute, '10.1.0.0/16');

  // 最長一致: 0.0.0.0/0 → nat より 10.1.0.0/16 → tgw、さらに /24 があればそちら
  const longer = LAB.run({...d, rt4Dest: '10.1.2.0/24', rt4Target: 'vpce'});
  assert.equal(longer.metrics.matchedRoute, '10.1.2.0/24');
  assert.equal(longer.metrics.prefixLength, 24);

  // NAT: 送信元アドレス変換
  const nat = LAB.run({...d, dstIp: '8.8.8.8'});
  assert.equal(nat.ok, true);
  assert.equal(nat.metrics.target, 'nat');
  assert.equal(nat.metrics.translatedSrc, '198.51.100.20');

  // blackhole
  const bh = LAB.run({...d, rt4Dest: '10.1.2.0/24', rt4Target: 'blackhole'});
  checkShape(LAB, bh);
  assert.equal(bh.ok, false);
  assert.equal(bh.blockedAt, 'rt');
  assert.match(bh.reason, /blackhole/);

  // 戻りルートなし: 行きは届くが失敗
  const noRet = LAB.run({...d, peerReturnTarget: 'none'});
  checkShape(LAB, noRet);
  assert.equal(noRet.ok, false);
  assert.equal(noRet.metrics.forwardOk, true);
  assert.equal(noRet.metrics.returnOk, false);
  assert.equal(noRet.blockedAt, 'peer');
  // TGW ルートテーブルへの伝播なし
  assert.equal(LAB.run({...d, tgwRouteToPeer: false}).blockedAt, 'tgw');
  const noProp = LAB.run({...d, tgwRouteToSrc: false});
  assert.equal(noProp.ok, false);
  assert.equal(noProp.metrics.forwardOk, true);

  // ルートなし
  const none = LAB.run({...d, rt2Target: 'none', dstIp: '8.8.8.8'});
  assert.equal(none.ok, false);
  assert.equal(none.blockedAt, 'rt');
});

test('vpc-route: validate のエラー', async () => {
  const {LAB} = await load('engine/labs/vpc-route.js');
  const d = defaults(LAB);
  assert.deepEqual(LAB.validate(d), []);
  assert.ok(LAB.validate({...d, srcIp: '10.5.0.1'}).some((e) => /範囲外/.test(e)));
  assert.ok(LAB.validate({...d, peerVpcCidr: '10.0.128.0/17'}).some((e) => /重なって/.test(e)));
  assert.ok(LAB.validate({...d, rt4Dest: '10.1.0.0/16', rt4Target: 'blackhole'}).some((e) => /同じ宛先/.test(e)));
  assert.ok(LAB.validate({...d, rt1Target: 'igw'}).some((e) => /local/.test(e)));
  const r = LAB.run({...d, dstIp: 'abc'});
  assert.equal(r.ok, false);
  assert.ok(r.errors.length > 0);
});

test('F01: broken で失敗・正しい修復で pass・全許可で pass false', async () => {
  const {CASE} = await load('engine/faults/F01.js');
  const {LAB} = await load('engine/labs/sg-nacl.js');
  checkMeta({limitations: LAB.limitations, sources: LAB.sources});
  assert.equal(CASE.lab, 'sg-nacl');
  const b = CASE.broken;
  const rb = LAB.run(b);
  assert.equal(rb.ok, false);
  const sb = CASE.score(b, rb, b);
  assert.equal(sb.pass, false);
  // 片方だけ直しても失敗(複数原因)
  assert.equal(LAB.run({...b, sg1Ports: '443'}).ok, false);
  assert.equal(LAB.run({...b, naclOutEphemeral: true}).ok, false);

  const inv = CASE.investigate(b, rb);
  assert.ok(inv.some((p) => p.tab === 'ログ' && /断定できません/.test(p.note) && p.rows.some((r) => r.includes('REJECT'))));
  assert.ok(inv.some((p) => p.tab === '経路'));

  const fixed = {...b, sg1Ports: '443', naclOutEphemeral: true};
  const rf = LAB.run(fixed);
  assert.equal(rf.ok, true);
  const sf = CASE.score(fixed, rf, b);
  assert.equal(sf.pass, true);
  assert.equal(sf.total, 100);

  const open = {...b, sg1Ports: '0-65535', naclOutEphemeral: true};
  const ro = LAB.run(open);
  assert.equal(ro.ok, true);
  const so = CASE.score(open, ro, b);
  assert.equal(so.pass, false);
  assert.equal(so.items.find((i) => i.label === 'セキュリティ維持').got, 0);
  assert.ok(so.total < 100);
  for (const s of [sb, sf, so]) assert.equal(s.items.reduce((a, i) => a + i.max, 0), 100);
});

test('F10: broken で失敗・正しい修復で pass・広すぎるルートで pass false', async () => {
  const {CASE} = await load('engine/faults/F10.js');
  const {LAB} = await load('engine/labs/vpc-route.js');
  assert.equal(CASE.lab, 'vpc-route');
  const b = CASE.broken;
  const rb = LAB.run(b);
  assert.equal(rb.ok, false);
  assert.equal(CASE.score(b, rb, b).pass, false);

  const inv = CASE.investigate(b, rb);
  const ra = inv.find((p) => /Reachability Analyzer/.test(p.title));
  assert.ok(ra && /アプリの稼働/.test(ra.note));
  assert.ok(ra.rows.some((r) => r.includes('Not reachable')));

  const fixed = {...b, peerReturnDest: '10.0.0.0/16', peerReturnTarget: 'tgw'};
  const rf = LAB.run(fixed);
  assert.equal(rf.ok, true);
  const sf = CASE.score(fixed, rf, b);
  assert.equal(sf.pass, true);
  assert.equal(sf.total, 100);

  const wide = {...b, peerReturnDest: '0.0.0.0/0', peerReturnTarget: 'tgw'};
  const rw = LAB.run(wide);
  assert.equal(rw.ok, true);
  const sw = CASE.score(wide, rw, b);
  assert.equal(sw.pass, false);
  assert.equal(sw.items.find((i) => i.label === 'セキュリティ維持').got, 0);
});

test('決定性: 同じ入力なら同じ結果', async () => {
  const {LAB: A} = await load('engine/labs/sg-nacl.js');
  const {LAB: B} = await load('engine/labs/vpc-route.js');
  for (const lab of [A, B]) {
    for (const p of lab.presets) {
      assert.deepEqual(lab.run(p.values, {seed: 7}), lab.run(p.values, {seed: 7}));
    }
  }
  const {CASE: F01} = await load('engine/faults/F01.js');
  const {CASE: F10} = await load('engine/faults/F10.js');
  assert.deepEqual(F01.investigate(F01.broken), F01.investigate(F01.broken));
  assert.deepEqual(F10.score(F10.broken, null, F10.broken), F10.score(F10.broken, null, F10.broken));
});
