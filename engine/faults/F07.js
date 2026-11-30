// engine/faults/F07.js — IAM / S3 の AccessDenied(リソース ARN の誤り + 明示的 Deny の条件)
import { LAB, evaluate } from "../labs/iam.js";

const BROAD = (s) => String(s || "").split(",").map((x) => x.trim()).some((p) => p === "*" || /^s3:\*$/i.test(p) || p === "arn:aws:s3:::*");

const J = (o) => JSON.stringify(o, null, 2);

export const CASE = {
  id: "F07",
  title: "S3 のレポートを読もうとすると AccessDenied になる",
  level: "Associate",
  lab: "iam",
  report: "分析チームのロールで、オフィス(203.0.113.0/24)から reports-bucket の 2026/q3.csv を取得しようとすると AccessDenied になる。ポリシーには GetObject を許可する文を書いたはずだという。",
  requirements: [
    "オフィス(203.0.113.0/24)から s3:GetObject で arn:aws:s3:::reports-bucket/2026/q3.csv を取得できること",
    "オフィス以外の IP からのアクセスは引き続き明示的 Deny で拒否すること",
    "s3:* や Resource \"*\" などの全許可で直すのは不可(最小権限)",
    "リクエスト(アクション・リソース・送信元 IP)、SCP、権限境界は変更しない",
  ],
  broken: {
    action: "s3:GetObject",
    resource: "arn:aws:s3:::reports-bucket/2026/q3.csv",
    allowAction: "s3:GetObject",
    allowResource: "arn:aws:s3:::reports-bucket",
    denyEnabled: true,
    denyAction: "s3:*",
    denyResource: "arn:aws:s3:::reports-bucket, arn:aws:s3:::reports-bucket/*",
    conditionKey: "aws:SourceIp",
    conditionTarget: "deny",
    conditionValue: "10.0.0.0/16",
    requestValue: "203.0.113.25",
    bucketPolicy: "none",
    crossAccount: false,
    scpAllows: true,
    boundaryAllows: true,
  },
  hints: [
    "CloudTrail のイベントで、拒否が「明示的」か「暗黙的」かを確認しましょう",
    "Deny 文の条件(NotIpAddress)の CIDR と、実際の送信元 IP を比べてみましょう",
    "Deny を直しても拒否される場合、Allow 文の Resource がオブジェクトに一致しているか確認しましょう",
    "arn:aws:s3:::bucket はバケット自体(ListBucket 用)、arn:aws:s3:::bucket/* はその中のオブジェクト(GetObject 用)です",
  ],
  cli: [
    { cmd: "aws iam get-role-policy --role-name AnalystRole --policy-name ReportsAccess", output(values) {
      const v = { ...CASE.broken, ...values };
      const cond = (t) => v.conditionKey === "none" || v.conditionTarget !== t ? undefined : v.conditionKey === "aws:SourceIp" ? { [t === "deny" ? "NotIpAddress" : "IpAddress"]: { "aws:SourceIp": v.conditionValue } } : { Bool: { "aws:SecureTransport": v.conditionValue } };
      const list = (s) => String(s).split(",").map((x) => x.trim()).filter(Boolean);
      const st = [{ Sid: "AllowReadReports", Effect: "Allow", Action: list(v.allowAction), Resource: list(v.allowResource), Condition: cond("allow") }];
      if (v.denyEnabled) st.push({ Sid: "DenyOutsideOffice", Effect: "Deny", Action: list(v.denyAction), Resource: list(v.denyResource), Condition: cond("deny") });
      return J({ RoleName: "AnalystRole", PolicyDocument: { Version: "2012-10-17", Statement: st } });
    } },
    { cmd: "aws iam simulate-principal-policy --policy-source-arn arn:aws:iam::111122223333:role/AnalystRole --action-names s3:GetObject ...", output(values, result) {
      const v = { ...CASE.broken, ...values };
      const ev = result?.basis?.length ? result : evaluate(v);
      return J({ EvaluationResults: [{ EvalActionName: v.action, EvalResourceName: v.resource, EvalDecision: ev.decision === "Allow" ? "allowed" : ev.decision === "ExplicitDeny" ? "explicitDeny" : "implicitDeny", ContextEntries: [{ ContextKeyName: "aws:SourceIp", ContextKeyValues: [v.requestValue] }] }] });
    } },
    { cmd: "aws s3api get-bucket-policy --bucket reports-bucket", output(values) {
      const v = { ...CASE.broken, ...values };
      return v.bucketPolicy === "none" ? "An error occurred (NoSuchBucketPolicy) when calling the GetBucketPolicy operation: The bucket policy does not exist" : J({ Policy: { Statement: [{ Effect: v.bucketPolicy === "allow" ? "Allow" : "Deny", Principal: { AWS: "arn:aws:iam::111122223333:role/AnalystRole" }, Action: "s3:GetObject", Resource: "arn:aws:s3:::reports-bucket/*" }] } });
    } },
  ],
  investigate(values, result) {
    const v = { ...CASE.broken, ...values };
    const rows = [["Sid", "Effect", "Action", "Resource", "Condition"],
      ["AllowReadReports", "Allow", v.allowAction, v.allowResource, v.conditionKey !== "none" && v.conditionTarget === "allow" ? `${v.conditionKey} = ${v.conditionValue}` : "-"]];
    if (v.denyEnabled) rows.push(["DenyOutsideOffice", "Deny", v.denyAction, v.denyResource, v.conditionKey !== "none" && v.conditionTarget === "deny" ? (v.conditionKey === "aws:SourceIp" ? `NotIpAddress aws:SourceIp ${v.conditionValue}` : `Bool aws:SecureTransport != ${v.conditionValue}`) : "-"]);
    const ev = result.basis?.length ? { decision: result.decision, basis: result.basis } : evaluate(v);
    return [
      { tab: "設定: アイデンティティベースポリシー", title: "アイデンティティベースポリシー(AnalystRole)", rows },
      { tab: "設定: その他のポリシー", title: "その他のポリシー", rows: [["S3 バケットポリシー", { none: "なし", allow: "Allow", deny: "Deny" }[v.bucketPolicy]], ["SCP", v.scpAllows ? "s3:* を許可" : "許可なし"], ["権限境界", v.boundaryAllows ? "s3:Get*, s3:List* を許可" : "許可なし"]] },
      { tab: "ログ", title: "CloudTrail イベント(教育用の簡略形式)", rows: [["eventName", "sourceIPAddress", "resources", "errorCode", "errorMessage"],
        [v.action.split(":")[1], v.requestValue || "-", v.resource, result.ok ? "-" : "AccessDenied", result.ok ? "-" : result.decision === "ExplicitDeny" ? "... with an explicit deny in an identity-based policy" : "... because no identity-based policy allows the action"]], note: "errorMessage で明示的な拒否か、許可がないこと(暗黙の拒否)かを区別できる" },
      { tab: "経路", title: "IAM Policy Simulator 風の評価結果", rows: [["評価段階", "ポリシー", "文", "該当", "説明"], ...ev.basis.map((b) => [String(b.step), b.policy, b.statement, b.matched ? "はい" : "いいえ", b.note])], note: `最終結果: ${ev.decision}` },
    ];
  },
  score(values, result, broken = CASE.broken) {
    const v = { ...broken, ...values };
    const items = [];
    items.push({ label: "機能復旧", max: 40, got: result.ok ? 40 : 0, note: result.ok ? "オフィスから取得できる" : `まだ拒否される(${result.decision || "設定エラー"})` });
    const resFixed = String(v.allowResource).split(",").map((x) => x.trim()).some((p) => p !== "*" && p !== "arn:aws:s3:::*" && p.startsWith("arn:aws:s3:::reports-bucket/") && p !== broken.allowResource);
    const condFixed = v.denyEnabled && v.conditionKey === "aws:SourceIp" && v.conditionTarget === "deny" && evaluate({ ...v, requestValue: broken.requestValue }).basis[0]?.matched === false;
    items.push({ label: "原因特定", max: 20, got: (resFixed ? 10 : 0) + (condFixed ? 10 : 0), note: "Allow 文の Resource(バケット ARN → オブジェクト ARN)と Deny 文の条件 CIDR" });
    const broad = BROAD(v.allowAction) || BROAD(v.allowResource) || v.bucketPolicy === "allow";
    const outside = LAB.run({ ...v, requestValue: "198.51.100.7" });
    const outsideDenied = outside.decision === "ExplicitDeny";
    let sec = 20;
    if (broad) sec = 0; else if (!outsideDenied) sec = 5;
    items.push({ label: "セキュリティ維持", max: 20, got: sec, note: broad ? "s3:* / Resource * / バケットポリシーでの広い許可は最小権限に反する" : outsideDenied ? "オフィス外は明示的 Deny のまま" : "オフィス外のアクセスが明示的 Deny で止まらない" });
    const tampered = ["action", "resource", "requestValue", "scpAllows", "boundaryAllows", "crossAccount"].some((k) => String(v[k]) !== String(broken[k]));
    items.push({ label: "変更の妥当性", max: 10, got: tampered ? 0 : 10, note: tampered ? "リクエストやガードレール(SCP・権限境界)を変えている" : "ポリシーの誤りだけを修正" });
    items.push({ label: "要件・コスト", max: 10, got: outsideDenied && result.ok ? 10 : 0, note: "オフィスからは許可、オフィス外(198.51.100.7)は拒否" });
    const total = items.reduce((s, i) => s + i.got, 0);
    const pass = !broad && !tampered && result.ok && outsideDenied && total >= 70;
    const feedback = broad ? "全許可(s3:* や Resource \"*\")で直すのは不可です。Resource を arn:aws:s3:::reports-bucket/* に直しましょう。" :
      tampered ? "リクエスト・SCP・権限境界は変えずにポリシーを直しましょう。" :
      pass ? "Resource の ARN と Deny の条件を正しく直し、オフィス外の拒否も保てています。" :
      !result.ok ? "まだ拒否されます。評価結果でどの文が決め手になっているか確認しましょう。" : "オフィス外からのアクセスも通ってしまいます。Deny 文を残し、条件 CIDR を正しく直しましょう。";
    return { total, pass, items, feedback };
  },
  explanation: {
    cause: "Deny 文の NotIpAddress 条件が社内 VPC の 10.0.0.0/16 になっており、オフィスの 203.0.113.0/24 からのアクセスが明示的に拒否されていた。さらに Allow 文の Resource がバケット ARN(arn:aws:s3:::reports-bucket)だけで、GetObject の対象であるオブジェクト ARN(arn:aws:s3:::reports-bucket/*)に一致せず暗黙の拒否になっていた。",
    fix: "Deny 文の条件を NotIpAddress aws:SourceIp 203.0.113.0/24 に直し、Allow 文の Resource を arn:aws:s3:::reports-bucket/*(必要ならキー接頭辞 2026/*)にする。",
    prevent: "IAM Policy Simulator や IAM Access Analyzer のポリシー検証でデプロイ前に評価する。バケット操作(ListBucket)とオブジェクト操作(GetObject など)で Resource を分けて書く習慣をつける。",
  },
};
