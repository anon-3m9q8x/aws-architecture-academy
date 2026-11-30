// engine/labs/sg-nacl.js — NACL(ステートレス)と SG(ステートフル)の判定を操作して試すラボ(教育用の簡略モデル)
import { createSim, validateParams, parseCidr, parseIp, cidrContains } from "../sim-engine.js";

/** "443" / "1024-65535" / "all" → { from, to } / 不正なら null */
export function parsePorts(s) {
  const t = String(s ?? "").trim().toLowerCase();
  if (t === "all" || t === "すべて") return { from: 0, to: 65535 };
  const m = /^(\d{1,5})(?:\s*-\s*(\d{1,5}))?$/.exec(t);
  if (!m) return null;
  const from = +m[1];
  const to = m[2] != null ? +m[2] : from;
  if (from > 65535 || to > 65535 || from > to) return null;
  return { from, to };
}
const inPorts = (r, p) => !!r && p >= r.from && p <= r.to;
const actionOpts = [{ value: "allow", label: "allow(許可)" }, { value: "deny", label: "deny(拒否)" }];

function naclRow(n, def) {
  const g = `NACL インバウンド(ルール ${n} 行目)`;
  const opt = n === 3 ? { required: false } : {};
  return [
    { key: `naclIn${n}Num`, label: `NACL ${n} 行目のルール番号`, type: "int", min: 1, max: 32766, default: def.num, group: g, help: "小さい番号から順に評価され、最初に一致したルールで決まります。", ...opt },
    { key: `naclIn${n}Cidr`, label: `NACL ${n} 行目の送信元 CIDR`, type: "cidr", default: def.cidr, group: g, ...opt },
    { key: `naclIn${n}Ports`, label: `NACL ${n} 行目のポート範囲`, type: "text", default: def.ports, group: g, help: "例: 443 / 1024-65535 / all", ...opt },
    { key: `naclIn${n}Action`, label: `NACL ${n} 行目の動作`, type: "select", options: actionOpts, default: def.action, group: g, ...opt },
  ];
}

const PARAMS = [
  { key: "srcIp", label: "送信元 IP(クライアント)", type: "text", default: "203.0.113.10", group: "通信", help: "インターネット上のクライアントの IP アドレス" },
  { key: "dstPort", label: "宛先ポート", type: "int", min: 1, max: 65535, default: 443, group: "通信", help: "クライアントが接続する EC2 側のポート(HTTPS なら 443)" },
  ...naclRow(1, { num: 100, cidr: "0.0.0.0/0", ports: "443", action: "allow" }),
  ...naclRow(2, { num: 200, cidr: "0.0.0.0/0", ports: "1024-65535", action: "allow" }),
  { key: "naclIn3Enabled", label: "NACL 3 行目を使う", type: "bool", default: false, group: "NACL インバウンド(ルール 3 行目)" },
  ...naclRow(3, { num: 90, cidr: "198.51.100.0/24", ports: "all", action: "deny" }),
  { key: "naclOutEphemeral", label: "NACL アウトバウンドでエフェメラルポート 1024-65535(宛先 0.0.0.0/0)を許可", type: "bool", default: true, group: "NACL アウトバウンド", help: "NACL はステートレスなので、応答もアウトバウンドルールで評価されます。" },
  { key: "sg1Ports", label: "SG ルール 1 のポート", type: "text", default: "443", group: "セキュリティグループ(インバウンド)", help: "例: 443 / 80 / all。SG は許可ルールだけを書きます。" },
  { key: "sg1Cidr", label: "SG ルール 1 の送信元 CIDR", type: "cidr", default: "0.0.0.0/0", group: "セキュリティグループ(インバウンド)" },
  { key: "sg2Enabled", label: "SG ルール 2 を使う", type: "bool", default: false, group: "セキュリティグループ(インバウンド)" },
  { key: "sg2Ports", label: "SG ルール 2 のポート", type: "text", default: "22", group: "セキュリティグループ(インバウンド)", required: false },
  { key: "sg2Cidr", label: "SG ルール 2 の送信元 CIDR", type: "cidr", default: "10.0.0.0/16", group: "セキュリティグループ(インバウンド)", required: false },
  { key: "appRunning", label: "EC2 のアプリを起動している", type: "bool", default: true, group: "EC2" },
  { key: "appPort", label: "アプリの待受ポート", type: "int", min: 1, max: 65535, default: 443, group: "EC2", help: "アプリ(Web サーバー)が待ち受けているポート" },
];

const DEFAULTS = Object.fromEntries(PARAMS.map((p) => [p.key, p.default]));

/** NACL インバウンドの評価: 番号の小さい順、最初の一致。なければ暗黙の deny("*") */
export function evalNaclIn(v, ip, port) {
  const rows = [1, 2, 3]
    .filter((n) => n !== 3 || v.naclIn3Enabled)
    .map((n) => ({ num: Number(v[`naclIn${n}Num`]), cidr: v[`naclIn${n}Cidr`], ports: v[`naclIn${n}Ports`], action: v[`naclIn${n}Action`] }))
    .sort((a, b) => a.num - b.num);
  for (const r of rows) {
    if (cidrContains(r.cidr, ip) && inPorts(parsePorts(r.ports), port)) return { rule: String(r.num), action: r.action, row: r };
  }
  return { rule: "*", action: "deny", row: null };
}
export function evalSgIn(v, ip, port) {
  const rules = [{ n: 1, ports: v.sg1Ports, cidr: v.sg1Cidr }];
  if (v.sg2Enabled) rules.push({ n: 2, ports: v.sg2Ports, cidr: v.sg2Cidr });
  const hit = rules.find((r) => cidrContains(r.cidr, ip) && inPorts(parsePorts(r.ports), port));
  return hit ? { allow: true, rule: hit.n } : { allow: false, rule: null };
}

export const LAB = {
  id: "sg-nacl",
  title: "NACL と SG の判定を設定して試す",
  services: ["vpc", "ec2"],
  summary: "NACL・セキュリティグループ・アプリの待受を変えて、通信がどこで止まるか(ネットワーク到達と HTTP 成功の違い)を確かめる。",
  limitations: [
    "TCP の 1 回の接続(SYN → 応答)だけを模擬します。再送・タイムアウト秒数・TLS ハンドシェイクは省略しています。",
    "NACL アウトバウンドは「エフェメラルポート 1024-65535 を 0.0.0.0/0 宛てに許可するか」の 1 項目に簡略化しています。",
    "SG のアウトバウンドルールは省略しています(SG はステートフルなので、受け入れた接続の応答はアウトバウンドルールに関係なく通過します)。",
    "ルートテーブル・インターネットゲートウェイ・パブリック IP の有無は正しく設定済みとみなします。",
    "クライアントの送信元ポート(エフェメラルポート)は seed から決まる疑似的な値です。実際の OS が選ぶ範囲とは異なる場合があります。",
    "待受ポートが違うときは OS が RST を返す(接続拒否)としています。ホスト側のファイアウォールなどは考慮しません。",
  ],
  sources: [
    { title: "Amazon VPC ユーザーガイド: ネットワーク ACL を使用してサブネットへのトラフィックを制御する", url: "https://docs.aws.amazon.com/vpc/latest/userguide/vpc-network-acls.html" },
    { title: "Amazon VPC ユーザーガイド: セキュリティグループを使用して AWS リソースへのトラフィックを制御する", url: "https://docs.aws.amazon.com/vpc/latest/userguide/vpc-security-groups.html" },
    { title: "Amazon VPC ユーザーガイド: セキュリティグループのルール", url: "https://docs.aws.amazon.com/vpc/latest/userguide/security-group-rules.html" },
  ],
  params: PARAMS,
  presets: [
    { label: "正しい設定(443 のみ公開)", values: { ...DEFAULTS } },
    { label: "NACL の deny が先に一致", values: { ...DEFAULTS, srcIp: "198.51.100.7", naclIn3Enabled: true } },
    { label: "アプリが別ポートで待受", values: { ...DEFAULTS, appPort: 8080 } },
    { label: "エフェメラル未許可", values: { ...DEFAULTS, naclOutEphemeral: false } },
  ],
  validate(v) {
    const errs = [];
    if (parseIp(v.srcIp) == null) errs.push("送信元 IP: 10.0.0.1 のような IPv4 アドレスで入力してください");
    const rows = [1, 2].concat(v.naclIn3Enabled ? [3] : []);
    for (const n of rows) {
      if (!parsePorts(v[`naclIn${n}Ports`])) errs.push(`NACL ${n} 行目のポート範囲: 443 や 1024-65535 の形式で入力してください`);
    }
    const nums = rows.map((n) => Number(v[`naclIn${n}Num`]));
    if (new Set(nums).size !== nums.length) errs.push("NACL のルール番号が重複しています(番号は 1 つずつ別の値にします)");
    if (!parsePorts(v.sg1Ports)) errs.push("SG ルール 1 のポート: 443 や 1024-65535 の形式で入力してください");
    if (v.sg2Enabled) {
      if (!parsePorts(v.sg2Ports)) errs.push("SG ルール 2 のポート: 443 や 1024-65535 の形式で入力してください");
      if (!parseCidr(v.sg2Cidr)) errs.push("SG ルール 2 の送信元 CIDR: 10.0.0.0/16 の形式で入力してください");
    }
    if (v.naclIn3Enabled && !parseCidr(v.naclIn3Cidr)) errs.push("NACL 3 行目の送信元 CIDR: 10.0.0.0/16 の形式で入力してください");
    return errs;
  },
  run(values, { seed = 1 } = {}) {
    const v = { ...DEFAULTS, ...values };
    const errs = [...validateParams(PARAMS.filter((p) => p.required !== false || (p.key.startsWith("naclIn3") && v.naclIn3Enabled) || (p.key.startsWith("sg2") && v.sg2Enabled)).map((p) => ({ ...p, required: true })), v), ...LAB.validate(v)];
    if (errs.length) return { ok: false, summary: "設定に誤りがあるため実行できません。", reason: errs.join(" / "), blockedAt: null, metrics: {}, series: [], logs: [], trace: [], errors: errs };
    const ip = v.srcIp;
    const port = Number(v.dstPort);
    let out = null;
    const finish = (sim, o) => { out = o; };
    const sim = createSim({
      seed,
      state: { clientPort: 0 },
      handlers: {
        syn(sim) {
          sim.state.clientPort = 49152 + Math.floor(sim.rand() * 16384);
          sim.log("info", "client", `${ip}:${sim.state.clientPort} → EC2:${port} に SYN を送信`);
          sim.schedule(5, { type: "naclIn" });
        },
        naclIn(sim) {
          const r = evalNaclIn(v, ip, port);
          const ok = r.action === "allow";
          sim.emit({ from: "nacl", to: "nacl", kind: "process", label: `NACL インバウンド: ルール ${r.rule} → ${r.action}`, ok, note: r.rule === "*" ? "どのルールにも一致せず、暗黙の deny(*)で拒否" : "番号の小さい順に評価し、最初に一致したルールで決定" });
          sim.log(ok ? "info" : "warn", "nacl", `inbound TCP:${port} from ${ip} → rule ${r.rule} ${r.action.toUpperCase()}`);
          if (!ok) {
            sim.metric("denied", 1);
            sim.emit({ from: "c", to: "ec2", kind: "request", label: `SYN :${port}`, ok: false, note: "NACL で破棄。クライアントはタイムアウト" });
            return finish(sim, { blockedAt: "nacl", reason: r.rule === "*" ? `NACL インバウンドでどのルールにも一致せず、暗黙の deny(ルール *)で破棄されました。` : `NACL インバウンドのルール ${r.rule}(deny)に最初に一致して破棄されました。番号の小さいルールが先に評価されます。`, reached: false });
          }
          sim.schedule(5, { type: "sgIn" });
        },
        sgIn(sim) {
          const r = evalSgIn(v, ip, port);
          sim.emit({ from: "sg", to: "sg", kind: "process", label: r.allow ? `SG: ルール ${r.rule} で許可` : "SG: 一致する許可ルールなし", ok: r.allow, note: "SG は許可ルールだけ。一致しなければ拒否" });
          sim.log(r.allow ? "info" : "warn", "sg", `inbound TCP:${port} from ${ip} → ${r.allow ? "ALLOW (rule " + r.rule + ")" : "no matching rule (drop)"}`);
          if (!r.allow) {
            sim.metric("denied", 1);
            sim.emit({ from: "c", to: "ec2", kind: "request", label: `SYN :${port}`, ok: false, note: "SG で破棄。クライアントはタイムアウト" });
            return finish(sim, { blockedAt: "sg", reason: `セキュリティグループにポート ${port}・送信元 ${ip} に一致する許可ルールがありません。`, reached: false });
          }
          sim.emit({ from: "c", to: "ec2", kind: "request", label: `SYN :${port}`, ok: true, note: "NACL と SG を通過して EC2 に到達" });
          sim.metric("reached", 1);
          sim.schedule(5, { type: "ec2" });
        },
        ec2(sim) {
          const listening = v.appRunning && Number(v.appPort) === port;
          sim.state.listening = listening;
          sim.emit({ from: "ec2", to: "ec2", kind: "process", label: listening ? `アプリが :${port} で受付` : `:${port} で待受なし → TCP RST`, ok: listening, note: listening ? "TCP 接続成立、HTTP 応答を返す" : "ネットワークには届いたがアプリが待ち受けていない" });
          sim.log(listening ? "info" : "warn", "ec2", listening ? `accept :${port}, HTTP 200` : `no listener on :${port}, send RST`);
          sim.schedule(5, { type: "naclOut" });
        },
        naclOut(sim) {
          const cp = sim.state.clientPort;
          const ok = !!v.naclOutEphemeral;
          const what = sim.state.listening ? "応答" : "RST";
          sim.emit({ from: "sg", to: "sg", kind: "process", label: `SG: ${what}はステートフルで自動許可`, ok: true, note: "受け入れた接続の応答はアウトバウンドルールに関係なく通過" });
          sim.emit({ from: "nacl", to: "nacl", kind: "process", label: `NACL アウトバウンド: 宛先 :${cp} → ${ok ? "allow" : "deny(*)"}`, ok, note: "NACL はステートレス。戻りもエフェメラルポート宛ての許可が必要" });
          sim.log(ok ? "info" : "warn", "nacl", `outbound TCP → ${ip}:${cp} → ${ok ? "ALLOW" : "rule * DENY"}`);
          sim.emit({ from: "ec2", to: "c", kind: "response", label: sim.state.listening ? "HTTP 200" : "RST", ok: ok && sim.state.listening, note: ok ? (sim.state.listening ? "応答がクライアントに戻った" : "接続拒否としてクライアントに戻った") : "NACL アウトバウンドで破棄。クライアントはタイムアウト" });
          if (!ok) {
            sim.metric("denied", 1);
            return finish(sim, { blockedAt: "nacl", reason: `EC2 には届きましたが、${what}(宛先ポート ${cp})が NACL アウトバウンドで拒否されました。NACL はステートレスなので、エフェメラルポート 1024-65535 の許可が必要です。`, reached: true, returned: false });
          }
          if (!sim.state.listening) return finish(sim, { blockedAt: "ec2", reason: `EC2 まで届きましたが、ポート ${port} で待ち受けるアプリがないため TCP RST(接続拒否)が返りました。`, reached: true, returned: true });
          sim.metric("http", 1);
          finish(sim, { blockedAt: null, reached: true, returned: true, httpOk: true });
        },
      },
    });
    sim.metric("denied", 0); sim.metric("reached", 0); sim.metric("http", 0);
    sim.schedule(0, { type: "syn" });
    sim.run();
    const reached = !!out.reached;
    const httpOk = !!out.httpOk;
    return {
      ok: httpOk,
      summary: httpOk ? `ポート ${port} への HTTP 通信が成功しました(NACL → SG → EC2 → 応答)。` : reached ? `EC2 には届きましたが HTTP は成功しませんでした(止まった場所: ${out.blockedAt})。` : `通信は ${out.blockedAt === "nacl" ? "NACL" : "SG"} で止まり、EC2 に届きませんでした。`,
      reason: out.reason || "",
      blockedAt: out.blockedAt,
      metrics: { reached, httpOk, responseReturned: !!out.returned, clientPort: sim.state.clientPort, denied: sim.metrics.denied, symptom: httpOk ? "成功" : out.blockedAt === "ec2" ? "接続拒否" : "タイムアウト" },
      series: sim.series,
      logs: sim.logs.map((l) => ({ ...l, msg: `[教育用の簡略ログ] ${l.msg}` })),
      trace: sim.trace,
    };
  },
  diagram: {
    canvas: { width: 900, height: 420 },
    zones: [
      { kind: "vpc", x: 220, y: 30, width: 670, height: 370, label: "VPC" },
      { kind: "subnet", x: 300, y: 60, width: 570, height: 320, label: "Public subnet(NACL を関連付け)" },
    ],
    nodes: [
      { id: "c", name: "クライアント", svc: "user", x: 100, y: 210, description: "インターネット上の利用者。送信元 IP とエフェメラルポートから接続する" },
      { id: "nacl", name: "ネットワーク ACL(論理フィルター)", svc: "vpc", x: 400, y: 110, description: "サブネットに関連付けた論理フィルター。ステートレスでルール番号順に評価し、行きも戻りも判定する" },
      { id: "sg", name: "セキュリティグループ(論理フィルター)", svc: "vpc", x: 560, y: 320, description: "ENI に関連付けた論理フィルター。ステートフルで許可ルールのみ" },
      { id: "ec2", name: "EC2 (Web)", svc: "ec2", x: 740, y: 210, description: "パブリックサブネットの Web サーバー。アプリの待受ポートで受け付ける" },
    ],
  },
};
