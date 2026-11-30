// 回答速度の評価(speed.js)のテスト: node --test tests/speed.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const load = () => import(pathToFileURL(path.join(__dirname, "..", "speed.js")).href);

const TABLE = {
  CLF: [30, 60, 90, 150], AIF: [30, 60, 90, 150],
  AIB: [45, 90, 135, 210],
  SAA: [45, 90, 135, 210], DVA: [45, 90, 135, 210], SOA: [45, 90, 135, 210], DEA: [45, 90, 135, 210], MLA: [45, 90, 135, 210],
  SAP: [60, 120, 180, 270], DOP: [60, 120, 180, 270], AIP: [60, 120, 180, 270],
  ANS: [60, 135, 195, 300], SCS: [60, 135, 195, 300],
};

test("全 13 資格 × 4 列の目標時間", async () => {
  const { targetMs, SPEED_TIERS } = await load();
  assert.equal(Object.keys(TABLE).length, 13);
  for (const [fam, row] of Object.entries(TABLE))
    SPEED_TIERS.forEach((t, i) => {
      assert.equal(targetMs(fam, t), row[i] * 1000, `${fam} ${t}`);
      assert.equal(targetMs(`${fam}-C01`, t), row[i] * 1000, `${fam}-C01 ${t}`);
    });
});

test("tierOf: 難易度 1〜3 と上級", async () => {
  const { tierOf } = await load();
  assert.equal(tierOf(1), "basic");
  assert.equal(tierOf(2), "standard");
  assert.equal(tierOf(3), "advanced");
  assert.equal(tierOf(3, true), "expert");
});

test("境界値 50/75/100/150% とその直後", async () => {
  const { gradeOf } = await load();
  const cases = [[50, "S"], [50.0001, "A"], [75, "A"], [75.0001, "B"], [100, "B"], [100.0001, "C"], [150, "C"], [150.0001, "D"], [0, "S"], [500, "D"]];
  for (const [r, g] of cases) assert.equal(gradeOf(r), g, `${r}%`);
  assert.equal(gradeOf(null), null);
});

test("SAP 応用 130 秒 = 72.2% A", async () => {
  const { targetMs, evaluate } = await load();
  const ev = evaluate(130000, targetMs("SAP-C03", "advanced"), true);
  assert.equal(ev.target, 180000);
  assert.equal(ev.ratioText, "72.2%");
  assert.equal(ev.grade, "A");
  assert.equal(ev.diffMs, 50000);
  assert.equal(ev.advice, "良好");
});

test("SAP の評価上限表", async () => {
  const { targetMs, SPEED_TIERS, evaluate } = await load();
  const upper = { S: [30, 60, 90, 135], A: [45, 90, 135, 202.5], B: [60, 120, 180, 270], C: [90, 180, 270, 405] };
  const next = { S: "A", A: "B", B: "C", C: "D" };
  for (const [g, row] of Object.entries(upper))
    SPEED_TIERS.forEach((t, i) => {
      const target = targetMs("SAP", t);
      assert.equal(evaluate(row[i] * 1000, target).grade, g, `${g} ${t} ${row[i]}s`);
      assert.equal(evaluate(row[i] * 1000 + 1, target).grade, next[g], `${g} ${t} +1ms`);
    });
});

test("複数選択の補正", async () => {
  const { targetMs, MULTI_FACTOR } = await load();
  assert.equal(MULTI_FACTOR, 1.25);
  assert.equal(targetMs("SAA", "standard", { multi: true }), 90000);
  assert.equal(targetMs("SAA", "standard", { multi: true, multiAdjust: true }), 112500);
  assert.equal(targetMs("SAA", "standard", { multi: false, multiAdjust: true }), 90000);
});

test("サービス知識(資格なし)は対象外", async () => {
  const { targetMs, evaluate } = await load();
  assert.equal(targetMs(null, "basic"), null);
  assert.equal(targetMs("", "standard"), null);
  assert.equal(targetMs("XYZ", "standard"), null);
  assert.equal(evaluate(10000, null, true), null);
});

test("aggregate", async () => {
  const { aggregate } = await load();
  const a = aggregate([
    { ms: 30000, target: 60000, correct: true }, // 50% S
    { ms: 60000, target: 60000, correct: false }, // 100% B
    { ms: 120000, target: 60000, correct: true }, // 200% D
    { ms: 20000, target: null, correct: true }, // 速度は除外
  ]);
  assert.equal(a.answered, 4);
  assert.equal(a.correct, 3);
  assert.equal(a.accuracy, 0.75);
  assert.equal(a.avgMs, 57500);
  assert.equal(a.rated, 3);
  assert.equal(a.withinTarget, 2);
  assert.equal(a.achievement, 2 / 3);
  assert.ok(Math.abs(a.avgRatio - 350 / 3) < 1e-9);
  assert.equal(a.grade, "C");
  assert.deepEqual(a.dist, { S: 1, A: 0, B: 1, C: 0, D: 1 });
  const e = aggregate([]);
  assert.equal(e.accuracy, null);
  assert.equal(e.grade, null);
});
