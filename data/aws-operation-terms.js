import { DMS_OPERATION_TERMS, DMS_SETTINGS_FOR_QUESTION } from "./dms-operation-terms.js";

// Operations use AWS's exact identifiers. Word meanings are specific to the operation.
const s3 = "https://docs.aws.amazon.com/AmazonS3/latest/userguide/";
const sqs = "https://docs.aws.amazon.com/AWSSimpleQueueService/latest/APIReference/";

export const AWS_OPERATION_TERMS = [
  ...DMS_OPERATION_TERMS,
  {
    id: "aws-operation-zonal-autoshift",
    term: "ゾーンオートシフト",
    aliases: ["Zonal autoshift", "ゾーン自動シフト"],
    kind: "Amazon ARC の可用性機能",
    words: [["Zonal", "アベイラビリティーゾーン（AZ）単位の"], ["Auto", "自動で"], ["Shift", "トラフィックを移す"]],
    services: ["nlb", "asg"],
    short: "AWSがAZの障害を検知した際に、有効化したリソースのトラフィックを影響のあるAZから自動で退避させる",
    body: "Amazon Application Recovery Controller（ARC）がAWS側の障害情報に基づいてシフトを開始し、不要になれば終了します。運用者が開始する手動ゾーンシフトとは、開始の判断を誰が行うかが異なります。シフトの対象はリージョン内のAZです。大阪など別リージョンへの切り替えはリージョン間の災害対策として別に設計します。",
    example: "この設問では、東京の3つのAZのうち1つからNLBのトラフィックを退避させます。残る2つのAZでピーク負荷を処理できるよう、EC2の台数と処理能力を平常時から確保します。ARCを有効にするだけでは、残りのAZに処理能力が追加されるわけではありません。",
    exam: "有効化には練習実行の設定が必要です。ARCはおおむね週1回、1つのAZからトラフィックを退避させて確認します。結果アラームは必須で、練習中に決済APIのエラー率や応答時間が悪化すれば練習を失敗として終了します。ブロックアラームは任意で、障害対応中や月末の高負荷時に練習の開始を抑えます。結果アラームは「退避に耐えられたか」、ブロックアラームは「今、練習してよいか」を判断するために使います。これらは練習用で、本番の自動退避を開始するトリガーはAWS側の判断です。",
    source: "https://docs.aws.amazon.com/r53recovery/latest/dg/arc-zonal-autoshift.considerations.html",
  },
  {
    term: "AbortIncompleteMultipartUpload",
    kind: "S3 ライフサイクル設定",
    words: [["Abort", "中止する"], ["Incomplete", "完了していない"], ["Multipart", "複数のパートに分割した"], ["Upload", "アップロード"]],
    services: ["s3"],
    short: "開始から指定日数が経過した未完了のアップロードを中止し、残ったパートを削除する",
    body: "DaysAfterInitiation はアップロードを開始した日から数えます。指定日数を経過しても完了していないマルチパートアップロードが対象です。完了済みオブジェクトはこの設定では削除されません。",
    exam: "アップロードが中断され、一覧にはオブジェクトがないのにパートの保管料金が発生する場合に使います。特定のアップロードを手動で中止する場合は AbortMultipartUpload API を使います。",
    config: { AbortIncompleteMultipartUpload: { DaysAfterInitiation: 7 } },
    source: s3 + "mpu-abort-incomplete-mpu-lifecycle-config.html",
  },
  {
    term: "NoncurrentVersionExpiration",
    kind: "S3 ライフサイクル設定",
    words: [["Noncurrent", "現行ではない（現在版ではない）"], ["Version", "オブジェクトの版"], ["Expiration", "期限切れ・失効"]],
    services: ["s3"],
    short: "バージョニングされたオブジェクトの古い版を、指定日数の経過後に完全削除する",
    body: "NoncurrentDays はその版が現在版ではなくなった時点から数えます。上書きや削除マーカーの追加で非現行になった版が対象です。失効処理で削除された版は復元できません。",
    exam: "古い版を30日間復元できるようにし、それ以降の保管量を減らす場合などに使います。現在版の失効は Expiration で設定します。",
    config: { NoncurrentVersionExpiration: { NoncurrentDays: 30 } },
    source: s3 + "intro-lifecycle-rules.html",
  },
  {
    term: "DaysAfterInitiation",
    kind: "S3 ライフサイクル設定",
    words: [["Days", "日数"], ["After", "〜の後"], ["Initiation", "アップロードの開始"]],
    services: ["s3"],
    short: "マルチパートアップロードの開始から中止対象になるまでの日数",
    body: "AbortIncompleteMultipartUpload の子要素です。各パートが最後に送信された時刻ではなく、マルチパートアップロードを開始した時点から数えます。",
    source: s3 + "mpu-abort-incomplete-mpu-lifecycle-config.html",
  },
  {
    term: "NoncurrentDays",
    kind: "S3 ライフサイクル設定",
    words: [["Noncurrent", "現行ではない"], ["Days", "日数"]],
    services: ["s3"],
    short: "オブジェクトの版が非現行になってからの経過日数",
    body: "NoncurrentVersionExpiration や NoncurrentVersionTransition の条件に使います。版が作成された時点ではなく、後継の版が作られ、その版が現行でなくなった時点が起点です。",
    source: s3 + "intro-lifecycle-rules.html",
  },
  {
    term: "ExpiredObjectDeleteMarker",
    kind: "S3 ライフサイクル設定",
    words: [["Expired", "期限切れの"], ["Object", "オブジェクト"], ["Delete", "削除"], ["Marker", "目印"]],
    services: ["s3"],
    short: "ほかの版が残っていないオブジェクトの削除マーカーを片付ける",
    body: "Expiration の子要素に true を設定します。実データの版が残っている場合、この設定でその版が削除されることはありません。同じ Expiration に Days や Date と一緒には指定できません。",
    config: { Expiration: { ExpiredObjectDeleteMarker: true } },
    source: s3 + "ManagingDelMarkers.html",
  },
  {
    term: "AbortMultipartUpload",
    kind: "S3 API 操作",
    words: [["Abort", "中止する"], ["Multipart", "複数のパートに分割した"], ["Upload", "アップロード"]],
    services: ["s3"],
    short: "指定したアップロードIDのマルチパートアップロードを中止する",
    body: "バケット、オブジェクトキー、アップロードIDを指定します。このAPIは指定したアップロードを中止します。バケット全体の自動クリーンアップには AbortIncompleteMultipartUpload を使います。",
    example: "AWS CLI では aws s3api abort-multipart-upload に --bucket、--key、--upload-id を渡します。",
    source: "https://docs.aws.amazon.com/AmazonS3/latest/API/API_AbortMultipartUpload.html",
  },
  {
    term: "ReportBatchItemFailures",
    kind: "Lambda イベントソース設定",
    words: [["Report", "報告する"], ["Batch", "まとめて受け取った一組"], ["Item", "バッチ内の個別項目"], ["Failures", "失敗"]],
    services: ["lambda", "sqs"],
    short: "失敗した項目を個別に返す部分バッチ応答を有効にする",
    body: "SQS を処理するイベントソースマッピングの FunctionResponseTypes に指定します。関数は失敗項目のメッセージIDを batchItemFailures に返します。FIFOで順序を保つには、最初の失敗で処理を止め、未処理項目も返します。SQS の再配信に備え、処理は冪等にします。",
    config: { FunctionResponseTypes: ["ReportBatchItemFailures"] },
    source: "https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-errorhandling.html",
  },
  {
    term: "ChangeMessageVisibility",
    kind: "SQS API 操作",
    words: [["Change", "変更する"], ["Message", "メッセージ"], ["Visibility", "受信できる状態・可視性"]],
    services: ["sqs"],
    short: "受信済みメッセージが再び受信可能になるまでの時間を変更する",
    body: "受信時に返された ReceiptHandle を指定します。新しい可視性タイムアウトはこのAPIを呼び出した時点から数えます。処理終了後にメッセージを取り除く操作は DeleteMessage です。",
    source: sqs + "API_ChangeMessageVisibility.html",
  },
  {
    term: "DeleteMessage",
    kind: "SQS API 操作",
    words: [["Delete", "削除する"], ["Message", "メッセージ"]],
    services: ["sqs"],
    short: "処理済みメッセージをキューから削除する",
    body: "MessageId ではなく、最新の受信で取得した ReceiptHandle を指定します。通常は業務処理が成功した後に呼び出します。標準キューでは削除や受信の前後で重複配信があり得るので、処理も冪等にします。",
    source: sqs + "API_DeleteMessage.html",
  },
  {
    term: "TransactWriteItems",
    kind: "DynamoDB API 操作",
    words: [["Transact", "トランザクションとしてまとめる"], ["Write", "書き込む"], ["Items", "項目"]],
    services: ["dynamodb"],
    short: "複数項目への操作をまとめて、全成功または全失敗にする",
    body: "Put、Update、Delete、ConditionCheck を一つのトランザクションにまとめられます。同じアカウント・リージョン内を対象に、いずれかの条件を満たさなければ全体が失敗します。",
    exam: "二つの項目を常に同時更新する要件では、全体の原子性を提供しない BatchWriteItem と区別します。",
    source: "https://docs.aws.amazon.com/amazondynamodb/latest/APIReference/API_TransactWriteItems.html",
  },
].map((operation) => ({
  id: `aws-operation-${operation.term.toLowerCase()}`,
  cat: "AWS 操作・設定",
  ...operation,
}));

const settingsForQuestion = new Map([
  ...DMS_SETTINGS_FOR_QUESTION,
  ["SAA-C03-208", ["NoncurrentVersionExpiration"]],
  ["SAA-C03-209", ["AbortIncompleteMultipartUpload"]],
  ["SAP-C03-158", ["NoncurrentVersionExpiration", "AbortIncompleteMultipartUpload"]],
  ["SOA-C03-100", ["NoncurrentVersionExpiration"]],
  ["SOA-C03-320", ["AbortIncompleteMultipartUpload"]],
]);
const byName = new Map(AWS_OPERATION_TERMS.map((operation) => [operation.term, operation.id]));

export function relatedOperationIds(questionId, sourceIds = []) {
  return [...new Set([questionId, ...sourceIds].flatMap(id =>
    (settingsForQuestion.get(id) || []).map(name => byName.get(name))))];
}
