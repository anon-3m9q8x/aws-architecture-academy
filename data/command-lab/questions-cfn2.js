// コマンド・ポリシー演習: CloudFormation テンプレート(Phase 3 の 4 問)。S3 のライフサイクル・Object Lock、SQS のデッドレターキュー、
// DeletionPolicy と UpdateReplacePolicy によるデータの保護。模擬デプロイのあと、作られるリソースの設定を checks で確かめる。
// security: true のチェックを満たさないと「セキュリティ警告」。実際の AWS にはデプロイしない。

const R = {
  s3: { title: "AWS::S3::Bucket", url: "https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-s3-bucket.html" },
  lifecycle: { title: "S3 のライフサイクル設定", url: "https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lifecycle-mgmt.html" },
  transition: { title: "ライフサイクルによるストレージクラスの移行(最小日数などの制約)", url: "https://docs.aws.amazon.com/AmazonS3/latest/userguide/lifecycle-transition-general-considerations.html" },
  mpu: { title: "不完全なマルチパートアップロードを削除するライフサイクル", url: "https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpu-abort-incomplete-mpu-lifecycle-config.html" },
  objectLock: { title: "S3 Object Lock(保持モード: ガバナンスとコンプライアンス)", url: "https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html" },
  objectLockCfn: { title: "AWS::S3::Bucket ObjectLockConfiguration", url: "https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-properties-s3-bucket-objectlockconfiguration.html" },
  sqs: { title: "AWS::SQS::Queue", url: "https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-sqs-queue.html" },
  dlq: { title: "Amazon SQS のデッドレターキュー", url: "https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html" },
  lambdaSqs: { title: "Lambda で SQS を使う(可視性タイムアウトの目安)", url: "https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-configure.html" },
  deletion: { title: "DeletionPolicy 属性", url: "https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-attribute-deletionpolicy.html" },
  replace: { title: "UpdateReplacePolicy 属性", url: "https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-attribute-updatereplacepolicy.html" },
  ddb: { title: "AWS::DynamoDB::Table", url: "https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-resource-dynamodb-table.html" },
  pitr: { title: "DynamoDB のポイントインタイムリカバリ", url: "https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Point-in-time-recovery.html" },
};

/* ---------- checks 用の小さな部品 ---------- */
const all = (st, type) => Object.entries(st.resources).filter(([, r]) => r.type === type).map(([lid, r]) => ({ lid, ...r }));
const one = (st, type) => all(st, type)[0];
const isTrue = (v) => v === true || v === "true";
const num = (v) => Number(v);
const rules = (s) => [].concat(one(s, "AWS::S3::Bucket")?.props.LifecycleConfiguration?.Rules || []);
const logRule = (s) => rules(s).find((r) => r.Status === "Enabled" && (r.Prefix === "logs/" || r.Filter?.Prefix === "logs/"));
const parseRedrive = (v) => { if (typeof v === "string") { try { return JSON.parse(v); } catch { return null; } } return v || null; };

export const CFN_QUESTIONS_2 = [
  {
    id: "cfn-lifecycle-013", category: "cfn", mode: "write", level: 2, examTags: ["SAA", "SOA"], services: ["cfn", "s3"],
    title: "S3 のライフサイクルで、ログを段階的に安いクラスへ移して削除する",
    scenario: "アクセスログ用のバケット LogBucket のコストを下げます。logs/ プレフィックスのオブジェクトを、作成から 30 日で S3 標準 - 低頻度アクセス、90 日で S3 Glacier Flexible Retrieval に移し、365 日で削除してください。あわせて、7 日以上完了していないマルチパートアップロードを削除します。",
    environment: ["リソースの論理 ID: LogBucket(バージョニングは無効)", "S3 Glacier Flexible Retrieval のストレージクラス名は GLACIER"],
    requirements: ["Status: Enabled のルールを logs/ プレフィックスに適用", "30 日で STANDARD_IA、90 日で GLACIER に移行", "365 日で期限切れ(削除)", "AbortIncompleteMultipartUpload の DaysAfterInitiation を 7"],
    editor: { language: "yaml", stackName: "log-stack", starter: `AWSTemplateFormatVersion: "2010-09-09"
Description: アクセスログ用のバケット
Resources:
  LogBucket:
    Type: AWS::S3::Bucket
    Properties:
      PublicAccessBlockConfiguration:
        BlockPublicAcls: true
        BlockPublicPolicy: true
        IgnorePublicAcls: true
        RestrictPublicBuckets: true
` },
    checks: [
      { label: "logs/ に有効なルールがある", test: (s) => !!logRule(s) },
      { label: "30 日で STANDARD_IA に移行", test: (s) => [].concat(logRule(s)?.Transitions || []).some((t) => t.StorageClass === "STANDARD_IA" && num(t.TransitionInDays) === 30) },
      { label: "90 日で GLACIER に移行", test: (s) => [].concat(logRule(s)?.Transitions || []).some((t) => t.StorageClass === "GLACIER" && num(t.TransitionInDays) === 90) },
      { label: "365 日で削除", test: (s) => num(logRule(s)?.ExpirationInDays) === 365 },
      { label: "不完全なマルチパートアップロードを 7 日で削除", test: (s) => rules(s).some((r) => r.Status === "Enabled" && num(r.AbortIncompleteMultipartUpload?.DaysAfterInitiation) === 7) },
    ],
    hints: ["LifecycleConfiguration → Rules(リスト)に、Id・Status・Prefix・Transitions・ExpirationInDays を書きます。", "Transitions はリストで、各要素に StorageClass と TransitionInDays を書きます。", "AbortIncompleteMultipartUpload: { DaysAfterInitiation: 7 } は同じルールに書けます。"],
    model: `AWSTemplateFormatVersion: "2010-09-09"
Description: アクセスログ用のバケット
Resources:
  LogBucket:
    Type: AWS::S3::Bucket
    Properties:
      PublicAccessBlockConfiguration:
        BlockPublicAcls: true
        BlockPublicPolicy: true
        IgnorePublicAcls: true
        RestrictPublicBuckets: true
      LifecycleConfiguration:
        Rules:
          - Id: ArchiveAccessLogs
            Status: Enabled
            Prefix: logs/
            Transitions:
              - StorageClass: STANDARD_IA
                TransitionInDays: 30
              - StorageClass: GLACIER
                TransitionInDays: 90
            ExpirationInDays: 365
            AbortIncompleteMultipartUpload:
              DaysAfterInitiation: 7
`,
    explain: {
      point: "ライフサイクルのルールは、移行(Transition)と期限切れ(Expiration)の 2 種類の操作を、プレフィックスやタグで絞った対象に自動で適用します。標準 - 低頻度アクセスへの移行は作成から 30 日以上が条件で、アクセス頻度が下がる時期に合わせて段階的に安いクラスへ移します。完了していないマルチパートアップロードの部品も料金がかかるため、削除のルールを入れるのが定番です。",
      compare: "アクセスのパターンが読めないデータには、S3 Intelligent-Tiering が自動でクラスを切り替えます。すぐに取り出す必要がある長期保存なら Glacier Instant Retrieval、取り出しに時間がかかってよいなら Deep Archive が安くなります。低頻度・Glacier 系のクラスには、最小保存期間と取り出しの料金があります。",
      pitfalls: ["STANDARD_IA への移行を 30 日未満にする → 作成できない", "Status を書き忘れる(必須)", "バージョニングが有効なバケットで ExpirationInDays だけを書く → 古いバージョンは NoncurrentVersionExpiration で別に消す"],
    },
    references: [R.lifecycle, R.transition, R.mpu, R.s3], reviewedAt: "2026-12-11", contentVersion: 1,
  },
  {
    id: "cfn-objlock-014", category: "cfn", mode: "fix", level: 3, examTags: ["SAA", "SCS", "SAP"], services: ["cfn", "s3"],
    title: "【レビュー指摘】監査証跡のバケットを、誰も消せない保持設定にする",
    scenario: "規制により、取引の証跡は 7 年間、どのユーザー(ルートユーザーを含む)も上書き・削除できないように保存する必要があります。レビューで「今のテンプレートでは、特別な権限を持つユーザーなら保持を外せる」「Object Lock が有効になっていない」と指摘されました。テンプレートを直してください。",
    environment: ["リソースの論理 ID: EvidenceBucket", "Object Lock にはバージョニングが必要"],
    requirements: ["バケットの ObjectLockEnabled を true", "ObjectLockConfiguration の ObjectLockEnabled を Enabled", "既定の保持を COMPLIANCE モード・7 年(Years: 7)にする(Days と Years は同時に書けない)", "バージョニングを有効にする", "スタックを削除してもバケットが残る(DeletionPolicy: Retain)"],
    editor: { language: "yaml", stackName: "evidence-stack", starter: `AWSTemplateFormatVersion: "2010-09-09"
Description: 取引の証跡を保存するバケット
Resources:
  EvidenceBucket:
    Type: AWS::S3::Bucket
    Properties:
      VersioningConfiguration:
        Status: Enabled
      ObjectLockConfiguration:
        ObjectLockEnabled: Enabled
        Rule:
          DefaultRetention:
            Mode: GOVERNANCE
            Days: 2555
` },
    checks: [
      { label: "バケットで Object Lock が有効(ObjectLockEnabled: true)", test: (s) => isTrue(one(s, "AWS::S3::Bucket")?.props.ObjectLockEnabled) },
      { label: "ObjectLockConfiguration が Enabled", test: (s) => one(s, "AWS::S3::Bucket")?.props.ObjectLockConfiguration?.ObjectLockEnabled === "Enabled" },
      { label: "既定の保持が COMPLIANCE モード", security: true, test: (s) => one(s, "AWS::S3::Bucket")?.props.ObjectLockConfiguration?.Rule?.DefaultRetention?.Mode === "COMPLIANCE" },
      { label: "保持期間が 7 年(Years: 7、Days は書かない)", test: (s) => { const d = one(s, "AWS::S3::Bucket")?.props.ObjectLockConfiguration?.Rule?.DefaultRetention || {}; return num(d.Years) === 7 && d.Days === undefined; } },
      { label: "バージョニングが有効", test: (s) => one(s, "AWS::S3::Bucket")?.props.VersioningConfiguration?.Status === "Enabled" },
      { label: "スタックを削除してもバケットが残る", test: (s) => one(s, "AWS::S3::Bucket")?.deletionPolicy === "Retain" },
    ],
    hints: ["ガバナンスモードは、s3:BypassGovernanceRetention を持つユーザーが保持を外せます。誰にも外せないのはコンプライアンスモードです。", "ObjectLockEnabled はバケットのプロパティ(true)と、ObjectLockConfiguration の中(Enabled)の 2 か所にあります。", "DefaultRetention は Mode と、Days または Years のどちらか 1 つを書きます。"],
    model: `AWSTemplateFormatVersion: "2010-09-09"
Description: 取引の証跡を保存するバケット
Resources:
  EvidenceBucket:
    Type: AWS::S3::Bucket
    DeletionPolicy: Retain
    UpdateReplacePolicy: Retain
    Properties:
      VersioningConfiguration:
        Status: Enabled
      ObjectLockEnabled: true
      ObjectLockConfiguration:
        ObjectLockEnabled: Enabled
        Rule:
          DefaultRetention:
            Mode: COMPLIANCE
            Years: 7
`,
    explain: {
      point: "S3 Object Lock は WORM(書き込みは 1 回、読み取りは何度でも)のモデルで、オブジェクトのバージョンの上書き・削除を保持期間中は防ぎます。ガバナンスモードは特別な権限(s3:BypassGovernanceRetention)があれば解除できますが、コンプライアンスモードはルートユーザーを含めて誰も保持を短縮・解除できません。規制対応の「誰も消せない」要件はコンプライアンスモードです。",
      compare: "まず保持の設定を試すときはガバナンスモードで動きを確かめ、運用が固まってからコンプライアンスモードにするのが安全です(コンプライアンスモードで誤って長い期間を設定すると、バケットの削除もできません)。保持期間とは別に、期間を決めない法的保持(Legal Hold)もあります。Glacier のボールトロックも同じ目的の仕組みです。",
      pitfalls: ["GOVERNANCE のままにする → 特別な権限を持つユーザーが解除できる", "Days と Years を同時に書く → 作成できない", "ObjectLockConfiguration だけを書き、バケットの ObjectLockEnabled を書かない"],
    },
    references: [R.objectLock, R.objectLockCfn, R.s3, R.deletion], reviewedAt: "2026-12-11", contentVersion: 1,
  },
  {
    id: "cfn-dlq-015", category: "cfn", mode: "write", level: 3, examTags: ["DVA", "SAA", "SOA"], services: ["cfn", "sqs", "lambda"],
    title: "SQS のデッドレターキューを、再試行の回数つきで作る",
    scenario: "注文キュー OrderQueue のメッセージを Lambda 関数(タイムアウト 30 秒)が処理しています。処理に 5 回失敗したメッセージは、デッドレターキュー OrderDLQ に移して後から調査できるようにします。DLQ のメッセージは最長の 14 日間保持してください。",
    environment: ["論理 ID: OrderQueue(元のキュー)・OrderDLQ(デッドレターキュー)", "どちらも標準キュー", "Lambda のタイムアウト: 30 秒"],
    requirements: ["OrderQueue の RedrivePolicy で deadLetterTargetArn に OrderDLQ の ARN(!GetAtt)を指定", "maxReceiveCount を 5", "OrderDLQ の MessageRetentionPeriod を 1209600 秒(14 日)", "OrderQueue の VisibilityTimeout を Lambda のタイムアウトの 6 倍(180 秒)以上"],
    editor: { language: "yaml", stackName: "order-stack", starter: `AWSTemplateFormatVersion: "2010-09-09"
Description: 注文キュー
Resources:
  OrderQueue:
    Type: AWS::SQS::Queue
    Properties:
      VisibilityTimeout: 30
` },
    checks: [
      { label: "デッドレターキュー(2 つ目のキュー)がある", test: (s) => all(s, "AWS::SQS::Queue").length >= 2 },
      { label: "OrderQueue の RedrivePolicy が DLQ の ARN を指す", test: (s) => { const q = s.resources.OrderQueue, d = s.resources.OrderDLQ; const p = parseRedrive(q?.props.RedrivePolicy); return !!(p && d && p.deadLetterTargetArn === d.arn); } },
      { label: "maxReceiveCount が 5", test: (s) => num(parseRedrive(s.resources.OrderQueue?.props.RedrivePolicy)?.maxReceiveCount) === 5 },
      { label: "DLQ の保持期間が 14 日(1209600 秒)", test: (s) => num(s.resources.OrderDLQ?.props.MessageRetentionPeriod) === 1209600 },
      { label: "可視性タイムアウトが 180 秒以上", test: (s) => num(s.resources.OrderQueue?.props.VisibilityTimeout) >= 180 },
    ],
    hints: ["DLQ も AWS::SQS::Queue として作り、論理 ID を OrderDLQ にします。", "RedrivePolicy は deadLetterTargetArn と maxReceiveCount の 2 つのキーを持つオブジェクトです(キー名は小文字で始まる)。", "キューの ARN は !GetAtt OrderDLQ.Arn で得られます(!Ref はキューの URL)。"],
    model: `AWSTemplateFormatVersion: "2010-09-09"
Description: 注文キュー
Resources:
  OrderDLQ:
    Type: AWS::SQS::Queue
    Properties:
      MessageRetentionPeriod: 1209600
  OrderQueue:
    Type: AWS::SQS::Queue
    Properties:
      VisibilityTimeout: 180
      RedrivePolicy:
        deadLetterTargetArn: !GetAtt OrderDLQ.Arn
        maxReceiveCount: 5
`,
    explain: {
      point: "メッセージの受信回数(ApproximateReceiveCount)が maxReceiveCount を超えると、SQS はメッセージを DLQ に移します。毒メッセージ(何度処理しても失敗するメッセージ)が元のキューを詰まらせるのを防ぎ、後から原因を調べられます。DLQ の保持期間は、元のキューより長くしておくと、移した時点で期限切れが近いメッセージも失いません。",
      compare: "Lambda のイベントソースマッピングでは、可視性タイムアウトを関数のタイムアウトの 6 倍以上にすることが推奨されています(再試行やスロットリングの間に、処理中のメッセージが再び見えてしまうのを防ぐ)。調査が終わったメッセージは、DLQ のリドライブ(StartMessageMoveTask)で元のキューに戻せます。FIFO キューの DLQ は FIFO キューにします。",
      pitfalls: ["deadLetterTargetArn に !Ref OrderDLQ(キューの URL)を渡す", "DeadLetterTargetArn のように大文字で始める", "可視性タイムアウトを Lambda のタイムアウトと同じにする → 処理中に別の呼び出しが同じメッセージを受け取る"],
    },
    references: [R.dlq, R.sqs, R.lambdaSqs], reviewedAt: "2026-12-11", contentVersion: 1,
  },
  {
    id: "cfn-retain-016", category: "cfn", mode: "fix", level: 3, examTags: ["SOA", "DOP", "SAA"], services: ["cfn", "dynamodb"],
    title: "【障害対応】スタックの更新で、本番テーブルのデータが消えかけた",
    scenario: "テーブル CustomerTable のソートキーを追加する変更をスタックに反映したところ、テーブルが「置き換え」になり、古いテーブルが削除されるところでした(変更セットで気付いて中止)。今後、置き換えやスタックの削除があってもデータが残るように、また誤って直接削除されないように、テンプレートを直してください。",
    environment: ["リソースの論理 ID: CustomerTable", "KeySchema の変更は置き換えが必要な更新"],
    requirements: ["DeletionPolicy を Retain(スタックの削除でテーブルを残す)", "UpdateReplacePolicy を Retain(置き換えのときに古いテーブルを残す)", "削除保護(DeletionProtectionEnabled)を true", "ポイントインタイムリカバリを有効にする"],
    editor: { language: "yaml", stackName: "customer-stack", starter: `AWSTemplateFormatVersion: "2010-09-09"
Description: 顧客テーブル
Resources:
  CustomerTable:
    Type: AWS::DynamoDB::Table
    Properties:
      TableName: customers
      BillingMode: PAY_PER_REQUEST
      AttributeDefinitions:
        - AttributeName: customerId
          AttributeType: S
      KeySchema:
        - AttributeName: customerId
          KeyType: HASH
` },
    checks: [
      { label: "DeletionPolicy: Retain", security: true, test: (s) => s.resources.CustomerTable?.deletionPolicy === "Retain" },
      { label: "UpdateReplacePolicy: Retain", security: true, test: (s) => s.resources.CustomerTable?.updateReplacePolicy === "Retain" },
      { label: "削除保護が有効", test: (s) => isTrue(s.resources.CustomerTable?.props.DeletionProtectionEnabled) },
      { label: "ポイントインタイムリカバリが有効", test: (s) => isTrue(s.resources.CustomerTable?.props.PointInTimeRecoverySpecification?.PointInTimeRecoveryEnabled) },
    ],
    hints: ["DeletionPolicy と UpdateReplacePolicy は、Properties ではなく Type と同じ階層に書くリソースの属性です。", "DeletionPolicy はスタックの削除やテンプレートからリソースを消したとき、UpdateReplacePolicy は更新による置き換えのときに効きます。", "PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true }"],
    model: `AWSTemplateFormatVersion: "2010-09-09"
Description: 顧客テーブル
Resources:
  CustomerTable:
    Type: AWS::DynamoDB::Table
    DeletionPolicy: Retain
    UpdateReplacePolicy: Retain
    Properties:
      TableName: customers
      BillingMode: PAY_PER_REQUEST
      DeletionProtectionEnabled: true
      PointInTimeRecoverySpecification:
        PointInTimeRecoveryEnabled: true
      AttributeDefinitions:
        - AttributeName: customerId
          AttributeType: S
      KeySchema:
        - AttributeName: customerId
          KeyType: HASH
`,
    explain: {
      point: "DeletionPolicy はスタックの削除(またはテンプレートからリソースを外したとき)の扱い、UpdateReplacePolicy は更新でリソースが置き換えられるときの古いリソースの扱いです。どちらも既定は Delete なので、データを持つリソースには両方に Retain(RDS などは Snapshot も可)を付けます。削除保護は、コンソール・CLI・CloudFormation のどこからの DeleteTable も止めます。",
      compare: "TableName のような名前を固定していると、置き換えのときに同じ名前の新しいテーブルを作れず更新が失敗します(古いテーブルを Retain で残す場合も同じ)。置き換えが必要な変更は、変更セットで Replacement: True を事前に確認し、新しい名前のテーブルへデータを移す計画を立てます。スタックポリシーで更新自体を禁止する方法もあります。",
      pitfalls: ["DeletionPolicy だけを付ける → 更新による置き換えでは古いテーブルが消える", "DeletionPolicy を Properties の中に書く → 不明なプロパティのエラー", "DynamoDB に DeletionPolicy: Snapshot を指定する → 対応していない"],
    },
    references: [R.replace, R.deletion, R.ddb, R.pitr], reviewedAt: "2026-12-11", contentVersion: 1,
  },
];
