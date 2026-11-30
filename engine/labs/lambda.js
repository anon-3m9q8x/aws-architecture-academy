// engine/labs/lambda.js — Lambda の操作型ラボ(LAB-SPEC 準拠)。教育用の簡易モデルで、実際の AWS API は呼ばない。
import { createSim, validateParams } from "../sim-engine.js";

const SEC = 1000;
const DRAIN_SEC = 420;            // 到着終了後、再試行を処理しきるまで回す時間
const RETRY_DELAYS_SEC = [60, 120]; // 非同期呼び出しの関数エラー時の再試行間隔(1 回目 1 分、2 回目 2 分)
const MIN_UNRESERVED = 100;       // アカウントに残す必要がある予約なし同時実行数
const TRACE_LIMIT = 240;
const LOG_LIMIT_PER_KIND = 3;
const FN = "order-fn";

const params = [
  { key: "memoryMb", label: "メモリ (MB)", type: "int", min: 128, max: 10240, default: 1024, group: "関数の設定", help: "CPU もメモリに比例して割り当てられる(このラボでは処理時間がメモリに反比例)" },
  { key: "timeoutSec", label: "タイムアウト (秒)", type: "int", min: 1, max: 900, default: 10, group: "関数の設定", help: "これを超えると Task timed out で失敗する" },
  { key: "workMsAt1024", label: "1024 MB での処理時間 (ミリ秒)", type: "int", min: 10, max: 600000, default: 2500, group: "関数の設定", help: "処理時間 = この値 × 1024 ÷ メモリ(簡易モデル)" },
  { key: "reservedEnabled", label: "予約同時実行を設定する", type: "bool", default: true, group: "同時実行", help: "オフだとアカウントの予約なしの枠を他の関数と共有する(上限なし)" },
  { key: "reservedConcurrency", label: "予約同時実行数", type: "int", min: 0, max: 10000, default: 10, group: "同時実行", help: "この関数が使える同時実行の上限であり、確保される枠でもある" },
  { key: "accountLimit", label: "アカウントの同時実行クォータ", type: "int", min: 100, max: 100000, default: 1000, group: "同時実行", help: "リージョンごとのアカウント全体の上限" },
  { key: "otherConcurrency", label: "他の関数が使っている同時実行数", type: "int", min: 0, max: 100000, default: 100, group: "同時実行" },
  { key: "rolePutItem", label: "実行ロール: dynamodb:PutItem(orders テーブル)", type: "bool", default: true, group: "実行ロール", help: "関数が書き込む先への最小権限" },
  { key: "roleLogs", label: "実行ロール: CloudWatch Logs への書き込み", type: "bool", default: true, group: "実行ロール", help: "AWSLambdaBasicExecutionRole 相当。ないとログが出ない" },
  { key: "roleAdmin", label: "実行ロール: すべての操作を許可 (Action: * / Resource: *)", type: "bool", default: false, group: "実行ロール", help: "最小権限の原則に反する" },
  { key: "arrivalPerSec", label: "リクエスト到着レート (件/秒)", type: "number", min: 0.1, max: 200, default: 2, group: "呼び出し", help: "非同期呼び出し(Event)で一定間隔に到着する" },
  { key: "durationSec", label: "到着が続く時間 (秒)", type: "int", min: 10, max: 600, default: 60, group: "呼び出し" },
  { key: "retryAttempts", label: "非同期呼び出しの再試行回数", type: "int", min: 0, max: 2, default: 2, group: "非同期呼び出しの設定" },
  { key: "maxEventAgeSec", label: "イベントの最大経過時間 (秒)", type: "int", min: 60, max: 21600, default: 21600, group: "非同期呼び出しの設定", help: "これを超えたイベントは処理されず破棄(または失敗時の送信先へ)" },
  { key: "destination", label: "失敗したイベントの送信先", type: "select", options: [{ value: "none", label: "なし(破棄)" }, { value: "dlq", label: "デッドレターキュー (SQS)" }, { value: "onfailure", label: "失敗時の送信先 (SQS)" }], default: "onfailure", group: "非同期呼び出しの設定" },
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

/** 簡易モデルの処理時間(ミリ秒) */
export const durationMs = (v) => Math.round((Number(v.workMsAt1024) * 1024) / Number(v.memoryMb));
/** この関数が使える同時実行の上限 */
export const concurrencyLimit = (v) => (v.reservedEnabled === true || v.reservedEnabled === "true" ? Number(v.reservedConcurrency) : Math.max(0, Number(v.accountLimit) - Number(v.otherConcurrency)));
/** 到着レートを処理しきるのに必要な同時実行数(リトルの法則: レート × 処理時間) */
export const neededConcurrency = (v) => Math.ceil(Number(v.arrivalPerSec) * Math.min(durationMs(v), Number(v.timeoutSec) * SEC) / SEC);

function validate(values) {
  const v = norm(values);
  const errs = [];
  if (v.reservedEnabled && v.reservedConcurrency > v.accountLimit - MIN_UNRESERVED) errs.push(`予約同時実行数は アカウントのクォータ − ${MIN_UNRESERVED}(${v.accountLimit - MIN_UNRESERVED})以下にしてください。予約なしの枠を ${MIN_UNRESERVED} 以上残す必要があります`);
  if (v.otherConcurrency > v.accountLimit) errs.push("他の関数が使っている同時実行数はアカウントのクォータ以下にしてください");
  return errs;
}

function run(values, { seed = 1 } = {}) {
  const v = norm(values);
  const errs = [...validateParams(params, v), ...validate(v)];
  if (errs.length) return { ok: false, summary: "設定にエラーがあります", reason: errs.join(" / "), metrics: {}, series: [], logs: [], trace: [], errors: errs };

  const dur = durationMs(v);
  const limit = concurrencyLimit(v);
  const canWrite = v.rolePutItem || v.roleAdmin;
  const canLog = v.roleLogs || v.roleAdmin;
  const st = { arrived: 0, inflight: 0, peak: 0, invocations: 0, succeeded: 0, errors: 0, timeouts: 0, denied: 0, throttles: 0, retries: 0, toDest: 0, dropped: 0, expired: 0, gbSec: 0, maxLatencyMs: 0, logCount: {} };
  const emit = (sim, item) => { if (sim.trace.length < TRACE_LIMIT) sim.emit(item); };
  const flog = (sim, kind, level, source, msg) => { st.logCount[kind] = (st.logCount[kind] || 0) + 1; if (st.logCount[kind] <= LOG_LIMIT_PER_KIND) sim.log(level, source, msg); };
  const reqId = (e) => `req-${String(e.id).padStart(4, "0")}`;

  function fail(sim, e, why) {
    if (v.destination === "none") {
      st.dropped++;
      flog(sim, "drop", "error", "lambda-service", `${reqId(e)}: ${why}。失敗時の送信先がないためイベントを破棄しました`);
      emit(sim, { from: "lambda", to: "lambda", kind: "process", label: "イベント破棄", ok: false, note: why });
    } else {
      st.toDest++;
      flog(sim, "dest", "warn", "lambda-service", `${reqId(e)}: ${why} → ${v.destination === "dlq" ? "デッドレターキュー" : "失敗時の送信先"} (SQS) に送信`);
      emit(sim, { from: "lambda", to: "dest", kind: "async", label: why, ok: true });
    }
  }
  function tooOld(sim, e, delayMs) {
    if (sim.time + delayMs - e.arrival <= v.maxEventAgeSec * SEC) return false;
    st.expired++;
    fail(sim, e, `最大経過時間 ${v.maxEventAgeSec} 秒を超過 (EventAgeExceeded)`);
    return true;
  }

  const handlers = {
    arrive(sim) {
      const e = { id: ++st.arrived, arrival: sim.time, attempt: 0, throttled: 0 };
      emit(sim, { from: "src", to: "lambda", kind: "async", label: `Invoke (Event) ${reqId(e)}`, ok: true, note: "非同期呼び出しは内部キューに入り 202 を返す" });
      sim.schedule(0, { type: "invoke", e });
      const gap = SEC / v.arrivalPerSec;
      if (sim.time + gap < v.durationSec * SEC) sim.schedule(gap, { type: "arrive" });
    },
    invoke(sim, { e }) {
      if (st.inflight >= limit) {
        st.throttles++;
        e.throttled++;
        flog(sim, "throttle", "warn", "lambda-service", `${reqId(e)}: スロットリング (TooManyRequestsException, Rate Exceeded)。同時実行 ${st.inflight}/${limit}${v.reservedEnabled ? "(予約同時実行の上限)" : "(アカウントの予約なし枠)"}。後で再試行します`);
        emit(sim, { from: "lambda", to: "lambda", kind: "process", label: "Throttle", ok: false, note: `同時実行 ${st.inflight}/${limit}` });
        const backoff = Math.min(1000 * 2 ** (e.throttled - 1), 300 * SEC);
        if (!tooOld(sim, e, backoff)) sim.schedule(backoff, { type: "invoke", e });
        return;
      }
      st.inflight++;
      st.invocations++;
      st.peak = Math.max(st.peak, st.inflight);
      const timedOut = dur > v.timeoutSec * SEC;
      const runMs = timedOut ? v.timeoutSec * SEC : dur;
      st.gbSec += (Math.ceil(runMs) / SEC) * (v.memoryMb / 1024);
      emit(sim, { from: "lambda", to: "lambda", kind: "process", label: `実行 ${reqId(e)}${e.attempt ? `(再試行 ${e.attempt})` : ""}`, ok: true, note: `処理 ${dur} ms / タイムアウト ${v.timeoutSec} 秒` });
      sim.schedule(runMs, { type: "finish", e, timedOut });
    },
    finish(sim, { e, timedOut }) {
      st.inflight--;
      let err = "";
      if (timedOut) {
        st.timeouts++;
        err = `Task timed out after ${v.timeoutSec.toFixed(2)} seconds`;
        emit(sim, { from: "lambda", to: "lambda", kind: "process", label: "タイムアウト", ok: false, note: `処理 ${dur} ms > ${v.timeoutSec} 秒` });
      } else {
        emit(sim, { from: "lambda", to: "iam", kind: "control", label: "ロールの権限確認", ok: canWrite, note: canWrite ? "" : "dynamodb:PutItem が許可されていない" });
        if (!canWrite) {
          st.denied++;
          err = `AccessDeniedException: User: arn:aws:sts::123456789012:assumed-role/${FN}-role/${FN} is not authorized to perform: dynamodb:PutItem on resource: arn:aws:dynamodb:ap-northeast-1:123456789012:table/orders`;
        } else emit(sim, { from: "lambda", to: "ddb", kind: "request", label: "PutItem", ok: true });
      }
      if (canLog) {
        emit(sim, { from: "lambda", to: "cw", kind: "metric", label: "ログ出力", ok: true });
        if (err) flog(sim, err.slice(0, 12), "error", "cloudwatch-logs", `${reqId(e)} ${err}`);
        flog(sim, "report", "info", "cloudwatch-logs", `REPORT RequestId: ${reqId(e)} Duration: ${(timedOut ? v.timeoutSec * SEC : dur).toFixed(2)} ms Billed Duration: ${Math.ceil(timedOut ? v.timeoutSec * SEC : dur)} ms Memory Size: ${v.memoryMb} MB`);
      } else emit(sim, { from: "lambda", to: "cw", kind: "metric", label: "ログ出力不可", ok: false, note: "実行ロールに CloudWatch Logs の権限がない" });
      if (!err) {
        st.succeeded++;
        st.maxLatencyMs = Math.max(st.maxLatencyMs, sim.time - e.arrival);
        return;
      }
      st.errors++;
      if (e.attempt < v.retryAttempts) {
        const delay = RETRY_DELAYS_SEC[e.attempt] * SEC;
        e.attempt++;
        st.retries++;
        if (!tooOld(sim, e, delay)) sim.schedule(delay, { type: "invoke", e });
      } else fail(sim, e, timedOut ? "タイムアウトで再試行を使い切った" : "権限エラーで再試行を使い切った");
    },
    sample(sim) {
      sim.metric("ConcurrentExecutions", st.inflight);
      sim.metric("Invocations", st.invocations);
      sim.metric("Errors", st.errors);
      sim.metric("Throttles", st.throttles);
      sim.metric("Succeeded", st.succeeded);
      if (sim.time + 10 * SEC <= (v.durationSec + DRAIN_SEC) * SEC) sim.schedule(10 * SEC, { type: "sample" });
    },
  };

  const sim = createSim({ seed, handlers });
  sim.log("info", "lambda-service", `開始: メモリ ${v.memoryMb} MB(処理 ${dur} ms)/ タイムアウト ${v.timeoutSec} 秒 / 同時実行の上限 ${limit}(${v.reservedEnabled ? "予約同時実行" : "予約なし枠を共有"})/ 到着 ${v.arrivalPerSec} 件/秒`);
  if (!canLog) sim.log("warn", "lambda-service", "実行ロールに CloudWatch Logs への書き込み権限がないため、関数のログ(エラー内容を含む)は CloudWatch Logs に出力されません");
  sim.schedule(0, { type: "arrive" });
  sim.schedule(0, { type: "sample" });
  sim.run((v.durationSec + DRAIN_SEC) * SEC, 500000);

  const unfinished = st.arrived - st.succeeded - st.toDest - st.dropped;
  const ok = st.succeeded === st.arrived && st.throttles === 0;
  const metrics = {
    ...sim.metrics, arrived: st.arrived, succeeded: st.succeeded, errors: st.errors, timeouts: st.timeouts, accessDenied: st.denied,
    throttles: st.throttles, retries: st.retries, sentToDestination: st.toDest, dropped: st.dropped, expired: st.expired, unfinished,
    peakConcurrency: st.peak, concurrencyLimit: limit, neededConcurrency: neededConcurrency(v), durationMs: dur,
    gbSeconds: Math.round(st.gbSec * 100) / 100, maxLatencySec: Math.round(st.maxLatencyMs / 100) / 10, logsWritable: canLog,
  };
  const reasons = [];
  let blockedAt;
  if (st.timeouts) { reasons.push(`処理時間 ${dur} ms がタイムアウト ${v.timeoutSec} 秒を超え、${st.timeouts} 回タイムアウトしました`); blockedAt = "lambda"; }
  if (st.denied) { reasons.push(`実行ロールに dynamodb:PutItem がなく、${st.denied} 回 AccessDenied になりました`); blockedAt ??= "iam"; }
  if (st.throttles) { reasons.push(`同時実行の上限 ${limit} に対して必要数 ${metrics.neededConcurrency} が多く、${st.throttles} 回スロットリングされました`); blockedAt ??= "lambda"; }
  if (!reasons.length && !ok) reasons.push(`${unfinished} 件が時間内に処理されませんでした`);
  return {
    ok,
    summary: ok ? `${st.arrived} 件すべてを処理しました(処理 ${dur} ms、最大同時実行 ${st.peak}/${limit})。`
      : `${st.arrived} 件中 ${st.succeeded} 件だけ成功しました(エラー ${st.errors} 回、スロットリング ${st.throttles} 回、送信先へ ${st.toDest} 件、破棄 ${st.dropped} 件)。`,
    reason: reasons.join(" / "), blockedAt, metrics, series: sim.series, logs: sim.logs, trace: sim.trace,
  };
}

export const LAB = {
  id: "lambda",
  title: "Lambda:タイムアウト・同時実行・再試行",
  services: ["lambda", "iam", "dynamodb", "cloudwatch", "sqs"],
  summary: "メモリ・タイムアウト・予約同時実行・実行ロール・非同期呼び出しの再試行と失敗時の送信先を変えて、到着するイベントを取りこぼさず処理できるかを試せます。",
  limitations: [
    "処理時間は「1024 MB での処理時間 × 1024 ÷ メモリ」という反比例の簡易モデルです。実際はコードが CPU とメモリのどちらに律速されるかで変わり、コールドスタートも扱いません",
    "呼び出しは非同期(Event)だけで、到着は一定間隔です。同期呼び出しやイベントソースマッピング(SQS・Kinesis)の動作は扱いません",
    "スロットリングされた非同期イベントは 1 秒から倍々(最大 5 分)の間隔で再試行する簡略化です。実際の内部キューの再試行間隔は公開されたアルゴリズムではありません",
    "関数エラー時の再試行は 1 回目 1 分後、2 回目 2 分後の固定間隔としています",
    "同時実行の上限は「予約同時実行数」または「アカウントのクォータ − 他の関数の使用数」で、バースト制限やスケーリングレートの制限は省略しています",
    "権限は dynamodb:PutItem と CloudWatch Logs の 2 種類だけを評価します。ログは CloudWatch Logs を模した教育用の簡略ログで、種類ごとに先頭の数件だけ記録します",
  ],
  sources: [
    { title: "AWS Lambda 開発者ガイド: Lambda 関数のタイムアウトの設定", url: "https://docs.aws.amazon.com/lambda/latest/dg/configuration-timeout.html" },
    { title: "AWS Lambda 開発者ガイド: Lambda 関数のメモリの設定", url: "https://docs.aws.amazon.com/lambda/latest/dg/configuration-memory.html" },
    { title: "AWS Lambda 開発者ガイド: 予約同時実行の設定", url: "https://docs.aws.amazon.com/lambda/latest/dg/configuration-concurrency.html" },
    { title: "AWS Lambda 開発者ガイド: Lambda の同時実行について", url: "https://docs.aws.amazon.com/lambda/latest/dg/lambda-concurrency.html" },
    { title: "AWS Lambda 開発者ガイド: 非同期呼び出しのエラー処理の設定", url: "https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-error-handling.html" },
    { title: "AWS Lambda 開発者ガイド: 非同期呼び出しの送信先", url: "https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-retain-records.html" },
    { title: "AWS Lambda 開発者ガイド: Lambda 実行ロール", url: "https://docs.aws.amazon.com/lambda/latest/dg/lambda-intro-execution-role.html" },
  ],
  params,
  presets: [
    { label: "正しい設定", values: { ...defaults } },
    { label: "タイムアウトが短い", values: { ...defaults, timeoutSec: 2 } },
    { label: "予約同時実行が少ない", values: { ...defaults, reservedConcurrency: 2 } },
    { label: "権限不足", values: { ...defaults, rolePutItem: false } },
  ],
  validate,
  run,
  diagram: {
    canvas: { width: 900, height: 420 },
    zones: [{ kind: "group", x: 220, y: 40, width: 420, height: 360, label: "AWS Lambda" }],
    nodes: [
      { id: "src", name: "アプリ(非同期呼び出し)", svc: "user", x: 80, y: 210, description: "Invoke API を InvocationType=Event で呼ぶ。イベントは Lambda の内部キューに入る" },
      { id: "lambda", name: FN, svc: "lambda", x: 400, y: 210, description: "メモリ・タイムアウト・同時実行の上限に従ってイベントを処理する" },
      { id: "iam", name: "実行ロール", svc: "iam", x: 400, y: 70, description: "関数が他のサービスを呼ぶときに使う IAM ロール" },
      { id: "ddb", name: "DynamoDB (orders)", svc: "dynamodb", x: 780, y: 110, description: "関数が PutItem で書き込む先" },
      { id: "cw", name: "CloudWatch", svc: "cloudwatch", x: 400, y: 350, description: "関数のログ(CloudWatch Logs)とメトリクス" },
      { id: "dest", name: "SQS(失敗時の送信先 / DLQ)", svc: "sqs", x: 780, y: 310, description: "再試行を使い切ったイベントを保存し、後から調査・再処理できるようにする" },
    ],
  },
};
