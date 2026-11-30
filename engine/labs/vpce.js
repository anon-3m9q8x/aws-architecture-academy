// engine/labs/vpce.js — VPC エンドポイント(ゲートウェイ型 / インターフェイス型)で S3 に到達できるかを試すラボ(教育用の簡略モデル)
import { createSim, validateParams } from "../sim-engine.js";

const typeOpts = [
  { value: "gateway", label: "ゲートウェイ型(S3)" },
  { value: "interface", label: "インターフェイス型(AWS PrivateLink)" },
];
const sgOpts = [
  { value: "client-sg", label: "クライアントの SG から 443 を許可" },
  { value: "vpc-cidr", label: "VPC の CIDR(10.0.0.0/16)から 443 を許可" },
  { value: "world", label: "0.0.0.0/0 から 443 を許可" },
  { value: "none", label: "443 の許可なし" },
];
const subnetOpts = [
  { value: "private", label: "プライベートサブネット(IGW へのルートなし)" },
  { value: "public", label: "パブリックサブネット(IGW へのルートあり・パブリック IP あり)" },
];

const PARAMS = [
  { key: "epType", label: "エンドポイントの型", type: "select", options: typeOpts, default: "gateway", group: "VPC エンドポイント", help: "ゲートウェイ型はルートテーブルのルート、インターフェイス型はサブネット内の ENI(プライベート IP)で到達します。" },
  { key: "rtAssociated", label: "クライアントのサブネットのルートテーブルに関連付け(プレフィックスリストのルート)", type: "bool", default: true, group: "ゲートウェイ型", help: "関連付けると pl-xxxx(S3 のプレフィックスリスト)→ vpce-xxxx のルートが追加されます。" },
  { key: "privateDns", label: "Private DNS を有効化", type: "bool", default: true, group: "インターフェイス型", help: "有効にすると s3.<リージョン>.amazonaws.com がエンドポイント ENI のプライベート IP に解決されます。" },
  { key: "epSg", label: "エンドポイント ENI の SG(インバウンド 443)", type: "select", options: sgOpts, default: "client-sg", group: "インターフェイス型", help: "インターフェイス型のエンドポイント ENI にはセキュリティグループが付きます。ゲートウェイ型には SG はありません。" },
  { key: "policyAllow", label: "エンドポイントポリシーで許可するバケット", type: "text", default: "app-data-bucket", group: "エンドポイントポリシー", help: "バケット名、または * (すべて)。どちらの型にもエンドポイントポリシーを付けられます。" },
  { key: "policyDeny", label: "エンドポイントポリシーで拒否するバケット(任意)", type: "text", default: "", group: "エンドポイントポリシー", required: false, help: "明示的な Deny は Allow より優先されます。空欄なら拒否なし。" },
  { key: "bucket", label: "クライアントがアクセスするバケット", type: "text", default: "app-data-bucket", group: "クライアント" },
  { key: "clientSubnet", label: "クライアントのサブネット", type: "select", options: subnetOpts, default: "private", group: "クライアント" },
  { key: "nat", label: "NAT ゲートウェイへのルート(0.0.0.0/0 → NAT)がある", type: "bool", default: false, group: "クライアント", help: "プライベートサブネットからインターネット経由で S3 のパブリックエンドポイントに出られるようになります(通信料・NAT 処理料がかかります)。" },
];
const DEFAULTS = Object.fromEntries(PARAMS.map((p) => [p.key, p.default]));

const BUCKET_RE = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;
export const policyAllowsAll = (v) => String(v.policyAllow).trim() === "*";
/** エンドポイントポリシーの評価: 明示的 Deny → Allow → 暗黙の拒否 */
export function evalPolicy(v) {
  const b = String(v.bucket).trim();
  const deny = String(v.policyDeny ?? "").trim();
  if (deny && (deny === "*" || deny === b)) return { allow: false, why: `明示的な Deny(${deny})に一致` };
  const allow = String(v.policyAllow).trim();
  if (allow === "*" || allow === b) return { allow: true, why: allow === "*" ? "Allow(* すべてのバケット)に一致" : `Allow(${allow})に一致` };
  return { allow: false, why: `Allow(${allow})に一致せず暗黙の拒否` };
}
export const sgAllowsClient = (v) => v.epSg === "client-sg" || v.epSg === "vpc-cidr" || v.epSg === "world";
/** インターネット側の出口(エンドポイントを使わない経路) */
export const internetExit = (v) => (v.clientSubnet === "public" ? "igw" : v.nat ? "nat" : null);

export const LAB = {
  id: "vpce",
  title: "VPC エンドポイントで S3 にプライベート接続する",
  services: ["vpce", "s3", "vpc"],
  summary: "エンドポイントの型・ルートテーブルの関連付け・Private DNS・SG・エンドポイントポリシー・NAT を変えて、S3 への通信がどの経路で届くか(または止まるか)を確かめる。",
  limitations: [
    "S3 の GetObject 1 回(HTTPS 443)だけを模擬します。TLS・署名・リトライは省略しています。",
    "バケットポリシー・IAM ポリシーは許可済みとし、エンドポイントポリシーはバケット名の Allow 1 つと Deny 1 つに簡略化しています。",
    "インターフェイス型のエンドポイント ENI はクライアントと同じ AZ のサブネットにあるとみなします。NACL は許可済みとします。",
    "S3 のインターフェイス型で Private DNS を有効にするときの「インバウンドエンドポイントのみ」の設定や、ゲートウェイ型との併用は扱いません。",
    "パブリックサブネットのクライアントはパブリック IP を持ち、IGW 経由でインターネットに出られるとみなします。",
    "ログは教育用の簡略ログです。",
  ],
  sources: [
    { title: "AWS PrivateLink: Amazon S3 のゲートウェイエンドポイント", url: "https://docs.aws.amazon.com/vpc/latest/privatelink/vpc-endpoints-s3.html" },
    { title: "AWS PrivateLink: インターフェイス VPC エンドポイントを使用して AWS のサービスにアクセスする", url: "https://docs.aws.amazon.com/vpc/latest/privatelink/create-interface-endpoint.html" },
    { title: "AWS PrivateLink: エンドポイントポリシーを使用して VPC エンドポイントへのアクセスを制御する", url: "https://docs.aws.amazon.com/vpc/latest/privatelink/vpc-endpoints-access.html" },
    { title: "Amazon S3 ユーザーガイド: Amazon S3 の AWS PrivateLink", url: "https://docs.aws.amazon.com/AmazonS3/latest/userguide/privatelink-interface-endpoints.html" },
  ],
  params: PARAMS,
  presets: [
    { label: "正しい設定(ゲートウェイ型)", values: { ...DEFAULTS } },
    { label: "正しい設定(インターフェイス型)", values: { ...DEFAULTS, epType: "interface" } },
    { label: "ルートテーブル未関連付け", values: { ...DEFAULTS, rtAssociated: false } },
    { label: "Private DNS 無効", values: { ...DEFAULTS, epType: "interface", privateDns: false } },
    { label: "エンドポイント SG で 443 なし", values: { ...DEFAULTS, epType: "interface", epSg: "none" } },
    { label: "ポリシーで別バケットのみ許可", values: { ...DEFAULTS, bucket: "logs-bucket" } },
  ],
  validate(v) {
    const errs = [];
    if (!BUCKET_RE.test(String(v.bucket).trim())) errs.push("クライアントがアクセスするバケット: 小文字・数字・ハイフン・ドットで 3〜63 文字にしてください");
    const a = String(v.policyAllow).trim();
    if (a !== "*" && !BUCKET_RE.test(a)) errs.push("エンドポイントポリシーで許可するバケット: バケット名か * を入力してください");
    const d = String(v.policyDeny ?? "").trim();
    if (d && d !== "*" && !BUCKET_RE.test(d)) errs.push("エンドポイントポリシーで拒否するバケット: バケット名か * を入力してください(空欄可)");
    return errs;
  },
  run(values, { seed = 1 } = {}) {
    const v = { ...DEFAULTS, ...values };
    const errs = [...validateParams(PARAMS, v), ...LAB.validate(v)];
    if (errs.length) return { ok: false, summary: "設定に誤りがあるため実行できません。", reason: errs.join(" / "), blockedAt: null, metrics: {}, series: [], logs: [], trace: [], errors: errs };
    const b = String(v.bucket).trim();
    const notes = [];
    if (v.epType === "gateway") notes.push("ゲートウェイ型にはセキュリティグループと Private DNS の設定はありません(ルートテーブルのルートで到達します)。");
    else notes.push("インターフェイス型はルートテーブルの関連付けを使いません(サブネット内の ENI にプライベート IP で到達します)。");
    let out = null;
    const sim = createSim({
      seed,
      state: { path: null, ip: null },
      handlers: {
        start(sim) {
          sim.log("info", "client", `GET https://s3.ap-northeast-1.amazonaws.com/${b}/data.json`);
          sim.schedule(2, { type: v.epType === "gateway" ? "route" : "dns" });
        },
        dns(sim) {
          const priv = !!v.privateDns;
          sim.state.ip = priv ? "10.0.1.200" : "52.219.0.10";
          sim.emit({ from: "client", to: "dns", kind: "request", label: "名前解決 s3.ap-northeast-1.amazonaws.com", ok: true, note: priv ? "Private DNS: エンドポイント ENI のプライベート IP(10.0.1.200)" : "Private DNS 無効: S3 のパブリック IP(52.219.x.x)" });
          sim.log("info", "dns", `s3.ap-northeast-1.amazonaws.com → ${sim.state.ip}`);
          sim.schedule(2, { type: priv ? "eniSg" : "route" });
        },
        eniSg(sim) {
          const ok = sgAllowsClient(v);
          sim.emit({ from: "vpce", to: "vpce", kind: "process", label: ok ? `エンドポイント ENI の SG: 443 を許可(${v.epSg})` : "エンドポイント ENI の SG: 443 の許可なし", ok, note: v.epSg === "world" ? "0.0.0.0/0 は必要以上に広い" : "インターフェイス型の ENI に付く SG" });
          sim.log(ok ? "info" : "warn", "vpce", `ENI 10.0.1.200 inbound TCP 443 from 10.0.2.15 → ${ok ? "ALLOW" : "drop"}`);
          if (!ok) {
            sim.emit({ from: "client", to: "vpce", kind: "request", label: "HTTPS 443", ok: false, note: "SG で破棄されタイムアウト" });
            return (out = { blockedAt: "vpce", reason: "エンドポイント ENI のセキュリティグループでクライアントからの TCP 443 が許可されていないため、接続がタイムアウトしました。", path: null, symptom: "タイムアウト" });
          }
          sim.emit({ from: "client", to: "vpce", kind: "request", label: "HTTPS 443(プライベート IP)", ok: true, note: "VPC 内で ENI に到達" });
          sim.state.path = "interface";
          sim.schedule(2, { type: "policy" });
        },
        route(sim) {
          const viaGw = v.epType === "gateway" && v.rtAssociated;
          if (viaGw) {
            sim.emit({ from: "rt", to: "rt", kind: "process", label: "ルート: pl-xxxx (S3) → vpce-xxxx", ok: true, note: "プレフィックスリストのルートが 0.0.0.0/0 より具体的なので優先" });
            sim.emit({ from: "client", to: "vpce", kind: "request", label: "HTTPS 443(ゲートウェイ型)", ok: true, note: "インターネットを経由しない" });
            sim.log("info", "rt", "dst S3 prefix list → vpce-xxxx (gateway)");
            sim.state.path = "gateway";
            return sim.schedule(2, { type: "policy" });
          }
          const exit = internetExit(v);
          sim.emit({ from: "rt", to: "rt", kind: "process", label: exit ? `ルート: 0.0.0.0/0 → ${exit === "nat" ? "NAT ゲートウェイ" : "IGW"}` : "S3 宛てに一致するルートなし", ok: !!exit, note: v.epType === "gateway" ? "ゲートウェイ型がこのルートテーブルに関連付けられていない" : "Private DNS が無効なのでパブリック IP 宛てになる" });
          sim.log(exit ? "info" : "warn", "rt", exit ? `dst S3 public IP → 0.0.0.0/0 via ${exit}` : "dst S3 public IP → no route (drop)");
          if (!exit) {
            sim.emit({ from: "client", to: "s3", kind: "request", label: "HTTPS 443", ok: false, note: "経路がなくタイムアウト" });
            return (out = { blockedAt: "rt", reason: v.epType === "gateway" ? "ゲートウェイ型エンドポイントがクライアントのサブネットのルートテーブルに関連付けられておらず、S3 宛てのルート(プレフィックスリスト)がありません。NAT もないためタイムアウトしました。" : "Private DNS が無効なため S3 のパブリック IP に解決され、プライベートサブネットにはその宛先へのルートがないためタイムアウトしました(エンドポイントを使っていません)。", path: null, symptom: "タイムアウト" });
          }
          sim.emit({ from: "client", to: "nat", kind: "request", label: `HTTPS 443(${exit === "nat" ? "NAT" : "IGW"} 経由)`, ok: true, note: "エンドポイントを使わずインターネット経由" });
          sim.emit({ from: "nat", to: "s3", kind: "request", label: "S3 パブリックエンドポイントへ", ok: true, note: "エンドポイントポリシーは適用されない" });
          sim.state.path = exit;
          sim.schedule(2, { type: "s3" });
        },
        policy(sim) {
          const r = evalPolicy(v);
          sim.emit({ from: "vpce", to: "vpce", kind: "process", label: `エンドポイントポリシー: ${r.allow ? "許可" : "拒否"}`, ok: r.allow, note: r.why });
          sim.log(r.allow ? "info" : "warn", "vpce", `endpoint policy s3:GetObject arn:aws:s3:::${b}/* → ${r.allow ? "Allow" : "Deny"}(${r.why})`);
          if (!r.allow) {
            sim.emit({ from: "vpce", to: "client", kind: "response", label: "403 AccessDenied", ok: false, note: "エンドポイントポリシーで拒否" });
            return (out = { blockedAt: "vpce", reason: `エンドポイントポリシーでバケット ${b} へのアクセスが拒否されました(${r.why})。`, path: sim.state.path, symptom: "403 AccessDenied" });
          }
          sim.emit({ from: "vpce", to: "s3", kind: "request", label: "S3 へ転送", ok: true, note: "AWS ネットワーク内" });
          sim.schedule(2, { type: "s3" });
        },
        s3(sim) {
          sim.emit({ from: "s3", to: "s3", kind: "process", label: `GetObject ${b}`, ok: true, note: "バケットポリシーは許可済み(簡略化)" });
          sim.emit({ from: "s3", to: "client", kind: "response", label: "200 OK", ok: true, note: sim.state.path === "nat" || sim.state.path === "igw" ? "インターネット経由で戻る" : "エンドポイント経由で戻る" });
          sim.log("info", "s3", `GetObject ${b}/data.json 200`);
          out = { blockedAt: null, reason: "", path: sim.state.path, symptom: "成功" };
        },
      },
    });
    sim.schedule(0, { type: "start" });
    sim.run();
    const ok = !out.blockedAt;
    const viaEndpoint = out.path === "gateway" || out.path === "interface";
    sim.metric("success", ok ? 1 : 0);
    return {
      ok,
      summary: ok ? (viaEndpoint ? `S3 にエンドポイント(${out.path === "gateway" ? "ゲートウェイ型" : "インターフェイス型"})経由で到達しました。` : `S3 には到達しましたが、エンドポイントではなく ${out.path === "nat" ? "NAT ゲートウェイ" : "IGW"} 経由(インターネット経由)です。`) : `S3 にアクセスできませんでした(${out.symptom})。`,
      reason: out.reason || (ok && !viaEndpoint ? "エンドポイントが使われていません。ルートの関連付けや Private DNS を確認してください。" : ""),
      blockedAt: out.blockedAt,
      metrics: { success: ok, viaEndpoint, path: out.path, symptom: out.symptom, resolvedIp: v.epType === "interface" ? sim.state.ip : null, sgApplies: v.epType === "interface", notes },
      series: sim.series,
      logs: sim.logs.map((l) => ({ ...l, msg: `[教育用の簡略ログ] ${l.msg}` })),
      trace: sim.trace,
    };
  },
  diagram: {
    canvas: { width: 900, height: 420 },
    zones: [
      { kind: "vpc", x: 20, y: 20, width: 600, height: 380, label: "VPC 10.0.0.0/16" },
      { kind: "subnet", x: 50, y: 60, width: 330, height: 300, label: "クライアントのサブネット" },
    ],
    nodes: [
      { id: "client", name: "クライアント(EC2)", svc: "ec2", x: 130, y: 210, description: "S3 のバケットから GetObject する" },
      { id: "dns", name: "Route 53 Resolver(VPC の DNS)", svc: "route53", x: 300, y: 100, description: "Private DNS が有効ならエンドポイント ENI のプライベート IP を返す" },
      { id: "rt", name: "ルートテーブル", svc: "vpc", x: 300, y: 320, description: "ゲートウェイ型ならプレフィックスリストのルート、なければ 0.0.0.0/0 のルートで判定" },
      { id: "vpce", name: "VPC エンドポイント", svc: "vpce", x: 520, y: 210, description: "ゲートウェイ型(ルート)またはインターフェイス型(ENI + SG)。エンドポイントポリシーを評価する" },
      { id: "nat", name: "NAT / IGW(インターネット経由)", svc: "natgw", x: 520, y: 360, description: "エンドポイントを使わない場合の出口。エンドポイントポリシーは適用されない" },
      { id: "s3", name: "Amazon S3", svc: "s3", x: 780, y: 210, description: "リージョンの S3 サービス" },
    ],
  },
};
