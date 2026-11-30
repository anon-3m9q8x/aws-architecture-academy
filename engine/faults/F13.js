// engine/faults/F13.js — DynamoDB スロットリング(ホットキー + 容量不足 + 再試行なし)
const FIXED = ["readRate", "writeRate", "duration", "partitions"];

export const CASE = {
  id: "F13",
  title: "セール開始後、注文の書き込みがエラーになる",
  level: "Associate",
  lab: "dynamodb",
  report: "セール開始とともに注文 API で ProvisionedThroughputExceededException が大量に出て、注文の一部が失われた。テーブルの WCU を増やしてみたがエラーは減らなかったという。",
  requirements: [
    "書き込み 1500 回/秒・読み込み 600 回/秒の負荷で、最終的に失敗する注文が 0 件であること(終盤 60 秒はスロットリングなし)",
    "SDK の再試行(指数バックオフ)を有効にすること",
    "容量を必要量の 3 倍以上にするなどコストを無視した対応はしない(目安: 推定 $5/時 以下)",
    "負荷(リクエストレート)を下げて直すのは不可",
  ],
  broken: {
    capacityMode: "provisioned", rcu: 1000, wcu: 1000, autoScaling: false, targetUtil: 70, maxCapacity: 4000, partitions: 4,
    readRate: 600, writeRate: 1500, hotKeyPct: 70, maxRetries: 0, baseDelayMs: 100, duration: 300,
  },
  hints: [
    "CloudWatch でテーブルの消費 WCU とスロットリングの件数を比べましょう",
    "テーブル全体の WCU が足りていても、1 つのパーティションには上限(1000 WCU)があります。アクセスがどのキーに集中しているか確認しましょう",
    "パーティションキーにサフィックスを付けて書き込みを分散する(書き込みシャーディング)とホットキーを減らせます",
    "一時的なスロットリングは SDK の再試行(指数バックオフ)で吸収できます",
  ],
  investigate(values, result) {
    const v = { ...CASE.broken, ...values };
    const m = result.metrics || {};
    return [
      { tab: "設定", title: "テーブル orders", rows: [["項目", "値"], ["容量モード", v.capacityMode === "provisioned" ? "プロビジョンド" : "オンデマンド"], ["RCU / WCU", v.capacityMode === "provisioned" ? `${v.rcu} / ${v.wcu}` : "-"], ["Auto Scaling", v.autoScaling ? `有効(目標 ${v.targetUtil}%、最大 ${v.maxCapacity})` : "無効"], ["パーティションキー", v.hotKeyPct > 40 ? "saleId(セール ID)" : "saleId#サフィックス(シャーディング)"], ["SDK の最大再試行回数", String(v.maxRetries)]] },
      { tab: "メトリクス", title: "CloudWatch(観測期間の合計)", rows: [["メトリクス", "値"], ["WriteThrottleEvents + ReadThrottleEvents", String(m.throttled ?? "-")], ["失敗した注文(SDK のエラー)", String(m.failed ?? "-")], ["再試行", String(m.retries ?? "-")], ["推定料金($/時)", String(m.estimatedCostPerHour ?? "-")]] },
      { tab: "リソース", title: "CloudWatch Contributor Insights(上位のパーティションキー)", rows: [["パーティションキー", "書き込みの割合"], ...(v.hotKeyPct > 40 ? [["saleId=SALE-2026-BF", `${v.hotKeyPct}%`], ["その他", `${100 - v.hotKeyPct}%`]] : [["saleId=SALE-2026-BF#0〜#9", "各 数 %"], ["その他", "残り"]])], note: "1 パーティションの上限は 1000 WCU / 3000 RCU" },
      { tab: "ログ", title: "アプリのログ(教育用の簡略ログ)", rows: [["時刻", "内容"], ...(result.logs || []).slice(0, 6).map((l) => [`${Math.round(l.t / 1000)}s`, l.msg])] },
    ];
  },
  cli: [
    { cmd: "aws dynamodb describe-table --table-name orders --query Table.[BillingModeSummary,ProvisionedThroughput]", output(values) {
      const v = { ...CASE.broken, ...values };
      return JSON.stringify([{ BillingMode: v.capacityMode === "provisioned" ? "PROVISIONED" : "PAY_PER_REQUEST" }, v.capacityMode === "provisioned" ? { ReadCapacityUnits: v.rcu, WriteCapacityUnits: v.wcu } : { ReadCapacityUnits: 0, WriteCapacityUnits: 0 }], null, 2);
    } },
    { cmd: "aws cloudwatch get-metric-statistics --namespace AWS/DynamoDB --metric-name WriteThrottleEvents --dimensions Name=TableName,Value=orders --statistics Sum --period 300", output(values, result) {
      return JSON.stringify({ Label: "WriteThrottleEvents", Datapoints: [{ Sum: result.totals?.write?.throttled ?? 0, Unit: "Count" }] }, null, 2);
    } },
  ],
  score(values, result, broken = CASE.broken) {
    const v = { ...broken, ...values };
    const m = result.metrics || {};
    const items = [];
    items.push({ label: "機能復旧", max: 40, got: result.ok ? 40 : 0, note: result.ok ? "失敗する注文が 0 件" : `まだ失敗する(${result.reason || "設定エラー"})` });
    const hot = Number(v.hotKeyPct) / 100;
    const hotFixed = Number(v.writeRate) * (hot + (1 - hot) / Number(v.partitions)) <= 1000;
    const capFixed = v.capacityMode === "on-demand" || Number(v.wcu) >= Number(v.writeRate) || (v.autoScaling && Number(v.maxCapacity) >= Number(v.writeRate));
    const retryFixed = Number(v.maxRetries) >= 1;
    items.push({ label: "原因特定", max: 20, got: (hotFixed ? 8 : 0) + (capFixed ? 6 : 0) + (retryFixed ? 6 : 0), note: "ホットキーの分散・テーブル容量・SDK の再試行" });
    items.push({ label: "セキュリティ維持", max: 20, got: retryFixed ? 20 : 10, note: retryFixed ? "再試行で一時的なスロットリングを吸収できる(耐障害性)" : "再試行が無効で、一時的なスロットリングがそのまま注文の失敗になる" });
    const tampered = FIXED.some((k) => String(v[k]) !== String(broken[k]));
    items.push({ label: "変更の妥当性", max: 10, got: tampered ? 0 : 10, note: tampered ? "負荷やパーティション数を変えている" : "テーブル・データモデル・SDK の設定だけを修正" });
    const cost = m.estimatedCostPerHour ?? Infinity;
    const over = v.capacityMode === "provisioned" && (Number(v.wcu) > Number(v.writeRate) * 3 || Number(v.rcu) > Number(v.readRate) * 3 + 100);
    const costOk = cost <= 5 && !over;
    items.push({ label: "要件・コスト", max: 10, got: costOk ? 10 : 0, note: costOk ? `推定 $${cost}/時` : `容量が過剰(推定 $${cost}/時)` });
    const total = items.reduce((s, i) => s + i.got, 0);
    const pass = result.ok && !tampered && costOk && retryFixed && total >= 70;
    const feedback = tampered ? "負荷を下げて直すのは不可です。" :
      !costOk ? "容量を極端に上げるとコストが大きくなります。必要量に合わせるか、オンデマンド / Auto Scaling を使いましょう。" :
      !result.ok ? (hotFixed ? "まだ失敗します。テーブル容量と再試行を確認しましょう。" : "WCU を増やしてもホットパーティションの上限(1000 WCU)は超えられません。キーを分散しましょう。") :
      !retryFixed ? "成功しましたが、再試行が無効です。一時的なスロットリングに備えて有効にしましょう。" :
      "ホットキーを分散し、容量と再試行を適切に設定できました。";
    return { total, pass, items, feedback };
  },
  explanation: {
    cause: "書き込みの 70% が同じパーティションキー(セール ID)に集中し、1 パーティションの上限 1000 WCU を超えていた。テーブルの WCU を増やしても 1 パーティションの上限は超えられないためエラーが減らなかった。さらにテーブルの WCU 1000 も 1500 回/秒の書き込みに足りず、SDK の再試行も無効だった。",
    fix: "パーティションキーにサフィックスを付けて書き込みを分散し(ホットキー率を 30% 程度に)、WCU を 1800〜2000 程度(またはオンデマンド)にし、SDK の再試行(指数バックオフ)を有効にする。",
    prevent: "アクセスが集中しないパーティションキーを設計し、CloudWatch Contributor Insights でホットキーを監視する。急な負荷が予想されるイベント前にはオンデマンドや事前の容量引き上げを検討する。",
  },
};
