// engine/labs/dynamodb.js — DynamoDB の容量モード・Auto Scaling・ホットキー・SDK の再試行を試す操作型ラボ
// 教育用の模擬モデル。実際の AWS API は呼ばない。1 秒刻みの仮想時刻でリクエストを集計する。
import { createSim, validateParams } from "../sim-engine.js";

const PART_LIMIT = { read: 3000, write: 1000 }; // 1 パーティションあたりの上限(RCU / WCU)
const OD_LIMIT = { read: 40000, write: 40000 }; // オンデマンドのテーブル上限(既定クォータの目安)
const PRICE = { rcuHour: 0.00013, wcuHour: 0.00065, odRead: 0.125 / 1e6, odWrite: 0.625 / 1e6 }; // us-east-1 の概算(変わることがある)

const params = [
  { key: "capacityMode", label: "容量モード", type: "select", options: [{ value: "provisioned", label: "プロビジョンド" }, { value: "on-demand", label: "オンデマンド" }], default: "provisioned", group: "テーブル" },
  { key: "rcu", label: "プロビジョンド RCU", type: "int", min: 1, max: 80000, default: 1000, group: "テーブル", help: "1 RCU = 4 KB 以下の強い整合性読み込み 1 回/秒" },
  { key: "wcu", label: "プロビジョンド WCU", type: "int", min: 1, max: 80000, default: 1000, group: "テーブル", help: "1 WCU = 1 KB 以下の書き込み 1 回/秒" },
  { key: "autoScaling", label: "Auto Scaling(ターゲット追跡)", type: "bool", default: false, group: "テーブル" },
  { key: "targetUtil", label: "Auto Scaling の目標使用率(%)", type: "int", min: 20, max: 90, default: 70, group: "テーブル" },
  { key: "maxCapacity", label: "Auto Scaling の最大容量(RCU / WCU)", type: "int", min: 1, max: 80000, default: 4000, group: "テーブル" },
  { key: "partitions", label: "パーティション数(参考)", type: "int", min: 1, max: 50, default: 4, group: "テーブル", help: "簡略化のため固定。ホットキーは 1 つのパーティションに集中する" },
  { key: "readRate", label: "読み込みリクエスト(回/秒)", type: "int", min: 0, max: 50000, default: 600, group: "ワークロード(変更しない)" },
  { key: "writeRate", label: "書き込みリクエスト(回/秒)", type: "int", min: 0, max: 50000, default: 600, group: "ワークロード(変更しない)" },
  { key: "hotKeyPct", label: "1 つのパーティションキーに集中する割合(%)", type: "int", min: 0, max: 100, default: 10, group: "データモデル", help: "書き込みシャーディング(キーにサフィックスを付けて分散)などで下げられる" },
  { key: "maxRetries", label: "SDK の最大再試行回数", type: "int", min: 0, max: 10, default: 3, group: "SDK" },
  { key: "baseDelayMs", label: "指数バックオフの基準待ち時間(ms)", type: "int", min: 10, max: 5000, default: 100, group: "SDK" },
  { key: "duration", label: "観測時間(秒)", type: "int", min: 30, max: 1800, default: 300, group: "ワークロード(変更しない)" },
];
const defaults = () => Object.fromEntries(params.map((p) => [p.key, p.default]));

export const LAB = {
  id: "dynamodb",
  title: "DynamoDB:容量モード・ホットパーティション・再試行",
  services: ["dynamodb", "cloudwatch"],
  summary: "容量モード・RCU / WCU・Auto Scaling・ホットキーの割合・SDK の再試行を変えて、スロットリング・再試行・最終的な失敗の数を仮想時刻で確認できる。",
  limitations: [
    "1 秒刻みの集計モデル。項目サイズは 4 KB 以下の強い整合性読み込み / 1 KB 以下の書き込みに固定し、1 リクエスト = 1 RCU / 1 WCU とする",
    "パーティション数は固定値。ホットキーの割合は 1 つのパーティションに集中し、残りは均等に分散するとする。1 パーティションの上限は 3000 RCU / 1000 WCU",
    "アダプティブキャパシティは「ホットパーティションもパーティション上限まではテーブル容量を使える」として即時に効くとする。バーストキャパシティ・パーティション分割は扱わない",
    "Auto Scaling は 60 秒ごとに評価し、目標使用率を 2 回連続で超えたら拡張する簡略モデル(縮小・クールダウンは扱わない)",
    "オンデマンドはテーブル上限 40000 まで即時に処理できるとする(実際には以前のピークの 2 倍を超える急増でスロットリングされることがある)",
    "再試行は「基準待ち時間 × 2^回数」に seed 付き乱数のジッターをかけ、1 秒単位に切り上げる。料金は us-east-1 の概算",
  ],
  sources: [
    { title: "DynamoDB 開発者ガイド: 読み込み/書き込みキャパシティモード", url: "https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/capacity-mode.html" },
    { title: "DynamoDB 開発者ガイド: パーティションキーを効率的に設計して使用するためのベストプラクティス", url: "https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-partition-key-design.html" },
    { title: "DynamoDB 開発者ガイド: 書き込みシャーディングを使用したワークロードの均等な分散", url: "https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/bp-partition-key-sharding.html" },
    { title: "DynamoDB 開発者ガイド: Auto Scaling によるスループットキャパシティの自動管理", url: "https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/AutoScaling.html" },
    { title: "DynamoDB 開発者ガイド: エラー処理(再試行とエクスポネンシャルバックオフ)", url: "https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Programming.Errors.html" },
  ],
  params,
  presets: [
    { label: "十分な容量・偏りなし", values: { ...defaults() } },
    { label: "ホットキー 80%", values: { ...defaults(), writeRate: 1500, wcu: 2000, hotKeyPct: 80 } },
    { label: "オンデマンド", values: { ...defaults(), capacityMode: "on-demand" } },
  ],
  validate(values) {
    const errs = validateParams(params, values);
    if (errs.length) return errs;
    if (values.capacityMode === "provisioned" && values.autoScaling && (Number(values.maxCapacity) < Number(values.rcu) || Number(values.maxCapacity) < Number(values.wcu))) errs.push("Auto Scaling の最大容量は、現在の RCU / WCU 以上にしてください");
    if (values.capacityMode === "on-demand" && values.autoScaling) errs.push("Auto Scaling はプロビジョンドモードでだけ使えます(オンデマンドでは不要)");
    return errs;
  },
  run(values, { seed = 1 } = {}) {
    const v = { ...defaults(), ...values };
    const errs = this.validate(v);
    if (errs.length) return { ok: false, summary: "設定に誤りがあります", reason: errs.join(" / "), metrics: {}, series: [], logs: [], trace: [], errors: errs };
    const P = Number(v.partitions), hot = Number(v.hotKeyPct) / 100, dur = Number(v.duration);
    const prov = v.capacityMode === "provisioned";
    const kinds = ["read", "write"];
    const rate = { read: Number(v.readRate), write: Number(v.writeRate) };
    const totals = { read: { requests: 0, throttled: 0, retries: 0, succeeded: 0, failed: 0, hotThrottled: 0, consumed: 0 }, write: { requests: 0, throttled: 0, retries: 0, succeeded: 0, failed: 0, hotThrottled: 0, consumed: 0 } };
    const backoffSec = (sim, attempt) => Math.max(1, Math.ceil((Number(v.baseDelayMs) * 2 ** attempt * (0.5 + 0.5 * sim.rand())) / 1000));
    let lastMinuteThrottles = 0, firstThrottleAt = null;
    const handlers = {
      tick(sim, e) {
        const s = sim.state, sec = e.sec;
        for (const k of kinds) {
          const due = s.retries[k][sec] || {}; delete s.retries[k][sec];
          const groups = { 0: rate[k], ...Object.fromEntries(Object.entries(due).map(([a, n]) => [a, n])) };
          if (!rate[k]) groups[0] = 0;
          const demand = Object.values(groups).reduce((a, b) => a + b, 0);
          totals[k].requests += rate[k];
          if (!demand) continue;
          const hotShare = hot + (1 - hot) / P;
          const hotD = demand * hotShare, coldD = demand - hotD;
          let servedHot = Math.min(hotD, PART_LIMIT[k]), servedCold = Math.min(coldD, PART_LIMIT[k] * Math.max(P - 1, 0));
          const tableCap = prov ? s.cap[k] : OD_LIMIT[k];
          const sum = servedHot + servedCold;
          if (sum > tableCap) { const f = tableCap / sum; servedHot *= f; servedCold *= f; }
          const served = Math.floor(servedHot + servedCold + 1e-9);
          const f = served / demand;
          let thrTotal = 0, servedCount = 0;
          for (const [a, n] of Object.entries(groups)) {
            const ok = Math.min(n, Math.round(n * f)); const th = n - ok;
            servedCount += ok; thrTotal += th;
            if (th > 0) {
              if (Number(a) < Number(v.maxRetries)) { const t = sec + backoffSec(sim, Number(a)); s.retries[k][t] = s.retries[k][t] || {}; s.retries[k][t][Number(a) + 1] = (s.retries[k][t][Number(a) + 1] || 0) + th; totals[k].retries += th; }
              else totals[k].failed += th;
            }
          }
          totals[k].succeeded += servedCount; totals[k].throttled += thrTotal; totals[k].consumed += servedCount;
          const hotThr = Math.max(0, Math.round(hotD - servedHot)); totals[k].hotThrottled += Math.min(hotThr, thrTotal);
          s.consumedWindow[k] += servedCount;
          if (thrTotal > 0 && firstThrottleAt == null) firstThrottleAt = sec;
          if (sec >= dur - 60) lastMinuteThrottles += thrTotal;
          sim.metric(`${k}Throttled`, thrTotal);
          sim.metric(`${k}Consumed`, servedCount);
          if (sec % 30 === 0 || (thrTotal > 0 && !s.loggedThr[k])) {
            const hotHit = hotD > PART_LIMIT[k] && thrTotal > 0;
            const tableHit = demand > tableCap && thrTotal > 0;
            if (thrTotal > 0) {
              s.loggedThr[k] = true;
              sim.log("warn", "ddb", `t=${sec}s ${k === "read" ? "読み込み" : "書き込み"}で ${thrTotal} 件スロットリング(${hotHit ? `ホットパーティション ${Math.round(hotD)}/${PART_LIMIT[k]}` : ""}${hotHit && tableHit ? "、" : ""}${tableHit ? `テーブル容量 ${Math.round(demand)}/${tableCap}` : ""})`);
              sim.emit({ from: "app", to: "phot", kind: "request", label: `${k === "read" ? "GetItem" : "PutItem"} ×${Math.round(hotD)}`, ok: !hotHit && !tableHit, note: hotHit ? "パーティション上限を超えた: ProvisionedThroughputExceededException" : tableHit ? "テーブル容量を超えた" : undefined });
              sim.emit({ from: "app", to: "pcold", kind: "request", label: `${k === "read" ? "GetItem" : "PutItem"} ×${Math.round(coldD)}`, ok: !tableHit, note: tableHit ? "テーブル容量を超えた" : undefined });
              if (Number(v.maxRetries) > 0) sim.emit({ from: "app", to: "app", kind: "process", label: `再試行(指数バックオフ)×${thrTotal}`, note: `基準 ${v.baseDelayMs}ms × 2^n + ジッター` });
            } else if (sec % 60 === 0) {
              sim.emit({ from: "app", to: "ddb", kind: "request", label: `${k === "read" ? "読み込み" : "書き込み"} ${demand} 回/秒`, ok: true });
            }
          }
        }
        // Auto Scaling の評価(60 秒ごと)
        if (prov && v.autoScaling && sec > 0 && sec % 60 === 0) {
          for (const k of kinds) {
            const consumedAvg = s.consumedWindow[k] / 60 + (totals[k].throttled ? 0 : 0);
            const offered = rate[k];
            const util = (Math.max(consumedAvg, offered) / s.cap[k]) * 100;
            if (util > Number(v.targetUtil)) { s.over[k]++; } else s.over[k] = 0;
            if (s.over[k] >= 2) {
              const next = Math.min(Number(v.maxCapacity), Math.ceil(Math.max(consumedAvg, offered) / (Number(v.targetUtil) / 100)));
              if (next > s.cap[k]) {
                sim.log("info", "as", `Auto Scaling: ${k === "read" ? "RCU" : "WCU"} ${s.cap[k]} → ${next}(使用率 ${Math.round(util)}%)`);
                sim.emit({ from: "as", to: "ddb", kind: "process", label: `${k === "read" ? "RCU" : "WCU"} ${s.cap[k]} → ${next}` });
                s.cap[k] = next; s.over[k] = 0;
              }
            }
            s.consumedWindow[k] = 0;
            sim.metric(`${k}Capacity`, s.cap[k]);
          }
        } else if (sec % 60 === 0) { for (const k of kinds) s.consumedWindow[k] = 0; }
        const pendingRetries = kinds.some((k) => Object.keys(s.retries[k]).length);
        if (sec + 1 < dur || (pendingRetries && sec < dur + 120)) sim.schedule(1000, { type: "tick", sec: sec + 1, extra: sec + 1 >= dur });
      },
    };
    // 観測時間を過ぎた後は新規リクエストを止めて再試行だけを処理する
    const origTick = handlers.tick;
    handlers.tick = (sim, e) => { if (e.extra) { const saved = { ...rate }; rate.read = 0; rate.write = 0; origTick(sim, e); Object.assign(rate, saved); } else origTick(sim, e); };
    const sim = createSim({ seed, state: { cap: { read: Number(v.rcu), write: Number(v.wcu) }, retries: { read: {}, write: {} }, consumedWindow: { read: 0, write: 0 }, over: { read: 0, write: 0 }, loggedThr: { read: false, write: false } }, handlers });
    sim.schedule(0, { type: "tick", sec: 0 });
    sim.run();
    const T = (key) => totals.read[key] + totals.write[key];
    const cost = prov ? sim.state.cap.read * PRICE.rcuHour + sim.state.cap.write * PRICE.wcuHour : (rate.read * PRICE.odRead + rate.write * PRICE.odWrite) * 3600;
    const failed = T("failed"), throttled = T("throttled");
    const ok = failed === 0 && lastMinuteThrottles === 0;
    const hotLimited = kinds.some((k) => rate[k] * (hot + (1 - hot) / P) > PART_LIMIT[k]);
    const tableLimited = kinds.some((k) => rate[k] > (prov ? sim.state.cap[k] : OD_LIMIT[k]));
    sim.log(ok ? "info" : "error", "app", `集計: 失敗 ${failed} 件 / スロットリング ${throttled} 件(教育用の簡略ログ)`);
    sim.emit({ from: "ddb", to: "app", kind: "response", label: ok ? "すべて成功" : `失敗 ${failed} 件`, ok });
    const metrics = {
      requests: T("requests"), succeeded: T("succeeded"), throttled, retries: T("retries"), failed,
      hotThrottled: T("hotThrottled"), lastMinuteThrottles, firstThrottleAt: firstThrottleAt ?? -1,
      finalRcu: prov ? sim.state.cap.read : 0, finalWcu: prov ? sim.state.cap.write : 0,
      hotPartitionWrite: Math.round(rate.write * (hot + (1 - hot) / P)), hotPartitionRead: Math.round(rate.read * (hot + (1 - hot) / P)),
      estimatedCostPerHour: Math.round(cost * 1000) / 1000,
    };
    let reason;
    if (!ok) {
      const parts = [];
      if (hotLimited) parts.push(`ホットキーで 1 パーティションに集中(書き込み ${metrics.hotPartitionWrite}/1000 WCU、読み込み ${metrics.hotPartitionRead}/3000 RCU)し、テーブル全体の容量に関係なくスロットリング`);
      if (tableLimited) parts.push("テーブルの容量がリクエストレートに足りない");
      if (Number(v.maxRetries) === 0 && throttled) parts.push("SDK の再試行が無効で、スロットリングがそのままエラーになる");
      else if (failed) parts.push(`再試行(最大 ${v.maxRetries} 回)を使い切って失敗`);
      reason = parts.join(" / ") || "スロットリングが続いている";
    }
    return {
      ok,
      summary: `${metrics.requests} リクエスト中 失敗 ${failed}・スロットリング ${throttled}(再試行 ${metrics.retries})。推定 $${metrics.estimatedCostPerHour}/時`,
      reason,
      blockedAt: ok ? undefined : hotLimited ? "phot" : "ddb",
      metrics,
      series: sim.series,
      logs: sim.logs,
      trace: sim.trace,
      totals,
    };
  },
  diagram: {
    canvas: { width: 900, height: 420 },
    zones: [{ kind: "region", x: 330, y: 40, width: 540, height: 340, label: "DynamoDB テーブル(orders)" }],
    nodes: [
      { id: "app", name: "アプリ(SDK)", svc: "ec2", x: 130, y: 210, description: "スロットリング時に指数バックオフで再試行する" },
      { id: "ddb", name: "テーブル全体の容量", svc: "dynamodb", x: 480, y: 210, description: "RCU / WCU(プロビジョンド)またはオンデマンド" },
      { id: "phot", name: "ホットパーティション", svc: "dynamodb", x: 740, y: 120, description: "アクセスが集中するパーティションキー。上限 3000 RCU / 1000 WCU" },
      { id: "pcold", name: "その他のパーティション", svc: "dynamodb", x: 740, y: 300, description: "残りのアクセスが均等に分散" },
      { id: "as", name: "Application Auto Scaling", svc: "cloudwatch", x: 480, y: 340, description: "使用率に応じて RCU / WCU を調整" },
    ],
  },
};
