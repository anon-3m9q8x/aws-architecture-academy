// engine/labs/alb.js — Application Load Balancer の操作型ラボ(LAB-SPEC 準拠)。教育用の簡易モデルで、実際の AWS API は呼ばない。
import { createSim, validateParams } from "../sim-engine.js";

const SEC = 1000;
const REQ_INTERVAL_SEC = 5; // 利用者のリクエスト間隔(固定)
const CLIENT_PORT = 80;     // 利用者は http://(80 番)で接続する
const TRACE_LIMIT = 240;

const params = [
  { key: "listenerPort", label: "リスナーのポート", type: "int", min: 1, max: 65535, default: 80, group: "リスナーとルール", help: "利用者は 80 番(HTTP)で接続します" },
  { key: "rulePath", label: "転送ルールのパス条件", type: "text", default: "/app/*", group: "リスナーとルール", help: "一致したリクエストをターゲットグループへ転送。* はワイルドカード" },
  { key: "defaultAction", label: "デフォルトアクション", type: "select", options: [{ value: "fixed-404", label: "固定レスポンス 404" }, { value: "forward", label: "ターゲットグループへ転送" }], default: "fixed-404", group: "リスナーとルール", help: "どのルールにも一致しないときの動作" },
  { key: "requestPath", label: "利用者がリクエストするパス", type: "text", default: "/app/index.html", group: "リスナーとルール" },
  { key: "tgPort", label: "ターゲットグループのポート", type: "int", min: 1, max: 65535, default: 8080, group: "ターゲットグループ", help: "ALB がターゲットに転送するポート(traffic port)" },
  { key: "targets", label: "登録ターゲット数", type: "int", min: 1, max: 10, default: 2, group: "ターゲットグループ" },
  { key: "hcPath", label: "ヘルスチェックのパス", type: "text", default: "/healthz", group: "ヘルスチェック" },
  { key: "hcPort", label: "ヘルスチェックのポート", type: "text", default: "traffic-port", group: "ヘルスチェック", help: "traffic-port(ターゲットグループのポート)または 1〜65535 の番号" },
  { key: "hcMatcher", label: "成功コード", type: "text", default: "200", group: "ヘルスチェック", help: "例: 200 / 200,302 / 200-299(200〜499 の範囲)" },
  { key: "healthyThreshold", label: "正常のしきい値", type: "int", min: 2, max: 10, default: 3, group: "ヘルスチェック", help: "連続で成功したら healthy にする回数" },
  { key: "unhealthyThreshold", label: "非正常のしきい値", type: "int", min: 2, max: 10, default: 2, group: "ヘルスチェック", help: "連続で失敗したら unhealthy にする回数" },
  { key: "hcInterval", label: "間隔 (秒)", type: "int", min: 5, max: 300, default: 10, group: "ヘルスチェック" },
  { key: "hcTimeout", label: "タイムアウト (秒)", type: "int", min: 2, max: 120, default: 5, group: "ヘルスチェック", help: "間隔より短くする" },
  { key: "sgSource", label: "ターゲットの SG: 許可する送信元", type: "select", options: [{ value: "alb-sg", label: "ALB のセキュリティグループ" }, { value: "0.0.0.0/0", label: "0.0.0.0/0(インターネット全体)" }, { value: "none", label: "許可ルールなし" }], default: "alb-sg", group: "ターゲットのセキュリティグループ" },
  { key: "sgPortFrom", label: "ターゲットの SG: ポート(開始)", type: "int", min: 0, max: 65535, default: 8080, group: "ターゲットのセキュリティグループ" },
  { key: "sgPortTo", label: "ターゲットの SG: ポート(終了)", type: "int", min: 0, max: 65535, default: 8080, group: "ターゲットのセキュリティグループ" },
  { key: "appPort", label: "アプリの待ち受けポート", type: "int", min: 1, max: 65535, default: 8080, group: "アプリ (EC2)" },
  { key: "appPaths", label: "アプリが 200 を返すパス", type: "text", default: "/app/*,/healthz", group: "アプリ (EC2)", help: "カンマ区切り。それ以外のパスは 404" },
  { key: "durationSec", label: "シミュレーション時間 (秒)", type: "int", min: 60, max: 1800, default: 300, group: "シミュレーション" },
];

const defaults = Object.fromEntries(params.map((p) => [p.key, p.default]));

function norm(v) {
  const o = { ...defaults, ...v };
  for (const p of params) {
    if (p.type === "int" || p.type === "number") o[p.key] = Number(o[p.key]);
    if (p.type === "text") o[p.key] = String(o[p.key] ?? "").trim();
  }
  return o;
}

/** "200" / "200,302" / "200-299" → [[lo, hi], ...] / 不正なら null */
export function parseMatcher(s) {
  const parts = String(s).split(",").map((x) => x.trim()).filter(Boolean);
  if (!parts.length) return null;
  const out = [];
  for (const p of parts) {
    const m = /^(\d{3})(?:-(\d{3}))?$/.exec(p);
    if (!m) return null;
    const lo = +m[1], hi = m[2] ? +m[2] : lo;
    if (lo < 200 || hi > 499 || lo > hi) return null;
    out.push([lo, hi]);
  }
  return out;
}
const matches = (ranges, code) => ranges.some(([lo, hi]) => code >= lo && code <= hi);
/** パス条件(* ワイルドカード)を正規表現に。教材の文字列は eval しない */
function pathRe(pattern) {
  const esc = pattern.split("*").map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
  return new RegExp(`^${esc}$`);
}
const pathOk = (patterns, path) => patterns.some((p) => pathRe(p).test(path));
const appPathList = (v) => String(v.appPaths).split(",").map((x) => x.trim()).filter(Boolean);
/** アプリがそのパスに 200 を返すか */
export const appServes = (v, path) => pathOk(appPathList(v), String(path).trim());
export const effectiveHcPort = (v) => (v.hcPort === "traffic-port" ? Number(v.tgPort) : Number(v.hcPort));
/** ターゲットの SG が ALB からの port を許可するか */
export const sgAllows = (v, port) => v.sgSource !== "none" && port >= v.sgPortFrom && port <= v.sgPortTo;

function validate(values) {
  const v = norm(values);
  const errs = [];
  if (!parseMatcher(v.hcMatcher)) errs.push("成功コードは 200〜499 の範囲で、200 / 200,302 / 200-299 の形式にしてください");
  if (v.hcPort !== "traffic-port" && !(Number.isInteger(Number(v.hcPort)) && Number(v.hcPort) >= 1 && Number(v.hcPort) <= 65535)) errs.push("ヘルスチェックのポートは traffic-port または 1〜65535 にしてください");
  if (v.hcTimeout >= v.hcInterval) errs.push("ヘルスチェックのタイムアウトは間隔より短くしてください");
  if (v.sgPortFrom > v.sgPortTo) errs.push("ターゲットの SG のポート範囲は 開始 ≦ 終了 にしてください");
  for (const [k, label] of [["hcPath", "ヘルスチェックのパス"], ["rulePath", "転送ルールのパス条件"], ["requestPath", "リクエストするパス"]]) {
    if (!v[k].startsWith("/")) errs.push(`${label}は / で始めてください`);
  }
  if (!appPathList(v).length) errs.push("アプリが 200 を返すパスを 1 つ以上入力してください");
  return errs;
}

/** ALB → ターゲット 1 回分の HTTP の結果(ヘルスチェックとリクエストで共通) */
function probe(v, port, path) {
  if (!sgAllows(v, port)) return { code: 0, kind: "timeout", note: `ターゲットの SG が ALB からの TCP ${port} を許可していない(応答なし)` };
  if (port !== v.appPort) return { code: 0, kind: "refused", note: `ポート ${port} で待ち受けていない(アプリは :${v.appPort})` };
  if (!pathOk(appPathList(v), path)) return { code: 404, kind: "http", note: `アプリに ${path} がない` };
  return { code: 200, kind: "http", note: "" };
}

function run(values, { seed = 1 } = {}) {
  const v = norm(values);
  const errs = [...validateParams(params, v), ...validate(v)];
  if (errs.length) return { ok: false, summary: "設定にエラーがあります", reason: errs.join(" / "), metrics: {}, series: [], logs: [], trace: [], errors: errs };

  const ranges = parseMatcher(v.hcMatcher);
  const hcPort = effectiveHcPort(v);
  const tg = Array.from({ length: v.targets }, (_, i) => ({ id: `i-${String(i + 1).padStart(3, "0")}`, state: "initial", ok: 0, ng: 0, reason: "Elb.RegistrationInProgress", lastCode: null }));
  const st = { reqs: 0, success: 0, judged: 0, judgedOk: 0, codes: {}, failOpen: 0, rr: 0, lastReason: "", lastBlock: undefined, hcLogged: {} };
  const emit = (sim, item) => { if (sim.trace.length < TRACE_LIMIT) sim.emit(item); };

  const handlers = {
    hc(sim, ev) {
      const x = tg[ev.idx];
      const r = probe(v, hcPort, v.hcPath);
      const timedOut = r.kind === "timeout";
      const pass = r.kind === "http" && matches(ranges, r.code);
      x.lastCode = r.code || null;
      const label = timedOut ? "応答なし" : r.kind === "refused" ? "接続拒否" : String(r.code);
      emit(sim, { from: "alb", to: "ec2", kind: "healthCheck", label: `HC ${x.id} ${v.hcPath}:${hcPort} → ${label}`, ok: pass, note: pass ? "" : (r.note || `成功コード ${v.hcMatcher} に含まれない`) });
      if (pass) { x.ok++; x.ng = 0; } else { x.ng++; x.ok = 0; }
      const before = x.state;
      if (pass && x.state !== "healthy" && x.ok >= v.healthyThreshold) { x.state = "healthy"; x.reason = ""; }
      if (!pass && x.state !== "unhealthy" && x.ng >= v.unhealthyThreshold) {
        x.state = "unhealthy";
        x.reason = timedOut ? "Target.Timeout" : r.kind === "refused" ? "Target.FailedHealthChecks" : "Target.ResponseCodeMismatch";
      }
      if (before !== x.state) {
        sim.log(x.state === "healthy" ? "info" : "warn", "target-health", `${x.id}: ${before} → ${x.state}${x.reason ? `(${x.reason})` : ""}`);
        emit(sim, { from: "tg", to: "tg", kind: "process", label: `${x.id} ${x.state}`, ok: x.state === "healthy" });
      }
      if (!pass && !st.hcLogged[x.id]) {
        st.hcLogged[x.id] = true;
        sim.log("warn", "alb", `ヘルスチェック失敗 ${x.id}: GET ${v.hcPath} :${hcPort} → ${label}${r.kind === "http" ? `(成功コード ${v.hcMatcher})` : ""}`);
      }
      if (sim.time + v.hcInterval * SEC <= v.durationSec * SEC) sim.schedule(v.hcInterval * SEC, ev);
    },
    req(sim) {
      st.reqs++;
      const judge = sim.time >= (v.durationSec * SEC) / 2; // 後半だけで判定(起動直後の initial 期間を除く)
      const done = (code, at, note) => {
        st.codes[code] = (st.codes[code] || 0) + 1;
        const ok = code === 200;
        if (ok) st.success++;
        if (judge) { st.judged++; if (ok) st.judgedOk++; }
        if (!ok) { st.lastReason = note; st.lastBlock = at; }
        if (!ok && st.codes[code] === 1) sim.log("error", "alb-access", `GET ${v.requestPath} → ${code}: ${note}`);
      };
      emit(sim, { from: "u", to: "alb", kind: "request", label: `GET ${v.requestPath}`, ok: v.listenerPort === CLIENT_PORT, note: v.listenerPort === CLIENT_PORT ? "" : `:${CLIENT_PORT} のリスナーがない` });
      if (v.listenerPort !== CLIENT_PORT) { done(0, "alb", `ポート ${CLIENT_PORT} のリスナーがありません(リスナーは :${v.listenerPort})`); return next(sim); }
      const ruleHit = pathOk([v.rulePath], v.requestPath);
      if (!ruleHit && v.defaultAction === "fixed-404") {
        emit(sim, { from: "alb", to: "alb", kind: "process", label: "固定 404", ok: false, note: `パス条件 ${v.rulePath} に一致しない` });
        done(404, "alb", `転送ルール ${v.rulePath} に一致せず、デフォルトアクション(固定 404)が返りました`);
        return next(sim);
      }
      const healthy = tg.filter((x) => x.state === "healthy");
      let pool = healthy;
      if (!healthy.length) {
        if (tg.every((x) => x.state === "unhealthy")) { pool = tg; st.failOpen++; }
        else {
          emit(sim, { from: "alb", to: "tg", kind: "request", label: "503", ok: false, note: "healthy なターゲットがない" });
          done(503, "tg", "healthy なターゲットがありません(登録直後のヘルスチェック中)");
          return next(sim);
        }
      }
      const x = pool[st.rr++ % pool.length];
      const r = probe(v, v.tgPort, v.requestPath);
      const code = r.kind === "timeout" ? 504 : r.kind === "refused" ? 502 : r.code;
      emit(sim, { from: "alb", to: "ec2", kind: "request", label: `${x.id}:${v.tgPort} → ${code}`, ok: code === 200, note: (pool === healthy ? "" : "全ターゲット unhealthy のためフェイルオープン。") + r.note });
      done(code, code === 504 ? "sg" : "ec2", code === 504 ? `ターゲットが応答せずタイムアウトしました(${r.note})` : code === 502 ? `ターゲットが接続を拒否しました(${r.note})` : `ターゲットが ${code} を返しました(${r.note})`);
      next(sim);
    },
    sample(sim) {
      sim.metric("healthy", tg.filter((x) => x.state === "healthy").length);
      sim.metric("unhealthy", tg.filter((x) => x.state === "unhealthy").length);
      sim.metric("success", st.success);
      sim.metric("requests", st.reqs);
      if (sim.time + 10 * SEC <= v.durationSec * SEC) sim.schedule(10 * SEC, { type: "sample" });
    },
  };
  function next(sim) { if (sim.time + REQ_INTERVAL_SEC * SEC <= v.durationSec * SEC) sim.schedule(REQ_INTERVAL_SEC * SEC, { type: "req" }); }

  const sim = createSim({ seed, handlers });
  sim.log("info", "alb", `開始: リスナー :${v.listenerPort} / ルール ${v.rulePath} → TG :${v.tgPort}、ヘルスチェック GET ${v.hcPath} :${hcPort}(成功コード ${v.hcMatcher}、${v.hcInterval} 秒ごと)`);
  tg.forEach((_, i) => sim.schedule(i * SEC, { type: "hc", idx: i })); // ターゲットごとに 1 秒ずらす
  sim.schedule(REQ_INTERVAL_SEC * SEC, { type: "req" });
  sim.schedule(0, { type: "sample" });
  sim.run(v.durationSec * SEC, 100000);

  const healthyEnd = tg.filter((x) => x.state === "healthy").length;
  const successRate = st.judged ? st.judgedOk / st.judged : 0;
  const ok = healthyEnd === v.targets && successRate === 1;
  const metrics = {
    ...sim.metrics, healthy: healthyEnd, targets: v.targets, requests: st.reqs, success: st.success,
    successRate: Math.round(successRate * 1000) / 10, codes: st.codes, failOpenRequests: st.failOpen,
    targetHealth: tg.map((x) => ({ id: x.id, state: x.state, reason: x.reason, lastCode: x.lastCode })), hcPort,
  };
  let reason = "", blockedAt;
  if (!ok) {
    if (successRate < 1) { reason = st.lastReason; blockedAt = st.lastBlock; }
    else { const u = tg.find((x) => x.state !== "healthy"); reason = `リクエストは成功していますが、ターゲット ${u.id} が ${u.state}(${u.reason})です。全ターゲット unhealthy 時のフェイルオープンで動いているだけかもしれません`; blockedAt = "tg"; }
  }
  return {
    ok,
    summary: ok ? `全 ${v.targets} 台が healthy で、後半のリクエストはすべて 200 でした。`
      : `healthy ${healthyEnd}/${v.targets} 台、後半のリクエスト成功率 ${metrics.successRate}% でした。`,
    reason, blockedAt, metrics, series: sim.series, logs: sim.logs, trace: sim.trace,
  };
}

export const LAB = {
  id: "alb",
  title: "ALB:リスナー・ターゲットグループ・ヘルスチェック",
  services: ["alb", "ec2", "vpc"],
  summary: "リスナーのルール、ヘルスチェック(パス・ポート・成功コード・しきい値)、ターゲットの SG を変えて、ターゲットが healthy になりリクエストが届くかを試せます。",
  limitations: [
    "ヘルスチェックは各ターゲットに 1 秒ずつずらして間隔ごとに 1 回送るだけの簡略化で、実際の ALB ノードごとの複数のヘルスチェックや揺らぎは扱いません",
    "ターゲットは initial から始まり、連続成功が正常のしきい値に達すると healthy、連続失敗が非正常のしきい値に達すると unhealthy になるとしています(登録解除の draining は扱いません)",
    "全ターゲットが unhealthy のときは全ターゲットへ転送する(フェイルオープン)動作だけを模擬し、アベイラビリティーゾーン単位の判定やクロスゾーンの設定は省略しています",
    "ALB 自身のセキュリティグループ・NACL・ルートテーブルは正しく設定済みとし、ターゲットの SG(送信元は ALB の SG または 0.0.0.0/0)だけを評価します",
    "転送ルールはパス条件 1 つとデフォルトアクションだけです。HTTPS リスナー・ホスト条件・重み付けは扱いません",
    "アプリの応答は「パスが一致すれば 200、なければ 404」という簡易モデルです。ログはアクセスログ・ターゲットヘルスを模した教育用の簡略ログです",
  ],
  sources: [
    { title: "Application Load Balancer ユーザーガイド: ターゲットグループのヘルスチェック", url: "https://docs.aws.amazon.com/elasticloadbalancing/latest/application/target-group-health-checks.html" },
    { title: "Application Load Balancer ユーザーガイド: リスナールール", url: "https://docs.aws.amazon.com/elasticloadbalancing/latest/application/listener-rules.html" },
    { title: "Application Load Balancer ユーザーガイド: ターゲットグループ", url: "https://docs.aws.amazon.com/elasticloadbalancing/latest/application/load-balancer-target-groups.html" },
    { title: "Application Load Balancer ユーザーガイド: ロードバランサーのセキュリティグループ", url: "https://docs.aws.amazon.com/elasticloadbalancing/latest/application/load-balancer-update-security-groups.html" },
    { title: "Application Load Balancer ユーザーガイド: トラブルシューティング", url: "https://docs.aws.amazon.com/elasticloadbalancing/latest/application/load-balancer-troubleshooting.html" },
  ],
  params,
  presets: [
    { label: "正しい設定", values: { ...defaults } },
    { label: "ヘルスチェックのパス誤り", values: { ...defaults, hcPath: "/health" } },
    { label: "SG のポート誤り", values: { ...defaults, sgPortFrom: 80, sgPortTo: 80 } },
    { label: "ルールに一致しない", values: { ...defaults, requestPath: "/api/users" } },
  ],
  validate,
  run,
  diagram: {
    canvas: { width: 900, height: 420 },
    zones: [
      { kind: "vpc", x: 170, y: 40, width: 715, height: 360, label: "VPC" },
      { kind: "group", x: 620, y: 120, width: 250, height: 260, label: "ターゲットの SG" },
    ],
    nodes: [
      { id: "u", name: "User", svc: "user", x: 70, y: 250, description: "http://(80 番)で ALB に接続する利用者" },
      { id: "alb", name: "ALB(リスナー)", svc: "alb", x: 280, y: 250, description: "リスナーのルールでパスを判定し、ターゲットグループへ転送する。ヘルスチェックも送る" },
      { id: "tg", name: "ターゲットグループ", svc: "alb", x: 470, y: 250, description: "登録ターゲットとヘルスチェック設定。healthy なターゲットだけに転送する" },
      { id: "sg", name: "セキュリティグループ", svc: "vpc", x: 680, y: 90, description: "ターゲットの SG。ALB の SG からのポートを許可する必要がある" },
      { id: "ec2", name: "EC2(アプリ)", svc: "ec2", x: 740, y: 250, description: "アプリが待ち受けるポートと、応答するパスを持つ" },
    ],
  },
};
