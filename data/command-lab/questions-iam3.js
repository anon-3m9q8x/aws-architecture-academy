// コマンド・ポリシー演習: IAM の JSON ポリシー(Phase 3 の 4 問)。リージョン制限の SCP・ABAC(タグの一致)・KMS の暗号化コンテキスト・aws:CalledVia。
// 各問: 要件・検証ケース(許可すべき / 拒否すべき)・よくある誤答・根拠資料をセットにする。模範解答は唯一の正解ではない。
import { ACCOUNT, alice } from "./environments.js";

const V = "2012-10-17";
const j = (o) => JSON.stringify(o, null, 2);
const role = (name, extra = {}) => ({ kind: "iam-role", name, account: ACCOUNT, session: "work", ...extra });
const roleArn = (n) => `arn:aws:iam::${ACCOUNT}:role/${n}`;
const EMPTY = `{\n  "Version": "2012-10-17",\n  "Statement": [\n    \n  ]\n}`;
const KEY = `arn:aws:kms:ap-northeast-1:${ACCOUNT}:key/5678efgh-56ef-78ab-90cd-5678901234ef`;
const ROOT_KEY_STMT = { Sid: "EnableIAMPolicies", Effect: "Allow", Principal: { AWS: `arn:aws:iam::${ACCOUNT}:root` }, Action: "kms:*", Resource: "*" };

const R = {
  keys: { title: "AWS グローバル条件コンテキストキー", url: "https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_condition-keys.html" },
  logic: { title: "ポリシーの評価論理", url: "https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html" },
  scpEx: { title: "SCP の例(リクエストされたリージョンに基づいてアクセスを拒否)", url: "https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps_examples_general.html" },
  scp: { title: "サービスコントロールポリシー(SCP)", url: "https://docs.aws.amazon.com/organizations/latest/userguide/orgs_manage_policies_scps.html" },
  abac: { title: "ABAC(属性ベースのアクセス制御)とは", url: "https://docs.aws.amazon.com/IAM/latest/UserGuide/introduction_attribute-based-access-control.html" },
  vars: { title: "IAM ポリシーの要素: 変数とタグ", url: "https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_variables.html" },
  smAbac: { title: "Secrets Manager の ABAC(タグによるアクセス制御)", url: "https://docs.aws.amazon.com/secretsmanager/latest/userguide/auth-and-access-abac.html" },
  keyPolicy: { title: "AWS KMS のキーポリシー", url: "https://docs.aws.amazon.com/kms/latest/developerguide/key-policies.html" },
  encCtx: { title: "KMS の暗号化コンテキスト", url: "https://docs.aws.amazon.com/kms/latest/developerguide/encrypt_context.html" },
  kmsCond: { title: "kms:EncryptionContext:context-key 条件キー", url: "https://docs.aws.amazon.com/kms/latest/developerguide/conditions-kms.html#conditions-kms-encryption-context" },
  multi: { title: "複数の値を持つ条件キー(ForAnyValue・ForAllValues)", url: "https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_condition-single-vs-multi-valued-context-keys.html" },
};

/* ---------- 共通の環境 ---------- */
const FULL_SCP = { kind: "scp", name: "FullAWSAccess", accounts: [ACCOUNT], doc: { Version: V, Statement: [{ Effect: "Allow", Action: "*", Resource: "*" }] } };
const ADMIN = (who) => ({ kind: "identity", name: "AdministratorAccess", to: who, doc: { Version: V, Statement: [{ Effect: "Allow", Action: "*", Resource: "*" }] } });
const GLOBAL = ["iam:*", "sts:*", "organizations:*", "cloudfront:*", "route53:*", "support:*", "budgets:*"];

export const IAM_QUESTIONS_3 = [
  {
    id: "iam-scp-029", category: "iam", mode: "fix", level: 4, examTags: ["SAP", "SCS"], services: ["orgs", "iam", "ec2"],
    title: "【障害対応】リージョン制限の SCP で IAM まで使えなくなった",
    scenario: "データの保存先を東京(ap-northeast-1)と大阪(ap-northeast-3)に限るため、下の SCP を付けました。ところが IAM ロールの作成など、グローバルサービスの操作まで拒否されるようになりました。障害対応用のロール BreakGlass は、どのリージョンでも操作できる必要があります。SCP を直してください。",
    environment: ["SCP: FullAWSAccess(Allow */*)と、編集中の RegionGuard", "ロール AdminRole・BreakGlass: どちらも AdministratorAccess", "IAM などのグローバルサービスの要求は、us-east-1 として評価される(aws:RequestedRegion が us-east-1)"],
    requirements: ["ap-northeast-1・ap-northeast-3 以外での EC2 などのリージョンの操作を拒否", "IAM・STS・Organizations・CloudFront・Route 53・Support・Budgets は、リージョンにかかわらず拒否しない", "BreakGlass はどのリージョンでも操作できる"],
    editor: { language: "json", policyKind: "scp", policyName: "RegionGuard", accounts: [ACCOUNT], starter: j({ Version: V, Statement: [{ Sid: "DenyOutsideJapan", Effect: "Deny", Action: "*", Resource: "*", Condition: { StringNotEquals: { "aws:RequestedRegion": ["ap-northeast-1", "ap-northeast-3"] } } }] }) },
    envPolicies: [FULL_SCP, ADMIN(["role:AdminRole", "role:BreakGlass"])],
    tests: (() => {
      const rg = (r) => ({ "aws:RequestedRegion": r });
      const ins = (r) => `arn:aws:ec2:${r}:${ACCOUNT}:instance/*`;
      return [
        { label: "AdminRole が us-west-2 で EC2 を起動", principal: role("AdminRole"), action: "ec2:RunInstances", resource: ins("us-west-2"), context: rg("us-west-2"), expect: "explicit-deny" },
        { label: "AdminRole が東京で EC2 を起動", principal: role("AdminRole"), action: "ec2:RunInstances", resource: ins("ap-northeast-1"), context: rg("ap-northeast-1"), expect: "allow" },
        { label: "AdminRole が大阪で EC2 を起動", principal: role("AdminRole"), action: "ec2:RunInstances", resource: ins("ap-northeast-3"), context: rg("ap-northeast-3"), expect: "allow" },
        { label: "AdminRole が IAM ロールを作成(us-east-1 として評価)", principal: role("AdminRole"), action: "iam:CreateRole", resource: roleArn("AppRole"), context: rg("us-east-1"), expect: "allow" },
        { label: "AdminRole が us-east-1 で DynamoDB のテーブルを作成", principal: role("AdminRole"), action: "dynamodb:CreateTable", resource: `arn:aws:dynamodb:us-east-1:${ACCOUNT}:table/test`, context: rg("us-east-1"), expect: "explicit-deny" },
        { label: "BreakGlass が us-west-2 で EC2 を起動", principal: role("BreakGlass"), action: "ec2:RunInstances", resource: ins("us-west-2"), context: rg("us-west-2"), expect: "allow" },
      ];
    })(),
    hints: ["まず実行して、IAM の操作がどのステートメントで拒否されたかを確かめましょう。", "「この一覧以外のすべての操作」を対象にするには、Action の代わりに NotAction を使います(Deny と組み合わせると、一覧の操作は拒否されない)。", "例外のロールは、条件 ArnNotLike と aws:PrincipalArn で除外します。同じ Condition の中の 2 つの条件は AND です。"],
    model: j({ Version: V, Statement: [{ Sid: "DenyOutsideJapan", Effect: "Deny", NotAction: GLOBAL, Resource: "*", Condition: { StringNotEquals: { "aws:RequestedRegion": ["ap-northeast-1", "ap-northeast-3"] }, ArnNotLike: { "aws:PrincipalArn": "arn:aws:iam::*:role/BreakGlass" } } }] }),
    explain: {
      point: "IAM・STS(グローバルエンドポイント)・CloudFront・Route 53 などのグローバルサービスは、us-east-1 のエンドポイントで処理されるため、aws:RequestedRegion が us-east-1 になります。Action: * で拒否するとこれらも止まるので、Deny と NotAction を組み合わせて「グローバルサービス以外」を対象にします。例外のロールは ArnNotLike の条件を追加します(同じ Condition ブロック内のキーは AND)。",
      compare: "AWS Control Tower のリージョン拒否のコントロールも、同じ考え方(NotAction でグローバルサービスを除外)の SCP を使います。NotAction の一覧は、利用するサービスに合わせて公式の例から調整します。Allow と NotAction の組み合わせは、一覧以外のすべてを許可してしまうため、SCP の拒否リストでは Deny と組み合わせます。",
      pitfalls: ["NotAction を Allow と組み合わせる → 意図しない広い許可", "例外の条件を別のステートメントの Allow で書く → SCP の Deny は Allow では打ち消せない", "StringNotEquals にリージョンを 1 つずつ別の条件で書く → 値の一覧は 1 つの配列にまとめる(値どうしは OR)"],
    },
    references: [R.scpEx, R.scp, R.keys], reviewedAt: "2026-12-11", contentVersion: 1,
  },
  {
    id: "iam-abac-030", category: "iam", mode: "write", level: 3, examTags: ["SCS", "SAP", "DVA"], services: ["secretsmanager", "iam"],
    title: "ABAC: 自分のプロジェクトのタグが付いたシークレットだけを読む",
    scenario: "開発者のロールには、プロジェクト名のタグ project が付いています(例: AlphaDev は project=alpha)。プロジェクトが増えてもポリシーを書き換えずに済むよう、ロールのタグと同じ project タグが付いた Secrets Manager のシークレットだけを読めるポリシーを書きます。シークレットの一覧はすべて表示できるようにします。",
    environment: ["ロール AlphaDev(タグ project=alpha)・BetaDev(タグ project=beta)・Intern(project タグなし)に、このポリシーを付ける", "シークレットの ARN: arn:aws:secretsmanager:ap-northeast-1:111122223333:secret:<名前>-<6 文字>", "シークレットのタグ project は、リクエストで aws:ResourceTag/project として参照できる"],
    requirements: ["GetSecretValue・DescribeSecret は、シークレットの project タグがロールの project タグと同じときだけ許可", "ListSecrets はすべて許可", "タグの無いシークレットや、別のプロジェクトのシークレットは読めない", "ロールの名前やプロジェクト名をポリシーに直接書かない"],
    editor: { language: "json", policyKind: "identity", policyName: "ProjectSecretsReader", attachTo: ["role:AlphaDev", "role:BetaDev", "role:Intern"], starter: EMPTY },
    tests: (() => {
      const sec = (n) => `arn:aws:secretsmanager:ap-northeast-1:${ACCOUNT}:secret:${n}-AbCdEf`;
      const tag = (v) => ({ "aws:ResourceTag/project": v });
      const alpha = role("AlphaDev", { tags: { project: "alpha" } }), beta = role("BetaDev", { tags: { project: "beta" } }), intern = role("Intern");
      return [
        { label: "AlphaDev が alpha のシークレットを読む", principal: alpha, action: "secretsmanager:GetSecretValue", resource: sec("alpha/db"), context: tag("alpha"), expect: "allow" },
        { label: "AlphaDev が alpha のシークレットの詳細を表示", principal: alpha, action: "secretsmanager:DescribeSecret", resource: sec("alpha/db"), context: tag("alpha"), expect: "allow" },
        { label: "AlphaDev が beta のシークレットを読む", principal: alpha, action: "secretsmanager:GetSecretValue", resource: sec("beta/api"), context: tag("beta"), expect: "deny" },
        { label: "BetaDev が beta のシークレットを読む", principal: beta, action: "secretsmanager:GetSecretValue", resource: sec("beta/api"), context: tag("beta"), expect: "allow" },
        { label: "AlphaDev がタグの無いシークレットを読む", principal: alpha, action: "secretsmanager:GetSecretValue", resource: sec("shared/legacy"), expect: "deny" },
        { label: "Intern(タグなし)が alpha のシークレットを読む", principal: intern, action: "secretsmanager:GetSecretValue", resource: sec("alpha/db"), context: tag("alpha"), expect: "deny" },
        { label: "AlphaDev がシークレットの一覧を表示", principal: alpha, action: "secretsmanager:ListSecrets", resource: "*", expect: "allow" },
        { label: "AlphaDev が alpha のシークレットを削除", principal: alpha, action: "secretsmanager:DeleteSecret", resource: sec("alpha/db"), context: tag("alpha"), expect: "deny" },
      ];
    })(),
    hints: ["ポリシー変数 ${aws:PrincipalTag/project} は、リクエストした主体の project タグの値に置き換わります(Version 2012-10-17 が必要)。", "条件は StringEquals で aws:ResourceTag/project と ${aws:PrincipalTag/project} を比べます。", "ListSecrets はリソースを絞れないので、Resource \"*\" の別のステートメントにします。"],
    model: j({ Version: V, Statement: [
      { Sid: "ListAll", Effect: "Allow", Action: "secretsmanager:ListSecrets", Resource: "*" },
      { Sid: "ReadSameProject", Effect: "Allow", Action: ["secretsmanager:GetSecretValue", "secretsmanager:DescribeSecret"], Resource: "*", Condition: { StringEquals: { "aws:ResourceTag/project": "${aws:PrincipalTag/project}" } } },
    ] }),
    explain: {
      point: "ABAC では、主体のタグ(aws:PrincipalTag)とリソースのタグ(aws:ResourceTag)を条件で比べ、「同じプロジェクトなら許可」を 1 つのポリシーで表します。ポリシー変数 ${aws:PrincipalTag/project} は評価のときに主体のタグの値に置き換わり、タグの無い主体ではどれにも一致しません。新しいプロジェクトは、ロールとシークレットにタグを付けるだけで対象になります。",
      compare: "RBAC(ロールごとにシークレットの ARN を列挙する)は、プロジェクトが増えるたびにポリシーの変更が必要です。ABAC を安全に使うには、利用者が自分でタグを変えられないよう、secretsmanager:TagResource や iam:TagRole などのタグの変更権限を制限します。",
      pitfalls: ["${aws:PrincipalTag/project} を Version の無いポリシーで使う → 文字どおりの文字列として扱われる", "Condition に \"aws:ResourceTag/project\": \"alpha\" と直接書く → プロジェクトごとにポリシーが必要になる", "secretsmanager:* を許可する → 削除やタグの変更までできてしまう"],
    },
    references: [R.abac, R.smAbac, R.vars], reviewedAt: "2026-12-11", contentVersion: 1,
  },
  {
    id: "iam-kms-031", category: "iam", mode: "write", level: 3, examTags: ["SCS", "SAP", "DVA"], services: ["kms", "iam"],
    title: "KMS のキーポリシー: 暗号化コンテキストが app=billing のときだけ使わせる",
    scenario: "共有の KMS キーを、請求アプリのロール BillingApp に使わせます。ほかのアプリのデータを復号できないよう、暗号化コンテキストのキー app が billing の要求だけを許可します。キーの管理は IAM ポリシーで制御できるようにアカウントへ委任してください。",
    environment: [`キー: ${KEY}`, "ロール BillingApp(IAM ポリシーでの KMS の許可は無い)", "IAM ユーザー alice(KMS の許可は無い)", "暗号化コンテキストのペアは、条件キー kms:EncryptionContext:<キー名> で参照できる"],
    requirements: ["アカウントのルートへの委任(既定のキーポリシーの形)", "BillingApp は app=billing の暗号化コンテキストで Encrypt・Decrypt・GenerateDataKey ができる", "暗号化コンテキストが無い要求や、app=payroll の要求は拒否", "BillingApp はキーの削除予約(ScheduleKeyDeletion)ができない"],
    editor: { language: "json", policyKind: "key", policyName: "shared-data キーのキーポリシー", account: ACCOUNT, starter: EMPTY },
    tests: (() => {
      const t = (label, principal, action, context, expect) => ({ label, principal, action, resource: KEY, resourceAccount: ACCOUNT, ...(context ? { context } : {}), expect });
      const billing = { "kms:EncryptionContext:app": "billing" }, payroll = { "kms:EncryptionContext:app": "payroll" };
      return [
        t("BillingApp が app=billing で Decrypt", role("BillingApp"), "kms:Decrypt", billing, "allow"),
        t("BillingApp が app=billing で GenerateDataKey", role("BillingApp"), "kms:GenerateDataKey", billing, "allow"),
        t("BillingApp が app=billing で Encrypt", role("BillingApp"), "kms:Encrypt", billing, "allow"),
        t("BillingApp が app=payroll で Decrypt", role("BillingApp"), "kms:Decrypt", payroll, "deny"),
        t("BillingApp が暗号化コンテキストなしで Decrypt", role("BillingApp"), "kms:Decrypt", null, "deny"),
        t("BillingApp が ScheduleKeyDeletion", role("BillingApp"), "kms:ScheduleKeyDeletion", null, "deny"),
        t("alice が app=billing で Decrypt", alice, "kms:Decrypt", billing, "deny"),
      ];
    })(),
    hints: ["キーポリシーには Principal が必要で、Resource は \"*\"(このキー自身)と書きます。", "暗号化コンテキストのペア app=billing は、条件 StringEquals で \"kms:EncryptionContext:app\": \"billing\" と書きます。", "ルートへの委任のステートメント({\"AWS\": \"arn:aws:iam::111122223333:root\"} に kms:*)も忘れずに。"],
    model: j({ Version: V, Statement: [
      ROOT_KEY_STMT,
      { Sid: "AllowBillingWithContext", Effect: "Allow", Principal: { AWS: roleArn("BillingApp") }, Action: ["kms:Encrypt", "kms:Decrypt", "kms:GenerateDataKey"], Resource: "*", Condition: { StringEquals: { "kms:EncryptionContext:app": "billing" } } },
    ] }),
    explain: {
      point: "暗号化コンテキストは、暗号化のときに指定するキーと値のペア(秘密ではない追加の認証データ)です。復号のときにも同じペアを渡さないと失敗します。キーポリシーの条件 kms:EncryptionContext:<キー名> で値を絞ると、1 つのキーを複数のアプリで共有しても、ほかのアプリのデータは復号できなくなります。暗号化コンテキストは CloudTrail にも記録されるので、監査にも役立ちます。",
      compare: "暗号化コンテキストのキーと値をまとめて固定したいときは、kms:EncryptionContextKeys(複数値のキー)と ForAllValues を組み合わせて、許可するキーの一覧も制限します。アプリごとにキーを分ける方法は単純ですが、キーの数(と月額)が増えます。",
      pitfalls: ["条件キーを kms:EncryptionContext だけで書く(:<キー名> が必要)", "暗号化コンテキストに秘密の値を入れる(CloudTrail に平文で残る)", "BillingApp に kms:* を許可する → キーの削除予約もできる"],
    },
    references: [R.kmsCond, R.encCtx, R.keyPolicy], reviewedAt: "2026-12-11", contentVersion: 1,
  },
  {
    id: "iam-calledvia-032", category: "iam", mode: "write", level: 4, examTags: ["SAP", "SCS", "DOP"], services: ["cfn", "dynamodb", "iam"],
    title: "DynamoDB のテーブルは CloudFormation 経由でだけ作成・削除させる",
    scenario: "デプロイ用のロール DeployRole は、DynamoDB のテーブルを直接 CLI で作ったり消したりせず、必ず CloudFormation のスタック経由で変更する決まりです。CloudFormation の操作は許可し、テーブルの作成・削除は CloudFormation が DeployRole の権限で呼び出したときだけ許可するポリシーを書いてください。",
    environment: ["ロール DeployRole(このポリシー以外の許可は無い)", "CloudFormation はサービスロールを使わず、DeployRole の権限でリソースを作る(転送アクセスセッション)", "CloudFormation 経由の要求では、aws:CalledVia に cloudformation.amazonaws.com が入る(複数の値を持つキー)"],
    requirements: ["cloudformation:CreateStack・UpdateStack・DeleteStack・DescribeStacks を許可", "dynamodb:CreateTable・DeleteTable は CloudFormation 経由のときだけ許可", "直接の dynamodb:CreateTable・DeleteTable は拒否", "CloudFormation 経由でも、S3 のバケットの削除など、ほかの操作はできない"],
    editor: { language: "json", policyKind: "identity", policyName: "DeployViaCloudFormation", attachTo: ["role:DeployRole"], starter: EMPTY },
    tests: (() => {
      const tbl = `arn:aws:dynamodb:ap-northeast-1:${ACCOUNT}:table/orders`;
      const stack = `arn:aws:cloudformation:ap-northeast-1:${ACCOUNT}:stack/orders-stack/*`;
      const cfn = { "aws:CalledVia": ["cloudformation.amazonaws.com"] };
      const d = role("DeployRole");
      return [
        { label: "スタックを作成", principal: d, action: "cloudformation:CreateStack", resource: stack, expect: "allow" },
        { label: "スタックを削除", principal: d, action: "cloudformation:DeleteStack", resource: stack, expect: "allow" },
        { label: "CloudFormation 経由でテーブルを作成", principal: d, action: "dynamodb:CreateTable", resource: tbl, context: cfn, expect: "allow" },
        { label: "CloudFormation 経由でテーブルを削除", principal: d, action: "dynamodb:DeleteTable", resource: tbl, context: cfn, expect: "allow" },
        { label: "CLI から直接テーブルを作成", principal: d, action: "dynamodb:CreateTable", resource: tbl, expect: "deny" },
        { label: "CLI から直接テーブルを削除", principal: d, action: "dynamodb:DeleteTable", resource: tbl, expect: "deny" },
        { label: "CloudFormation 経由でバケットを削除", principal: d, action: "s3:DeleteBucket", resource: "arn:aws:s3:::orders-archive", context: cfn, expect: "deny" },
      ];
    })(),
    hints: ["aws:CalledVia は、サービスが主体に代わって呼び出した経路(サービスのプリンシパル名)の一覧です。", "複数の値を持つキーには ForAnyValue:StringEquals を使います。直接の呼び出しではキー自体が無いので、条件は一致しません。", "CloudFormation の操作と、DynamoDB の操作は条件が違うので、ステートメントを分けます。"],
    model: j({ Version: V, Statement: [
      { Sid: "ManageStacks", Effect: "Allow", Action: ["cloudformation:CreateStack", "cloudformation:UpdateStack", "cloudformation:DeleteStack", "cloudformation:DescribeStacks"], Resource: "*" },
      { Sid: "TablesOnlyViaCloudFormation", Effect: "Allow", Action: ["dynamodb:CreateTable", "dynamodb:DeleteTable"], Resource: `arn:aws:dynamodb:ap-northeast-1:${ACCOUNT}:table/*`, Condition: { "ForAnyValue:StringEquals": { "aws:CalledVia": "cloudformation.amazonaws.com" } } },
    ] }),
    explain: {
      point: "サービスがサービスロールを使わず、呼び出した主体の権限でほかのサービスを呼ぶ(転送アクセスセッション)とき、一部のサービスは aws:CalledVia にサービスのプリンシパル名(例: cloudformation.amazonaws.com)を入れます。ForAnyValue:StringEquals で比べると「CloudFormation 経由のときだけ」を表せます。直接の呼び出しではキーが無いので条件は一致せず、暗黙的に拒否されます。",
      compare: "CloudFormation にサービスロール(--role-arn)を渡す方式では、リソースの作成はサービスロールの権限で行われるため、利用者にはテーブルの権限が不要になり、iam:PassRole の管理で統制できます。aws:CalledVia が入るのは対応するサービス(CloudFormation・DynamoDB・KMS・Athena など)だけなので、使う前に公式の一覧を確認します。",
      pitfalls: ["ForAnyValue を付けずに StringEquals で書く → 複数の値を持つキーの比較が意図どおりにならない", "aws:CalledVia の値を cloudformation(サービス名だけ)と書く", "dynamodb:* を条件付きで許可する → CloudFormation 経由ならデータの削除などもできてしまう"],
    },
    references: [R.keys, R.multi, R.logic], reviewedAt: "2026-12-11", contentVersion: 1,
  },
];
