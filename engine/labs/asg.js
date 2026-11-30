// engine/labs/asg.js — Auto Scaling の操作型ラボ(LAB-SPEC 準拠)。教育用の簡易モデルで、実際の AWS API は呼ばない。
import { createSim, validateParams } from "../sim-engine.js";

const MIN = 60 * 1000;
const ALB_HEALTHY_DELAY_SEC = 30; // InService 後、ALB ヘルスチェックに 2 回合格するまでの固定時間(簡略化)

const params = [
  { key: "min", label: "最小容量 (Min)", type: "int", min: 0, max: 100, default: 2, group: "Auto Scaling グループ", help: "これより少なくはならない台数" },
  { key: "max", label: "最大容量 (Max)", type: "int", min: 1, max: 100, default: 10, group: "Auto Scaling グループ", help: "これより多くはならない台数。費用の上限にもなる" },
  { key: "desired", label: "希望容量 (Desired・初期)", type: "int", min: 0, max: 100, default: 4, group: "Auto Scaling グループ", help: "ASG が維持しようとする台数の初期値" },
  { key: "startCount", label: "開始時の稼働台数", type: "int", min: 0, max: 100, default: 4, group: "Auto Scaling グループ", help: "シミュレーション開始時点で InService かつ healthy の台数" },
  { key: "startLoad", label: "開始時の負荷 (%)", type: "number", min: 0, max: 100, default: 30, group: "負荷", help: "開始時の台数で処理したときの 1 台あたり CPU 使用率" },
  { key: "peakLoad", label: "ピーク負荷 (%)", type: "number", min: 0, max: 400, default: 90, group: "負荷", help: "開始時の台数で処理したと仮定した CPU 使用率(100 超は処理しきれない需要)" },
  { key: "rampMin", label: "ピークに達するまでの時間 (分)", type: "int", min: 0, max: 240, default: 20, group: "負荷", help: "開始時負荷からピーク負荷へ直線的に増える" },
  { key: "durationMin", label: "シミュレーション時間 (分)", type: "int", min: 5, max: 240, default: 60, group: "負荷" },
  { key: "targetCpu", label: "目標 CPU (%)", type: "number", min: 10, max: 95, default: 50, group: "スケーリングポリシー", help: "ターゲット追跡で維持したい平均 CPU 使用率" },
  { key: "evalMin", label: "評価期間 (分)", type: "int", min: 1, max: 60, default: 3, group: "スケーリングポリシー", help: "目標超過がこの分数続いたらスケールアウトする" },
  { key: "bootSec", label: "起動〜InService までの時間 (秒)", type: "int", min: 0, max: 1800, default: 120, group: "インスタンス" },
  { key: "graceSec", label: "ヘルスチェック猶予期間 (秒)", type: "int", min: 0, max: 3600, default: 300, group: "インスタンス", help: "InService 後、この時間は ELB ヘルスチェックの結果で置き換えない" },
  { key: "templateOk", label: "起動テンプレートが正常", type: "bool", default: true, group: "インスタンス", help: "オフにすると AMI やインスタンスタイプの誤りで起動が失敗する" },
];

const defaults = Object.fromEntries(params.map((p) => [p.key, p.default]));

function norm(v) {
  const o = { ...defaults, ...v };
  for (const p of params) {
    if (p.type === "int" || p.type === "number") o[p.key] = Number(o[p.key]);
    if (p.type === "bool") o[p.key] = o[p.key] === true || o[p.key] === "true";
  }
  return o;
}

function validate(values) {
  const v = norm(values);
  const errs = [];
  if (v.min > v.max) errs.push("最小容量 (Min) は最大容量 (Max) 以下にしてください");
  if (v.desired < v.min || v.desired > v.max) errs.push("希望容量 (Desired) は Min 以上 Max 以下にしてください");
  if (v.startCount > v.max) errs.push("開始時の稼働台数は Max 以下にしてください");
  return errs;
}

function run(values, { seed = 1 } = {}) {
  const v = norm(values);
  const errs = [...validateParams(params, v), ...validate(v)];
  if (errs.length) return { ok: false, summary: "設定にエラーがあります", reason: errs.join(" / "), metrics: {}, series: [], logs: [], trace: [], errors: errs };

  const loadAt = (tMin) => v.rampMin <= 0 ? v.peakLoad : v.startLoad + (v.peakLoad - v.startLoad) * Math.min(1, tMin / v.rampMin);
  const demand = (tMin) => loadAt(tMin) * v.startCount; // 「CPU% × 台数」で表した総需要(固定総需要・均等分散)
  let nextId = 1;
  const inst = [];
  for (let i = 0; i < v.startCount; i++) inst.push({ id: `i-${String(nextId++).padStart(3, "0")}`, state: "healthy" });

  const st = { desired: v.desired, over: 0, failures: 0, atMax: false, atMaxLogged: false, cpuLog: [], replaced: 0 };
  const active = () => inst.filter((x) => x.state !== "terminated").length;
  const count = (s) => inst.filter((x) => x.state === s).length;

  function launch(sim) {
    if (!v.templateOk) {
      st.failures++;
      sim.log("error", "asg-activity", `Launching a new EC2 instance. Status: Failed — 起動テンプレートの設定が不正なため起動できません(例: AMI が存在しない)。希望容量 ${st.desired} 台に対し稼働 ${active()} 台`);
      sim.emit({ from: "asg", to: "lt", kind: "control", label: "起動失敗", ok: false, note: "起動テンプレート異常" });
      return false;
    }
    const x = { id: `i-${String(nextId++).padStart(3, "0")}`, state: "pending" };
    inst.push(x);
    sim.log("info", "asg-activity", `Launching a new EC2 instance: ${x.id}。Status: Pending(希望容量 ${st.desired})`);
    sim.emit({ from: "asg", to: "ec2", kind: "control", label: `起動 ${x.id}`, ok: true });
    sim.schedule(v.bootSec * 1000, { type: "inservice", id: x.id });
    return true;
  }
  function reconcile(sim) {
    while (active() < st.desired) if (!launch(sim)) break;
  }
  const find = (id) => inst.find((x) => x.id === id);

  const handlers = {
    tick(sim) {
      const tMin = sim.time / MIN;
      const d = demand(tMin);
      const healthy = count("healthy");
      const cpuRaw = healthy > 0 ? d / healthy : Infinity;
      const cpu = Math.min(100, cpuRaw);
      st.cpuLog.push({ tMin, cpu });
      sim.emit({ from: "u", to: "alb", kind: "request", label: `負荷 ${Math.round(loadAt(tMin))}%`, ok: true });
      sim.emit({ from: "alb", to: "ec2", kind: "request", label: `${healthy} 台へ分散`, ok: healthy > 0, note: healthy > 0 ? "" : "healthy なターゲットがない" });
      sim.emit({ from: "ec2", to: "cw", kind: "metric", label: `CPU ${Math.round(cpu)}%`, ok: true });
      if (cpu > v.targetCpu) st.over++; else st.over = 0;
      // 推定台数 = clamp(ceil(現在台数 × 現在負荷 / 目標), Min, Max)(仕様書の簡易計算)
      const wanted = healthy > 0 ? Math.ceil((healthy * cpuRaw) / v.targetCpu) : Math.ceil(d / v.targetCpu);
      const est = Math.max(v.min, Math.min(v.max, wanted));
      if (st.over >= v.evalMin && est > st.desired) {
        sim.emit({ from: "cw", to: "asg", kind: "metric", label: "ALARM", ok: true, note: `CPU が目標 ${v.targetCpu}% を ${st.over} 分超過` });
        sim.log("info", "cloudwatch", `CPU ${cpu.toFixed(1)}% > 目標 ${v.targetCpu}% が ${st.over} 分継続 → スケールアウト`);
        sim.log("info", "asg-activity", `希望容量を ${st.desired} → ${est} に変更(推定必要台数 ${wanted})`);
        st.desired = est;
        st.over = 0;
      }
      if (wanted > v.max && st.desired >= v.max) {
        st.atMax = true;
        if (!st.atMaxLogged) {
          st.atMaxLogged = true;
          sim.log("warn", "asg", `上限: 推定必要台数 ${wanted} 台が最大容量 (Max) ${v.max} 台を超えています。これ以上スケールアウトできません`);
          sim.emit({ from: "asg", to: "asg", kind: "process", label: "Max 到達", ok: false, note: `必要 ${wanted} 台 > Max ${v.max}` });
        }
      }
      reconcile(sim);
      sim.metric("desired", st.desired);
      sim.metric("inService", count("inservice") + count("healthy"));
      sim.metric("healthy", count("healthy"));
      sim.metric("cpu", Math.round(cpu * 10) / 10);
      sim.metric("atMax", st.atMax ? 1 : 0);
      if (sim.time + MIN <= v.durationMin * MIN) sim.schedule(MIN, { type: "tick" });
    },
    inservice(sim, ev) {
      const x = find(ev.id);
      if (!x || x.state !== "pending") return;
      x.state = "inservice";
      sim.log("info", "asg-activity", `${x.id}: Pending → InService`);
      sim.schedule(ALB_HEALTHY_DELAY_SEC * 1000, { type: "albHealthy", id: x.id });
      sim.schedule(v.graceSec * 1000, { type: "graceEnd", id: x.id });
    },
    albHealthy(sim, ev) {
      const x = find(ev.id);
      if (!x || x.state !== "inservice") return;
      x.state = "healthy";
      sim.log("info", "alb", `ターゲット ${x.id}: initial → healthy(ヘルスチェック合格)`);
      sim.emit({ from: "alb", to: "ec2", kind: "healthCheck", label: `${x.id} healthy`, ok: true });
    },
    graceEnd(sim, ev) {
      const x = find(ev.id);
      if (!x || x.state !== "inservice") return; // healthy なら問題なし
      x.state = "terminated";
      st.replaced++;
      sim.log("warn", "asg-activity", `${x.id}: 猶予期間 ${v.graceSec} 秒の終了時に ELB ヘルスチェック未合格 → Unhealthy として終了し置き換えます`);
      sim.emit({ from: "asg", to: "ec2", kind: "control", label: `${x.id} 終了`, ok: false, note: "猶予期間が短すぎる" });
    },
  };

  const sim = createSim({ seed, handlers });
  sim.log("info", "asg", `開始: Min ${v.min} / Max ${v.max} / Desired ${v.desired}、稼働 ${v.startCount} 台、目標 CPU ${v.targetCpu}%`);
  sim.schedule(0, { type: "tick" });
  sim.run(v.durationMin * MIN + 1, 100000);

  const peak = st.cpuLog.filter((c) => c.tMin >= Math.min(v.rampMin, v.durationMin - 10));
  const peakAvgCpu = peak.length ? peak.reduce((a, c) => a + c.cpu, 0) / peak.length : 0;
  const maxCpu = Math.max(0, ...st.cpuLog.map((c) => c.cpu));
  const overMin = st.cpuLog.filter((c) => c.cpu > v.targetCpu + 20).length;
  const cpuOk = peakAvgCpu <= v.targetCpu + 10 && overMin <= 5; // ピーク平均が目標+10 以内、かつ目標+20 超過が 5 分以内
  const ok = cpuOk && st.failures === 0;
  const metrics = {
    ...sim.metrics, atMax: st.atMax, launchFailures: st.failures, replaced: st.replaced,
    peakAvgCpu: Math.round(peakAvgCpu * 10) / 10, maxCpu: Math.round(maxCpu * 10) / 10, minutesOverTarget20: overMin,
    neededAtPeak: Math.ceil(demand(v.durationMin) / v.targetCpu),
  };
  let reason = "";
  let blockedAt;
  if (st.failures) { reason = `起動テンプレートが異常で、インスタンスの起動に ${st.failures} 回失敗しました`; blockedAt = "lt"; }
  else if (!cpuOk && st.atMax) { reason = `最大容量 ${v.max} 台に達し、ピーク時の平均 CPU が ${metrics.peakAvgCpu}% になりました(目標 ${v.targetCpu}%)`; blockedAt = "asg"; }
  else if (!cpuOk) { reason = `スケールアウトが間に合わず、目標 +20% を超えた時間が ${overMin} 分、ピーク時の平均 CPU が ${metrics.peakAvgCpu}% でした(評価期間や起動時間・猶予期間を確認)`; blockedAt = "cw"; }
  return {
    ok,
    summary: ok ? `ピーク時も平均 CPU ${metrics.peakAvgCpu}%(目標 ${v.targetCpu}%)で、最終 ${metrics.healthy} 台が healthy です。`
      : `目標 CPU を維持できませんでした。ピーク時の平均 CPU ${metrics.peakAvgCpu}%、最終 healthy ${metrics.healthy} 台。`,
    reason, blockedAt, metrics, series: sim.series, logs: sim.logs, trace: sim.trace,
  };
}

export const LAB = {
  id: "asg",
  title: "Auto Scaling:負荷に合わせて台数を増やす",
  services: ["asg", "ec2", "alb", "cloudwatch"],
  summary: "Min / Max / 目標 CPU / 評価期間 / 起動時間を変えて、負荷の増加にスケールアウトが追いつくかを試せます。",
  limitations: [
    "推定台数は clamp(ceil(現在台数 × 現在 CPU / 目標), Min, Max) という仕様書の簡易計算で、AWS の実際のターゲット追跡アルゴリズムではありません",
    "負荷は全インスタンスに均等に分散し、総需要は台数によらず一定(台数を増やすと 1 台あたり CPU が下がる)と仮定しています",
    "評価期間は「1 分ごとの判定で目標超過が連続した分数」として扱い、CloudWatch アラームのデータポイントやクールダウン・ウォームアップは省略しています",
    "スケールイン(台数を減らす動作)は扱いません",
    "InService から ALB で healthy になるまでを固定 30 秒としています。猶予期間がそれより短いと Unhealthy として置き換えられます",
    "起動失敗は 1 分ごとに再試行される形で簡略化しています。ログはアクティビティ履歴風の教育用の簡略ログです",
  ],
  sources: [
    { title: "Amazon EC2 Auto Scaling ユーザーガイド: ターゲット追跡スケーリングポリシー", url: "https://docs.aws.amazon.com/autoscaling/ec2/userguide/as-scaling-target-tracking.html" },
    { title: "Amazon EC2 Auto Scaling ユーザーガイド: インスタンスのライフサイクル", url: "https://docs.aws.amazon.com/autoscaling/ec2/userguide/ec2-auto-scaling-lifecycle.html" },
    { title: "Amazon EC2 Auto Scaling ユーザーガイド: ヘルスチェック", url: "https://docs.aws.amazon.com/autoscaling/ec2/userguide/ec2-auto-scaling-health-checks.html" },
    { title: "Amazon EC2 Auto Scaling ユーザーガイド: Auto Scaling グループのサイズ設定", url: "https://docs.aws.amazon.com/autoscaling/ec2/userguide/asg-capacity-limits.html" },
    { title: "Amazon EC2 Auto Scaling ユーザーガイド: Auto Scaling のトラブルシューティング", url: "https://docs.aws.amazon.com/autoscaling/ec2/userguide/CHAP_Troubleshooting.html" },
  ],
  params,
  presets: [
    { label: "正しい設定", values: { ...defaults } },
    { label: "Max が小さい", values: { ...defaults, max: 5 } },
    { label: "起動テンプレート異常", values: { ...defaults, templateOk: false } },
  ],
  validate,
  run,
  // コスト概算(P4-08)。単価は仮の値(最新の AWS 料金ではない)。prices で上書きできる
  cost(values, result, prices = {}) {
    const pts = (result?.series || []).filter((s) => s.key === "inService");
    const avg = pts.length ? pts.reduce((a, s) => a + s.value, 0) / pts.length : Number(values.startCount) || 0;
    const hours = Math.round(avg * (Number(values.durationMin) / 60) * 100) / 100;
    const unitPrice = prices.instanceHour ?? 0.05;
    const subtotal = Math.round(hours * unitPrice * 10000) / 10000;
    return { region: "ap-northeast-1", currency: "USD", items: [{ key: "instanceHour", label: "EC2 インスタンス時間(平均稼働台数 × シミュレーション時間)", qty: hours, unit: "インスタンス時間", unitPrice, subtotal }], total: subtotal, note: "ELB・データ転送・EBS は含めない。単価は仮の値です。" };
  },
  diagram: {
    canvas: { width: 900, height: 420 },
    zones: [
      { kind: "vpc", x: 170, y: 150, width: 715, height: 260, label: "VPC" },
      { kind: "group", x: 420, y: 170, width: 455, height: 220, label: "Auto Scaling group" },
    ],
    nodes: [
      { id: "u", name: "User", svc: "user", x: 70, y: 280, description: "Web アプリの利用者。負荷の発生源" },
      { id: "alb", name: "ALB", svc: "alb", x: 280, y: 280, description: "healthy なターゲットだけに均等に転送する" },
      { id: "ec2", name: "EC2 インスタンス群", svc: "ec2", x: 650, y: 280, description: "ASG が起動・終了するインスタンス。台数は desired に従う" },
      { id: "cw", name: "CloudWatch", svc: "cloudwatch", x: 280, y: 60, description: "平均 CPU を集計し、目標超過を ASG に知らせる" },
      { id: "asg", name: "Auto Scaling", svc: "asg", x: 520, y: 60, description: "希望容量に合わせて起動・終了する制御面。通信は中継しない" },
      { id: "lt", name: "起動テンプレート", svc: "ec2", x: 760, y: 60, description: "AMI・インスタンスタイプなど起動時の設定" },
    ],
  },
};
