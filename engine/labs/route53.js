// engine/labs/route53.js — Route 53 のレコード・TTL・ルーティング方式・ヘルスチェックとリゾルバーのキャッシュを試す操作型ラボ
// 教育用の模擬モデル。実際の AWS API や DNS は呼ばない。仮想時刻でクエリ列を処理する。
import { createSim, validateParams } from "../sim-engine.js";

const IP = { primary: "192.0.2.10", secondary: "198.51.100.20" };
const ALIAS_TTL = 60; // エイリアスは対象(ここでは ALB)の TTL 60 秒を使う簡略化

const params = [
  { key: "recordName", label: "レコード名", type: "select", options: [{ value: "apex", label: "example.com(ゾーン頂点)" }, { value: "www", label: "www.example.com" }], default: "www", group: "レコード" },
  { key: "recordType", label: "レコードタイプ", type: "select", options: [{ value: "A", label: "A(IP アドレス)" }, { value: "CNAME", label: "CNAME(別名)" }, { value: "ALIAS", label: "エイリアス(A, ALB 宛)" }], default: "A", group: "レコード", help: "CNAME はゾーン頂点に作れない。頂点にはエイリアスを使う" },
  { key: "ttl", label: "TTL(秒)", type: "int", min: 0, max: 86400, default: 60, group: "レコード", help: "エイリアスでは指定できず、対象の TTL(ALB は 60 秒)になる" },
  { key: "routing", label: "ルーティングポリシー", type: "select", options: [{ value: "simple", label: "シンプル" }, { value: "failover", label: "フェイルオーバー(プライマリ / セカンダリ)" }, { value: "weighted", label: "加重" }], default: "failover", group: "ルーティング" },
  { key: "weightPrimary", label: "加重: プライマリの重み", type: "int", min: 0, max: 255, default: 100, group: "ルーティング" },
  { key: "weightSecondary", label: "加重: セカンダリの重み", type: "int", min: 0, max: 255, default: 0, group: "ルーティング" },
  { key: "healthCheckAssociated", label: "プライマリのレコードにヘルスチェックを関連付ける", type: "bool", default: true, group: "ヘルスチェック", help: "関連付けがないレコードは常に正常として扱われる" },
  { key: "hcTarget", label: "ヘルスチェックの監視対象", type: "select", options: [{ value: "primary", label: `プライマリ(${IP.primary})` }, { value: "secondary", label: `セカンダリ(${IP.secondary})` }], default: "primary", group: "ヘルスチェック" },
  { key: "hcPath", label: "ヘルスチェックのパス", type: "text", default: "/health", group: "ヘルスチェック" },
  { key: "hcPort", label: "ヘルスチェックのポート", type: "int", min: 1, max: 65535, default: 80, group: "ヘルスチェック" },
  { key: "hcInterval", label: "チェック間隔(秒)", type: "select", options: [{ value: 10, label: "10 秒(高速)" }, { value: 30, label: "30 秒(標準)" }], default: 30, group: "ヘルスチェック" },
  { key: "failureThreshold", label: "失敗しきい値(回)", type: "int", min: 1, max: 10, default: 3, group: "ヘルスチェック" },
  { key: "appHealthPath", label: "アプリが応答するヘルスチェック用パス", type: "text", default: "/health", group: "環境(変更しない)" },
  { key: "appPort", label: "アプリの待ち受けポート", type: "int", min: 1, max: 65535, default: 80, group: "環境(変更しない)" },
  { key: "primaryFailAt", label: "プライマリの障害時刻(秒、-1 で障害なし)", type: "int", min: -1, max: 3600, default: 120, group: "環境(変更しない)" },
  { key: "resolverCache", label: "リゾルバーが TTL に従ってキャッシュする", type: "bool", default: true, group: "環境(変更しない)" },
  { key: "queryInterval", label: "クライアントのクエリ間隔(秒)", type: "int", min: 5, max: 600, default: 30, group: "環境(変更しない)" },
  { key: "duration", label: "観測時間(秒)", type: "int", min: 60, max: 3600, default: 900, group: "環境(変更しない)" },
  { key: "recoverWithin", label: "要件: 障害から切り替えまでの許容秒数", type: "int", min: 30, max: 3600, default: 240, group: "要件" },
];
const defaults = () => Object.fromEntries(params.map((p) => [p.key, p.default]));

export const LAB = {
  id: "route53",
  title: "Route 53:TTL・フェイルオーバー・ヘルスチェックとキャッシュ",
  services: ["route53", "alb", "ec2"],
  summary: "レコードタイプ・TTL・ルーティングポリシー・ヘルスチェックを変えて、プライマリ障害時にクライアントがいつ正常な宛先に切り替わるかを仮想時刻で確認できる。",
  limitations: [
    "宛先はプライマリ / セカンダリの 2 つだけ。ヘルスチェックはプライマリのレコードにだけ関連付けられる",
    "ヘルスチェッカーは 1 か所として扱い、複数リージョンのチェッカーの過半数判定・文字列一致・計算済みヘルスチェックは扱わない",
    "ヘルスチェックの状態は連続失敗 / 成功がしきい値に達したときだけ変わる。新規作成時は正常として始める",
    "リゾルバーは 1 台で、TTL どおりにキャッシュする(TTL を短縮・延長するリゾルバーやブラウザ・OS のキャッシュは扱わない)",
    "加重ルーティングの選択は seed 付き乱数で決める。エイリアスの TTL は ALB の 60 秒に固定し、エイリアスのターゲットヘルス評価は扱わない",
    "CNAME の連鎖解決は 1 段(ALB の DNS 名)として扱う",
  ],
  sources: [
    { title: "Route 53 開発者ガイド: ルーティングポリシーの選択", url: "https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/routing-policy.html" },
    { title: "Route 53 開発者ガイド: エイリアスレコードと非エイリアスレコードの選択", url: "https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/resource-record-sets-choosing-alias-non-alias.html" },
    { title: "Route 53 開発者ガイド: DNS フェイルオーバーの設定", url: "https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/dns-failover-configuring.html" },
    { title: "Route 53 開発者ガイド: ヘルスチェックの作成と更新", url: "https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/health-checks-creating.html" },
    { title: "Route 53 開発者ガイド: ヘルスチェックの正常性の判定方法", url: "https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/dns-failover-determining-health-of-endpoints.html" },
  ],
  params,
  presets: [
    { label: "フェイルオーバー(正しく構成)", values: { ...defaults() } },
    { label: "TTL が長くヘルスチェックなし", values: { ...defaults(), ttl: 3600, healthCheckAssociated: false } },
    { label: "加重 80 / 20", values: { ...defaults(), routing: "weighted", weightPrimary: 80, weightSecondary: 20 } },
  ],
  validate(values) {
    const errs = validateParams(params, values);
    if (errs.length) return errs;
    if (values.recordType === "CNAME" && values.recordName === "apex") errs.push("CNAME レコードはゾーン頂点(example.com)に作成できません。エイリアスレコードを使ってください");
    if (!String(values.hcPath).startsWith("/")) errs.push("ヘルスチェックのパス: / から始めてください");
    if (values.routing === "weighted" && Number(values.weightPrimary) + Number(values.weightSecondary) === 0) errs.push("加重: 重みの合計が 0 です(どちらかを 1 以上にしてください)");
    return errs;
  },
  run(values, { seed = 1 } = {}) {
    const v = { ...defaults(), ...values };
    const errs = this.validate(v);
    if (errs.length) return { ok: false, summary: "設定に誤りがあります", reason: errs.join(" / "), metrics: {}, series: [], logs: [], trace: [], queries: [], errors: errs };
    const ttl = v.recordType === "ALIAS" ? ALIAS_TTL : Number(v.ttl);
    const failAt = Number(v.primaryFailAt) < 0 ? Infinity : Number(v.primaryFailAt) * 1000;
    const interval = Number(v.hcInterval) * 1000, thr = Number(v.failureThreshold), dur = Number(v.duration) * 1000;
    const up = (ep, t) => ep === "secondary" || t < failAt;
    const hcConfigOk = v.hcPath === v.appHealthPath && Number(v.hcPort) === Number(v.appPort);
    const queries = [];
    const handlers = {
      hc(sim) {
        const s = sim.state;
        const target = v.hcTarget;
        const okNow = up(target, sim.time) && hcConfigOk;
        if (okNow) { s.fails = 0; s.succ++; if (!s.healthy && s.succ >= thr) { s.healthy = true; sim.log("info", "hc", "ヘルスチェック: 正常に戻った"); sim.emit({ from: "hc", to: "hc", kind: "process", label: "Healthy", note: "連続成功がしきい値に到達" }); } }
        else {
          s.succ = 0; s.fails++;
          const why = !up(target, sim.time) ? "接続できない(タイムアウト)" : v.hcPath !== v.appHealthPath ? `HTTP 404(${v.hcPath} は存在しない)` : `ポート ${v.hcPort} で接続拒否`;
          if (s.fails === 1 || s.healthy) sim.log("warn", "hc", `ヘルスチェック失敗 ${s.fails}/${thr}: ${IP[target]}:${v.hcPort}${v.hcPath} — ${why}`);
          if (s.healthy && s.fails >= thr) { s.healthy = false; sim.log("error", "hc", "ヘルスチェック: 異常(Unhealthy)と判定"); sim.emit({ from: "hc", to: target, kind: "request", label: `GET ${v.hcPath}`, ok: false, note: why }); sim.emit({ from: "hc", to: "hc", kind: "process", label: "Unhealthy", ok: false, note: `連続 ${thr} 回失敗` }); }
        }
        sim.metric("hcHealthy", s.healthy ? 1 : 0);
        if (sim.time + interval <= dur) sim.schedule(interval, { type: "hc" });
      },
      query(sim, e) {
        const s = sim.state, t = sim.time;
        let answer, fromCache = false;
        sim.emit({ from: "client", to: "resolver", kind: "request", label: `${v.recordName === "apex" ? "example.com" : "www.example.com"} ?`, q: e.i });
        if (v.resolverCache && s.cache && t < s.cache.expires) { answer = s.cache.ep; fromCache = true; s.cacheHits++; }
        else {
          // Route 53 の回答
          const primaryHealthy = !v.healthCheckAssociated || s.healthy;
          if (v.routing === "simple") answer = "primary";
          else if (v.routing === "failover") answer = primaryHealthy ? "primary" : "secondary";
          else {
            let wp = Number(v.weightPrimary), ws = Number(v.weightSecondary);
            if (!primaryHealthy && ws > 0) wp = 0;
            answer = sim.rand() * (wp + ws) < wp ? "primary" : "secondary";
          }
          sim.emit({ from: "resolver", to: "r53", kind: "request", label: "再帰問い合わせ", q: e.i });
          sim.emit({ from: "r53", to: "resolver", kind: "response", label: `${v.recordType === "CNAME" ? "CNAME → " : ""}${IP[answer]}(TTL ${ttl})`, q: e.i, note: v.routing === "failover" ? (v.healthCheckAssociated ? `プライマリのヘルスチェック: ${s.healthy ? "正常" : "異常"}` : "ヘルスチェック未関連付けのためプライマリを常に正常とみなす") : v.routing });
          s.cache = { ep: answer, expires: t + ttl * 1000, at: t };
        }
        const success = up(answer, t);
        const stale = fromCache && !success;
        sim.emit({ from: "resolver", to: "client", kind: "response", label: `${IP[answer]}${fromCache ? "(キャッシュ)" : ""}`, q: e.i, ok: true, note: fromCache ? `残り TTL ${Math.round((s.cache.expires - t) / 1000)} 秒` : undefined });
        sim.emit({ from: "client", to: answer, kind: "request", label: "HTTPS", q: e.i, ok: success, note: success ? undefined : "応答なし(障害中の宛先)" });
        if (!success) sim.log("error", "client", `t=${t / 1000}s ${IP[answer]} に接続できない${fromCache ? `(リゾルバーのキャッシュ、残り ${Math.round((s.cache.expires - t) / 1000)} 秒)` : ""}`);
        queries.push({ i: e.i, t: t / 1000, answer: IP[answer], endpoint: answer, fromCache, success, stale });
        sim.metric("success", success ? 1 : 0);
        if (t + Number(v.queryInterval) * 1000 <= dur) sim.schedule(Number(v.queryInterval) * 1000, { type: "query", i: e.i + 1 });
      },
      fail(sim) { sim.log("error", "primary", `プライマリ ${IP.primary} が停止`); sim.emit({ from: "primary", to: "primary", kind: "process", label: "障害発生", ok: false }); },
    };
    const sim = createSim({ seed, state: { healthy: true, fails: 0, succ: 0, cache: null, cacheHits: 0 }, handlers });
    sim.schedule(0, { type: "hc" });
    if (failAt !== Infinity && failAt <= dur) sim.schedule(failAt, { type: "fail" });
    sim.schedule(0, { type: "query", i: 0 });
    sim.run();
    const failed = queries.filter((q) => !q.success);
    const firstFail = failed.length ? failed[0].t : null;
    const lastFail = failed.length ? failed[failed.length - 1].t : null;
    const recoveredAt = failed.length ? (queries.find((q) => q.t > lastFail && q.success)?.t ?? null) : null;
    const deadline = failAt === Infinity ? Infinity : failAt / 1000 + Number(v.recoverWithin);
    const lateFails = failed.filter((q) => q.t > deadline);
    const falseFailover = v.routing === "failover" && queries.some((q) => q.t < failAt / 1000 && q.endpoint === "secondary");
    const ok = lateFails.length === 0 && failed.every((q) => failAt !== Infinity && q.t >= failAt / 1000) && !falseFailover;
    const outage = failed.length ? (recoveredAt != null ? recoveredAt - firstFail : Number(v.duration) - firstFail) : 0;
    const metrics = { falseFailover: falseFailover ? 1 : 0, queries: queries.length, failedQueries: failed.length, cacheHits: sim.state.cacheHits, staleAnswers: queries.filter((q) => q.stale).length, effectiveTtl: ttl, outageSeconds: outage, recoveredAt: recoveredAt ?? -1, route53Queries: queries.length - sim.state.cacheHits };
    let reason;
    if (!ok) {
      if (v.routing === "simple") reason = "シンプルルーティングはヘルスチェックを評価せず、常にプライマリを返す";
      else if (v.routing === "failover" && !v.healthCheckAssociated) reason = "プライマリのレコードにヘルスチェックが関連付けられていないため、常に正常とみなされフェイルオーバーしない";
      else if (v.healthCheckAssociated && v.hcTarget !== "primary") reason = "ヘルスチェックがセカンダリを監視しているため、プライマリの障害を検知できない";
      else if (queries.some((q) => q.stale && q.t > deadline)) reason = `Route 53 は切り替えたが、リゾルバーが TTL ${ttl} 秒の間キャッシュした古い応答(${IP.primary})を返し続けた`;
      else if (!hcConfigOk && failed.length) reason = "ヘルスチェックのパス / ポートがアプリと一致せず、正しく判定できていない";
      else reason = `障害から ${v.recoverWithin} 秒以内に切り替わらなかった`;
      if (falseFailover && lateFails.length === 0) reason = "ヘルスチェックのパス / ポートがアプリと一致せず、正常なプライマリが異常と判定されてセカンダリに寄っている(誤検知)";
    }
    return {
      ok,
      summary: failed.length === 0 ? `全 ${queries.length} クエリが正常な宛先に到達(キャッシュ応答 ${metrics.cacheHits} 件)` : `${failed.length}/${queries.length} クエリが停止中の宛先に向かった。停止 ${outage} 秒${recoveredAt != null ? `、t=${recoveredAt}s に回復` : "、観測時間内に回復せず"}`,
      reason,
      blockedAt: ok ? undefined : falseFailover && lateFails.length === 0 ? "hc" : (v.routing === "failover" && !v.healthCheckAssociated) || (v.healthCheckAssociated && v.hcTarget !== "primary") ? "r53" : queries.some((q) => q.stale && q.t > deadline) ? "resolver" : "r53",
      metrics,
      series: sim.series,
      logs: sim.logs,
      trace: sim.trace,
      queries,
      healthCheckConfigOk: hcConfigOk,
    };
  },
  diagram: {
    canvas: { width: 900, height: 420 },
    zones: [{ kind: "region", x: 600, y: 40, width: 280, height: 360, label: "AWS(2 つの宛先)" }],
    nodes: [
      { id: "client", name: "クライアント", svc: "user", x: 80, y: 210, description: "一定間隔で名前解決して HTTPS 接続する" },
      { id: "resolver", name: "リゾルバー", svc: "user", x: 250, y: 210, description: "ISP などの再帰リゾルバー。TTL の間キャッシュする" },
      { id: "r53", name: "Route 53 ホストゾーン", svc: "route53", x: 430, y: 130, description: "レコードとルーティングポリシーに従って回答する" },
      { id: "hc", name: "ヘルスチェック", svc: "route53", x: 430, y: 300, description: "対象のパス・ポートを定期的に確認する" },
      { id: "primary", name: "プライマリ(東京 ALB)", svc: "alb", x: 740, y: 120, description: IP.primary },
      { id: "secondary", name: "セカンダリ(大阪 ALB)", svc: "alb", x: 740, y: 300, description: IP.secondary },
    ],
  },
};
