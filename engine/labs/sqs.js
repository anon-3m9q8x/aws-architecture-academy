// engine/labs/sqs.js — SQS 標準キューの操作型ラボ(LAB-SPEC 準拠)。教育用の簡易モデルで、実際の AWS API は呼ばない。
import { createSim, validateParams } from "../sim-engine.js";

const SEC = 1000;
const IDLE_POLL_SEC = 2;   // メッセージがないときの再ポーリング間隔(簡略化)
const SAMPLE_SEC = 10;     // メトリクスを記録する間隔

const params = [
  { key: "messages", label: "送信メッセージ数", type: "int", min: 1, max: 2000, default: 100, group: "プロデューサー" },
  { key: "sendIntervalSec", label: "送信間隔 (秒)", type: "number", min: 0, max: 600, default: 1, group: "プロデューサー", help: "1 件ずつこの間隔で SendMessage する" },
  { key: "consumers", label: "コンシューマー数", type: "int", min: 1, max: 100, default: 25, group: "コンシューマー", help: "同時に受信・処理するワーカーの数(1 回の受信で 1 件)" },
  { key: "procSec", label: "1 件の処理時間 (秒)", type: "number", min: 0.1, max: 3600, default: 20, group: "コンシューマー" },
  { key: "failRate", label: "処理失敗率 (%)", type: "number", min: 0, max: 100, default: 5, group: "コンシューマー", help: "seed 付き乱数で失敗させる。失敗時は削除しない" },
  { key: "visibilitySec", label: "可視性タイムアウト (秒)", type: "int", min: 0, max: 43200, default: 60, group: "キュー", help: "受信後、この時間は他のコンシューマーから見えなくなる" },
  { key: "maxReceiveCount", label: "maxReceiveCount(リドライブポリシー)", type: "int", min: 1, max: 1000, default: 5, group: "キュー", help: "受信回数がこの値を超えると DLQ へ移す" },
  { key: "durationSec", label: "シミュレーション時間 (秒)", type: "int", min: 10, max: 7200, default: 900, group: "キュー" },
];
const defaults = Object.fromEntries(params.map((p) => [p.key, p.default]));
const norm = (v) => { const o = { ...defaults, ...v }; for (const p of params) o[p.key] = Number(o[p.key]); return o; };

function validate(values) {
  const v = norm(values);
  const errs = [];
  if (v.messages > 1 && v.sendIntervalSec * (v.messages - 1) > v.durationSec) errs.push("送信がシミュレーション時間内に終わりません。送信間隔かメッセージ数を減らすか、時間を延ばしてください");
  return errs;
}

function run(values, { seed = 1 } = {}) {
  const v = norm(values);
  const errs = [...validateParams(params, v), ...validate(v)];
  if (errs.length) return { ok: false, summary: "設定にエラーがあります", reason: errs.join(" / "), metrics: {}, series: [], logs: [], trace: [], errors: errs };

  const msgs = []; // { id, sentAt, state: visible|inflight|deleted|dlq, visibleAt, receiveCount, receipt, processing }
  const st = { sent: 0, deleted: 0, dlq: 0, duplicates: 0, revisible: 0, failures: 0, staleDeletes: 0, maxOldestAgeSec: 0, attempts: 0 };
  const consumers = Array.from({ length: v.consumers }, (_, i) => ({ id: `c${i + 1}`, busy: false }));
  const terminal = (m) => m.state === "deleted" || m.state === "dlq";
  const allDone = () => st.sent === v.messages && msgs.every(terminal);
  const isVisible = (m, now) => m.state === "visible" || (m.state === "inflight" && now >= m.visibleAt);

  function snapshot(sim) {
    const now = sim.time;
    const live = msgs.filter((m) => !terminal(m));
    const oldest = live.length ? Math.max(...live.map((m) => (now - m.sentAt) / SEC)) : 0;
    st.maxOldestAgeSec = Math.max(st.maxOldestAgeSec, oldest);
    sim.metric("visible", live.filter((m) => isVisible(m, now)).length);
    sim.metric("inflight", live.filter((m) => !isVisible(m, now)).length);
    sim.metric("deleted", st.deleted);
    sim.metric("dlq", st.dlq);
    sim.metric("duplicates", st.duplicates);
    sim.metric("oldestAgeSec", Math.round(oldest));
  }

  const handlers = {
    send(sim, ev) {
      const m = { id: `m${String(ev.n).padStart(4, "0")}`, sentAt: sim.time, state: "visible", visibleAt: 0, receiveCount: 0, receipt: 0, processing: 0 };
      msgs.push(m);
      st.sent++;
      sim.emit({ from: "p", to: "q", kind: "request", label: `SendMessage ${m.id}`, ok: true });
      if (ev.n < v.messages) sim.schedule(v.sendIntervalSec * SEC, { type: "send", n: ev.n + 1 });
    },
    poll(sim, ev) {
      const c = consumers[ev.c];
      if (allDone()) return;
      const now = sim.time;
      // 標準キューは順序を保証しないが、ここでは決定的にするため「最も古い可視メッセージ」を返す
      const m = msgs.find((x) => isVisible(x, now));
      if (!m) { sim.schedule(IDLE_POLL_SEC * SEC, { type: "poll", c: ev.c }); return; }
      if (m.state === "inflight") { // 可視性タイムアウト切れで再可視化
        st.revisible++;
        sim.log("warn", "sqs", `${m.id}: 可視性タイムアウト ${v.visibilitySec} 秒が切れて再び可視になりました${m.processing ? "(まだ処理中のコンシューマーがいます)" : ""}`);
        m.state = "visible";
      }
      if (m.receiveCount + 1 > v.maxReceiveCount) {
        m.state = "dlq";
        st.dlq++;
        sim.log("error", "sqs", `${m.id}: 受信回数が maxReceiveCount ${v.maxReceiveCount} を超えるため DLQ へ移動しました`);
        sim.emit({ from: "q", to: "dlq", kind: "event", label: `${m.id} → DLQ`, ok: false, note: `受信 ${m.receiveCount} 回` });
        sim.schedule(0, { type: "poll", c: ev.c });
        return;
      }
      m.receiveCount++;
      m.receipt++;
      m.state = "inflight";
      m.visibleAt = now + v.visibilitySec * SEC;
      if (m.processing > 0) {
        st.duplicates++;
        sim.log("warn", c.id, `${m.id} を受信(${m.receiveCount} 回目)。別のコンシューマーがまだ処理中のため重複処理になります`);
      } else sim.log("info", c.id, `ReceiveMessage: ${m.id}(${m.receiveCount} 回目)。可視性タイムアウト ${v.visibilitySec} 秒の間は不可視`);
      m.processing++;
      st.attempts++;
      c.busy = true;
      sim.emit({ from: "c", to: "q", kind: "poll", label: `${c.id} ReceiveMessage ${m.id}`, ok: true, note: `受信 ${m.receiveCount} 回目` });
      sim.emit({ from: "c", to: "c", kind: "process", label: `${m.id} 処理中`, ok: true });
      sim.schedule(v.procSec * SEC, { type: "done", c: ev.c, id: m.id, receipt: m.receipt });
    },
    done(sim, ev) {
      const c = consumers[ev.c];
      const m = msgs.find((x) => x.id === ev.id);
      m.processing--;
      c.busy = false;
      const success = sim.rand() * 100 >= v.failRate;
      if (!success) {
        st.failures++;
        sim.log("error", c.id, `${m.id}: 処理に失敗しました。削除しないため、可視性タイムアウト後に再配信されます`);
        sim.emit({ from: "c", to: "c", kind: "process", label: `${m.id} 処理失敗`, ok: false });
      } else if (terminal(m)) {
        sim.log("warn", c.id, `${m.id}: 処理は終わりましたが、すでに${m.state === "dlq" ? " DLQ に移動" : "削除"}済みでした(重複処理)`);
      } else if (m.receipt !== ev.receipt) {
        st.staleDeletes++;
        sim.log("warn", c.id, `${m.id}: DeleteMessage が失敗(受信ハンドルが古い)。処理中に再可視化・再受信されたためです`);
        sim.emit({ from: "c", to: "q", kind: "request", label: `DeleteMessage ${m.id}`, ok: false, note: "古い受信ハンドル" });
      } else {
        m.state = "deleted";
        st.deleted++;
        sim.log("info", c.id, `${m.id}: 処理成功 → DeleteMessage`);
        sim.emit({ from: "c", to: "q", kind: "request", label: `DeleteMessage ${m.id}`, ok: true });
      }
      sim.schedule(0, { type: "poll", c: ev.c });
    },
    sample(sim) {
      snapshot(sim);
      if (!allDone() && sim.time + SAMPLE_SEC * SEC <= v.durationSec * SEC) sim.schedule(SAMPLE_SEC * SEC, { type: "sample" });
    },
  };

  const sim = createSim({ seed, handlers });
  sim.log("info", "sqs", `開始: 標準キュー、可視性タイムアウト ${v.visibilitySec} 秒、maxReceiveCount ${v.maxReceiveCount}、コンシューマー ${v.consumers} 台`);
  sim.schedule(0, { type: "send", n: 1 });
  consumers.forEach((_, i) => sim.schedule(0, { type: "poll", c: i }));
  sim.schedule(0, { type: "sample" });
  sim.run(v.durationSec * SEC, 500000);
  snapshot(sim);

  const remaining = v.messages - st.deleted - st.dlq;
  const ok = st.dlq === 0 && st.deleted === v.messages;
  const metrics = { ...sim.metrics, sent: st.sent, remaining, revisible: st.revisible, failures: st.failures, staleDeletes: st.staleDeletes, receives: st.attempts, maxOldestAgeSec: Math.round(st.maxOldestAgeSec) };
  let reason = "";
  let blockedAt;
  if (st.dlq) { reason = `${st.dlq} 件が maxReceiveCount を超えて DLQ に移動しました${st.revisible ? "(処理中の再可視化・重複処理が起きています)" : ""}`; blockedAt = "dlq"; }
  else if (remaining) { reason = `時間内に ${remaining} 件が処理しきれずキューに残りました(処理能力 ${(v.consumers / v.procSec).toFixed(2)} 件/秒)`; blockedAt = "q"; }
  return {
    ok,
    summary: ok ? `${v.messages} 件すべてを処理して削除しました。最古メッセージの滞留は最大 ${metrics.maxOldestAgeSec} 秒、重複処理 ${st.duplicates} 件。`
      : `削除 ${st.deleted} 件、DLQ ${st.dlq} 件、残り ${remaining} 件。重複処理 ${st.duplicates} 件。`,
    reason, blockedAt, metrics, series: sim.series, logs: sim.logs, trace: sim.trace,
  };
}

export const LAB = {
  id: "sqs",
  title: "SQS:可視性タイムアウト・重複処理・DLQ",
  services: ["sqs", "ec2"],
  summary: "可視性タイムアウト・コンシューマー数・maxReceiveCount を変えて、滞留・重複処理・DLQ 移動がどう変わるかを試せます。",
  limitations: [
    "標準キュー(少なくとも 1 回の配信)を想定。実際は順序が保証されませんが、結果を決定的にするため最も古い可視メッセージから返します",
    "1 回の受信で 1 件だけ受け取り、ロングポーリングは「メッセージがなければ 2 秒後に再受信」で簡略化しています",
    "処理中に再可視化・再受信されたメッセージを古い受信ハンドルで削除すると失敗するものとして扱います(実際の挙動はこれより複雑です)",
    "DLQ への移動は「受信回数が maxReceiveCount を超える受信の時点」で行うものとしています",
    "処理失敗は seed 付き乱数で決め、可視性タイムアウトの延長(ChangeMessageVisibility)やメッセージ保持期間は扱いません",
    "ログは教育用の簡略ログで、実際の CloudWatch メトリクス名・ログ形式とは異なります",
  ],
  sources: [
    { title: "Amazon SQS デベロッパーガイド: 可視性タイムアウト", url: "https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html" },
    { title: "Amazon SQS デベロッパーガイド: デッドレターキュー", url: "https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html" },
    { title: "Amazon SQS デベロッパーガイド: 標準キュー(少なくとも 1 回の配信)", url: "https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues-at-least-once-delivery.html" },
    { title: "Amazon SQS デベロッパーガイド: Amazon SQS で使用できる CloudWatch メトリクス", url: "https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-available-cloudwatch-metrics.html" },
  ],
  params,
  presets: [
    { label: "正しい設定", values: { ...defaults } },
    { label: "可視性タイムアウトが短い", values: { ...defaults, visibilitySec: 10 } },
    { label: "コンシューマー不足", values: { ...defaults, consumers: 2 } },
  ],
  validate,
  run,
  // コスト概算(P4-08)。Send / Receive / Delete をそれぞれ 1 リクエストと数える簡略計算。単価は仮の値
  cost(values, result, prices = {}) {
    const m = result?.metrics || {};
    const reqs = (m.sent || 0) + (m.receives || 0) + (m.deleted || 0);
    const unitPrice = prices.request ?? 0.0000004;
    const subtotal = Math.round(reqs * unitPrice * 1e8) / 1e8;
    return { region: "ap-northeast-1", currency: "USD", items: [{ key: "request", label: "SQS 標準キューのリクエスト(送信 + 受信 + 削除)", qty: reqs, unit: "リクエスト", unitPrice, subtotal }], total: subtotal, note: "無料利用枠・空の受信(ポーリング)・64KB 単位の課金は考慮しない。単価は仮の値です。" };
  },
  diagram: {
    canvas: { width: 900, height: 420 },
    zones: [{ kind: "region", x: 230, y: 90, width: 280, height: 320, label: "AWS Region" }],
    nodes: [
      { id: "p", name: "Producer", svc: "ec2", x: 100, y: 180, description: "メッセージをキューへ送るアプリケーション" },
      { id: "q", name: "SQS キュー(標準)", svc: "sqs", x: 370, y: 180, description: "受信要求に応じてメッセージを返す。受信しただけでは削除しない" },
      { id: "dlq", name: "DLQ", svc: "sqs", x: 370, y: 350, description: "受信回数が maxReceiveCount を超えたメッセージを隔離する" },
      { id: "c", name: "Consumer 群", svc: "ec2", x: 720, y: 180, description: "ポーリングして処理し、成功したら DeleteMessage するワーカー" },
    ],
  },
};
