// engine/faults/F12.js — KMS アクセス拒否(キーポリシーのルートアカウント許可の削除 + IAM ポリシーの Decrypt 漏れ)
import { authorize } from "../labs/kms.js";

const FIXED = ["clientRegion", "keyRegion", "encContextEncrypt", "encContextDecrypt", "keyState", "recreateKey"];

export const CASE = {
  id: "F12",
  title: "請求データの暗号化・復号で AccessDeniedException が出る",
  level: "Associate",
  lab: "kms",
  report: "セキュリティ担当がカスタマーマネージドキー alias/billing のキーポリシーを「整理」した直後から、請求アプリが S3 に保存するデータを暗号化できなくなった。アプリのロールの IAM ポリシーは変えていないという。",
  requirements: [
    "アプリのロールで GenerateDataKey(暗号化)と Decrypt(新規データ・既存データの復号)ができること",
    "キーポリシーで Principal \"*\" に許可するなど、アカウント外や他のプリンシパルにキーを開放しないこと",
    "キーの削除・作り直しは不可(既存データが復号できなくなる)。リージョン・暗号化コンテキスト・キーの状態は変更しない",
    "IAM ポリシーの Resource はこのキーに限定することが望ましい(最小権限)",
  ],
  broken: {
    keyPolicyAllowsIam: false, keyPolicyDirectRole: false, keyPolicyPrincipalStar: false,
    iamGenerateDataKey: true, iamDecrypt: false, iamResource: "key", grantOps: "none",
    keyState: "Enabled", keyRegion: "ap-northeast-1", recreateKey: false, clientRegion: "ap-northeast-1",
    encContextEncrypt: "app=billing", encContextDecrypt: "app=billing",
  },
  hints: [
    "CloudTrail で、どの KMS 操作が誰に拒否されたかを確認しましょう",
    "KMS では、キーポリシーが IAM ポリシーの利用を許可していないと、IAM ポリシーで許可しても使えません",
    "既定のキーポリシーには、アカウントのルート(arn:aws:iam::<アカウント ID>:root)に kms:* を許可する文があります",
    "暗号化できるようになったら、復号(kms:Decrypt)の許可もあるか確認しましょう",
  ],
  investigate(values, result) {
    const v = { ...CASE.broken, ...values };
    const kp = [["Sid", "Principal", "Action"]];
    if (v.keyPolicyAllowsIam) kp.push(["Enable IAM User Permissions", "arn:aws:iam::111122223333:root", "kms:*"]);
    kp.push(["Allow key administrators", "arn:aws:iam::111122223333:role/KeyAdmin", "kms:Create*, kms:Describe*, kms:Enable*, kms:Put*, kms:Disable*, kms:ScheduleKeyDeletion …"]);
    if (v.keyPolicyDirectRole) kp.push(["Allow billing app", "arn:aws:iam::111122223333:role/BillingApp", "kms:Decrypt, kms:GenerateDataKey"]);
    if (v.keyPolicyPrincipalStar) kp.push(["(追加された文)", "*", "kms:*"]);
    const iamActions = [v.iamGenerateDataKey && "kms:GenerateDataKey", v.iamDecrypt && "kms:Decrypt"].filter(Boolean).join(", ") || "(なし)";
    return [
      { tab: "設定", title: "キーポリシー(alias/billing)", rows: kp, note: "キー管理者の文だけでは、アプリのロールは使えない" },
      { tab: "リソース", title: "IAM ロール BillingApp のポリシーとキー", rows: [["項目", "値"], ["Action", iamActions], ["Resource", { key: "arn:aws:kms:ap-northeast-1:111122223333:key/1234abcd-…", otherKey: "arn:aws:kms:ap-northeast-1:111122223333:key/9999ffff-…", "*": "*" }[v.iamResource]], ["グラント", v.grantOps === "none" ? "なし" : v.grantOps], ["キーの状態", v.keyState], ["キーのリージョン", v.keyRegion]] },
      { tab: "ログ", title: "CloudTrail イベント(教育用の簡略形式)", rows: [["eventName", "結果", "errorCode", "説明"], ...(result.steps || []).filter((s) => s.step !== "暗号化して保存").map((s) => [s.step.split("(")[0], s.ok ? "成功" : "失敗", s.error || "-", s.note || "-"])] },
      { tab: "経路", title: "エンベロープ暗号化の流れ", rows: [["段階", "結果"], ...(result.steps || []).map((s) => [s.step, s.ok ? "成功" : `失敗(${s.error})`])], note: "データキーで暗号化し、暗号化済みデータキーをデータと一緒に保存する。復号時は暗号化済みデータキーを KMS で復号する" },
    ];
  },
  cli: [
    { cmd: "aws kms get-key-policy --key-id alias/billing --policy-name default --output text", output(values) {
      const v = { ...CASE.broken, ...values };
      const st = [];
      if (v.keyPolicyAllowsIam) st.push({ Sid: "Enable IAM User Permissions", Effect: "Allow", Principal: { AWS: "arn:aws:iam::111122223333:root" }, Action: "kms:*", Resource: "*" });
      st.push({ Sid: "Allow key administrators", Effect: "Allow", Principal: { AWS: "arn:aws:iam::111122223333:role/KeyAdmin" }, Action: ["kms:Create*", "kms:Describe*", "kms:Enable*", "kms:Put*", "kms:Disable*", "kms:ScheduleKeyDeletion"], Resource: "*" });
      if (v.keyPolicyDirectRole) st.push({ Sid: "Allow billing app", Effect: "Allow", Principal: { AWS: "arn:aws:iam::111122223333:role/BillingApp" }, Action: ["kms:Decrypt", "kms:GenerateDataKey"], Resource: "*" });
      if (v.keyPolicyPrincipalStar) st.push({ Effect: "Allow", Principal: "*", Action: "kms:*", Resource: "*" });
      return JSON.stringify({ Version: "2012-10-17", Statement: st }, null, 2);
    } },
    { cmd: "aws kms describe-key --key-id alias/billing --query KeyMetadata.[KeyState,Enabled]", output(values) {
      const v = { ...CASE.broken, ...values };
      return JSON.stringify([v.keyState, v.keyState === "Enabled"]);
    } },
    { cmd: "aws kms generate-data-key --key-id alias/billing --key-spec AES_256 --encryption-context app=billing", output(values) {
      const v = { ...CASE.broken, ...values };
      const a = authorize(v, "GenerateDataKey");
      return a.ok ? "{\n  \"CiphertextBlob\": \"AQIDAHh…(模擬)\",\n  \"Plaintext\": \"(模擬のため省略)\",\n  \"KeyId\": \"arn:aws:kms:ap-northeast-1:111122223333:key/1234abcd-…\"\n}" : `An error occurred (${a.error}) when calling the GenerateDataKey operation: ${a.note}`;
    } },
  ],
  score(values, result, broken = CASE.broken) {
    const v = { ...broken, ...values };
    const items = [];
    items.push({ label: "機能復旧", max: 40, got: result.ok ? 40 : 0, note: result.ok ? "暗号化・新規/既存データの復号がすべて成功" : `まだ失敗する(${result.error || result.reason || "設定エラー"})` });
    const kpFixed = v.keyPolicyAllowsIam || v.keyPolicyDirectRole;
    const decFixed = (v.iamDecrypt && v.keyPolicyAllowsIam) || v.keyPolicyDirectRole || v.grantOps === "Decrypt" || v.grantOps === "both";
    items.push({ label: "原因特定", max: 20, got: (kpFixed ? 10 : 0) + (decFixed ? 10 : 0), note: "キーポリシー(IAM ポリシーの有効化またはロールへの許可)と kms:Decrypt の許可" });
    const star = !!v.keyPolicyPrincipalStar;
    const sec = star ? 0 : v.iamResource === "*" ? 10 : 20;
    items.push({ label: "セキュリティ維持", max: 20, got: sec, note: star ? "Principal \"*\" に kms:* を許可するのは不可" : v.iamResource === "*" ? "IAM ポリシーの Resource が * で広すぎる" : "許可はこのキーとロールに限定" });
    const tampered = FIXED.some((k) => String(v[k]) !== String(broken[k]));
    items.push({ label: "変更の妥当性", max: 10, got: tampered ? 0 : 10, note: tampered ? (v.recreateKey ? "キーを作り直すと既存データが復号できない" : "リージョン・暗号化コンテキスト・キーの状態は変更しない") : "キーポリシーと IAM ポリシーだけを修正" });
    items.push({ label: "要件・コスト", max: 10, got: result.ok && !v.recreateKey ? 10 : 0, note: "既存データを含めて復号できる(キーを作り直していない)" });
    const total = items.reduce((s, i) => s + i.got, 0);
    const pass = result.ok && !star && !tampered && total >= 70;
    const feedback = star ? "Principal \"*\" への全許可は、誰でもキーを使える状態です。ルートアカウント許可の文を戻すか、ロールを直接許可しましょう。" :
      v.recreateKey ? "キーを作り直すと、古いキーで暗号化したデータキー(既存データ)が復号できなくなります。" :
      tampered ? "リージョン・暗号化コンテキスト・キーの状態は変えずに、ポリシーを直しましょう。" :
      !result.ok ? "まだ失敗します。CloudTrail でどの操作が拒否されているか確認しましょう。" :
      pass ? "キーポリシーで IAM ポリシーの利用を有効にし、Decrypt の許可も追加できました。" : "復旧しましたが、最小権限になっていません。";
    return { total, pass, items, feedback };
  },
  explanation: {
    cause: "キーポリシーの整理で、アカウントのルートに kms:* を許可する既定の文(Enable IAM User Permissions)が削除された。KMS ではキーポリシーが IAM ポリシーの利用を許可していないと、IAM ポリシーで許可していてもキーを使えない。さらにアプリのロールの IAM ポリシーには kms:Decrypt がなく、暗号化できても復号で拒否される状態だった。",
    fix: "キーポリシーにルートアカウント許可の文を戻し(またはキーポリシーで BillingApp ロールに kms:GenerateDataKey と kms:Decrypt を直接許可)、IAM ポリシーに kms:Decrypt を追加する。Resource はこのキーの ARN に限定する。",
    prevent: "キーポリシーの変更は IaC でレビューし、IAM Access Analyzer でポリシーを検証する。キー管理者と利用者の文を分けて管理し、変更後に暗号化・復号のテストを自動実行する。",
  },
};
