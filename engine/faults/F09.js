// engine/faults/F09.js — 障害対応: VPC エンドポイント経由で S3 に接続できない(lab: vpce)
import { LAB, evalPolicy, sgAllowsClient, policyAllowsAll } from "../labs/vpce.js";

const BASE = Object.fromEntries(LAB.params.map((p) => [p.key, p.default]));
const BROKEN = { ...BASE, epType: "interface", privateDns: false, epSg: "none", clientSubnet: "private", nat: false, policyAllow: "app-data-bucket", policyDeny: "" };

export const CASE = {
  id: "F09",
  title: "プライベートサブネットから S3 に接続できない(VPC エンドポイント)",
  level: "Associate",
  lab: "vpce",
  report: "インターネットに出られないプライベートサブネットの EC2 から、S3 バケット app-data-bucket を読むバッチがタイムアウトします。先週、S3 用のインターフェイス型 VPC エンドポイントを作成したばかりです。",
  requirements: [
    "プライベートサブネットの EC2 から app-data-bucket に HTTPS でアクセスできること",
    "通信はインターネットを経由しない(NAT ゲートウェイを追加して回避しない)",
    "エンドポイントポリシーは app-data-bucket に限定する(* で全許可にしない)",
    "エンドポイント ENI の SG を 0.0.0.0/0 に開けない",
  ],
  broken: BROKEN,
  hints: [
    "症状はタイムアウトです。まず EC2 で s3.ap-northeast-1.amazonaws.com がどの IP に解決されるか確認しましょう。",
    "インターフェイス型エンドポイントを使うには、サービス名がエンドポイント ENI のプライベート IP に解決される必要があります。",
    "インターフェイス型エンドポイントの ENI にはセキュリティグループが付きます。インバウンド 443 を確認しましょう。",
  ],
  investigate(values) {
    const v = { ...BASE, ...values };
    const r = LAB.run(v);
    const rows = [["項目", "値"], ["種類", v.epType === "gateway" ? "Gateway" : "Interface"], ["サービス名", "com.amazonaws.ap-northeast-1.s3"], ["状態", "available"]];
    if (v.epType === "interface") rows.push(["Private DNS", v.privateDns ? "有効" : "無効"], ["ENI", "eni-0aaa(10.0.1.200)"], ["セキュリティグループ", "sg-vpce"]);
    else rows.push(["ルートテーブル", v.rtAssociated ? "rtb-private(関連付け済み)" : "関連付けなし"]);
    const rt = [["宛先", "ターゲット"], ["10.0.0.0/16", "local"]];
    if (v.epType === "gateway" && v.rtAssociated) rt.push(["pl-61a54008(S3)", "vpce-0bbb"]);
    if (v.clientSubnet === "public") rt.push(["0.0.0.0/0", "igw-0ccc"]); else if (v.nat) rt.push(["0.0.0.0/0", "nat-0ddd"]);
    const sgRows = { "client-sg": [["TCP 443", "sg-batch(クライアントの SG)"]], "vpc-cidr": [["TCP 443", "10.0.0.0/16"]], world: [["TCP 443", "0.0.0.0/0"]], none: [] }[v.epSg];
    const tabs = [
      { tab: "リソース", title: "VPC エンドポイント vpce-0bbb", rows },
      { tab: "設定: ルート", title: "クライアントのサブネットのルートテーブル", rows: rt },
      { tab: "設定: ポリシー", title: "エンドポイントポリシー(要約)", rows: [["効果", "リソース"], ["Allow", String(v.policyAllow).trim() === "*" ? "*" : `arn:aws:s3:::${v.policyAllow}/*`], ...(String(v.policyDeny || "").trim() ? [["Deny", `arn:aws:s3:::${v.policyDeny}/*`]] : [])] },
      { tab: "ログ", title: "バッチのログ(教育用の簡略表示)", rows: [["時刻", "発生元", "内容"], ...r.logs.map((l) => [`t+${l.t}`, l.source, l.msg])] },
    ];
    if (v.epType === "interface") tabs.splice(2, 0, { tab: "設定: エンドポイント SG", title: "sg-vpce インバウンドルール", rows: [["ポート", "送信元"], ...sgRows], note: sgRows.length ? "" : "インバウンドルールがありません。" });
    return tabs;
  },
  cli: [
    {
      cmd: "nslookup s3.ap-northeast-1.amazonaws.com",
      output(values) {
        const v = { ...BASE, ...values };
        const priv = v.epType === "interface" && v.privateDns;
        return `Server:  10.0.0.2\nName:    s3.ap-northeast-1.amazonaws.com\nAddress: ${priv ? "10.0.1.200" : "52.219.0.10"}\n(模擬出力。実際の名前解決は行っていません)`;
      },
    },
    {
      cmd: "aws ec2 describe-vpc-endpoints --vpc-endpoint-ids vpce-0bbb --query 'VpcEndpoints[0].[VpcEndpointType,PrivateDnsEnabled,Groups,RouteTableIds]'",
      output(values) {
        const v = { ...BASE, ...values };
        const gw = v.epType === "gateway";
        return JSON.stringify([gw ? "Gateway" : "Interface", gw ? false : !!v.privateDns, gw ? [] : [{ GroupId: "sg-vpce", GroupName: "vpce-s3" }], gw && v.rtAssociated ? ["rtb-private"] : []], null, 2) + "\n(模擬出力。実際の AWS は呼び出していません)";
      },
    },
  ],
  score(values, result, broken = BROKEN) {
    const v = { ...BASE, ...values };
    const res = result || LAB.run(v);
    const items = [];
    const fixedFunc = !!res.ok && !!res.metrics.viaEndpoint && String(v.bucket).trim() === "app-data-bucket";
    items.push({ label: "機能復旧", max: 40, got: fixedFunc ? 40 : res.ok ? 10 : 0, note: fixedFunc ? "エンドポイント経由で S3 にアクセスできました" : res.ok ? "S3 には届きますがエンドポイントを経由していません(インターネット経由)" : `まだアクセスできません(${res.reason})` });
    const switchedGw = v.epType === "gateway" && v.rtAssociated;
    const dnsOk = v.epType === "interface" && v.privateDns;
    const sgOk = v.epType === "interface" && sgAllowsClient(v);
    const cause = switchedGw ? 20 : (dnsOk ? 10 : 0) + (sgOk ? 10 : 0);
    items.push({ label: "原因特定", max: 20, got: cause, note: switchedGw ? "ゲートウェイ型に切り替えてルートテーブルに関連付けました(S3 では有効な代替策)" : `Private DNS の有効化: ${dnsOk ? "修正済み" : "未修正"} / エンドポイント SG の 443 許可: ${sgOk ? "修正済み" : "未修正"}` });
    const allPolicy = policyAllowsAll(v);
    const sgWorld = v.epType === "interface" && v.epSg === "world";
    let sec = 20;
    if (allPolicy) sec -= 15;
    if (sgWorld) sec -= 10;
    items.push({ label: "セキュリティ維持", max: 20, got: Math.max(0, sec), note: allPolicy ? "エンドポイントポリシーを * で全許可にしています(要件違反)" : sgWorld ? "エンドポイント SG を 0.0.0.0/0 に開いています" : "ポリシーは app-data-bucket に限定、SG も最小限" });
    const unrelated = ["bucket", "clientSubnet"].filter((k) => String(v[k]) !== String(broken[k]));
    if (String(v.policyDeny || "") !== String(broken.policyDeny || "") && !evalPolicy(v).allow) unrelated.push("policyDeny");
    items.push({ label: "変更の妥当性", max: 10, got: unrelated.length ? 0 : 10, note: unrelated.length ? `原因ではない設定も変更しています: ${unrelated.join(", ")}` : "必要な箇所だけを変更" });
    const viaInternet = !!v.nat || v.clientSubnet === "public";
    items.push({ label: "要件・コスト", max: 10, got: viaInternet ? 0 : 10, note: viaInternet ? "インターネット経由の出口(NAT / IGW)を追加しています(要件違反・NAT の料金がかかる)" : "インターネットを経由しない構成" });
    const total = items.reduce((s, i) => s + i.got, 0);
    const pass = fixedFunc && !allPolicy && !viaInternet && total >= 70;
    return {
      total, pass, items,
      feedback: pass ? "合格です。インターフェイス型エンドポイントに必要な Private DNS と ENI の SG を理解し、インターネットを経由せずに S3 へ到達できました。" : viaInternet ? "NAT や IGW 経由で回避すると、エンドポイントを使わずインターネットを経由するため要件違反です。" : allPolicy ? "エンドポイントポリシーを * にするのは要件違反です。app-data-bucket に限定してください。" : !fixedFunc ? "まだエンドポイント経由で到達できていません。名前解決の結果とエンドポイント ENI の SG を確認しましょう。" : "到達はできましたが、改善点があります。",
    };
  },
  explanation: {
    cause: "原因は 2 つありました。(1) インターフェイス型エンドポイントの Private DNS が無効で、s3.ap-northeast-1.amazonaws.com が S3 のパブリック IP に解決され、プライベートサブネットにはその宛先へのルートがなかった。(2) エンドポイント ENI のセキュリティグループにインバウンド 443 の許可がなく、DNS を直しても接続が破棄された。",
    fix: "エンドポイントの Private DNS を有効にし、sg-vpce のインバウンドに TCP 443(送信元: クライアントの SG sg-batch または VPC の CIDR)を追加する。S3 だけが目的なら、無料のゲートウェイ型エンドポイントを作成してプライベートサブネットのルートテーブルに関連付ける方法も有効。",
    prevent: "エンドポイントは IaC で Private DNS・SG・ポリシーをセットで定義する。作成後に nslookup でプライベート IP に解決されること、Reachability Analyzer で到達性を確認する。",
  },
};
