// engine/labs/vpc-route.js — ルートテーブルの最長一致と往復経路(戻りルート)を試すラボ(教育用の簡略モデル)
import { createSim, validateParams, parseCidr, parseIp, cidrContains } from "../sim-engine.js";

const TARGETS = [
  { value: "local", label: "local(VPC 内)" },
  { value: "igw", label: "igw(インターネットゲートウェイ)" },
  { value: "nat", label: "nat(NAT ゲートウェイ)" },
  { value: "tgw", label: "tgw(Transit Gateway)" },
  { value: "vpce", label: "vpce(ゲートウェイ型 VPC エンドポイント)" },
  { value: "blackhole", label: "blackhole(破棄)" },
  { value: "none", label: "(この行を使わない)" },
];
const RET_TARGETS = [
  { value: "tgw", label: "tgw(Transit Gateway)" },
  { value: "igw", label: "igw(インターネットゲートウェイ)" },
  { value: "none", label: "(戻りルートなし)" },
];
const G_RT = "VPC A のルートテーブル(送信元サブネット)";
function rtRow(n, dest, target) {
  return [
    { key: `rt${n}Dest`, label: `ルート ${n} の宛先 CIDR`, type: "cidr", default: dest, group: G_RT },
    { key: `rt${n}Target`, label: `ルート ${n} のターゲット`, type: "select", options: TARGETS, default: target, group: G_RT },
  ];
}

const PARAMS = [
  { key: "vpcCidr", label: "VPC A の CIDR", type: "cidr", default: "10.0.0.0/16", group: "通信", help: "送信元 EC2 がいる VPC" },
  { key: "srcIp", label: "送信元 IP(VPC A の EC2)", type: "text", default: "10.0.1.10", group: "通信" },
  { key: "dstIp", label: "宛先 IP", type: "text", default: "10.1.2.20", group: "通信", help: "例: 10.1.2.20(VPC B)/ 8.8.8.8(インターネット)/ 52.216.0.10(S3 の例)" },
  ...rtRow(1, "10.0.0.0/16", "local"),
  ...rtRow(2, "0.0.0.0/0", "nat"),
  ...rtRow(3, "10.1.0.0/16", "tgw"),
  ...rtRow(4, "10.1.9.0/24", "none"),
  { key: "natPublicIp", label: "NAT ゲートウェイの Elastic IP", type: "text", default: "198.51.100.20", group: "NAT / エンドポイント" },
  { key: "vpcePrefix", label: "VPC エンドポイントのプレフィックスリスト(S3 の例)", type: "cidr", default: "52.216.0.0/15", group: "NAT / エンドポイント", help: "ゲートウェイ型エンドポイントの宛先範囲(実際はマネージドプレフィックスリスト)" },
  { key: "peerVpcCidr", label: "VPC B(相手側)の CIDR", type: "cidr", default: "10.1.0.0/16", group: "Transit Gateway と VPC B" },
  { key: "tgwRouteToPeer", label: "TGW ルートテーブルに VPC B へのルートがある(アタッチメントから伝播)", type: "bool", default: true, group: "Transit Gateway と VPC B" },
  { key: "tgwRouteToSrc", label: "TGW ルートテーブルに VPC A へのルートがある(アタッチメントから伝播)", type: "bool", default: true, group: "Transit Gateway と VPC B" },
  { key: "peerReturnDest", label: "VPC B のルートテーブル: 戻りルートの宛先 CIDR", type: "cidr", default: "10.0.0.0/16", group: "Transit Gateway と VPC B" },
  { key: "peerReturnTarget", label: "VPC B のルートテーブル: 戻りルートのターゲット", type: "select", options: RET_TARGETS, default: "tgw", group: "Transit Gateway と VPC B" },
];
const DEFAULTS = Object.fromEntries(PARAMS.map((p) => [p.key, p.default]));

/** 有効なルート行の一覧 */
export function routes(v) {
  return [1, 2, 3, 4].map((n) => ({ n, dest: v[`rt${n}Dest`], target: v[`rt${n}Target`] })).filter((r) => r.target !== "none");
}
/** 最長一致(プレフィックス長が最も長いルート)。なければ null */
export function longestMatch(rows, ip) {
  let best = null;
  for (const r of rows) {
    const c = parseCidr(r.dest);
    if (c && cidrContains(c, ip) && (!best || c.bits > best.bits)) best = { ...r, bits: c.bits };
  }
  return best;
}
const NODE = { local: "local", igw: "igw", nat: "nat", tgw: "tgw", vpce: "vpce" };

export const LAB = {
  id: "vpc-route",
  title: "ルートテーブルの最長一致と戻りルート",
  services: ["vpc", "tgw", "natgw", "igw", "vpce"],
  summary: "ルートテーブルと宛先 IP を変えて、最長一致で選ばれるルート・ターゲットごとの動き・戻りルートの有無による失敗を確かめる。",
  limitations: [
    "1 つのパケットの行きと戻りの経路だけを模擬します。SG・NACL・アプリの稼働はすべて許可・正常とみなします。",
    "実際の VPC では local ルートは自動で作られ削除できませんが、このラボでは学習のため行として入力します。",
    "NAT ゲートウェイはパブリックサブネットにあり、そのサブネットのルートテーブルに 0.0.0.0/0 → igw があるものとみなします。",
    "igw ターゲットでは送信元 EC2 にパブリック IP がないため戻れない(プライベートサブネットの典型的な誤り)として扱います。",
    "VPC エンドポイントはゲートウェイ型(S3 / DynamoDB)を想定し、宛先がプレフィックスリスト(このラボでは 1 つの CIDR)内なら到達とします。",
    "Transit Gateway のルートテーブルは 1 つで、VPC A / VPC B への伝播の有無を真偽値で表します。アタッチメントの関連付けやアプライアンスモードは省略しています。",
  ],
  sources: [
    { title: "Amazon VPC ユーザーガイド: ルートテーブルを設定する", url: "https://docs.aws.amazon.com/vpc/latest/userguide/VPC_Route_Tables.html" },
    { title: "Amazon VPC ユーザーガイド: ルーティングの優先順位", url: "https://docs.aws.amazon.com/vpc/latest/userguide/route-tables-priority.html" },
    { title: "Amazon VPC ユーザーガイド: NAT ゲートウェイ", url: "https://docs.aws.amazon.com/vpc/latest/userguide/vpc-nat-gateway.html" },
    { title: "Amazon VPC Transit Gateways: Transit Gateway のルートテーブル", url: "https://docs.aws.amazon.com/vpc/latest/tgw/tgw-route-tables.html" },
    { title: "AWS PrivateLink: ゲートウェイエンドポイント", url: "https://docs.aws.amazon.com/vpc/latest/privatelink/gateway-endpoints.html" },
  ],
  params: PARAMS,
  presets: [
    { label: "正しい設定(VPC B へ TGW 経由)", values: { ...DEFAULTS } },
    { label: "インターネットへ NAT 経由", values: { ...DEFAULTS, dstIp: "8.8.8.8" } },
    { label: "より長いプレフィックスの blackhole", values: { ...DEFAULTS, rt4Dest: "10.1.2.0/24", rt4Target: "blackhole" } },
    { label: "VPC B に戻りルートなし", values: { ...DEFAULTS, peerReturnTarget: "none" } },
  ],
  validate(v) {
    const errs = [];
    if (parseIp(v.srcIp) == null) errs.push("送信元 IP: 10.0.1.10 のような IPv4 アドレスで入力してください");
    if (parseIp(v.dstIp) == null) errs.push("宛先 IP: 10.1.2.20 のような IPv4 アドレスで入力してください");
    if (parseIp(v.natPublicIp) == null) errs.push("NAT ゲートウェイの Elastic IP: IPv4 アドレスで入力してください");
    const vpc = parseCidr(v.vpcCidr);
    if (vpc && parseIp(v.srcIp) != null && !cidrContains(vpc, v.srcIp)) errs.push("送信元 IP が VPC A の CIDR の範囲外です");
    const peer = parseCidr(v.peerVpcCidr);
    if (vpc && peer && (cidrContains(vpc, peer.net) || cidrContains(peer, vpc.net))) errs.push("VPC A と VPC B の CIDR が重なっています(重なる CIDR 同士はルーティングできません)");
    const rows = routes(v);
    const dests = rows.map((r) => { const c = parseCidr(r.dest); return c ? `${c.net}/${c.bits}` : r.dest; });
    if (new Set(dests).size !== dests.length) errs.push("ルートテーブルに同じ宛先 CIDR の行が複数あります");
    const local = rows.filter((r) => r.target === "local");
    if (local.length !== 1) errs.push("local ルートはちょうど 1 行必要です");
    else if (vpc && parseCidr(local[0].dest) && `${parseCidr(local[0].dest).net}/${parseCidr(local[0].dest).bits}` !== `${vpc.net}/${vpc.bits}`) errs.push("local ルートの宛先は VPC A の CIDR と同じにしてください");
    return errs;
  },
  run(values, { seed = 1 } = {}) {
    const v = { ...DEFAULTS, ...values };
    const errs = [...validateParams(PARAMS, v), ...LAB.validate(v)];
    if (errs.length) return { ok: false, summary: "設定に誤りがあるため実行できません。", reason: errs.join(" / "), blockedAt: null, metrics: {}, series: [], logs: [], trace: [], errors: errs };
    let out = null;
    const fin = (o) => { out = o; };
    const src = v.srcIp, dst = v.dstIp;
    const sim = createSim({
      seed,
      handlers: {
        send(sim) {
          sim.log("info", "src", `${src} → ${dst} 宛てのパケットを送信`);
          const r = longestMatch(routes(v), dst);
          sim.state.route = r;
          sim.emit({ from: "rt", to: "rt", kind: "process", label: r ? `最長一致: ${r.dest} → ${r.target}` : "一致するルートなし", ok: !!r && r.target !== "blackhole", note: "宛先を含むルートのうち、プレフィックス長が最も長いものを選ぶ" });
          sim.log(r ? "info" : "warn", "route-table", r ? `match ${r.dest} (/${r.bits}) target=${r.target}` : "no route");
          if (!r) return fin({ blockedAt: "rt", reason: `宛先 ${dst} を含むルートがなく、パケットは破棄されました。` });
          if (r.target === "blackhole") {
            sim.emit({ from: "src", to: "rt", kind: "request", label: `→ ${dst}`, ok: false, note: "blackhole ルートで破棄" });
            return fin({ blockedAt: "rt", reason: `最長一致したルート ${r.dest} のターゲットが blackhole のため破棄されました。` });
          }
          sim.emit({ from: "src", to: NODE[r.target] === "local" ? "dstLocal" : NODE[r.target], kind: "request", label: `→ ${dst}`, ok: true, note: `ターゲット ${r.target}` });
          sim.schedule(10, { type: r.target });
        },
        local(sim) {
          const ok = cidrContains(v.vpcCidr, dst);
          sim.emit({ from: "dstLocal", to: "src", kind: "response", label: "応答", ok, note: ok ? "同じ VPC 内なので local ルートで戻る" : "local ルートの範囲外" });
          fin(ok ? { ok: true, returned: true, reached: true, path: ["src", "dstLocal"] } : { blockedAt: "dstLocal", reason: "宛先が VPC の範囲外です。" });
        },
        igw(sim) {
          sim.emit({ from: "igw", to: "inet", kind: "request", label: `→ ${dst}`, ok: false, note: "送信元にパブリック IP がない" });
          fin({ blockedAt: "igw", reason: "インターネットゲートウェイに送りましたが、送信元 EC2 はパブリック IP を持たないため変換できず、戻りの通信が成立しません(プライベートサブネットは NAT 経由にします)。" });
        },
        nat(sim) {
          sim.state.translatedSrc = v.natPublicIp;
          sim.emit({ from: "nat", to: "nat", kind: "process", label: `送信元 ${src} → ${v.natPublicIp} に変換`, ok: true, note: "NAT ゲートウェイが送信元アドレスを Elastic IP に変換" });
          const internetDst = !cidrContains("10.0.0.0/8", dst) && !cidrContains("172.16.0.0/12", dst) && !cidrContains("192.168.0.0/16", dst);
          if (!internetDst) {
            sim.emit({ from: "nat", to: "inet", kind: "request", label: `→ ${dst}`, ok: false, note: "プライベート IP 宛てはインターネットで届かない" });
            return fin({ blockedAt: "nat", reason: `宛先 ${dst} はプライベート IP なので、NAT からインターネットに出しても届きません。より長いプレフィックスのルート(例: tgw)が必要です。`, translatedSrc: v.natPublicIp });
          }
          sim.emit({ from: "nat", to: "inet", kind: "request", label: `${v.natPublicIp} → ${dst}`, ok: true, note: "IGW 経由でインターネットへ" });
          sim.emit({ from: "inet", to: "nat", kind: "response", label: `→ ${v.natPublicIp}`, ok: true, note: "応答は Elastic IP 宛てに戻る" });
          sim.emit({ from: "nat", to: "src", kind: "response", label: `→ ${src}`, ok: true, note: "NAT が宛先を元のプライベート IP に戻す" });
          fin({ ok: true, reached: true, returned: true, translatedSrc: v.natPublicIp });
        },
        vpce(sim) {
          const ok = cidrContains(v.vpcePrefix, dst);
          sim.emit({ from: "vpce", to: "s3", kind: "request", label: `→ ${dst}`, ok, note: ok ? "AWS ネットワーク内で S3 に到達(インターネット・NAT を通らない)" : "エンドポイントのプレフィックスリスト外" });
          if (!ok) return fin({ blockedAt: "vpce", reason: `宛先 ${dst} はエンドポイントの対象範囲外です。` });
          sim.emit({ from: "s3", to: "src", kind: "response", label: "応答", ok: true, note: "同じエンドポイント経由で戻る" });
          fin({ ok: true, reached: true, returned: true });
        },
        tgw(sim) {
          const inPeer = cidrContains(v.peerVpcCidr, dst);
          const fwd = inPeer && v.tgwRouteToPeer;
          sim.emit({ from: "tgw", to: "tgw", kind: "process", label: fwd ? `TGW ルートテーブル: ${v.peerVpcCidr} → VPC B` : "TGW ルートテーブル: 一致なし", ok: fwd, note: inPeer ? (v.tgwRouteToPeer ? "VPC B アタッチメントから伝播したルート" : "VPC B のルートが伝播されていない") : "宛先は VPC B の範囲外" });
          sim.log(fwd ? "info" : "warn", "tgw", fwd ? `route ${v.peerVpcCidr} → attachment VPC-B` : `no route for ${dst}`);
          if (!fwd) return fin({ blockedAt: "tgw", reason: inPeer ? "Transit Gateway のルートテーブルに VPC B へのルートがありません(伝播が無効)。" : `宛先 ${dst} は VPC B の CIDR に含まれず、Transit Gateway に転送先がありません。` });
          sim.emit({ from: "tgw", to: "peer", kind: "request", label: `→ ${dst}`, ok: true, note: "VPC B の EC2 に到達" });
          sim.schedule(10, { type: "ret" });
        },
        ret(sim) {
          // VPC B のルートテーブル: local + 入力した戻りルート を最長一致
          const rows = [{ dest: v.peerVpcCidr, target: "local" }];
          if (v.peerReturnTarget !== "none") rows.push({ dest: v.peerReturnDest, target: v.peerReturnTarget });
          const r = longestMatch(rows, src);
          const okRt = !!r && r.target === "tgw";
          sim.emit({ from: "peer", to: "peer", kind: "process", label: r ? `VPC B ルート: ${r.dest} → ${r.target}` : `VPC B に ${src} へのルートなし`, ok: okRt, note: "戻りのパケットも相手側のルートテーブルで経路が決まる" });
          sim.log(okRt ? "info" : "warn", "vpc-b-route-table", r ? `return to ${src}: match ${r.dest} target=${r.target}` : `return to ${src}: no route`);
          if (!okRt) {
            sim.emit({ from: "peer", to: "tgw", kind: "response", label: `→ ${src}`, ok: false, note: "戻りルートがない / ターゲット違い" });
            return fin({ blockedAt: "peer", reachedPeer: true, reason: r ? `VPC B の戻りルート ${r.dest} のターゲットが ${r.target} のため、${src} への応答が Transit Gateway に戻りません。` : `VPC B のルートテーブルに ${src}(VPC A)への戻りルートがなく、応答が返りません。行きだけ通っても往復できなければ通信は失敗します。` });
          }
          sim.emit({ from: "peer", to: "tgw", kind: "response", label: `→ ${src}`, ok: true, note: "VPC B から TGW へ" });
          const back = !!v.tgwRouteToSrc && cidrContains(v.vpcCidr, src);
          sim.emit({ from: "tgw", to: "src", kind: "response", label: `→ ${src}`, ok: back, note: back ? "TGW ルートテーブルの VPC A ルートで戻る" : "TGW ルートテーブルに VPC A へのルートがない(伝播なし)" });
          if (!back) return fin({ blockedAt: "tgw", reachedPeer: true, reason: "Transit Gateway のルートテーブルに VPC A へのルートがなく(伝播なし)、応答が VPC A に戻りません。" });
          fin({ ok: true, reached: true, reachedPeer: true, returned: true });
        },
      },
    });
    sim.schedule(0, { type: "send" });
    sim.run();
    const r = sim.state.route;
    const ok = !!out.ok;
    const forwardOk = ok || !!out.reachedPeer;
    sim.metric("roundTrip", ok ? 1 : 0);
    return {
      ok,
      summary: ok ? `${src} → ${dst} の往復通信が成立しました(ルート ${r.dest} → ${r.target})。` : `${src} → ${dst} の通信は成立しませんでした(止まった場所: ${out.blockedAt})。`,
      reason: out.reason || "",
      blockedAt: out.blockedAt || null,
      metrics: { matchedRoute: r ? r.dest : null, target: r ? r.target : null, prefixLength: r ? r.bits : null, forwardOk, returnOk: ok, translatedSrc: out.translatedSrc || sim.state.translatedSrc || null, roundTrip: ok },
      series: sim.series,
      logs: sim.logs.map((l) => ({ ...l, msg: `[教育用の簡略ログ] ${l.msg}` })),
      trace: sim.trace,
    };
  },
  diagram: {
    canvas: { width: 900, height: 420 },
    zones: [
      { kind: "vpc", x: 20, y: 30, width: 420, height: 370, label: "VPC A(10.0.0.0/16 の例)" },
      { kind: "subnet", x: 40, y: 60, width: 220, height: 320, label: "Private subnet" },
      { kind: "vpc", x: 640, y: 230, width: 240, height: 170, label: "VPC B(相手側)" },
    ],
    nodes: [
      { id: "src", name: "EC2(送信元)", svc: "ec2", x: 100, y: 120, description: "VPC A のプライベートサブネットの EC2" },
      { id: "dstLocal", name: "EC2(同じ VPC)", svc: "ec2", x: 100, y: 320, description: "local ルートで届く同じ VPC 内の宛先" },
      { id: "rt", name: "ルートテーブル(論理)", svc: "vpc", x: 210, y: 220, description: "サブネットに関連付けたルートテーブル。最長一致でターゲットを選ぶ論理的な仕組み" },
      { id: "nat", name: "NAT ゲートウェイ", svc: "natgw", x: 350, y: 90, description: "送信元アドレスを Elastic IP に変換してインターネットへ出す" },
      { id: "igw", name: "インターネットゲートウェイ", svc: "igw", x: 470, y: 40, description: "VPC とインターネットの出入口" },
      { id: "inet", name: "インターネット", svc: "user", x: 760, y: 60, description: "インターネット上の宛先" },
      { id: "vpce", name: "VPC エンドポイント(ゲートウェイ型)", svc: "vpce", x: 350, y: 350, description: "S3 / DynamoDB へ AWS ネットワーク内で接続する" },
      { id: "s3", name: "Amazon S3", svc: "s3", x: 530, y: 380, description: "エンドポイント経由の宛先の例" },
      { id: "tgw", name: "Transit Gateway", svc: "tgw", x: 540, y: 220, description: "複数の VPC をつなぐハブ。独自のルートテーブルを持つ" },
      { id: "peer", name: "EC2(VPC B)", svc: "ec2", x: 760, y: 320, description: "相手 VPC の宛先。応答は VPC B のルートテーブルで戻り先が決まる" },
    ],
  },
};
