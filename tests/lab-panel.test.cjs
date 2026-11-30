// tests/lab-panel.test.cjs — 障害対応の CLI / 調査タブ名 / コスト概算 / 難易度ヒント規則
const test = require("node:test");
const assert = require("node:assert/strict");

const FAULTS = ["F01", "F03", "F04", "F05", "F07", "F10"];
const CHANGE = {
  F01: ["sg1Ports", "8443", /"FromPort": 8443/],
  F03: ["evalMin", 4, /"EvaluationPeriods": 4/],
  F04: ["visibilitySec", 777, /"VisibilityTimeout": "777"/],
  F05: ["ttl", 4321, /"DefaultTTL": 4321/],
  F07: ["conditionValue", "192.0.2.0/24", /192\.0\.2\.0\/24/],
  F10: ["peerVpcCidr", "10.9.0.0/16", /10\.9\.0\.0\/16/],
};
const load = async (p) => import(require("node:path").join(__dirname, "..", p));
const defaults = (lab) => Object.fromEntries(lab.params.map((d) => [d.key, d.default]));

async function setup(id) {
  const { CASE } = await load(`engine/faults/${id}.js`);
  const { LAB } = await load(`engine/labs/${CASE.lab}.js`);
  const values = { ...defaults(LAB), ...CASE.broken };
  return { CASE, LAB, values, result: LAB.run(values, { seed: 1 }) };
}

for (const id of FAULTS) {
  test(`${id}: cli は 2〜3 個で、現在の values を反映した文字列を返す`, async () => {
    const { CASE, LAB, values, result } = await setup(id);
    assert.ok(Array.isArray(CASE.cli) && CASE.cli.length >= 2 && CASE.cli.length <= 3);
    const outs = CASE.cli.map((c) => { assert.match(c.cmd, /^aws /); const o = c.output(values, result); assert.equal(typeof o, "string"); assert.ok(o.length > 10); return o; });
    // 設定を変えると、その値が出力に現れる
    const [k, val, re] = CHANGE[id];
    assert.ok(!outs.some((o) => re.test(o)), `${k} の変更前から ${re} が出力に含まれている`);
    const changed = { ...values, [k]: val };
    const r2 = LAB.run(changed, { seed: 1 });
    assert.ok(CASE.cli.some((c) => re.test(c.output(changed, r2))), `${k} の変更が出力に反映されない`);
  });

  test(`${id}: investigate のタブ名がケース内で一意`, async () => {
    const { CASE, values, result } = await setup(id);
    const tabs = CASE.investigate(values, result).map((p) => p.tab);
    assert.equal(new Set(tabs).size, tabs.length, tabs.join(" / "));
  });
}

test("F07: CLI の Deny 条件 CIDR は values を反映する", async () => {
  const { CASE, values, result } = await setup("F07");
  assert.match(CASE.cli[0].output(values, result), /10\.0\.0\.0\/16/);
  assert.match(CASE.cli[0].output({ ...values, conditionValue: "203.0.113.0/24" }, result), /203\.0\.113\.0\/24/);
});

for (const id of ["asg", "sqs", "cloudfront"]) {
  test(`${id}: cost の合計は items の小計の合計と一致し、単価の上書きで再計算される`, async () => {
    const { LAB } = await load(`engine/labs/${id}.js`);
    const v = defaults(LAB);
    const r = LAB.run(v, { seed: 1 });
    const c = LAB.cost(v, r);
    assert.equal(c.currency, "USD");
    assert.ok(c.items.length >= 1 && c.note && c.region);
    const sum = (x) => x.items.reduce((a, i) => a + i.subtotal, 0);
    assert.ok(Math.abs(sum(c) - c.total) < 1e-9);
    for (const it of c.items) assert.ok(Math.abs(it.qty * it.unitPrice - it.subtotal) < 1e-6);
    const k = c.items[0].key;
    const c2 = LAB.cost(v, r, { [k]: c.items[0].unitPrice * 2 });
    assert.ok(Math.abs(sum(c2) - c2.total) < 1e-9);
    if (c.items[0].qty > 0) assert.ok(c2.total > c.total);
  });
}

test("hintPolicy: 難易度ごとのヒント規則", async () => {
  // lab-panel.js はブラウザ用の import を含むが、トップレベルで DOM を触らないので読み込める
  const { hintPolicy, tabLabels } = await load("components/lab-panel.js");
  const b = hintPolicy("Beginner"), a = hintPolicy("Associate"), p = hintPolicy("Professional"), e = hintPolicy("Expert");
  assert.deepEqual([b.enabled, b.initial, b.max, b.penalty, b.hidePath], [true, 1, Infinity, 0, false]);
  assert.deepEqual([a.enabled, a.initial, a.max, a.penalty, a.hidePath], [true, 0, Infinity, 0, false]);
  assert.deepEqual([p.enabled, p.initial, p.max, p.penalty, p.hidePath], [true, 0, 2, 5, false]);
  assert.deepEqual([e.enabled, e.max, e.hidePath], [false, 0, true]);
  assert.equal(hintPolicy("Unknown").level, "Associate");
  for (const x of [a, b, p, e]) assert.ok(x.desc.length > 5);
  assert.deepEqual(tabLabels([{ tab: "設定", title: "X" }, { tab: "設定", title: "Y" }, { tab: "ログ", title: "Z" }]), ["設定: X", "設定: Y", "ログ"]);
});
