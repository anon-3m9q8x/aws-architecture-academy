// engine/labs/iam.js — IAM ポリシー評価ロジックを試す操作型ラボ
// 教育用の模擬モデル。実際の AWS API は呼ばない。教材の文字列は eval せず、ワイルドカードは自前で照合する。
import { createSim, validateParams, parseCidr, parseIp, cidrContains } from "../sim-engine.js";

const ACTIONS = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject", "s3:ListBucket"];

/** ワイルドカード(* と ?)の照合。正規表現は使わずに 1 文字ずつ比べる */
export function wildcardMatch(pattern, value, ignoreCase = false) {
  let p = String(pattern), s = String(value);
  if (ignoreCase) { p = p.toLowerCase(); s = s.toLowerCase(); }
  let pi = 0, si = 0, star = -1, mark = 0;
  while (si < s.length) {
    if (pi < p.length && (p[pi] === "?" || p[pi] === s[si])) { pi++; si++; }
    else if (pi < p.length && p[pi] === "*") { star = pi++; mark = si; }
    else if (star >= 0) { pi = star + 1; si = ++mark; }
    else return false;
  }
  while (pi < p.length && p[pi] === "*") pi++;
  return pi === p.length;
}
const list = (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);
const anyMatch = (patterns, value, ic) => list(patterns).some((p) => wildcardMatch(p, value, ic));

const params = [
  { key: "action", label: "リクエストのアクション", type: "select", options: ACTIONS, default: "s3:GetObject", group: "リクエスト", help: "呼び出す API" },
  { key: "resource", label: "リクエストのリソース ARN", type: "text", default: "arn:aws:s3:::example-bucket/report.csv", group: "リクエスト", help: "オブジェクトは arn:aws:s3:::バケット/キー、バケット自体は arn:aws:s3:::バケット" },
  { key: "allowAction", label: "Allow 文の Action(カンマ区切り、* 可)", type: "text", default: "s3:GetObject", group: "アイデンティティベースポリシー", help: "例: s3:GetObject, s3:List*" },
  { key: "allowResource", label: "Allow 文の Resource(カンマ区切り、* 可)", type: "text", default: "arn:aws:s3:::example-bucket/*", group: "アイデンティティベースポリシー", help: "オブジェクトには /* が必要" },
  { key: "denyEnabled", label: "明示的 Deny 文がある", type: "bool", default: false, group: "アイデンティティベースポリシー" },
  { key: "denyAction", label: "Deny 文の Action", type: "text", default: "s3:*", group: "アイデンティティベースポリシー", required: false },
  { key: "denyResource", label: "Deny 文の Resource", type: "text", default: "arn:aws:s3:::example-bucket/*", group: "アイデンティティベースポリシー", required: false },
  { key: "conditionKey", label: "条件キー", type: "select", options: [{ value: "none", label: "なし" }, { value: "aws:SourceIp", label: "aws:SourceIp" }, { value: "aws:SecureTransport", label: "aws:SecureTransport" }], default: "none", group: "条件", help: "1 つだけ設定できる" },
  { key: "conditionTarget", label: "条件を付ける文", type: "select", options: [{ value: "allow", label: "Allow 文(条件に一致したときだけ許可)" }, { value: "deny", label: "Deny 文(条件に一致しないときに拒否)" }], default: "allow", group: "条件", help: "Deny 側は NotIpAddress / SecureTransport=false で拒否する書き方に相当" },
  { key: "conditionValue", label: "条件値(CIDR または true / false)", type: "text", default: "203.0.113.0/24", group: "条件", required: false },
  { key: "requestValue", label: "リクエスト側の値(送信元 IP または true / false)", type: "text", default: "203.0.113.10", group: "条件", required: false },
  { key: "bucketPolicy", label: "S3 バケットポリシー(このプリンシパルとアクションについて)", type: "select", options: [{ value: "none", label: "なし" }, { value: "allow", label: "Allow" }, { value: "deny", label: "Deny" }], default: "none", group: "リソースベースポリシー" },
  { key: "crossAccount", label: "バケットが別アカウント", type: "bool", default: false, group: "リソースベースポリシー", help: "別アカウントでは自分側の IAM ポリシーと相手側のバケットポリシーの両方で許可が必要" },
  { key: "scpAllows", label: "SCP(Organizations)で許可されている", type: "bool", default: true, group: "ガードレール" },
  { key: "boundaryAllows", label: "権限境界で許可されている", type: "bool", default: true, group: "ガードレール" },
];

function conditionHolds(v) {
  if (v.conditionKey === "aws:SourceIp") return cidrContains(String(v.conditionValue).trim(), String(v.requestValue).trim());
  if (v.conditionKey === "aws:SecureTransport") return String(v.conditionValue).trim().toLowerCase() === String(v.requestValue).trim().toLowerCase();
  return true;
}
const condText = (v) => v.conditionKey === "aws:SourceIp" ? `aws:SourceIp ${v.conditionTarget === "deny" ? "NotIpAddress" : "IpAddress"} ${v.conditionValue}(リクエスト ${v.requestValue})` : `aws:SecureTransport ${v.conditionTarget === "deny" ? "が" : "="} ${v.conditionValue}${v.conditionTarget === "deny" ? " でない" : ""}(リクエスト ${v.requestValue})`;

/** ポリシー評価本体。根拠リスト basis と決定を返す */
export function evaluate(v) {
  const basis = [];
  const hasCond = v.conditionKey && v.conditionKey !== "none";
  const ch = conditionHolds(v);
  // 1. 明示的 Deny
  let denyMatch = false;
  if (v.denyEnabled) {
    const a = anyMatch(v.denyAction, v.action, true), r = anyMatch(v.denyResource, v.resource);
    const condApplies = hasCond && v.conditionTarget === "deny" ? !ch : true;
    denyMatch = a && r && condApplies;
    basis.push({ step: 1, policy: "アイデンティティベースポリシー", statement: "Deny 文", effect: "Deny", matched: denyMatch,
      note: !a ? "Action が一致しない" : !r ? "Resource が一致しない" : hasCond && v.conditionTarget === "deny" ? (condApplies ? `条件 ${condText(v)} に当てはまる(拒否が有効)` : `条件 ${condText(v)} を満たすため拒否は適用されない`) : "Action・Resource とも一致" });
  }
  if (v.bucketPolicy === "deny") basis.push({ step: 1, policy: "S3 バケットポリシー", statement: "Deny 文", effect: "Deny", matched: true, note: "バケットポリシーの明示的 Deny" });
  const explicit = basis.find((b) => b.effect === "Deny" && b.matched);
  if (explicit) return { decision: "ExplicitDeny", allowed: false, decidedBy: explicit, basis };
  // 2. SCP と権限境界(許可の上限)
  basis.push({ step: 2, policy: "SCP", statement: v.scpAllows ? "許可" : "許可なし", effect: v.scpAllows ? "Allow" : "ImplicitDeny", matched: !!v.scpAllows, note: v.scpAllows ? "SCP の範囲内" : "SCP で許可されていないので、IAM で Allow しても使えない" });
  if (!v.scpAllows) return { decision: "ImplicitDeny", allowed: false, decidedBy: basis[basis.length - 1], basis };
  basis.push({ step: 2, policy: "権限境界", statement: v.boundaryAllows ? "許可" : "許可なし", effect: v.boundaryAllows ? "Allow" : "ImplicitDeny", matched: !!v.boundaryAllows, note: v.boundaryAllows ? "権限境界の範囲内" : "権限境界で許可されていない(上限の外)" });
  if (!v.boundaryAllows) return { decision: "ImplicitDeny", allowed: false, decidedBy: basis[basis.length - 1], basis };
  // 3. Allow
  const a = anyMatch(v.allowAction, v.action, true), r = anyMatch(v.allowResource, v.resource);
  const condOk = hasCond && v.conditionTarget === "allow" ? ch : true;
  const idAllow = a && r && condOk;
  const idEntry = { step: 3, policy: "アイデンティティベースポリシー", statement: "Allow 文", effect: "Allow", matched: idAllow,
    note: !a ? `Action「${v.allowAction}」が ${v.action} に一致しない` : !r ? `Resource「${v.allowResource}」が ${v.resource} に一致しない` : !condOk ? `条件 ${condText(v)} を満たさない` : "Action・Resource・条件がすべて一致" };
  basis.push(idEntry);
  const resAllow = v.bucketPolicy === "allow";
  const resEntry = { step: 3, policy: "S3 バケットポリシー", statement: resAllow ? "Allow 文" : "該当なし", effect: "Allow", matched: resAllow, note: resAllow ? "バケットポリシーで許可" : "バケットポリシーに該当する Allow はない" };
  basis.push(resEntry);
  if (v.crossAccount) {
    if (idAllow && resAllow) return { decision: "Allow", allowed: true, decidedBy: idEntry, basis };
    const miss = !idAllow ? idEntry : resEntry;
    const fin = { step: 4, policy: "暗黙の拒否", statement: "クロスアカウント", effect: "ImplicitDeny", matched: true, note: "別アカウントのバケットでは、両側(IAM ポリシーとバケットポリシー)の Allow が必要" };
    basis.push(fin);
    return { decision: "ImplicitDeny", allowed: false, decidedBy: miss.matched ? fin : miss, basis };
  }
  if (idAllow || resAllow) return { decision: "Allow", allowed: true, decidedBy: idAllow ? idEntry : resEntry, basis };
  const fin = { step: 4, policy: "暗黙の拒否", statement: "どの Allow にも一致しない", effect: "ImplicitDeny", matched: true, note: "明示的に許可されていないものは拒否される(既定)" };
  basis.push(fin);
  return { decision: "ImplicitDeny", allowed: false, decidedBy: fin, basis };
}

export const LAB = {
  id: "iam",
  title: "IAM:ポリシー評価(明示的 Deny・SCP・権限境界・条件)",
  services: ["iam", "s3"],
  summary: "アクション・リソース ARN・Allow / Deny 文・条件・バケットポリシー・SCP・権限境界を変えて、許可 / 拒否と「どの文で決まったか」を確認できる。",
  limitations: [
    "ポリシーは Allow 文 1 つ・Deny 文 1 つ・条件 1 つに簡略化し、NotAction / NotResource / Principal の照合は扱わない",
    "バケットポリシーはこのプリンシパルとアクションに当てはまるかどうかを Allow / Deny / なしで直接選ぶ",
    "SCP と権限境界は許可の有無の真偽値だけで表す。セッションポリシー・RCP・VPC エンドポイントポリシー・ACL は扱わない",
    "クロスアカウントは「IAM ポリシーとバケットポリシーの両方で Allow が必要」だけを扱い、オブジェクト所有者の違いなどは扱わない",
    "条件演算子は IpAddress / NotIpAddress と Bool だけ。Deny 文の条件は「条件値に一致しないときに拒否」として扱う",
    "同一アカウントでも、実際には権限境界があるとき resource ポリシーの許可の扱いに細かな例外があるが、ここでは境界での許可を常に必須とする",
  ],
  sources: [
    { title: "IAM ユーザーガイド: ポリシーの評価論理", url: "https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html" },
    { title: "IAM ユーザーガイド: 明示的な拒否と暗黙的な拒否の違い", url: "https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic_AccessPolicyLanguage_Interplay.html" },
    { title: "IAM ユーザーガイド: IAM エンティティのアクセス許可の境界", url: "https://docs.aws.amazon.com/IAM/latest/UserGuide/access_policies_boundaries.html" },
    { title: "IAM ユーザーガイド: AWS グローバル条件コンテキストキー", url: "https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_condition-keys.html" },
    { title: "AWS Organizations ユーザーガイド: サービスコントロールポリシー(SCP)", url: "https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html" },
    { title: "Amazon S3 ユーザーガイド: Amazon S3 のポリシーアクション・リソース・条件キー", url: "https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-with-s3-policy-actions.html" },
  ],
  params,
  presets: [
    { label: "正しく許可", values: { action: "s3:GetObject", resource: "arn:aws:s3:::example-bucket/report.csv", allowAction: "s3:GetObject", allowResource: "arn:aws:s3:::example-bucket/*", denyEnabled: false, denyAction: "s3:*", denyResource: "arn:aws:s3:::example-bucket/*", conditionKey: "none", conditionTarget: "allow", conditionValue: "203.0.113.0/24", requestValue: "203.0.113.10", bucketPolicy: "none", crossAccount: false, scpAllows: true, boundaryAllows: true } },
    { label: "HTTPS 以外を拒否", values: { action: "s3:GetObject", resource: "arn:aws:s3:::example-bucket/report.csv", allowAction: "s3:GetObject", allowResource: "arn:aws:s3:::example-bucket/*", denyEnabled: true, denyAction: "s3:*", denyResource: "arn:aws:s3:::example-bucket/*", conditionKey: "aws:SecureTransport", conditionTarget: "deny", conditionValue: "true", requestValue: "false", bucketPolicy: "none", crossAccount: false, scpAllows: true, boundaryAllows: true } },
  ],
  validate(values) {
    const errs = validateParams(params, values);
    if (errs.length) return errs;
    if (!/^arn:aws:s3:::[^\s,]+$/.test(String(values.resource).trim())) errs.push("リクエストのリソース ARN: arn:aws:s3:::バケット名 または arn:aws:s3:::バケット名/キー の形式で入力してください");
    if (!list(values.allowAction).length) errs.push("Allow 文の Action: 1 つ以上入力してください");
    if (!list(values.allowResource).length) errs.push("Allow 文の Resource: 1 つ以上入力してください");
    if (values.denyEnabled && (!list(values.denyAction).length || !list(values.denyResource).length)) errs.push("Deny 文: Action と Resource を入力してください");
    if (values.conditionKey === "aws:SourceIp") {
      if (!parseCidr(values.conditionValue ?? "")) errs.push("条件値: aws:SourceIp には CIDR(例 203.0.113.0/24)を入力してください");
      if (parseIp(values.requestValue ?? "") == null) errs.push("リクエスト側の値: 送信元 IP(例 203.0.113.10)を入力してください");
    } else if (values.conditionKey === "aws:SecureTransport") {
      if (!/^(true|false)$/i.test(String(values.conditionValue ?? "").trim())) errs.push("条件値: aws:SecureTransport には true か false を入力してください");
      if (!/^(true|false)$/i.test(String(values.requestValue ?? "").trim())) errs.push("リクエスト側の値: HTTPS なら true、HTTP なら false を入力してください");
    }
    return errs;
  },
  run(values, { seed = 1 } = {}) {
    const v = { ...Object.fromEntries(params.map((p) => [p.key, p.default])), ...values };
    const errs = this.validate(v);
    if (errs.length) return { ok: false, summary: "設定に誤りがあります", reason: errs.join(" / "), metrics: {}, series: [], logs: [], trace: [], basis: [], errors: errs };
    const ev = evaluate(v);
    const handlers = {
      call(sim) {
        sim.emit({ from: "u", to: "s3", kind: "request", label: `${v.action}`, note: v.resource });
        sim.emit({ from: "s3", to: "iam", kind: "request", label: "認可の評価", note: "リクエストのコンテキスト(アクション・リソース・条件キー)を評価" });
        sim.schedule(10, { type: "step", i: 0 });
      },
      step(sim, e) {
        const b = ev.basis[e.i];
        const node = b.policy === "SCP" ? "scp" : b.policy === "権限境界" ? "pb" : b.policy === "S3 バケットポリシー" ? "s3" : "iam";
        sim.emit({ from: node, to: node, kind: "process", label: `${b.policy}: ${b.statement}`, ok: !(b.effect !== "Allow" && b.matched) && !(b.effect === "ImplicitDeny"), note: b.note });
        sim.log(b.effect === "Allow" ? "info" : b.matched ? "warn" : "info", node, `[${b.policy}] ${b.statement}: ${b.matched ? "該当" : "非該当"} — ${b.note}`);
        if (e.i + 1 < ev.basis.length) sim.schedule(10, { type: "step", i: e.i + 1 });
        else sim.schedule(10, { type: "decide" });
      },
      decide(sim) {
        sim.metric("allowed", ev.allowed ? 1 : 0);
        sim.emit({ from: "iam", to: "s3", kind: "response", label: ev.decision, ok: ev.allowed, note: `${ev.decidedBy.policy} の ${ev.decidedBy.statement} で決定` });
        sim.emit({ from: "s3", to: "u", kind: "response", label: ev.allowed ? "200 OK" : "403 AccessDenied", ok: ev.allowed });
        sim.log(ev.allowed ? "info" : "error", "s3", ev.allowed ? `${v.action} を許可` : `AccessDenied: ${v.action} ${v.resource}`);
      },
    };
    const sim = createSim({ seed, handlers });
    sim.schedule(0, { type: "call" });
    sim.run();
    const label = { Allow: "許可", ExplicitDeny: "明示的な拒否", ImplicitDeny: "暗黙の拒否" }[ev.decision];
    return {
      ok: ev.allowed,
      decision: ev.decision,
      summary: `${v.action} on ${v.resource} → ${label}(${ev.decidedBy.policy}: ${ev.decidedBy.statement})`,
      reason: ev.allowed ? undefined : `${label}: ${ev.decidedBy.note}`,
      blockedAt: ev.allowed ? undefined : (ev.decidedBy.policy === "SCP" ? "scp" : ev.decidedBy.policy === "権限境界" ? "pb" : ev.decidedBy.policy === "S3 バケットポリシー" ? "s3" : "iam"),
      metrics: { allowed: ev.allowed ? 1 : 0, statementsEvaluated: ev.basis.length },
      series: sim.series,
      logs: sim.logs,
      trace: sim.trace,
      basis: ev.basis,
      decidedBy: ev.decidedBy,
    };
  },
  diagram: {
    canvas: { width: 900, height: 420 },
    zones: [{ kind: "region", x: 230, y: 60, width: 620, height: 320, label: "AWS アカウント" }],
    nodes: [
      { id: "u", name: "IAM ロール / ユーザー", svc: "user", x: 100, y: 210, description: "API を呼び出すプリンシパル" },
      { id: "s3", name: "S3 バケット", svc: "s3", x: 740, y: 210, description: "リクエスト先。バケットポリシー(リソースベースポリシー)を持つ" },
      { id: "iam", name: "IAM 評価", svc: "iam", x: 460, y: 210, description: "アイデンティティベースポリシーの Allow / Deny 文を評価する" },
      { id: "scp", name: "SCP", svc: "iam", x: 360, y: 110, description: "Organizations のサービスコントロールポリシー(許可の上限)" },
      { id: "pb", name: "権限境界", svc: "iam", x: 560, y: 110, description: "プリンシパルに設定した許可の上限" },
    ],
  },
};
