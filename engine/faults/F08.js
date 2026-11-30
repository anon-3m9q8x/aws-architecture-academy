// engine/faults/F08.js — Lambda の失敗: タイムアウト・スロットリング・権限(LAB-SPEC 準拠)。ラボ lambda のモデルを使う。
import { durationMs, concurrencyLimit, neededConcurrency } from "../labs/lambda.js";

const BROKEN = {
  memoryMb: 512, timeoutSec: 3, workMsAt1024: 2500,
  reservedEnabled: true, reservedConcurrency: 2, accountLimit: 1000, otherConcurrency: 100,
  rolePutItem: true, roleLogs: true, roleAdmin: false,
  arrivalPerSec: 2, durationSec: 60, retryAttempts: 2, maxEventAgeSec: 21600, destination: "onfailure",
};
const WORKLOAD = ["workMsAt1024", "arrivalPerSec", "durationSec", "accountLimit", "otherConcurrency"];
const num = (x) => Number(x);
const bool = (x) => x === true || x === "true";
const FN = "order-fn";

export const CASE = {
  id: "F08",
  title: "注文処理の Lambda が失敗し続ける",
  level: "Associate",
  lab: "lambda",
  report: "注文イベントを非同期で受け取る Lambda 関数 order-fn で、注文が DynamoDB に保存されないことが多発しています。失敗時の送信先の SQS にメッセージが溜まり、CloudWatch のアラームも鳴っています。",
  requirements: [
    "到着する注文イベント(2 件/秒)をすべて処理し、エラーとスロットリングを 0 にする",
    "同時実行は予約同時実行で上限を設けたままにする(予約を外してアカウントの枠を共有するのは不合格)。上限は必要数の 3 倍以内",
    "タイムアウトを最大値にするなどで済ませない(処理時間の 10 倍以上は不合格、5 倍以内が目安)",
    "実行ロールは最小権限を保つ(Action: * / Resource: * の付与は不合格)",
    "到着レート・処理内容・アカウントの条件は変えず、失敗時の送信先は残す",
  ],
  broken: BROKEN,
  hints: [
    "CloudWatch のメトリクスで Errors と Throttles の両方を見てみましょう。原因は 1 つとは限りません",
    "ログの「Task timed out」と REPORT 行の Duration を比べてください。メモリを増やすと処理時間はどう変わりますか",
    "必要な同時実行数は「到着レート × 処理時間」で見積もれます。予約同時実行数 2 で足りますか",
  ],
  cli: [
    {
      cmd: `aws lambda get-function-configuration --function-name ${FN} --query "{MemorySize:MemorySize,Timeout:Timeout,Role:Role}"`,
      output(values) {
        return `{\n    "MemorySize": ${num(values.memoryMb)},\n    "Timeout": ${num(values.timeoutSec)},\n    "Role": "arn:aws:iam::123456789012:role/${FN}-role"\n}`;
      },
    },
    {
      cmd: `aws lambda get-function-concurrency --function-name ${FN}`,
      output(values) {
        return bool(values.reservedEnabled) ? `{\n    "ReservedConcurrentExecutions": ${num(values.reservedConcurrency)}\n}` : "{}";
      },
    },
    {
      cmd: `aws lambda get-function-event-invoke-config --function-name ${FN}`,
      output(values) {
        const dest = values.destination === "onfailure" ? `,\n    "DestinationConfig": {\n        "OnFailure": { "Destination": "arn:aws:sqs:ap-northeast-1:123456789012:${FN}-failed" }\n    }` : "";
        return `{\n    "FunctionArn": "arn:aws:lambda:ap-northeast-1:123456789012:function:${FN}:$LATEST",\n    "MaximumRetryAttempts": ${num(values.retryAttempts)},\n    "MaximumEventAgeInSeconds": ${num(values.maxEventAgeSec)}${dest}\n}`;
      },
    },
    {
      cmd: `aws logs filter-log-events --log-group-name /aws/lambda/${FN} --filter-pattern "?\\"Task timed out\\" ?REPORT ?AccessDenied" --max-items 5 --query "events[].message"`,
      output(values, result) {
        const msgs = (result?.logs || []).filter((l) => l.source === "cloudwatch-logs").slice(0, 5).map((l) => `    "${l.msg.replace(/"/g, '\\"')}"`);
        if (!result?.metrics?.logsWritable) return "An error occurred (ResourceNotFoundException) when calling the FilterLogEvents operation: The specified log group does not exist.";
        return `[\n${msgs.join(",\n")}\n]`;
      },
    },
    {
      cmd: `aws cloudwatch get-metric-statistics --namespace AWS/Lambda --metric-name Throttles --dimensions Name=FunctionName,Value=${FN} --statistics Sum --period 3600 --start-time 2026-11-30T00:00:00Z --end-time 2026-11-30T01:00:00Z`,
      output(values, result) {
        return `{\n    "Label": "Throttles",\n    "Datapoints": [\n        { "Timestamp": "2026-11-30T00:00:00Z", "Sum": ${result?.metrics?.throttles ?? 0}.0, "Unit": "Count" }\n    ]\n}`;
      },
    },
  ],
  investigate(values, result) {
    const m = result?.metrics || {};
    const s = result?.series || [];
    const pick = (k) => s.filter((x) => x.key === k && x.t % 30000 === 0);
    const conc = pick("ConcurrentExecutions"), errs = pick("Errors"), thr = pick("Throttles"), inv = pick("Invocations");
    const logs = (result?.logs || []).filter((l) => l.source === "cloudwatch-logs" || l.source === "lambda-service");
    return [
      { tab: "設定", title: `関数 ${FN} の設定`, rows: [["項目", "値"], ["メモリ", `${values.memoryMb} MB`], ["タイムアウト", `${values.timeoutSec} 秒`], ["予約同時実行", bool(values.reservedEnabled) ? String(values.reservedConcurrency) : "なし(予約なしの枠を共有)"], ["アカウントの同時実行クォータ", String(values.accountLimit)], ["非同期呼び出し: 再試行 / 最大経過時間", `${values.retryAttempts} 回 / ${values.maxEventAgeSec} 秒`], ["失敗時の送信先", { none: "なし", dlq: "DLQ (SQS)", onfailure: "OnFailure (SQS)" }[values.destination] || values.destination]] },
      { tab: "メトリクス", title: "AWS/Lambda メトリクス(30 秒ごとの累計)", rows: [["時刻 (秒)", "Invocations", "Errors", "Throttles", "ConcurrentExecutions"], ...inv.map((x, i) => [String(x.t / 1000), String(x.value), String(errs[i]?.value ?? ""), String(thr[i]?.value ?? ""), String(conc[i]?.value ?? "")])], note: "Errors は関数のエラー(タイムアウト・例外)、Throttles は同時実行の上限で実行できなかった回数" },
      { tab: "ログ", title: `CloudWatch Logs /aws/lambda/${FN}(簡略)`, rows: [["時刻 (秒)", "送信元", "内容"], ...logs.slice(0, 20).map((l) => [String(Math.round(l.t / 1000)), l.source, l.msg])], note: "教育用の簡略ログです(種類ごとに先頭の数件のみ)" },
      { tab: "リソース", title: "実行ロールと失敗時の送信先", rows: [["項目", "値"], ["実行ロール", `${FN}-role`], ["ポリシー", [bool(values.rolePutItem) && "dynamodb:PutItem (orders)", bool(values.roleLogs) && "AWSLambdaBasicExecutionRole", bool(values.roleAdmin) && "Action: * / Resource: *"].filter(Boolean).join(", ") || "なし"], ["送信先 SQS に届いたイベント", `${m.sentToDestination ?? 0} 件`], ["破棄されたイベント", `${m.dropped ?? 0} 件`]] },
      { tab: "経路", title: "非同期呼び出しの流れ", rows: [["順番", "区間"], ["1", "アプリ → Lambda(InvocationType=Event、内部キューに入る)"], ["2", "同時実行の上限内なら実行、超えたらスロットリングして後で再試行"], ["3", "関数 → DynamoDB PutItem(実行ロールの権限で)"], ["4", "関数エラー時は再試行、使い切ったら失敗時の送信先 (SQS) へ"]] },
    ];
  },
  score(values, result, broken = BROKEN) {
    const m = result?.metrics || {};
    const items = [];
    const func = !!result?.ok;
    const ratio = m.arrived ? m.succeeded / m.arrived : 0;
    items.push({ label: "機能復旧", max: 40, got: func ? 40 : ratio >= 0.5 ? 15 : 0, note: `${m.arrived ?? "-"} 件中 ${m.succeeded ?? "-"} 件成功、エラー ${m.errors ?? "-"} 回、スロットリング ${m.throttles ?? "-"} 回` });
    const dur = durationMs(values);
    const timeoutFixed = dur <= num(values.timeoutSec) * 1000;
    const need = neededConcurrency(values);
    const limit = concurrencyLimit(values);
    const concFixed = limit >= need;
    items.push({ label: "原因特定", max: 20, got: (timeoutFixed ? 10 : 0) + (concFixed ? 10 : 0), note: `処理時間 ${dur} ms ${timeoutFixed ? "≦" : ">"} タイムアウト ${values.timeoutSec} 秒・同時実行の上限 ${limit} ${concFixed ? "≧" : "<"} 必要数 ${need}` });
    const admin = bool(values.roleAdmin);
    const leastPriv = !admin && bool(values.rolePutItem) && bool(values.roleLogs);
    items.push({ label: "セキュリティ維持", max: 20, got: leastPriv ? 20 : admin ? 0 : 10, note: admin ? "実行ロールに Action: * / Resource: * を付与しています(最小権限に反する)" : leastPriv ? "必要な権限(PutItem・Logs)だけを維持" : "必要な権限を外しています" });
    const changed = WORKLOAD.filter((k) => num(values[k]) !== num(broken[k]));
    const destKept = values.destination !== "none" && num(values.retryAttempts) >= 1;
    items.push({ label: "変更の妥当性", max: 10, got: (changed.length ? 0 : 6) + (destKept ? 4 : 0), note: `${changed.length ? `変えてはいけない条件を変更: ${changed.join(", ")}` : "到着レート・処理内容・アカウント条件は維持"}・${destKept ? "再試行と失敗時の送信先も維持" : "再試行または失敗時の送信先を外しています"}` });
    const unreserved = !bool(values.reservedEnabled);
    const overReserved = !unreserved && num(values.reservedConcurrency) > need * 3;
    const timeoutHuge = num(values.timeoutSec) * 1000 >= dur * 10;
    const timeoutOk = num(values.timeoutSec) * 1000 <= dur * 5;
    const memOk = num(values.memoryMb) <= 4096;
    items.push({ label: "要件・コスト", max: 10, got: (timeoutOk ? 4 : 0) + (!unreserved && !overReserved ? 4 : 0) + (memOk ? 2 : 0), note: [timeoutOk ? "タイムアウトは処理時間の 5 倍以内" : `タイムアウト ${values.timeoutSec} 秒は処理時間 ${dur} ms に対して長すぎます`, unreserved ? "予約同時実行を外したため、この関数がアカウントの枠を食い潰すおそれがあります" : overReserved ? `予約同時実行 ${values.reservedConcurrency} は必要数 ${need} の 3 倍を超え、他の関数の枠を奪います` : "予約同時実行は必要数に見合う", memOk ? "" : "メモリが過大です"].filter(Boolean).join("・") });
    const total = items.reduce((a, i) => a + i.got, 0);
    const pass = func && total >= 70 && !admin && !unreserved && !overReserved && !timeoutHuge && changed.length === 0;
    const feedback = pass ? "合格です。処理時間に合わせてタイムアウト(またはメモリ)を直し、予約同時実行を必要数に合わせて増やしました。"
      : admin ? "実行ロールに全権限を付けるのは修復ではありません。必要な権限だけを付けましょう。"
      : unreserved ? "予約同時実行を外すと、この関数がアカウントの同時実行を食い潰し、他の関数がスロットリングされるおそれがあります。必要数に合わせた予約にしましょう。"
      : overReserved ? "予約同時実行を必要以上に大きくすると、他の関数が使える枠を奪います。到着レート × 処理時間から見積もりましょう。"
      : timeoutHuge ? "タイムアウトを極端に長くするだけでは、異常時に長時間課金され同時実行も占有します。処理時間に見合う値にしましょう。"
      : changed.length ? "到着レートや処理内容などの条件を変えて数値を良く見せるのは修復ではありません。"
      : !func ? "まだエラーかスロットリングが残っています。Errors と Throttles の両方を確認しましょう。"
      : "改善していますが、要件を満たしていない項目があります。";
    return { total, pass, items, feedback };
  },
  explanation: {
    cause: "原因は 2 つありました。(1) メモリ 512 MB では処理に約 5 秒かかるのに、タイムアウトが 3 秒で毎回 Task timed out になっていました(再試行も同じく失敗し、失敗時の送信先へ)。(2) 予約同時実行数が 2 で、2 件/秒 × 処理時間に必要な同時実行数に足りず、スロットリングが多発していました。",
    fix: "メモリを 1024 MB にして処理時間を約 2.5 秒に短縮し、タイムアウトを 10 秒程度にする(またはメモリはそのままでタイムアウトを処理時間に見合う値にする)。予約同時実行数を必要数(到着レート × 処理時間)以上の 10 程度に増やす。",
    prevent: "負荷試験で処理時間(REPORT の Duration)を計測してタイムアウトとメモリを決め、到着レートから同時実行数を見積もる。Errors・Throttles の CloudWatch アラームと失敗時の送信先のキュー長を監視する。",
  },
};
