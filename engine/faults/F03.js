// engine/faults/F03.js — ASG の容量不足(LAB-SPEC 準拠)。ラボ asg のモデルを使う。
const BROKEN = { min: 2, max: 5, desired: 4, startCount: 4, startLoad: 30, peakLoad: 90, rampMin: 20, durationMin: 60, targetCpu: 50, evalMin: 15, bootSec: 120, graceSec: 300, templateOk: true };
const WORKLOAD = ["startCount", "startLoad", "peakLoad", "rampMin", "durationMin"];
const num = (x) => Number(x);

const J = (o) => JSON.stringify(o, null, 2);

export const CASE = {
  id: "F03",
  title: "アクセス増加時に Web アプリが重くなる",
  level: "Associate",
  lab: "asg",
  report: "キャンペーン開始から 20 分ほどでアクセスが増えると、Web アプリの応答が遅くなり、その状態がしばらく続きます。Auto Scaling は設定済みのはずです。",
  requirements: [
    "ピーク時も平均 CPU を目標(50%)付近に保つ(ピーク時の平均 CPU が目標 +10% 以内、目標 +20% 超過は 5 分以内)",
    "目標 CPU(50%)や負荷の条件は変えない",
    "Max を極端に大きくして直さない(ピーク時の必要台数の 2 倍以内。3 倍以上は不合格)",
    "Min 2 以上と正常な起動テンプレートを維持する",
  ],
  broken: BROKEN,
  hints: [
    "CloudWatch メトリクスで、CPU が上がり始めてから台数が増えるまでの時間を見てみましょう",
    "アクティビティ履歴に「上限」のログがありませんか? 台数が止まった値は ASG 設定のどれと同じですか",
    "評価期間 15 分は負荷の増え方(20 分でピーク)に対して長すぎます。Max はピーク時の必要台数(需要 ÷ 目標)以上が必要です",
  ],
  cli: [
    { cmd: "aws autoscaling describe-auto-scaling-groups --auto-scaling-group-names web-asg", output(values, result) {
      return J({ AutoScalingGroups: [{ AutoScalingGroupName: "web-asg", MinSize: num(values.min), MaxSize: num(values.max), DesiredCapacity: result?.metrics?.desired ?? num(values.desired), HealthCheckGracePeriod: num(values.graceSec), Instances: `(${result?.metrics?.healthy ?? "?"} 台 InService)` }] });
    } },
    { cmd: "aws autoscaling describe-policies --auto-scaling-group-name web-asg", output(values) {
      return J({ ScalingPolicies: [{ PolicyName: "cpu-target", PolicyType: "TargetTrackingScaling", TargetTrackingConfiguration: { PredefinedMetricSpecification: { PredefinedMetricType: "ASGAverageCPUUtilization" }, TargetValue: num(values.targetCpu) }, Alarms: [{ AlarmName: "TargetTracking-web-asg-AlarmHigh", EvaluationPeriods: num(values.evalMin) }] }] });
    } },
    { cmd: "aws autoscaling describe-scaling-activities --auto-scaling-group-name web-asg --max-items 5", output(values, result) {
      const logs = (result?.logs || []).filter((l) => /起動|上限|最大|失敗|launch|max/i.test(l.msg)).slice(-5);
      return J({ Activities: logs.map((l) => ({ StartTime: `T+${Math.round(l.t / 60000)}min`, StatusCode: l.level === "error" ? "Failed" : "Successful", Description: l.msg })) });
    } },
  ],
  investigate(values, result) {
    const logs = (result?.logs || []).filter((l) => l.source === "asg-activity" || l.source === "asg");
    const s = result?.series || [];
    const pick = (k) => s.filter((x) => x.key === k && x.t % (5 * 60000) === 0);
    const cpu = pick("cpu"), healthy = pick("healthy"), desired = pick("desired");
    return [
      { tab: "ログ", title: "アクティビティ履歴(簡略)", rows: [["時刻 (分)", "内容"], ...logs.slice(0, 30).map((l) => [String(Math.round(l.t / 60000)), l.msg])], note: "教育用の簡略ログです" },
      { tab: "メトリクス", title: "CloudWatch メトリクス(5 分ごと): CPU と台数", rows: [["時刻 (分)", "平均 CPU (%)", "Desired", "healthy"], ...cpu.map((c, i) => [String(c.t / 60000), String(c.value), String(desired[i]?.value ?? ""), String(healthy[i]?.value ?? "")])], note: "CPU が上がってから台数が増えるまでの遅れと、台数が止まる値に注目" },
      { tab: "設定", title: "Auto Scaling グループ設定", rows: [["最小 / 最大 / 希望", `${values.min} / ${values.max} / ${values.desired}`], ["ポリシー", `ターゲット追跡: 平均 CPU ${values.targetCpu}%`], ["評価期間", `${values.evalMin} 分`], ["インスタンスのウォームアップ(起動〜InService)", `${values.bootSec} 秒`], ["ヘルスチェック猶予期間", `${values.graceSec} 秒`], ["起動テンプレート", values.templateOk === false || values.templateOk === "false" ? "異常" : "正常"]] },
    ];
  },
  score(values, result, broken = BROKEN) {
    const m = result?.metrics || {};
    const need = Math.ceil((num(broken.peakLoad) * num(broken.startCount)) / num(broken.targetCpu)); // 8 台
    const items = [];
    const func = !!result?.ok;
    items.push({ label: "機能復旧", max: 40, got: func ? 40 : (m.peakAvgCpu <= num(broken.targetCpu) + 20 ? 15 : 0), note: `ピーク時の平均 CPU ${m.peakAvgCpu ?? "-"}%、目標 +20% 超過 ${m.minutesOverTarget20 ?? "-"} 分` });
    const maxFixed = num(values.max) >= need, evalFixed = num(values.evalMin) <= 5;
    items.push({ label: "原因特定", max: 20, got: (maxFixed ? 10 : 0) + (evalFixed ? 10 : 0), note: `Max ${maxFixed ? "を必要台数以上に修正" : "が必要台数未満"}・評価期間 ${evalFixed ? "を短縮" : "が長いまま"}` });
    const avail = num(values.min) >= 2 && values.templateOk !== false && values.templateOk !== "false" && num(values.graceSec) >= 30;
    items.push({ label: "可用性の維持", max: 20, got: avail ? 20 : 0, note: avail ? "Min 2 以上・起動テンプレート正常・猶予期間も適切" : "Min を下げた/起動テンプレート異常/猶予期間が短すぎる" });
    const changedWorkload = WORKLOAD.filter((k) => num(values[k]) !== num(broken[k]));
    const targetChanged = num(values.targetCpu) !== num(broken.targetCpu);
    items.push({ label: "変更の妥当性", max: 10, got: changedWorkload.length || targetChanged ? 0 : 10, note: changedWorkload.length || targetChanged ? `変えてはいけない条件を変更: ${[...changedWorkload, ...(targetChanged ? ["targetCpu"] : [])].join(", ")}` : "負荷条件と目標 CPU は維持" });
    const excessive = num(values.max) >= need * 3;
    const costOk = num(values.max) <= need * 2;
    items.push({ label: "要件・コスト", max: 10, got: costOk ? 10 : excessive ? 0 : 5, note: costOk ? `Max ${values.max} は必要台数 ${need} の 2 倍以内` : `Max ${values.max} は必要台数 ${need} に対して大きすぎ、急増時の費用上限が働きません` });
    const total = items.reduce((a, i) => a + i.got, 0);
    const pass = func && total >= 70 && !excessive && !targetChanged && changedWorkload.length === 0 && avail;
    const feedback = pass ? "合格です。Max を必要台数に合わせ、評価期間を短くしてスケールアウトを間に合わせました。"
      : excessive ? "Max を極端に大きくすると費用の上限が働かなくなります。必要台数(需要 ÷ 目標 CPU)から Max を決めましょう。"
      : targetChanged || changedWorkload.length ? "目標 CPU や負荷条件を変えて数値を良く見せるのは修復ではありません。"
      : !func ? "まだピーク時の CPU が高すぎます。台数が止まる原因と、増え始めるまでの遅れを調べましょう。"
      : "改善していますが、要件を満たしていない項目があります。";
    return { total, pass, items, feedback };
  },
  explanation: {
    cause: "Max が 5 台で、ピーク時に必要な 8 台(需要 90%×4 台 ÷ 目標 50%)に届かず上限で止まっていました。さらに評価期間 15 分が長すぎ、負荷の増加にスケールアウトが追いついていませんでした。",
    fix: "Max を必要台数以上の 8〜12 台程度にし、評価期間を 3 分程度に短くする(目標 CPU や負荷条件は変えない)。",
    prevent: "想定ピークから必要台数を見積もって Max を決め、「上限到達」を CloudWatch アラームで通知する。評価期間やウォームアップは負荷の増え方と起動時間に合わせて見直す。",
  },
};
