// engine/faults/F01.js — 障害対応: EC2 に HTTPS で接続できない(lab: sg-nacl)
import { LAB, parsePorts, evalNaclIn, evalSgIn } from "../labs/sg-nacl.js";
import { parseCidr } from "../sim-engine.js";

const BASE = Object.fromEntries(LAB.params.map((p) => [p.key, p.default]));
const BROKEN = { ...BASE, sg1Ports: "80", naclOutEphemeral: false };

const isWorld = (c) => { const p = parseCidr(c); return !!p && p.bits === 0; };
const isAllPorts = (s) => { const r = parsePorts(s); return !!r && r.from <= 1 && r.to >= 65535; };
/** SG で 0.0.0.0/0 に開いているルール */
function worldSgRules(v) {
  const rules = [{ n: 1, ports: v.sg1Ports, cidr: v.sg1Cidr }];
  if (v.sg2Enabled) rules.push({ n: 2, ports: v.sg2Ports, cidr: v.sg2Cidr });
  return rules.filter((r) => isWorld(r.cidr));
}

const J = (o) => JSON.stringify(o, null, 2);

export const CASE = {
  id: "F01",
  title: "EC2 に HTTPS で接続できない",
  level: "Associate",
  lab: "sg-nacl",
  report: "新しく公開した Web サーバー(EC2)に https:// でアクセスすると、ブラウザがしばらく待ったあとタイムアウトになります。サーバー上では Web アプリが 443 番で起動していることを確認済みです。",
  requirements: [
    "インターネット(0.0.0.0/0)から 443 番(HTTPS)で接続できること",
    "公開するのは 443 番のみ。0.0.0.0/0 からの全ポート許可はしない",
    "原因になっていない設定(アプリの待受など)は変えない",
  ],
  broken: BROKEN,
  hints: [
    "症状は「接続拒否」ではなく「タイムアウト」です。どこかのフィルターで破棄されている可能性があります。",
    "行きの通信(クライアント → EC2)の判定を、NACL インバウンド → SG インバウンドの順に確認しましょう。",
    "SG はステートフルですが、NACL はステートレスです。応答(戻り)の通信も確認しましょう。",
    "原因は 1 つとは限りません。1 か所直しても再テストして確認しましょう。",
  ],
  cli: [
    { cmd: "aws ec2 describe-security-groups --group-ids sg-0web0001", output(values) {
      const v = { ...BASE, ...values };
      const pr = (s) => { const r = parsePorts(s); return r ? { FromPort: r.from, ToPort: r.to } : { FromPort: s, ToPort: s }; };
      const perms = [{ IpProtocol: "tcp", ...pr(v.sg1Ports), IpRanges: [{ CidrIp: v.sg1Cidr }] }];
      if (v.sg2Enabled) perms.push({ IpProtocol: "tcp", ...pr(v.sg2Ports), IpRanges: [{ CidrIp: v.sg2Cidr }] });
      return J({ SecurityGroups: [{ GroupId: "sg-0web0001", GroupName: "web-sg", IpPermissions: perms, IpPermissionsEgress: [{ IpProtocol: "-1", IpRanges: [{ CidrIp: "0.0.0.0/0" }] }] }] });
    } },
    { cmd: "aws ec2 describe-network-acls --filters Name=association.subnet-id,Values=subnet-0pub0001", output(values) {
      const v = { ...BASE, ...values };
      const pr = (s) => { const r = parsePorts(s); return r ? { From: r.from, To: r.to } : { From: s, To: s }; };
      const ent = [1, 2, 3].filter((n) => n !== 3 || v.naclIn3Enabled).map((n) => ({ RuleNumber: Number(v[`naclIn${n}Num`]), Egress: false, Protocol: "6", PortRange: pr(v[`naclIn${n}Ports`]), CidrBlock: v[`naclIn${n}Cidr`], RuleAction: v[`naclIn${n}Action`] }));
      if (v.naclOutEphemeral) ent.push({ RuleNumber: 100, Egress: true, Protocol: "6", PortRange: { From: 1024, To: 65535 }, CidrBlock: "0.0.0.0/0", RuleAction: "allow" });
      ent.push({ RuleNumber: 32767, Egress: false, Protocol: "-1", CidrBlock: "0.0.0.0/0", RuleAction: "deny" }, { RuleNumber: 32767, Egress: true, Protocol: "-1", CidrBlock: "0.0.0.0/0", RuleAction: "deny" });
      return J({ NetworkAcls: [{ NetworkAclId: "acl-0pub0001", Entries: ent.sort((a, b) => a.Egress - b.Egress || a.RuleNumber - b.RuleNumber) }] });
    } },
  ],
  investigate(values) {
    const v = { ...BASE, ...values };
    const naclRows = [1, 2, 3].filter((n) => n !== 3 || v.naclIn3Enabled).map((n) => [String(v[`naclIn${n}Num`]), v[`naclIn${n}Cidr`], `TCP ${v[`naclIn${n}Ports`]}`, v[`naclIn${n}Action`]]).sort((a, b) => a[0] - b[0]);
    const sgRows = [["1", `TCP ${v.sg1Ports}`, v.sg1Cidr]];
    if (v.sg2Enabled) sgRows.push(["2", `TCP ${v.sg2Ports}`, v.sg2Cidr]);
    // Flow Logs 風: 行きか戻りのどちらかで拒否されたら REJECT が 1 行出る(どちらのフィルターかは出さない)
    const port = Number(v.dstPort);
    const inNacl = evalNaclIn(v, v.srcIp, port).action === "allow";
    const inSg = evalSgIn(v, v.srcIp, port).allow;
    const r = LAB.run(v);
    const cp = r.metrics.clientPort;
    const flow = [["時刻", "送信元", "宛先", "ポート", "動作"]];
    if (!inNacl || !inSg) flow.push(["t+0", v.srcIp, "10.0.1.25", `${cp} → ${port}`, "REJECT"]);
    else {
      flow.push(["t+0", v.srcIp, "10.0.1.25", `${cp} → ${port}`, "ACCEPT"]);
      flow.push(["t+0", "10.0.1.25", v.srcIp, `${port} → ${cp}`, v.naclOutEphemeral ? "ACCEPT" : "REJECT"]);
    }
    return [
      { tab: "設定: NACL インバウンド", title: "ネットワーク ACL インバウンドルール(番号順)", rows: [["ルール #", "送信元", "ポート", "動作"], ...naclRows, ["*", "0.0.0.0/0", "すべて", "deny"]], note: "番号の小さい順に評価し、最初に一致したルールで決まります。" },
      { tab: "設定: NACL アウトバウンド", title: "ネットワーク ACL アウトバウンドルール", rows: [["ルール #", "宛先", "ポート", "動作"], ...(v.naclOutEphemeral ? [["100", "0.0.0.0/0", "TCP 1024-65535", "allow"]] : []), ["*", "0.0.0.0/0", "すべて", "deny"]], note: "NACL はステートレスです。" },
      { tab: "設定: SG", title: "セキュリティグループ インバウンドルール", rows: [["#", "ポート", "送信元"], ...sgRows], note: "SG は許可ルールだけを書きます。アウトバウンドはすべて許可(既定)。" },
      { tab: "リソース", title: "EC2", rows: [["項目", "値"], ["状態", "running"], ["プライベート IP", "10.0.1.25"], ["アプリ", v.appRunning ? `起動中(:${v.appPort})` : "停止"]] },
      { tab: "ログ", title: "VPC Flow Logs(教育用の簡略表示)", rows: flow, note: "Flow Logs の REJECT は「SG または NACL で拒否された」ことを示すだけで、Flow Logs だけでは SG と NACL のどちらが拒否したか断定できません。ルール表と突き合わせて判断します。" },
      { tab: "経路", title: "通信経路", rows: [["順番", "区間"], ["1", "クライアント → NACL インバウンド"], ["2", "SG インバウンド"], ["3", "EC2(アプリ)"], ["4", "SG(ステートフルで応答を自動許可)"], ["5", "NACL アウトバウンド → クライアント"]] },
    ];
  },
  score(values, result, broken = BROKEN) {
    const v = { ...BASE, ...values };
    const res = result || LAB.run(v);
    const items = [];
    const port443 = LAB.run({ ...v, dstPort: 443, srcIp: v.srcIp });
    const fixedFunc = !!port443.ok;
    items.push({ label: "機能復旧", max: 40, got: fixedFunc ? 40 : 0, note: fixedFunc ? "443 番で HTTPS 通信が成功" : `まだ成功していません(${port443.reason})` });
    const sgOk = evalSgIn(v, "203.0.113.10", 443).allow;
    const ephOk = !!v.naclOutEphemeral;
    items.push({ label: "原因特定", max: 20, got: (sgOk ? 10 : 0) + (ephOk ? 10 : 0), note: `SG の 443 許可: ${sgOk ? "修正済み" : "未修正"} / NACL アウトバウンドのエフェメラルポート: ${ephOk ? "修正済み" : "未修正"}` });
    const world = worldSgRules(v);
    const allOpen = world.some((r) => isAllPorts(r.ports));
    const extraOpen = world.some((r) => { const p = parsePorts(r.ports); return p && !(p.from === 443 && p.to === 443); });
    const naclAll = [1, 2, 3].some((n) => (n !== 3 || v.naclIn3Enabled) && v[`naclIn${n}Action`] === "allow" && isWorld(v[`naclIn${n}Cidr`]) && isAllPorts(v[`naclIn${n}Ports`]));
    let sec = 20;
    if (allOpen) sec = 0; else { if (extraOpen) sec -= 10; if (naclAll) sec -= 5; }
    items.push({ label: "セキュリティ維持", max: 20, got: Math.max(0, sec), note: allOpen ? "SG で 0.0.0.0/0 から全ポートを許可しています(重大な要件違反)" : extraOpen ? "443 以外のポートも 0.0.0.0/0 に公開しています" : naclAll ? "NACL インバウンドで全ポートを許可しています(SG で絞れていても多層防御が弱まります)" : "443 のみ公開" });
    const unrelated = ["appPort", "appRunning", "dstPort", "srcIp"].filter((k) => String(v[k]) !== String(broken[k]));
    items.push({ label: "変更の妥当性", max: 10, got: unrelated.length ? 0 : 10, note: unrelated.length ? `原因ではない設定も変更しています: ${unrelated.join(", ")}` : "必要な箇所だけを変更" });
    const req = fixedFunc && !allOpen && !extraOpen;
    items.push({ label: "要件・コスト", max: 10, got: req ? 10 : 0, note: req ? "要件(443 のみ公開)を満たしています" : "要件を満たしていません" });
    const total = items.reduce((s, i) => s + i.got, 0);
    const pass = fixedFunc && !allOpen && total >= 70;
    return {
      total, pass, items,
      feedback: pass ? "合格です。SG(ステートフル)と NACL(ステートレス)の違いを踏まえて、行きと戻りの両方を最小限の変更で直せました。" : allOpen ? "通信は回復しても、0.0.0.0/0 からの全ポート許可は重大なセキュリティ要件違反です。443 だけを許可してください。" : !fixedFunc ? "まだ HTTPS が成功していません。行き(NACL・SG)と戻り(NACL アウトバウンド)を順に確認しましょう。" : "通信は回復しましたが、要件や変更範囲に改善点があります。",
    };
  },
  explanation: {
    cause: "原因は 2 つありました。(1) セキュリティグループが 80 番だけを許可しており、443 番の SYN が SG で破棄されていた。(2) NACL のアウトバウンドでエフェメラルポート 1024-65535 を許可しておらず、SG を直しても応答がクライアントに戻らなかった(どちらもタイムアウトになる)。",
    fix: "SG のインバウンドに TCP 443 / 0.0.0.0/0 を追加(不要なら 80 を削除)し、NACL アウトバウンドに TCP 1024-65535 / 0.0.0.0/0 の allow を追加する。",
    prevent: "SG と NACL の変更は IaC(CloudFormation など)でレビューし、Reachability Analyzer で到達性を確認する。NACL はステートレスなので戻りのエフェメラルポートを必ずセットで設計する。",
  },
};
