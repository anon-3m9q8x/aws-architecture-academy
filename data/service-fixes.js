// サービス知識問題の査読による修正(tools/build-service-questions.mjs が生成の最後に当てる)。
// replace: 全問の文面の置き換え(誤選択肢の選び方に影響させないため図鑑本体ではなくここで直す)。svc: そのサービスの全問の解説に追記する「※現在の状況」。q: 問題ごとの修正(p 問題文 / o 誤答の差し替え {番号: サービス名} / note 追記)。
export default {
 "replace": [["アクティブ化より前の使用量には適用されない(過去分を整理したいならコストカテゴリ)", "既定ではアクティブ化以降の使用量に適用され、過去分はバックフィルで最大 12 か月さかのぼって適用できる(タグの無いコストや表記ゆれの整理はコストカテゴリ)"], ["最大 12 か月の予測", "最大 18 か月の予測"], ["アクティブ化より前の使用量には基本的に反映されません", "既定ではアクティブ化以降の使用量に反映され、過去分はバックフィルで最大 12 か月さかのぼって反映できます"], ["クラウド向けに設計されたクラウド向けRDBを使う", "クラウド向けに設計された、高性能・高可用性のRDB(MySQL／PostgreSQL互換)を使う"]],
 "svc": {
  "apprunner": "※現在の状況：AWS App Runner は 2026 年 4 月 30 日をもって新規顧客の受付を終了しました（既存の利用者は新しいリソースの作成を含め継続利用できますが、新機能の追加は予定されていません）。AWS は移行先として Amazon ECS Express Mode を推奨しています。",
  "timestream": "※現在の状況：Timestream for LiveAnalytics は 2025 年 6 月 20 日に新規顧客の受付を終了し、既存顧客のみが利用できます。新規の時系列ワークロードには Timestream for InfluxDB が推奨されています。",
  "natgw": "※現在の状況：2025 年 11 月から NAT ゲートウェイのリージョン可用性モードが提供され、パブリックサブネットを用意せずに作成でき、ワークロードのある AZ へ自動で拡張されます。パブリックサブネットに置き AZ ごとに配置するのは、従来のゾーン型の場合です。",
  "securityhub": "※現在の状況：2025 年 12 月から Security Hub は GuardDuty・Inspector・Macie などの検出結果を相関分析してリスクを優先付けする統合サービスとなり、従来のセキュリティ標準への準拠チェックは Security Hub CSPM（旧 Security Hub）の機能として提供されています。",
  "shield": "※現在の状況：Shield Advanced の DDoS 対応チームは、現在は Shield Response Team（SRT）という名称です（旧称 DDoS Response Team（DRT））。",
  "kms": "※現在の状況：「カスタマーマスターキー（CMK）」は 2021 年に「KMS キー」へ名称が変わり、利用者が管理するものは「カスタマー管理キー」と呼ばれます。",
  "codecatalyst": "※現在の状況：Amazon CodeCatalyst は 2025-11-07 に新規顧客の受付を終了しました（既存の利用者は継続利用可、新しいスペースの作成は不可）。新規には CodePipeline・CodeBuild・CodeDeploy・CodeArtifact などの組み合わせが案内されています。",
  "iotfleetwise": "※現在の状況：AWS IoT FleetWise は 2026 年 4 月 30 日から新規顧客の受付を終了しています。既存顧客は引き続き利用できますが、新機能の追加は行われません。",
  "workspaces": "※現在の状況：AppStream 2.0 は Amazon WorkSpaces Applications に名称が変わっています。",
  "dataexports": "※現在の状況：Amazon QuickSight は Amazon Quick(Amazon Quick Suite の BI 機能)に名称が変わっています。",
  "managedblockchain": "※現在の状況：Amazon Managed Blockchain は 2026 年 10 月 29 日に新規顧客の受付を終了しました。既存顧客も 2027 年 9 月 29 日以降は利用できなくなり、Hyperledger Fabric の移行先として EC2 や EKS 上での自己管理などが案内されています。"
 },
 "q": {
  "SVC-eks-purpose": {
   "o": {
    "0": "Lightsail"
   }
  },
  "SVC-dynamodb-purpose": {
   "p": "「どんな規模でも 1 桁ミリ秒で応答する、サーバーレスのキー・バリュー型 NoSQL を使う」ためのサービスはどれですか。"
  },
  "SVC-route53-variant5": {
   "note": "※現在の状況：Route 53 Application Recovery Controller は Amazon Application Recovery Controller (ARC) に名称が変わり、独立したサービス名で提供されています。準備状況の確認（readiness check）は新規受付を終了しており、AWS はリージョン切り替え（Region switch）への移行を推奨しています。"
  },
  "SVC-rdsproxy-not": {
   "p": "RDS Proxy と紛らわしい場面です。「頻繁に読むデータをメモリにキャッシュして読み取りを速くしたい」に使うサービスはどれですか。"
  },
  "SVC-codepipeline-purpose": {
   "o": {
    "1": "Textract"
   }
  },
  "SVC-lex-purpose": {
   "o": {
    "3": "Inspector"
   }
  }
 }
};
