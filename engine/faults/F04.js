// engine/faults/F04.js — SQS の滞留と DLQ 増加(LAB-SPEC 準拠)。ラボ sqs のモデルを使う。
const BROKEN = { messages: 100, sendIntervalSec: 1, consumers: 4, procSec: 20, failRate: 5, visibilitySec: 10, maxReceiveCount: 3, durationSec: 900 };
const WORKLOAD = ["messages", "sendIntervalSec", "procSec", "failRate", "durationSec"];
const MAX_AGE_SEC = 180;
const num = (x) => Number(x);

const J = (o) => JSON.stringify(o, null, 2);

export const CASE = {
  id: "F04",
  title: "注文処理が遅れ、DLQ にメッセージが溜まる",
  level: "Associate",
  lab: "sqs",
  report: "注文の処理完了が大幅に遅れています。また、デッドレターキュー(DLQ)のメッセージ数が増え続けているというアラームが届きました。同じ注文が 2 回処理されたという報告もあります。",
  requirements: [
    "DLQ に移動するメッセージを 0 件にし、すべてのメッセージを処理して削除する",
    `最古メッセージの滞留時間を最大 ${MAX_AGE_SEC} 秒以下にする`,
    "maxReceiveCount を 1 にして再試行をなくす(DLQ に隠す)ことはしない(2 以上を維持)",
    "メッセージ数・送信間隔・処理時間・失敗率は業務の条件なので変えない",
  ],
  broken: BROKEN,
  hints: [
    "キューのメトリクスで、見えているメッセージと処理中(不可視)のメッセージの数を比べてみましょう",
    "コンシューマーログに「処理中のコンシューマーがいます」「受信ハンドルが古い」というログはありませんか? 処理時間と可視性タイムアウトを比べましょう",
    "可視性タイムアウトを処理時間より長くし、処理能力(コンシューマー数 ÷ 処理時間)を送信レート(1 件/秒)より大きくします",
  ],
  cli: [
    { cmd: "aws sqs get-queue-attributes --queue-url .../orders --attribute-names All", output(values, result) {
      const m = result?.metrics || {};
      return J({ Attributes: { VisibilityTimeout: String(values.visibilitySec), RedrivePolicy: JSON.stringify({ deadLetterTargetArn: "arn:aws:sqs:ap-northeast-1:111122223333:orders-dlq", maxReceiveCount: values.maxReceiveCount }), ApproximateNumberOfMessages: String(m.remaining ?? 0), MessageRetentionPeriod: "345600" } });
    } },
    { cmd: "aws sqs get-queue-attributes --queue-url .../orders-dlq --attribute-names ApproximateNumberOfMessages", output(values, result) {
      return J({ Attributes: { ApproximateNumberOfMessages: String(result?.metrics?.dlq ?? 0) } });
    } },
    { cmd: "aws cloudwatch get-metric-statistics --namespace AWS/SQS --metric-name NumberOfMessagesReceived ...", output(values, result) {
      return J({ Label: "NumberOfMessagesReceived", Datapoints: [{ Sum: result?.metrics?.receives ?? 0, Unit: "Count" }], Note: `送信 ${result?.metrics?.sent ?? 0} 件に対する受信回数(処理時間 ${values.procSec} 秒)` });
    } },
  ],
  investigate(values, result) {
    const s = result?.series || [];
    const pick = (k) => s.filter((x) => x.key === k && x.t % 60000 === 0);
    const vis = pick("visible"), inf = pick("inflight"), age = pick("oldestAgeSec"), dlq = pick("dlq");
    const logs = (result?.logs || []).filter((l) => /^c\d+$/.test(l.source) || l.source === "sqs");
    return [
      { tab: "メトリクス", title: "キューのメトリクス(1 分ごと・簡略)", rows: [["時刻 (秒)", "Visible", "NotVisible", "AgeOfOldestMessage (秒)", "DLQ"], ...vis.map((x, i) => [String(x.t / 1000), String(x.value), String(inf[i]?.value ?? ""), String(age[i]?.value ?? ""), String(dlq[i]?.value ?? "")])], note: "ApproximateNumberOfMessagesVisible / NotVisible / ApproximateAgeOfOldestMessage に相当する簡略値です" },
      { tab: "ログ", title: "コンシューマーログ(先頭 40 件・簡略)", rows: [["時刻 (秒)", "送信元", "内容"], ...logs.slice(0, 40).map((l) => [String(l.t / 1000), l.source, l.msg])], note: "教育用の簡略ログです" },
      { tab: "設定", title: "キューとコンシューマーの設定", rows: [["キューの種類", "標準"], ["可視性タイムアウト", `${values.visibilitySec} 秒`], ["リドライブポリシー maxReceiveCount", String(values.maxReceiveCount)], ["コンシューマー数", String(values.consumers)], ["1 件の処理時間(アプリ計測値)", `${values.procSec} 秒`], ["送信間隔", `${values.sendIntervalSec} 秒`]] },
    ];
  },
  score(values, result, broken = BROKEN) {
    const m = result?.metrics || {};
    const items = [];
    const dlq0 = m.dlq === 0;
    const allDeleted = m.deleted === num(values.messages);
    const ageOk = (m.maxOldestAgeSec ?? Infinity) <= MAX_AGE_SEC;
    items.push({ label: "機能復旧", max: 40, got: (dlq0 ? 20 : 0) + (allDeleted ? 20 : 0), note: `DLQ ${m.dlq ?? "-"} 件、削除 ${m.deleted ?? "-"} / ${values.messages} 件` });
    const vtFixed = num(values.visibilitySec) > num(values.procSec);
    const capFixed = num(values.consumers) / num(values.procSec) > 1 / Math.max(num(values.sendIntervalSec), 0.001) || ageOk;
    items.push({ label: "原因特定", max: 20, got: (vtFixed ? 10 : 0) + (capFixed && num(values.consumers) > num(broken.consumers) ? 10 : 0), note: `可視性タイムアウト ${vtFixed ? "> 処理時間" : "≦ 処理時間のまま"}・コンシューマー ${values.consumers} 台` });
    const keepRetry = num(values.maxReceiveCount) >= 2;
    items.push({ label: "信頼性の維持", max: 20, got: keepRetry ? 20 : 0, note: keepRetry ? "maxReceiveCount 2 以上で再試行を維持" : "maxReceiveCount 1 では一時的な失敗も即 DLQ になり、問題を隠すだけです" });
    const changed = WORKLOAD.filter((k) => num(values[k]) !== num(broken[k]));
    const vtHuge = num(values.visibilitySec) > num(values.procSec) * 12;
    items.push({ label: "変更の妥当性", max: 10, got: changed.length ? 0 : vtHuge ? 5 : 10, note: changed.length ? `業務の条件を変更: ${changed.join(", ")}` : vtHuge ? "可視性タイムアウトが長すぎ、失敗時の再試行が遅れます(処理時間の数倍程度に)" : "業務の条件は維持" });
    items.push({ label: "要件・コスト", max: 10, got: ageOk ? (num(values.consumers) <= 40 ? 10 : 5) : 0, note: `最古メッセージの滞留 最大 ${m.maxOldestAgeSec ?? "-"} 秒(上限 ${MAX_AGE_SEC} 秒)` });
    const total = items.reduce((a, i) => a + i.got, 0);
    const pass = dlq0 && allDeleted && ageOk && keepRetry && changed.length === 0 && total >= 70;
    const feedback = pass ? "合格です。可視性タイムアウトを処理時間より長くして重複処理をなくし、コンシューマーを増やして滞留を解消しました。"
      : !keepRetry ? "maxReceiveCount を 1 にすると、再試行できたはずのメッセージまで DLQ に送られます。原因(可視性タイムアウトと処理能力)を直しましょう。"
      : changed.length ? "メッセージ数・処理時間・失敗率などの業務条件を変えるのは修復ではありません。"
      : "まだ要件を満たしていません。重複処理(処理中の再可視化)と、処理能力不足による滞留の両方を確認しましょう。";
    return { total, pass, items, feedback };
  },
  explanation: {
    cause: "可視性タイムアウト(10 秒)が処理時間(20 秒)より短く、処理中にメッセージが再び見えて別のコンシューマーが重複処理していました。削除も古い受信ハンドルで失敗し、受信回数が増えて DLQ へ移っていました。さらにコンシューマー 4 台(0.2 件/秒)では送信(1 件/秒)に追いつかず滞留していました。",
    fix: "可視性タイムアウトを処理時間より十分長く(例 30〜60 秒)し、コンシューマーを 10〜12 台程度に増やす。maxReceiveCount は 3 程度のまま維持する。",
    prevent: "可視性タイムアウトは処理時間の最大値より長く設定し(必要なら ChangeMessageVisibility で延長)、処理は冪等にする。ApproximateAgeOfOldestMessage と DLQ のメッセージ数にアラームを設定し、キューの深さでコンシューマーをスケールする。",
  },
};
