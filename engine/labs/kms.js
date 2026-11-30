// engine/labs/kms.js — KMS のキーポリシー・IAM ポリシー・キーの状態・暗号化コンテキスト・グラントとエンベロープ暗号化を試す操作型ラボ
// 教育用の模擬モデル。実際の AWS API は呼ばない。暗号処理は行わず、流れと認可の判定だけを再現する。
import { createSim, validateParams } from "../sim-engine.js";

const REGIONS = ["ap-northeast-1", "us-east-1"];
const params = [
  { key: "keyPolicyAllowsIam", label: "キーポリシーにルートアカウント許可の文がある(IAM ポリシーでの利用を有効化)", type: "bool", default: true, group: "キーポリシー", help: "Principal: arn:aws:iam::111122223333:root に kms:* を許可する既定の文。これがないと IAM ポリシーだけでは使えない" },
  { key: "keyPolicyDirectRole", label: "キーポリシーでアプリのロールに Decrypt / GenerateDataKey を直接許可", type: "bool", default: false, group: "キーポリシー" },
  { key: "keyPolicyPrincipalStar", label: "キーポリシーで Principal \"*\" に kms:* を許可", type: "bool", default: false, group: "キーポリシー", help: "誰でもキーを使える状態になる(非推奨)" },
  { key: "iamGenerateDataKey", label: "IAM ポリシーで kms:GenerateDataKey を許可", type: "bool", default: true, group: "IAM ポリシー(アプリのロール)" },
  { key: "iamDecrypt", label: "IAM ポリシーで kms:Decrypt を許可", type: "bool", default: true, group: "IAM ポリシー(アプリのロール)" },
  { key: "iamResource", label: "IAM ポリシーの Resource", type: "select", options: [{ value: "key", label: "このキーの ARN" }, { value: "otherKey", label: "別のキーの ARN" }, { value: "*", label: "*(すべてのキー)" }], default: "key", group: "IAM ポリシー(アプリのロール)" },
  { key: "grantOps", label: "グラント(アプリのロール宛)", type: "select", options: [{ value: "none", label: "なし" }, { value: "Decrypt", label: "Decrypt" }, { value: "GenerateDataKey", label: "GenerateDataKey" }, { value: "both", label: "Decrypt と GenerateDataKey" }], default: "none", group: "グラント" },
  { key: "keyState", label: "キーの状態", type: "select", options: [{ value: "Enabled", label: "有効" }, { value: "Disabled", label: "無効" }, { value: "PendingDeletion", label: "削除保留中" }], default: "Enabled", group: "キー" },
  { key: "keyRegion", label: "キーのリージョン", type: "select", options: REGIONS, default: "ap-northeast-1", group: "キー" },
  { key: "recreateKey", label: "キーを削除して新しいキーを作り直した", type: "bool", default: false, group: "キー", help: "新しいキーは既定のキーポリシーになるが、古いキーで暗号化したデータキーは復号できなくなる" },
  { key: "clientRegion", label: "アプリが呼び出すリージョン", type: "select", options: REGIONS, default: "ap-northeast-1", group: "アプリ" },
  { key: "encContextEncrypt", label: "暗号化時の暗号化コンテキスト(key=value, カンマ区切り)", type: "text", default: "app=billing", group: "アプリ", required: false },
  { key: "encContextDecrypt", label: "復号時の暗号化コンテキスト", type: "text", default: "app=billing", group: "アプリ", required: false },
];
const defaults = () => Object.fromEntries(params.map((p) => [p.key, p.default]));

/** "a=1, b=2" → 正規化した文字列(順序は問わない)/ 不正なら null */
export function parseContext(s) {
  const parts = String(s || "").split(",").map((x) => x.trim()).filter(Boolean);
  const kv = [];
  for (const p of parts) { const m = /^([^=\s]+)=([^=]*)$/.exec(p); if (!m) return null; kv.push(`${m[1]}=${m[2].trim()}`); }
  return kv.sort().join(",");
}

/** 1 つの KMS 操作を評価する。{ ok, error, step, note } */
export function authorize(v, op) {
  const basis = [];
  if (v.clientRegion !== v.keyRegion) return { ok: false, error: "NotFoundException", node: "kms", note: `キーは ${v.keyRegion} にある。${v.clientRegion} の KMS からは見つからない(KMS キーはリージョン単位)`, basis };
  const iamOp = op === "Decrypt" ? v.iamDecrypt : v.iamGenerateDataKey;
  const iamRes = v.iamResource === "key" || v.iamResource === "*";
  const viaIam = v.keyPolicyAllowsIam && iamOp && iamRes;
  basis.push({ src: "キーポリシー(ルートアカウント許可)", matched: !!v.keyPolicyAllowsIam, note: v.keyPolicyAllowsIam ? "IAM ポリシーでの許可が有効" : "ルートアカウント許可の文がないため、IAM ポリシーの許可は効かない" });
  basis.push({ src: "IAM ポリシー", matched: !!(iamOp && iamRes), note: !iamOp ? `kms:${op} を許可していない` : !iamRes ? "Resource が別のキーの ARN" : `kms:${op} を許可${v.iamResource === "*" ? "(Resource *)" : ""}` });
  basis.push({ src: "キーポリシー(ロールを直接許可)", matched: !!v.keyPolicyDirectRole, note: v.keyPolicyDirectRole ? "ロールに直接許可" : "該当なし" });
  basis.push({ src: "キーポリシー(Principal *)", matched: !!v.keyPolicyPrincipalStar, note: v.keyPolicyPrincipalStar ? "全員に許可(危険)" : "該当なし" });
  const grant = v.grantOps === "both" || v.grantOps === op;
  basis.push({ src: "グラント", matched: grant, note: grant ? `グラントで ${op} を許可` : "該当なし" });
  const allowed = viaIam || v.keyPolicyDirectRole || v.keyPolicyPrincipalStar || grant;
  if (!allowed) return { ok: false, error: "AccessDeniedException", node: !v.keyPolicyAllowsIam && iamOp && iamRes ? "kms" : "iam", note: !v.keyPolicyAllowsIam && iamOp && iamRes ? `IAM ポリシーでは kms:${op} を許可しているが、キーポリシーが IAM ポリシーの利用を許可していない` : `kms:${op} を許可するポリシー・グラントがない`, basis };
  if (v.keyState === "Disabled") return { ok: false, error: "DisabledException", node: "kms", note: "キーが無効化されている", basis };
  if (v.keyState === "PendingDeletion") return { ok: false, error: "KMSInvalidStateException", node: "kms", note: "キーが削除保留中のため使えない(削除をキャンセルすれば戻せる)", basis };
  return { ok: true, node: "kms", note: viaIam ? "キーポリシー + IAM ポリシーで許可" : v.keyPolicyDirectRole ? "キーポリシーで直接許可" : grant ? "グラントで許可" : "Principal * で許可", basis };
}

export const LAB = {
  id: "kms",
  title: "KMS:キーポリシー・IAM・暗号化コンテキストとエンベロープ暗号化",
  services: ["kms", "iam", "s3"],
  summary: "キーポリシー・IAM ポリシー・グラント・キーの状態・暗号化コンテキスト・リージョンを変えて、エンベロープ暗号化(GenerateDataKey → 保存 → Decrypt)のどこで止まるかを確認できる。",
  limitations: [
    "暗号処理は行わず、認可と流れだけを模擬する。データキーやデータの中身は扱わない",
    "キーポリシーは「ルートアカウント許可」「ロールへの直接許可」「Principal *」の 3 種類の文の有無だけで表す。条件キー(kms:ViaService など)と明示的 Deny は扱わない",
    "グラントは作成済み・有効として扱い、グラントトークンや最終的な整合性は扱わない",
    "マルチリージョンキーは扱わない。リージョンが違うとキーが見つからない(NotFoundException)とする",
    "評価順は簡略化(リージョン → 認可 → キーの状態 → 暗号化コンテキスト)。実際のエラーの優先順位とは異なる場合がある",
    "「キーを作り直す」は、既存データの暗号化済みデータキーが古いキーに紐づくため復号できなくなる点だけを表す",
  ],
  sources: [
    { title: "AWS KMS 開発者ガイド: AWS KMS のキーポリシー", url: "https://docs.aws.amazon.com/kms/latest/developerguide/key-policies.html" },
    { title: "AWS KMS 開発者ガイド: デフォルトのキーポリシー", url: "https://docs.aws.amazon.com/kms/latest/developerguide/key-policy-default.html" },
    { title: "AWS KMS 開発者ガイド: 暗号化コンテキスト", url: "https://docs.aws.amazon.com/kms/latest/developerguide/encrypt_context.html" },
    { title: "AWS KMS 開発者ガイド: AWS KMS のグラント", url: "https://docs.aws.amazon.com/kms/latest/developerguide/grants.html" },
    { title: "AWS KMS 開発者ガイド: キーの状態", url: "https://docs.aws.amazon.com/kms/latest/developerguide/key-state.html" },
    { title: "AWS KMS 開発者ガイド: AWS KMS の概念(エンベロープ暗号化)", url: "https://docs.aws.amazon.com/kms/latest/developerguide/concepts.html" },
  ],
  params,
  presets: [
    { label: "既定のキーポリシー + IAM ポリシー", values: { ...defaults() } },
    { label: "ルートアカウント許可なし", values: { ...defaults(), keyPolicyAllowsIam: false } },
    { label: "グラントで許可", values: { ...defaults(), keyPolicyAllowsIam: false, grantOps: "both" } },
  ],
  validate(values) {
    const errs = validateParams(params, values);
    if (errs.length) return errs;
    if (parseContext(values.encContextEncrypt) == null) errs.push("暗号化時の暗号化コンテキスト: key=value をカンマ区切りで入力してください");
    if (parseContext(values.encContextDecrypt) == null) errs.push("復号時の暗号化コンテキスト: key=value をカンマ区切りで入力してください");
    if (values.recreateKey && values.keyState !== "Enabled") errs.push("作り直した新しいキーは有効な状態で作成されます(キーの状態を有効にしてください)");
    return errs;
  },
  run(values, { seed = 1 } = {}) {
    const v0 = { ...defaults(), ...values };
    const errs = this.validate(v0);
    if (errs.length) return { ok: false, summary: "設定に誤りがあります", reason: errs.join(" / "), metrics: {}, series: [], logs: [], trace: [], steps: [], errors: errs };
    // 作り直したキーは既定のキーポリシー(ルートアカウント許可あり)で作成される
    const v = v0.recreateKey ? { ...v0, keyPolicyAllowsIam: true, keyState: "Enabled" } : v0;
    const steps = [];
    let failed = null;
    const fail = (sim, step, a) => { failed = { step, ...a }; steps.push({ step, ok: false, error: a.error, note: a.note }); sim.log("error", a.node || "kms", `${step}: ${a.error} — ${a.note}`); };
    const handlers = {
      gen(sim) {
        sim.emit({ from: "app", to: "kms", kind: "request", label: "GenerateDataKey", note: `KeyId=alias/billing, EncryptionContext={${v.encContextEncrypt}}` });
        const a = authorize(v, "GenerateDataKey");
        sim.emit({ from: "kms", to: "kms", kind: "process", label: "認可の評価", ok: a.ok, note: a.note });
        if (!a.ok) { sim.emit({ from: "kms", to: "app", kind: "response", label: a.error, ok: false }); return fail(sim, "GenerateDataKey", a); }
        steps.push({ step: "GenerateDataKey", ok: true, note: a.note });
        sim.emit({ from: "kms", to: "app", kind: "response", label: "平文データキー + 暗号化済みデータキー" });
        sim.log("info", "kms", "GenerateDataKey 成功: 平文データキーと、KMS キーで暗号化したデータキーを返した");
        sim.schedule(20, { type: "encrypt" });
      },
      encrypt(sim) {
        sim.emit({ from: "app", to: "app", kind: "process", label: "平文データキーでデータを暗号化", note: "AES-256-GCM(アプリ側で実行)" });
        sim.emit({ from: "app", to: "app", kind: "process", label: "平文データキーをメモリから破棄" });
        sim.emit({ from: "app", to: "s3", kind: "request", label: "PutObject(暗号文 + 暗号化済みデータキー)" });
        steps.push({ step: "暗号化して保存", ok: true, note: "暗号化済みデータキーをデータと一緒に保存" });
        sim.log("info", "app", "データを暗号化し、暗号化済みデータキーと一緒に S3 に保存した");
        sim.schedule(1000, { type: "decrypt", legacy: false });
      },
      decrypt(sim, e) {
        const label = e.legacy ? "既存データ" : "新規データ";
        sim.emit({ from: "app", to: "s3", kind: "request", label: `GetObject(${label})` });
        sim.emit({ from: "s3", to: "app", kind: "response", label: "暗号文 + 暗号化済みデータキー" });
        sim.emit({ from: "app", to: "kms", kind: "request", label: `Decrypt(暗号化済みデータキー)`, note: `EncryptionContext={${v.encContextDecrypt}}` });
        let a = authorize(v, "Decrypt");
        if (a.ok && e.legacy && v.recreateKey) a = { ok: false, error: "IncorrectKeyException / InvalidCiphertextException", node: "kms", note: "既存データのデータキーは削除した古いキーで暗号化されており、新しいキーでは復号できない" };
        else if (a.ok && parseContext(v.encContextEncrypt) !== parseContext(v.encContextDecrypt)) a = { ok: false, error: "InvalidCiphertextException", node: "kms", note: `暗号化コンテキストが暗号化時({${v.encContextEncrypt}})と一致しない({${v.encContextDecrypt}})` };
        sim.emit({ from: "kms", to: "kms", kind: "process", label: "認可・コンテキストの確認", ok: a.ok, note: a.note });
        if (!a.ok) { sim.emit({ from: "kms", to: "app", kind: "response", label: a.error, ok: false }); return fail(sim, `Decrypt(${label})`, a); }
        sim.emit({ from: "kms", to: "app", kind: "response", label: "平文データキー" });
        sim.emit({ from: "app", to: "app", kind: "process", label: "データキーでデータを復号" });
        steps.push({ step: `Decrypt(${label})`, ok: true, note: a.note });
        sim.log("info", "app", `${label}を復号できた`);
        if (!e.legacy) sim.schedule(1000, { type: "decrypt", legacy: true });
      },
    };
    const sim = createSim({ seed, handlers });
    sim.schedule(0, { type: "gen" });
    sim.run();
    const ok = !failed;
    sim.metric("success", ok ? 1 : 0);
    return {
      ok,
      summary: ok ? "GenerateDataKey → 暗号化して保存 → Decrypt(新規・既存データ)がすべて成功" : `${failed.step} で ${failed.error}`,
      reason: ok ? undefined : failed.note,
      blockedAt: ok ? undefined : failed.node,
      error: failed?.error,
      metrics: { stepsOk: steps.filter((s) => s.ok).length, encrypted: steps.some((s) => s.step === "暗号化して保存") ? 1 : 0, decryptedNew: steps.some((s) => s.step === "Decrypt(新規データ)" && s.ok) ? 1 : 0, decryptedLegacy: steps.some((s) => s.step === "Decrypt(既存データ)" && s.ok) ? 1 : 0 },
      series: sim.series,
      logs: sim.logs,
      trace: sim.trace,
      steps,
      basis: authorize(v, "Decrypt").basis,
    };
  },
  diagram: {
    canvas: { width: 900, height: 420 },
    zones: [{ kind: "region", x: 40, y: 40, width: 820, height: 340, label: "AWS リージョン(ap-northeast-1)" }],
    nodes: [
      { id: "app", name: "アプリ(IAM ロール)", svc: "ec2", x: 160, y: 210, description: "データキーでデータを暗号化・復号する" },
      { id: "iam", name: "IAM ポリシー", svc: "iam", x: 460, y: 330, description: "ロールの kms:GenerateDataKey / kms:Decrypt の許可" },
      { id: "kms", name: "KMS キー(alias/billing)", svc: "kms", x: 460, y: 110, description: "キーポリシー・グラント・キーの状態で認可する" },
      { id: "s3", name: "S3(暗号文 + 暗号化済みデータキー)", svc: "s3", x: 740, y: 210, description: "暗号化済みデータキーはデータと一緒に保存する" },
    ],
  },
};
