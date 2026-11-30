// engine/labs/cloudfront.js — CloudFront のキャッシュキー・TTL・再検証・無効化・OAC を試す操作型ラボ
// 教育用の模擬モデル。実際の AWS API は呼ばない。
import { createSim, validateParams } from "../sim-engine.js";

const MAX_REQ = 20;

/** "/a.png?v=1 @0s, /a.png?v=2 @10s" または "0 /a.png"(改行区切り)を解析する */
export function parseRequests(text) {
  const items = String(text || "").split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
  const out = [];
  const errors = [];
  items.forEach((s, i) => {
    let m = /^(\/\S*)\s*@\s*(\d+(?:\.\d+)?)\s*s?$/.exec(s);
    let path, sec;
    if (m) { path = m[1]; sec = Number(m[2]); }
    else if ((m = /^(\d+(?:\.\d+)?)\s*s?\s+(\/\S*)$/.exec(s))) { sec = Number(m[1]); path = m[2]; }
    else { errors.push(`リクエスト ${i + 1} 件目「${s}」: 「/パス @秒s」または「秒 /パス」の形式で書いてください`); return; }
    out.push({ path, sec });
  });
  if (!errors.length && !out.length) errors.push("リクエスト列: 1 件以上書いてください");
  if (out.length > MAX_REQ) errors.push(`リクエスト列: ${MAX_REQ} 件以下にしてください`);
  return { requests: out.map((r, i) => ({ ...r, i })).sort((a, b) => a.sec - b.sec || a.i - b.i), errors };
}

const params = [
  { key: "ttl", label: "Default TTL(秒)", type: "int", min: 0, max: 31536000, default: 86400, group: "キャッシュポリシー", help: "キャッシュをオリジンに確認せずに使ってよい時間。過ぎると条件付きリクエストで再検証する" },
  { key: "queryInKey", label: "クエリ文字列をキャッシュキーに含める", type: "bool", default: true, group: "キャッシュポリシー", help: "含めると /a.png?v=1 と /a.png?v=2 は別のキャッシュになる" },
  { key: "requests", label: "リクエスト列", type: "text", default: "/a.png?v=1 @0s, /a.png?v=2 @10s, /a.png?v=1 @20s", group: "リクエスト", help: "「/パス @秒s」をカンマ区切り、または「秒 /パス」を改行区切りで(最大 20 件)" },
  { key: "originUpdateAt", label: "オリジンのファイル更新時刻(秒、-1 で更新なし)", type: "int", min: -1, max: 31536000, default: -1, group: "オリジン", help: "この時刻に S3 上のオブジェクトが新しい版に置き換わる(全パス共通の簡略化)" },
  { key: "invalidateAt", label: "無効化(CreateInvalidation)を出す時刻(秒、-1 で出さない)", type: "int", min: -1, max: 31536000, default: -1, group: "無効化", help: "パス /* の無効化を出す" },
  { key: "invalidationDuration", label: "無効化の完了までの時間(秒)", type: "int", min: 0, max: 3600, default: 60, group: "無効化", help: "完了前のリクエストは古いキャッシュを返すことがある" },
  { key: "useOac", label: "OAC(オリジンアクセスコントロール)を使う", type: "bool", default: true, group: "オリジンアクセス", help: "CloudFront がオリジンへのリクエストに SigV4 署名を付ける" },
  { key: "policyAllowsDistribution", label: "バケットポリシーがこのディストリビューションを許可", type: "bool", default: true, group: "オリジンアクセス", help: "Principal: cloudfront.amazonaws.com かつ AWS:SourceArn がこのディストリビューションの ARN" },
  { key: "publicRead", label: "バケットをパブリック読み取りにする", type: "bool", default: false, group: "オリジンアクセス", help: "誰でも S3 から直接読めるようになる(非推奨)" },
];

const sec = (ms) => `${(ms / 1000).toFixed(ms % 1000 ? 1 : 0)}s`;

export const LAB = {
  id: "cloudfront",
  title: "CloudFront:キャッシュキー・TTL・無効化・OAC",
  services: ["cloudfront", "s3"],
  summary: "TTL・キャッシュキー・無効化・OAC/バケットポリシーを変えて、リクエストごとの HIT / MISS / 再検証 / 403 と古いコンテンツの件数がどう変わるかを試せる。",
  limitations: [
    "エッジロケーションは 1 つだけで、リージョン別エッジキャッシュや複数エッジ間の差は扱わない",
    "Minimum / Maximum TTL やオリジンの Cache-Control ヘッダーは扱わず、Default TTL だけでキャッシュ期間を決める",
    "再検証はオリジンの版が同じなら必ず 304(本体なし)、変わっていれば 200 として扱う(実際は ETag / Last-Modified による条件付きリクエスト)",
    "オリジン更新は全パスに同時に反映され、版は 1 → 2 の 1 回だけとする",
    "無効化はパス /* 固定で、完了時刻にすべてのキャッシュが一度に消えるものとする(実際は完了までの間に順次反映される)",
    "403 などのエラー応答はキャッシュしない(実際は既定でエラーキャッシュ最小 TTL 10 秒がある)",
    "オリジンアクセスはバケットポリシーの許可有無を真偽値だけで表し、KMS 暗号化や OAI(旧方式)は扱わない",
  ],
  sources: [
    { title: "Amazon CloudFront デベロッパーガイド: コンテンツがキャッシュに保持される期間(有効期限)の管理", url: "https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/Expiration.html" },
    { title: "Amazon CloudFront デベロッパーガイド: キャッシュキーについて", url: "https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/understanding-the-cache-key.html" },
    { title: "Amazon CloudFront デベロッパーガイド: ファイルの無効化", url: "https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/Invalidation.html" },
    { title: "Amazon CloudFront デベロッパーガイド: Amazon S3 オリジンへのアクセスの制限", url: "https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html" },
    { title: "Amazon CloudFront デベロッパーガイド: 標準ログ(アクセスログ)のフィールド", url: "https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/standard-logs-reference.html" },
  ],
  params,
  presets: [
    { label: "正しい設定(OAC + 許可済みバケットポリシー)", values: { ttl: 86400, queryInKey: true, requests: "/a.png?v=1 @0s, /a.png?v=2 @10s, /a.png?v=1 @20s", originUpdateAt: -1, invalidateAt: -1, invalidationDuration: 60, useOac: true, policyAllowsDistribution: true, publicRead: false } },
    { label: "更新後に無効化する", values: { ttl: 86400, queryInKey: true, requests: "/a.png @0s, /a.png @60s, /a.png @90s, /a.png @200s", originUpdateAt: 50, invalidateAt: 70, invalidationDuration: 60, useOac: true, policyAllowsDistribution: true, publicRead: false } },
    { label: "TTL 切れで再検証", values: { ttl: 30, queryInKey: true, requests: "/a.png @0s, /a.png @10s, /a.png @45s", originUpdateAt: -1, invalidateAt: -1, invalidationDuration: 60, useOac: true, policyAllowsDistribution: true, publicRead: false } },
  ],
  validate(values) {
    const errs = validateParams(params, values);
    if (errs.length) return errs;
    errs.push(...parseRequests(values.requests).errors);
    return errs;
  },
  run(values, { seed = 1 } = {}) {
    const v = { ...Object.fromEntries(params.map((p) => [p.key, p.default])), ...values };
    const errs = this.validate(v);
    if (errs.length) return { ok: false, summary: "設定に誤りがあります", reason: errs.join(" / "), metrics: {}, series: [], logs: [], trace: [], requests: [], errors: errs };
    const ttlMs = Number(v.ttl) * 1000;
    const updMs = Number(v.originUpdateAt) >= 0 ? Number(v.originUpdateAt) * 1000 : Infinity;
    const originAllows = !!v.publicRead || (!!v.useOac && !!v.policyAllowsDistribution);
    const denyReason = v.publicRead ? "" : !v.useOac ? "OAC を使っていないため署名なし(匿名)リクエストになり、非公開バケットが拒否した" : "OAC の署名は付いているが、バケットポリシーがこのディストリビューション(AWS:SourceArn)を許可していない";
    const { requests } = parseRequests(v.requests);
    const results = [];
    const m = { requests: 0, hits: 0, misses: 0, refreshes: 0, errors: 0, stale: 0, originRequests: 0, originBodies: 0 };

    const handlers = {
      invalidateStart(sim) {
        sim.emit({ from: "admin", to: "cf", kind: "control", label: "CreateInvalidation /*", note: `完了まで ${v.invalidationDuration} 秒。完了前は古いキャッシュが返ることがある` });
        sim.log("info", "cloudfront", `無効化 /* を開始(InProgress)`);
      },
      invalidateDone(sim) {
        const n = Object.keys(sim.state.cache).length;
        sim.state.cache = {};
        sim.emit({ from: "cf", to: "cf", kind: "process", label: "無効化完了", note: `キャッシュ ${n} 件を削除(Completed)` });
        sim.log("info", "cloudfront", `無効化 /* が完了(Completed)。${n} 件のキャッシュを削除`);
      },
      originUpdate(sim) {
        sim.state.version = 2;
        sim.emit({ from: "admin", to: "s3", kind: "request", label: "PutObject(新しい版)", note: "オリジンのファイルが版 2 に更新された" });
        sim.log("info", "s3", "オブジェクトを版 2 に更新");
      },
      request(sim, ev) {
        const r = ev.req;
        const key = v.queryInKey ? r.path : r.path.split("?")[0];
        const now = sim.time;
        const cur = sim.state.version;
        const ent = sim.state.cache[key];
        const tr = (it) => sim.emit({ req: r.i, ...it });
        m.requests++;
        tr({ from: "u", to: "cf", kind: "request", label: `GET ${r.path}`, note: `キャッシュキー: ${key}` });
        let result, status, edge, servedVersion = null, note;
        const toOrigin = (conditional) => {
          m.originRequests++;
          tr({ from: "cf", to: "s3", kind: "request", label: conditional ? "条件付き GET(If-None-Match)" : "GET", ok: originAllows, note: originAllows ? (v.publicRead ? "パブリック読み取りで許可" : "OAC の SigV4 署名をバケットポリシーが許可") : denyReason });
          if (!originAllows) {
            tr({ from: "s3", to: "cf", kind: "response", label: "403 AccessDenied", ok: false });
            sim.log("error", "s3", `AccessDenied: GetObject ${r.path.split("?")[0]}(${denyReason})`);
            return false;
          }
          return true;
        };
        if (ent && now - ent.storedAt < ttlMs) {
          result = "HIT"; status = 200; edge = "Hit"; servedVersion = ent.version; m.hits++;
          note = `TTL 内(経過 ${sec(now - ent.storedAt)})なのでオリジンに問い合わせない`;
          tr({ from: "cf", to: "cf", kind: "process", label: "キャッシュ HIT", note });
        } else if (ent) {
          tr({ from: "cf", to: "cf", kind: "process", label: "期限切れ → 再検証", note: `TTL ${v.ttl} 秒を過ぎた` });
          if (!toOrigin(true)) { result = "ERROR"; status = 403; edge = "Error"; m.errors++; note = denyReason; }
          else if (ent.version === cur) {
            ent.storedAt = now; result = "REVALIDATED"; status = 200; edge = "RefreshHit"; servedVersion = cur; m.refreshes++;
            note = "オリジンが 304 Not Modified を返した(本体は転送しない)";
            tr({ from: "s3", to: "cf", kind: "response", label: "304 Not Modified", note: "本体なし" });
          } else {
            sim.state.cache[key] = { storedAt: now, version: cur };
            result = "MISS"; status = 200; edge = "Miss"; servedVersion = cur; m.misses++; m.originBodies++;
            note = "オリジンが更新されていたので新しい本体(200)を取得";
            tr({ from: "s3", to: "cf", kind: "response", label: "200 OK(新しい版)" });
          }
        } else {
          tr({ from: "cf", to: "cf", kind: "process", label: "キャッシュ MISS", note: "このキャッシュキーはまだ無い" });
          if (!toOrigin(false)) { result = "ERROR"; status = 403; edge = "Error"; m.errors++; note = denyReason; }
          else {
            sim.state.cache[key] = { storedAt: now, version: cur };
            result = "MISS"; status = 200; edge = "Miss"; servedVersion = cur; m.misses++; m.originBodies++;
            note = "オリジンから取得してキャッシュに保存";
            tr({ from: "s3", to: "cf", kind: "response", label: "200 OK" });
          }
        }
        const stale = servedVersion != null && servedVersion < cur;
        if (stale) { m.stale++; sim.log("warn", "cloudfront", `${r.path}: 古い版(版 ${servedVersion})を返した。オリジンは版 ${cur}`); }
        tr({ from: "cf", to: "u", kind: "response", label: `${status}${result === "HIT" ? "(キャッシュ)" : ""}`, ok: status === 200, note: stale ? "古いコンテンツ" : undefined });
        sim.log(status === 200 ? "info" : "error", "cloudfront", `${r.path} → ${edge}(${status})`);
        results.push({ i: r.i, t: now, path: r.path, key, result, edgeResult: edge, status, stale, version: servedVersion, note });
        for (const [k, val] of Object.entries(m)) sim.metric(k, val);
      },
    };
    const sim = createSim({ seed, state: { cache: {}, version: 1 }, handlers });
    // 同時刻は積んだ順: 更新 → 無効化 → リクエスト
    if (updMs !== Infinity) sim.schedule(updMs, { type: "originUpdate" });
    if (Number(v.invalidateAt) >= 0) {
      const s = Number(v.invalidateAt) * 1000;
      sim.schedule(s, { type: "invalidateStart" });
      sim.schedule(s + Number(v.invalidationDuration) * 1000, { type: "invalidateDone" });
    }
    for (const r of requests) sim.schedule(r.sec * 1000, { type: "request", req: r });
    sim.run();

    const ok = m.errors === 0 && m.stale === 0;
    let reason = "";
    if (m.errors) reason = `${m.errors} 件が 403。${denyReason}`;
    else if (m.stale) reason = `${m.stale} 件で古いコンテンツを返した。TTL 内のキャッシュはオリジン更新後もそのまま使われる(無効化の完了待ち・TTL・ファイル名のバージョニングを確認)`;
    return {
      ok,
      summary: `${m.requests} 件中 HIT ${m.hits} / MISS ${m.misses} / 再検証 ${m.refreshes} / 403 ${m.errors}。古いコンテンツ ${m.stale} 件、オリジンへのリクエスト ${m.originRequests} 件。`,
      reason: ok ? undefined : reason,
      blockedAt: m.errors ? "s3" : undefined,
      metrics: { ...m },
      series: sim.series,
      logs: sim.logs,
      trace: sim.trace,
      requests: results.sort((a, b) => a.t - b.t || a.i - b.i),
      config: { originAllows, denyReason },
    };
  },
  // コスト概算(P4-08)。リクエスト数とオリジンへの転送(1 ファイル 0.5 MB と仮定)。単価は仮の値
  cost(values, result, prices = {}) {
    const m = result?.metrics || {};
    const r = (x, d = 1e8) => Math.round(x * d) / d;
    const reqPrice = prices.request ?? 0.0000012;
    const originPrice = prices.originGb ?? 0.02;
    const gb = r((m.originBodies || 0) * 0.5 / 1024, 1e6);
    const items = [
      { key: "request", label: "CloudFront HTTPS リクエスト", qty: m.requests || 0, unit: "リクエスト", unitPrice: reqPrice, subtotal: r((m.requests || 0) * reqPrice) },
      { key: "originGb", label: "オリジンからの取得(MISS 時の転送、1 ファイル 0.5 MB と仮定)", qty: gb, unit: "GB", unitPrice: originPrice, subtotal: r(gb * originPrice) },
    ];
    return { region: "ap-northeast-1", currency: "USD", items, total: r(items.reduce((a, i) => a + i.subtotal, 0)), note: "利用者へのデータ転送・無効化パス・S3 リクエスト料金は含めない。単価は仮の値です。" };
  },
  diagram: {
    canvas: { width: 900, height: 420 },
    zones: [
      { kind: "edge", x: 250, y: 90, width: 220, height: 200, label: "Edge location" },
      { kind: "region", x: 580, y: 90, width: 240, height: 200, label: "AWS Region" },
    ],
    nodes: [
      { id: "u", name: "User", svc: "user", x: 90, y: 190, description: "ブラウザからファイルを取得する利用者" },
      { id: "cf", name: "CloudFront", svc: "cloudfront", x: 360, y: 190, description: "キャッシュキーでキャッシュを確認し、無い・期限切れのときだけオリジンへ問い合わせる" },
      { id: "s3", name: "S3 (オリジン)", svc: "s3", x: 700, y: 190, description: "元のファイルを保存するオリジン。バケットポリシーで CloudFront(OAC)を許可する" },
      { id: "admin", name: "運用者", svc: "user", x: 530, y: 360, description: "ファイルを更新し、必要なら無効化を実行する" },
    ],
  },
};
