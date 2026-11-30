// engine/faults/F10.js — 障害対応: Transit Gateway 経由の通信ができない(lab: vpc-route)
import { LAB, routes, longestMatch } from "../labs/vpc-route.js";
import { parseCidr } from "../sim-engine.js";

const BASE = Object.fromEntries(LAB.params.map((p) => [p.key, p.default]));
const BROKEN = { ...BASE, peerReturnTarget: "none" };
const RT_KEYS = [1, 2, 3, 4].flatMap((n) => [`rt${n}Dest`, `rt${n}Target`]);

const J = (o) => JSON.stringify(o, null, 2);

export const CASE = {
  id: "F10",
  title: "Transit Gateway 経由で別 VPC と通信できない",
  level: "Professional",
  lab: "vpc-route",
  report: "VPC A のアプリサーバー(10.0.1.10)から、Transit Gateway でつないだ VPC B の API サーバー(10.1.2.20)に接続するとタイムアウトします。VPC B 側の EC2 は起動しており、SG・NACL は許可済みと担当者から聞いています。",
  requirements: [
    "VPC A(10.0.1.10)と VPC B(10.1.2.20)が Transit Gateway 経由で往復通信できること",
    "インターネット向けの通信(NAT ゲートウェイ経由)はそのまま維持する",
    "0.0.0.0/0 のような広すぎるルートを Transit Gateway に向けて直さない(VPC 外宛ての通信まで TGW に流れてしまう)",
  ],
  broken: BROKEN,
  hints: [
    "VPC A のルートテーブルで、宛先 10.1.2.20 にどのルートが選ばれるか確認しましょう。",
    "行きの経路だけでなく、応答が戻る経路も必要です。",
    "VPC B 側のルートテーブルに、VPC A(10.0.0.0/16)へのルートはありますか?",
  ],
  cli: [
    { cmd: "aws ec2 describe-route-tables --filters Name=vpc-id,Values=vpc-0a", output(values) {
      const v = { ...BASE, ...values };
      return J({ RouteTables: [{ RouteTableId: "rtb-0vpca", VpcId: "vpc-0a", Routes: routes(v).map((x) => ({ DestinationCidrBlock: x.dest, Target: x.target })) }, { RouteTableId: "rtb-0vpcb", VpcId: "vpc-0b", Routes: [{ DestinationCidrBlock: v.peerVpcCidr, GatewayId: "local" }, ...(v.peerReturnTarget !== "none" ? [{ DestinationCidrBlock: v.peerReturnDest, Target: v.peerReturnTarget }] : [])] }] });
    } },
    { cmd: "aws ec2 search-transit-gateway-routes --transit-gateway-route-table-id tgw-rtb-01 --filters Name=state,Values=active", output(values) {
      const v = { ...BASE, ...values };
      const r = [];
      if (v.tgwRouteToSrc) r.push({ DestinationCidrBlock: v.vpcCidr, Type: "propagated", State: "active", TransitGatewayAttachments: [{ ResourceId: "vpc-0a" }] });
      if (v.tgwRouteToPeer) r.push({ DestinationCidrBlock: v.peerVpcCidr, Type: "propagated", State: "active", TransitGatewayAttachments: [{ ResourceId: "vpc-0b" }] });
      return J({ Routes: r });
    } },
    { cmd: "aws ec2 describe-transit-gateway-route-tables", output() {
      return J({ TransitGatewayRouteTables: [{ TransitGatewayRouteTableId: "tgw-rtb-01", TransitGatewayId: "tgw-01", DefaultAssociationRouteTable: true, DefaultPropagationRouteTable: true, State: "available" }] });
    } },
  ],
  investigate(values) {
    const v = { ...BASE, ...values };
    const r = LAB.run(v);
    const m = longestMatch(routes(v), v.dstIp);
    const rtA = routes(v).map((x) => [x.dest, x.target, m && m.n === x.n ? "← 選択(最長一致)" : ""]);
    const rtB = [[v.peerVpcCidr, "local"]];
    if (v.peerReturnTarget !== "none") rtB.push([v.peerReturnDest, v.peerReturnTarget]);
    const hop = r.trace.filter((t) => t.from !== t.to).map((t, i) => [String(i + 1), `${t.from} → ${t.to}`, t.ok ? "到達" : "到達不可"]);
    return [
      { tab: "設定: VPC A", title: "VPC A ルートテーブル(送信元サブネット)", rows: [["宛先", "ターゲット", ""], ...rtA] },
      { tab: "設定: TGW", title: "Transit Gateway ルートテーブル", rows: [["宛先", "アタッチメント", "種類"], ...(v.tgwRouteToSrc ? [[v.vpcCidr, "VPC A", "伝播"]] : []), ...(v.tgwRouteToPeer ? [[v.peerVpcCidr, "VPC B", "伝播"]] : [])] },
      { tab: "設定: VPC B", title: "VPC B ルートテーブル", rows: [["宛先", "ターゲット"], ...rtB] },
      { tab: "経路", title: "Reachability Analyzer 型の分析結果(往復)", rows: [["区間", "経路", "結果"], ...hop, ["判定", `${v.srcIp} ⇄ ${v.dstIp}`, r.ok ? "Reachable" : "Not reachable"]], note: "これはルートテーブルなどネットワーク構成の分析であり、アプリの稼働(プロセスの待受や応答)は保証しません。" },
      { tab: "ログ", title: "簡略ログ", rows: [["時刻", "発生元", "内容"], ...r.logs.map((l) => [`t+${l.t}`, l.source, l.msg])] },
    ];
  },
  score(values, result, broken = BROKEN) {
    const v = { ...BASE, ...values };
    const fwd = LAB.run({ ...v, srcIp: "10.0.1.10", dstIp: "10.1.2.20" });
    const net = LAB.run({ ...v, srcIp: "10.0.1.10", dstIp: "8.8.8.8" });
    const items = [];
    items.push({ label: "機能復旧", max: 40, got: fwd.ok ? 40 : 0, note: fwd.ok ? "TGW 経由の往復通信が成立" : `まだ成立していません(${fwd.reason})` });
    const retOk = v.peerReturnTarget === "tgw" && v.tgwRouteToSrc;
    items.push({ label: "原因特定", max: 20, got: retOk ? 20 : 0, note: retOk ? "VPC B の戻りルート(→ tgw)を修正" : "戻りの経路が直っていません" });
    const ret = parseCidr(v.peerReturnDest);
    const broadRet = v.peerReturnTarget === "tgw" && ret && ret.bits === 0;
    const broadA = routes(v).some((x) => x.target === "tgw" && parseCidr(x.dest)?.bits === 0);
    const tooWide = !broadRet && v.peerReturnTarget === "tgw" && ret && ret.bits < 16;
    items.push({ label: "セキュリティ維持", max: 20, got: broadRet || broadA ? 0 : tooWide ? 10 : 20, note: broadRet || broadA ? "0.0.0.0/0 を Transit Gateway に向けています(VPC 外宛てまで TGW に流れる重大な要件違反)" : tooWide ? "戻りルートが VPC A の CIDR より広すぎます" : "必要な範囲(VPC A の CIDR)だけをルーティング" });
    const changedA = RT_KEYS.filter((k) => String(v[k]) !== String(broken[k]));
    items.push({ label: "変更の妥当性", max: 10, got: changedA.length ? 0 : 10, note: changedA.length ? `原因ではない VPC A のルートも変更しています: ${changedA.join(", ")}` : "相手側の戻りルートだけを変更" });
    items.push({ label: "要件・コスト", max: 10, got: net.ok && net.metrics.target === "nat" ? 10 : 0, note: net.ok && net.metrics.target === "nat" ? "インターネット向け通信は NAT 経由のまま" : "インターネット向け通信が NAT 経由で成立しなくなっています" });
    const total = items.reduce((s, i) => s + i.got, 0);
    const pass = fwd.ok && !broadRet && !broadA && total >= 70;
    return {
      total, pass, items,
      feedback: pass ? "合格です。行きだけでなく戻りの経路(相手側ルートテーブル)まで確認し、必要な範囲だけを直せました。" : broadRet || broadA ? "通信は回復しても、0.0.0.0/0 を Transit Gateway に向ける修正は要件違反です。VPC A の CIDR(10.0.0.0/16)だけを向けてください。" : !fwd.ok ? "まだ往復できていません。応答が戻る経路(VPC B → TGW → VPC A)を確認しましょう。" : "通信は回復しましたが、変更範囲や要件に改善点があります。",
    };
  },
  explanation: {
    cause: "VPC A 側のルート(10.1.0.0/16 → tgw)と TGW ルートテーブルは正しく、パケットは VPC B まで届いていました。しかし VPC B のルートテーブルに VPC A(10.0.0.0/16)への戻りルートがなく、応答が返らずタイムアウトしていました。",
    fix: "VPC B のルートテーブル(該当サブネット)に 10.0.0.0/16 → Transit Gateway のルートを追加する。TGW ルートテーブルで VPC A アタッチメントの伝播が有効かも確認する。",
    prevent: "VPC 間接続は両側のルートテーブルと TGW ルートテーブルをセットで IaC 化し、Reachability Analyzer で往復の到達性を確認する。",
  },
};
