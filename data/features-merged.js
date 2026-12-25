// 「主な機能」のうち、同じ内容が「種類・発展形・関連機能」にあるもの。画面には種類・発展形だけを出す。
// サービス ID → { 主な機能の番号(0 から): 種類・発展形の番号(0 から) }。行末は対象の主な機能の名前。
export const FEATURES_MERGED = {
  apprunner: {0: 0, 1: 1}, // ソースかイメージから自動デプロイ / 自動スケール
  asg: {0: 0, 1: 2}, // 負荷に応じてEC2を自動増減 / ヘルスチェックで異常台数を置換
  batch: {0: 1, 1: 0, 2: 2}, // ジョブキューで管理 / EC2/スポット/Fargateで実行 / 大量の並列処理
  ec2: {1: 0}, // インスタンスタイプでCPU/メモリを選択
  imagebuilder: {0: 1, 1: 0, 2: 2}, // レシピとコンポーネントでビルド手順を定義 / テストと検証を自動実行 / 複数リージョン・アカウントへ配布
  ecs: {0: 3, 1: 0}, // Dockerコンテナの実行・管理 / Fargateならサーバー管理不要
  eks: {1: 0, 2: 2}, // EC2ノード/Fargateで実行 / IAMロール(IRSA)でPodの権限を制御
  beanstalk: {2: 2}, // ローリング/Blue-Greenデプロイ
  evs: {0: 0, 2: 1}, // VCF を EC2 ベアメタルにデプロイ / 既存の VCF ライセンスを持ち込み
  fargate: {0: 0}, // ECS/EKSで利用
  lightsail: {0: 0, 2: 3}, // 月額固定のバンドルプラン / VPC ピアリングで他の AWS サービスと接続
  localzones: {0: 0}, // 親リージョンの VPC を拡張
  outposts: {0: 0}, // オンプレミスで EC2・EBS・ECS・RDS などを実行
  pcs: {0: 0, 1: 1}, // マネージド Slurm / EC2 のコンピューティングノードグループ
  parallelcluster: {0: 1, 2: 2, 3: 2}, // Slurm スケジューラー / FSx for Lustre などの共有ストレージ / EFA による高速ノード間通信
  res: {0: 0, 1: 1, 2: 1}, // 仮想デスクトップ(DCV) / プロジェクト単位の権限とコスト管理 / 共有ファイルシステム
  sar: {1: 0}, // 組織内やパブリックで共有
  wavelength: {0: 0, 1: 1}, // Wavelength ゾーンに EC2 を配置 / キャリアゲートウェイで 5G 網と接続
  backup: {0: 0, 2: 2}, // バックアップの一元管理 / クロスリージョン/アカウントコピー
  dlm: {0: 0, 1: 0, 2: 2}, // タグベースの対象選択 / スケジュールと保持ルール / クロスリージョン / クロスアカウントのコピー
  ebs: {0: 0, 1: 7, 2: 1}, // EC2用のブロックストレージ（単一AZ／Multi-AZ） / スナップショットで他AZ/リージョンへ複製 / gp3/io2などボリュームタイプを選択
  efs: {2: 1}, // 複数AZに冗長保存
  edrs: {0: 0, 1: 1, 2: 1}, // ブロックレベルの継続レプリケーション / ドリル(復旧訓練)を随時実施 / フェイルバックに対応
  filecache: {0: 0, 2: 1}, // S3・NFS をリンク / 遅延読み込み
  fsx: {1: 0, 2: 1}, // SMB共有はFSx for Windows / HPCはFSx for Lustre
  s3: {1: 0, 2: 7, 3: 5}, // ストレージクラスで階層化 / バージョニング・レプリケーション・暗号化 / Object Lock(WORM)の保持モード
  glacier: {0: 0, 2: 3}, // Instant/Flexible/Deep Archive / 取り出し時間で選択
  s3tables: {0: 0, 1: 1, 2: 2}, // テーブルバケット / Iceberg のマネージド保守 / 分析サービスからクエリ
  storagegw: {1: 0}, // ファイル/ボリューム/テープの3種
  aurora: {2: 3}, // Global Databaseでリージョン間複製
  auroradsql: {1: 1}, // マルチリージョンのアクティブ-アクティブ
  documentdb: {1: 0, 2: 2}, // 6 コピーの共有ストレージ / Global Clusters
  dynamodb: {2: 3}, // Streams・TTL・グローバルテーブル
  dax: {2: 1}, // DAX対応クライアントを使用する。VPC内の到達性、認証、利用するAPIの対応状況も確認する
  elasticache: {0: 0}, // インメモリキャッシュ(Redis/Memcached)
  keyspaces: {1: 0, 2: 2}, // オンデマンド／プロビジョニング / マルチリージョンレプリケーション
  memorydb: {1: 0, 2: 2}, // マルチ AZ トランザクションログ / ベクトル検索
  neptune: {1: 0, 2: 1}, // Gremlin/SPARQL対応 / Multi-AZ構成
  oracledbaws: {0: 0, 1: 0, 2: 1}, // Exadata Database Service / Autonomous Database / ODB ネットワークで VPC と接続
  rds: {1: 0, 2: 2}, // Multi-AZで自動フェイルオーバー / リードレプリカで読み取り分散
  rdsproxy: {1: 0, 2: 1, 3: 2}, // 接続をプールして多重化し、DBの接続数の急増を抑える / フェイルオーバー時にもアプリの接続を維持し、切り替え時間を短縮 / IAM認証・Secrets Managerの認証情報を利用できる
  redshift: {2: 1}, // Spectrumで直接S3をクエリ
  timestream: {1: 1}, // 自動で階層化
  alb: {0: 0, 1: 4, 2: 7}, // HTTP/HTTPSのL7負荷分散 / パス/ホストベースルーティング / WAF・Cognito認証と連携
  apigw: {0: 0, 2: 3}, // REST/HTTP/WebSocket APIの公開 / Cognito等で認証
  arc: {0: 0, 1: 2, 2: 3}, // ルーティングコントロール(Route 53 と連携) / ゾーンシフト / ゾーンオートシフト / リージョン切り替え(Region switch)の計画
  clientvpn: {0: 0, 1: 1, 2: 2}, // 相互証明書・AD・SAML 認証 / 承認ルールとセキュリティグループ / スプリットトンネル
  cloudmap: {0: 1, 2: 2}, // DNS／API によるサービス検出 / ECS サービスディスカバリー
  cloudwan: {0: 1, 2: 2}, // コアネットワークとセグメント / VPC・VPN・Direct Connect・SD-WAN を統合
  cloudfront: {1: 0, 2: 1}, // OACでS3を非公開化 / 署名付きURL・WAF連携
  dx: {0: 0, 1: 0, 2: 6}, // オンプレとの専用線接続 / 安定した帯域・低遅延 / 冗長化+VPNバックアップが定番
  gwlb: {0: 0, 1: 1}, // L3 で透過的に転送 / GWLB エンドポイント(PrivateLink)
  globalacc: {0: 1}, // エニーキャストIPで最寄りのエッジへ
  lambdaedge: {1: 0}, // ビューワーリクエスト/レスポンス、オリジンリクエスト/レスポンスのイベントで起動
  natgw: {0: 0, 2: 1}, // プライベートサブネットの外向き通信 / AZごとに配置して冗長化
  networkfirewall: {0: 0, 1: 0, 2: 2}, // ステートフル/ステートレス検査 / IPSとドメインフィルタ / VPC境界で防御
  nlb: {1: 0, 2: 5}, // AZごとに固定IP(EIP)が使える / PrivateLinkの前段に利用
  route53: {1: 0, 2: 2}, // フェイルオーバー/加重/レイテンシー等のルーティング / ヘルスチェック・Aliasレコード
  r53resolver: {0: 0, 1: 1, 2: 2}, // インバウンドエンドポイント / アウトバウンドエンドポイントと転送ルール / DNS Firewall
  rtbfabric: {0: 0}, // パートナー間のプライベート接続
  vpn: {0: 0, 1: 0, 2: 0}, // インターネット経由のIPsec VPN / 短期間で構築可能 / 2本のトンネルで冗長化
  tgw: {0: 0, 1: 1}, // 多数のVPC/オンプレを集約するハブ / ルートテーブルで経路を分離
  verifiedaccess: {0: 2, 1: 0, 2: 3}, // Cedar ポリシーで評価 / IdP・デバイス管理と連携 / アクセスログ
  vpc: {1: 0, 2: 2}, // サブネット・ルートテーブル・IGW/NAT / SG・NACL・フローログ
  ipam: {0: 0, 1: 0, 2: 1}, // アドレスプールの階層管理 / VPC 作成時の自動割り当て / コンプライアンス監視
  vpclattice: {0: 0, 1: 2, 2: 1}, // サービスネットワーク / IAM 認証ポリシー / EC2・ECS・EKS・Lambda をターゲットに
  vpce: {1: 0, 2: 1}, // ゲートウェイ型(S3/DynamoDB) / インターフェース型(PrivateLink)
  vpcpeer: {0: 0, 1: 0, 2: 1}, // 2つのVPCを1対1で接続 / リージョン間・アカウント間も可 / CIDR重複不可・推移的ルーティング不可
  acm: {0: 0, 1: 0, 2: 2}, // SSL/TLS証明書の発行・管理 / 自動更新 / ALB/CloudFront/API Gatewayに適用
  artifact: {0: 0, 1: 1}, // コンプライアンスレポート / 契約の管理
  auditmanager: {0: 0, 1: 1, 2: 2}, // フレームワーク(CIS・PCI など) / 証拠の自動収集 / 評価レポート
  cloudhsm: {0: 0, 1: 0, 2: 2}, // FIPS 140-3 Level 3 / 顧客が鍵を完全管理 / KMSのカスタムキーストアに利用
  cognito: {0: 0, 1: 1, 2: 2}, // ユーザープール=認証(サインイン) / IDプール=AWS一時認証情報 / ソーシャル/SAML連携・MFA
  continuum: {0: 1, 1: 0, 2: 0}, // ペネトレーションテスト(旧 Security Agent) / コードスキャン / 隔離環境での悪用可能性の検証
  controltower: {0: 0, 1: 1, 2: 2}, // マルチアカウント環境の自動構築 / ガードレール(予防/検出) / アカウントファクトリー
  detective: {0: 0, 1: 1}, // 行動グラフ / 検出結果のグループ化
  directory: {0: 0, 1: 1, 2: 0}, // Managed Microsoft AD / AD Connector / オンプレADと連携
  fwm: {0: 2, 1: 0, 2: 2}, // 組織全体や特定OUを対象に、追加アカウントにもセキュリティポリシー(セキュリティ上のルール)を自動適用・伝播できる / WAFルール・Shield Advanced・セキュリティグループ・Network Firewall・DNS Firewallなどのポリシーを一元管理 / Organizationsと連携し、新規アカウントにも自動で適用
  guardduty: {0: 0, 1: 0, 2: 0}, // ログから脅威を自動検知 / CloudTrail/VPCフローログ/DNSログを分析 / 有効化のみでエージェント不要
  iam: {0: 0, 2: 3}, // ユーザー/ロール/ポリシー管理 / ロールで一時認証情報を付与
  accessanalyzer: {0: 0, 1: 1, 2: 2}, // 外部アクセスの検出 / 未使用のアクセスの検出 / ポリシーの検証と生成
  sso: {1: 1, 2: 0}, // 外部IdP(AD/SAML)と連携 / 権限セットでアカウント権限を一括管理
  inspector: {0: 0, 1: 0, 2: 4}, // EC2/ECR/Lambdaをスキャン / CVEを検出 / Security Hubへ集約
  kms: {1: 2, 2: 6}, // エンベロープ暗号化 / キーポリシーと監査ログ
  macie: {0: 0, 1: 2, 2: 2}, // 個人情報(PII)を検出 / S3バケットを評価 / 結果をEventBridgeへ
  orgs: {1: 5, 2: 1}, // OUで階層化・一括請求 / SCPで権限の上限を設定
  paymentcrypto: {1: 0, 2: 1}, // 決済向けの鍵管理 / API で暗号処理
  privateca: {0: 0, 1: 2, 2: 3}, // ルート／下位 CA / 失効管理(CRL・OCSP) / ACM と連携
  ram: {0: 0, 1: 2, 2: 3}, // リソース共有 / Organizations との統合 / 共有先の権限は共有元が管理
  secrets: {1: 0}, // 自動ローテーション(Lambda)
  securityhub: {0: 1, 1: 0, 2: 1}, // GuardDuty/Inspector等を集約 / コンプライアンスチェック / 複数アカウントを統合
  sir: {0: 0, 1: 1, 2: 2}, // GuardDuty などの検出結果の自動トリアージ / ケース管理 / AWS の専門チームへの連絡
  securitylake: {0: 0, 1: 0, 2: 2}, // OCSF への正規化 / S3 データレイク / サブスクライバーへの提供
  shield: {0: 0, 1: 1, 2: 1}, // DDoS防御(Standardは自動・無料) / Advancedは追加防御とSRTサポート / コスト保護
  signer: {1: 0, 2: 1}, // Lambda のコード署名設定 / コンテナイメージの署名(Notation)
  sts: {0: 0, 1: 1}, // AssumeRole / AssumeRoleWithWebIdentity／SAML
  verifiedpermissions: {0: 0, 1: 0, 2: 2}, // Cedar ポリシー / ポリシーストア / Cognito トークンとの統合
  waf: {0: 0, 1: 1, 2: 0}, // L7のWebアプリ防御 / SQLi/XSS対策・レートベースルール / ALB/CloudFront/API Gatewayに付与
  mq: {0: 0, 1: 0, 2: 1}, // ActiveMQ/RabbitMQのマネージド / 既存のMQTT/AMQP/JMSアプリを移行 / Multi-AZでの高可用
  appflow: {0: 1, 1: 2, 2: 2}, // スケジュール・イベント起動 / マッピングと変換 / PrivateLink 対応
  appsync: {0: 1, 1: 0, 2: 2}, // GraphQLとリアルタイム購読 / DynamoDB/Lambdaに接続 / Cognito認証
  b2bi: {0: 0, 1: 1}, // X12 EDI の変換 / 取引先ごとの設定
  eventbridge: {0: 1, 1: 0, 2: 3}, // イベントをルールで振り分け / AWS/SaaSのイベントを受信 / スケジュール実行(cron)
  mwaa: {0: 0, 1: 0, 2: 1}, // Airflow 互換 / S3 に DAG を配置 / 自動スケール
  ses: {2: 2}, // 送信評価の管理
  sns: {0: 0, 1: 0, 2: 3}, // Pub/Subで通知を配信 / Email/SMS/SQS/Lambdaへ送信 / SQSとのファンアウト
  sqs: {1: 1, 2: 3}, // 標準とFIFO(順序保証) / DLQ・可視性タイムアウト
  stepfn: {1: 1}, // 順次/並列/分岐/リトライ
  swf: {0: 0}, // ディサイダーとアクティビティワーカー
  athena: {2: 0}, // Parquet/パーティションでコスト削減
  glue: {0: 1, 1: 0, 2: 0}, // サーバーレスのETLジョブ / データカタログでスキーマを管理 / クローラーでスキーマ自動検出
  quicksight: {1: 0, 2: 2}, // SPICEで高速化 / アプリへの埋め込み
  cleanrooms: {0: 0, 1: 1, 2: 0}, // 分析ルール / 差分プライバシー / コラボレーション
  dataexchange: {1: 0}, // S3・Redshift への配信
  firehose: {0: 0, 1: 2}, // ストリームをS3/Redshift/OpenSearchへ自動配信 / Lambdaでデータ変換
  datazone: {0: 0, 1: 1}, // ビジネスデータカタログ / サブスクリプションと承認
  emr: {1: 1, 2: 3}, // スポットでコスト削減 / S3をデータレイクに利用
  entityresolution: {0: 0, 1: 0}, // ルールベース／ML の照合 / データプロバイダー連携
  databrew: {0: 0, 1: 1, 2: 1}, // レシピ / データプロファイル / ジョブのスケジュール
  kinesis: {0: 0, 1: 3, 2: 0}, // ストリームデータの収集・保持 / シャードで並列処理・順序保証 / 複数コンシューマーとリプレイが可能
  lakeformation: {0: 0, 1: 0, 2: 2}, // S3データレイクの権限管理 / 列/行レベルの制御 / Glueカタログと連携
  flink: {0: 3, 1: 2, 2: 1}, // Flink の自動スケール / スナップショット / Studio ノートブック
  account: {0: 0, 1: 1, 2: 2}, // 代替連絡先(請求・運用・セキュリティ) / オプトインリージョンの有効化・無効化 / 組織からの一括管理
  appconfig: {0: 1, 1: 3, 2: 3}, // 機能フラグ / 段階的デプロイ戦略 / アラームで自動ロールバック
  config: {0: 0, 1: 1, 2: 2}, // リソース構成の変更を記録 / ルールで準拠状況を評価 / 自動修復(SSM Automation)
  health: {0: 0, 1: 2, 2: 1}, // Health ダッシュボード / 組織全体のビュー / EventBridge へのイベント
  cfn: {2: 0}, // StackSets・ドリフト検出
  cloudshell: {1: 0, 2: 1}, // 永続ホームディレクトリ / VPC 環境
  cloudtrail: {2: 1}, // 組織トレイルで全アカウント対象
  cloudwatch: {2: 1}, // アラームでScaling/SNSと連携
  cwlogs: {1: 2, 2: 0}, // Logs Insights のクエリ / メトリクスフィルターとサブスクリプション
  computeoptimizer: {0: 0}, // ライトサイジングの推奨
  ecr: {1: 2, 2: 5}, // イメージスキャンで脆弱性検出 / ライフサイクルで古いイメージ削除
  fis: {0: 0, 1: 1, 2: 2}, // 実験テンプレート / 停止条件(CloudWatch アラーム) / AZ 障害のシナリオ
  idr: {0: 0, 1: 1}, // 事前の監視設計(ランブック) / プロアクティブな監視
  licensemanager: {0: 0, 2: 1}, // ライセンス構成ルール / Dedicated Host の管理
  mgrafana: {0: 0, 1: 2, 2: 0}, // Grafanaをフルマネージドで提供するサービス / CloudWatch・X-Ray・Timestream・OpenSearchなどをデータソースにして可視化 / サーバーの構築・パッチ適用などの運用が不要
  prometheus: {0: 0, 1: 0, 2: 2}, // PromQL / リモート書き込み / アラートマネージャー
  ams: {2: 1}, // 変更管理
  devopsagent: {0: 1, 2: 2}, // 根本原因の調査 / 緩和策と予防策の提案
  qchat: {0: 1, 1: 2, 2: 2}, // SNS 経由の通知 / チャットからの CLI 実行 / ガードレールポリシー
  resiliencehub: {0: 0, 1: 1, 2: 1}, // 回復力ポリシー(RTO/RPO) / 評価と推奨 / FIS 実験の提案
  resourceexplorer: {0: 0, 1: 1}, // リージョン横断のインデックス / 組織全体の検索
  resourcegroups: {0: 0, 1: 2}, // タグベースのグループ / Tag Editor
  servicecatalog: {0: 0, 1: 2, 2: 0}, // CloudFormationテンプレートを配布 / ガバナンスの統制 / セルフサービス提供
  servicequotas: {0: 0, 1: 0, 2: 1}, // クォータの一覧 / 引き上げリクエスト / CloudWatch アラーム
  ssm: {0: 0, 1: 3, 2: 5}, // Session Managerで踏み台なし接続 / Patch Managerでパッチ適用 / Parameter Store・Automation
  tnb: {0: 1, 1: 2, 2: 1}, // ETSI / TOSCA のネットワーク記述 / ネットワーク機能のライフサイクル管理 / EKS・VPC などのインフラを自動作成
  trustedadvisor: {0: 0, 1: 0, 2: 1}, // コスト/セキュリティ/耐障害性等の自動チェック / ベストプラクティスの推奨事項 / 全チェックはBusiness Support+以上
  usernotifications: {0: 0, 1: 0, 2: 1, 3: 1}, // 通知の設定を集中管理 / EventBridge のルールに基づく通知 / コンソール内の通知センター / メール・チャット・モバイル配信
  waagent: {1: 1, 2: 2}, // CLI / IaC による修正案 / CloudFormation・Terraform のデプロイ前レビュー
  watool: {0: 0, 1: 1, 2: 0}, // 6 つの柱の質問 / レンズ / 改善計画
  amplify: {0: 0, 1: 2}, // Git 連携のホスティング / 認証・データ・ストレージのバックエンド
  cdk: {0: 0, 1: 1, 2: 1}, // コンストラクト / cdk synth / deploy / CloudFormation に変換
  cloudcontrol: {0: 0, 2: 1}, // 共通の CRUDL API / Terraform などのツールが利用
  codeartifact: {1: 1, 2: 2}, // 上流リポジトリのプロキシ / IAM による制御
  codebuild: {1: 0, 2: 5}, // buildspec.ymlで手順定義 / テスト・成果物出力
  codecatalyst: {0: 0, 1: 1, 2: 2}, // ブループリント / ワークフロー(CI/CD) / Dev Environments
  codedeploy: {0: 0, 1: 2, 2: 5}, // EC2/Lambda/ECSへ自動デプロイ / In-place・Blue/Green / アラームで自動ロールバック
  codepipeline: {0: 0, 1: 1, 2: 0}, // CI/CDの流れを自動化 / ソース→ビルド→デプロイ / 承認アクションを挿入可能
  devicefarm: {0: 0, 1: 1, 2: 2}, // 実機での自動テスト / リモートアクセス / ブラウザテスト
  infracomposer: {0: 0, 2: 1}, // ビジュアルキャンバス / IDE 拡張
  kiro: {0: 0, 1: 1, 2: 3, 3: 3}, // スペック駆動開発(要件・設計・タスク) / エージェントフック / MCP サーバー連携 / IDE と CLI
  qdeveloper: {0: 0, 1: 3, 2: 2}, // IDE でのコード提案 / セキュリティスキャン / コードの変換(言語・バージョン)
  sam: {0: 0, 1: 2, 2: 4}, // Transform: AWS::Serverless / sam local でテスト / 段階的デプロイ
  xray: {0: 0, 1: 1, 2: 0, 3: 4}, // 分散アプリのリクエストをトレース / サービスマップで依存関係を可視化 / レイテンシーのボトルネックを特定 / 計装は OpenTelemetry(ADOT)を推奨(X-Ray SDK はメンテナンスモード)
  bluegreen: {1: 0, 3: 2}, // トラフィックの切り替え(ロードバランサー・DNS) / AWS のサービスごとの実現方法
  app2container: {0: 0, 1: 0, 2: 1}, // アプリの検出と解析 / Dockerfile とイメージの作成 / ECS / EKS 用の定義とパイプラインの生成
  ads: {0: 0, 1: 0, 2: 2}, // エージェント／エージェントレス収集 / 依存関係の把握 / Migration Hub へ連携
  transform: {0: 0, 1: 2, 2: 1}, // VMware の移行計画 / .NET の移植 / メインフレームの分析
  mgn: {1: 0, 2: 1}, // 継続的なブロックレベルレプリケーション / 切替前にテスト起動
  dtt: {0: 0, 1: 0, 2: 1}, // 予約制の物理拠点 / 高速な専用ネットワーク接続 / S3・EFS などへ直接転送
  datasync: {0: 1, 1: 3, 2: 3}, // オンプレ/他クラウドとS3・EFS・FSxのデータ転送 / 差分同期と整合性検証 / 帯域制御・スケジュール実行
  dms: {1: 0, 2: 3}, // CDCで継続的にレプリケーション / SCTでスキーマ変換と併用
  m2: {0: 1, 1: 0, 2: 2}, // リプラットフォーム / 自動リファクタリング / マネージド実行環境
  migeval: {0: 0, 1: 0, 2: 1}, // エージェントレスの収集(vCenter など) / CMDB などのインポート / 適正サイズでのコスト試算
  migrationhub: {0: 0, 2: 2}, // 移行ツールの進捗を集約 / 移行計画の作成
  sct: {0: 1, 1: 0}, // 移行評価レポート(自動変換できない箇所の特定) / スキーマ・PL/SQL などのコード変換
  snowball: {1: 1, 3: 0}, // エッジでの処理も可能 / 新規の顧客には提供されていない(代替は DataSync・Data Transfer Terminal・Outposts)
  transfer: {0: 0, 2: 2}, // SFTP/FTPS/FTP対応 / AD等で認証
  bedrock: {1: 0, 2: 1}, // RAG(ナレッジベース) / ガードレール
  agentcore: {0: 0, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5}, // Runtime(サーバーレス実行) / Memory(短期・長期の記憶) / Gateway(API を MCP ツール化) / Identity(認証・認可) / Browser / Code Interpreter / Observability
  claudeplatform: {1: 1, 2: 0}, // ベータ機能(Managed Agents など) / IAM で認証
  comprehend: {0: 1, 1: 0, 2: 2, 3: 3}, // 感情分析 / エンティティ抽出 / PII の検出 / カスタム分類
  comprehendmedical: {0: 0, 1: 1, 2: 2}, // 医療エンティティ抽出 / PHI の検出 / オントロジーへのリンク
  healthimaging: {0: 0, 1: 1, 2: 1}, // DICOM の取り込み / サブ秒の画像取得 / DICOMweb API
  healthlake: {0: 0, 1: 1}, // FHIR データストア / 医療 NLP
  healthomics: {0: 0, 1: 1, 2: 2}, // 配列データの保存(シーケンスストア) / ワークフローの実行 / Ready2Run の既製ワークフロー
  kendra: {0: 0, 2: 2}, // コネクター / アクセス制御
  lex: {1: 0, 2: 1}, // インテント・スロット / Lambda 連携
  nova: {0: 0, 1: 1, 2: 3, 3: 4}, // 理解モデル(Micro / Lite / Pro など) / 画像生成(Canvas)・動画生成(Reel) / 音声対話(Sonic) / ファインチューニング
  novaact: {1: 0, 2: 1, 3: 2}, // SDK と自然言語の指示 / 人の確認を挟む仕組み / AgentCore での実行
  personalize: {0: 0, 1: 1, 2: 2}, // レシピ / リアルタイムイベント / バッチ推奨
  polly: {0: 0, 1: 1}, // ニューラル音声 / SSML
  qbusiness: {0: 0, 1: 1, 2: 3}, // データソースコネクター / アクセス権の尊重 / プラグイン
  rekognition: {0: 0, 1: 2}, // 物体・顔の検出 / 不適切コンテンツの検出
  sagemaker: {2: 0}, // モデルのデプロイ
  textract: {0: 0, 1: 2}, // OCRと表/フォームの抽出 / PDF/画像に対応
  transcribe: {1: 0, 2: 3}, // リアルタイム/バッチ / 話者の識別
  translate: {0: 0, 1: 0, 2: 1}, // リアルタイム翻訳 / バッチ翻訳 / カスタム用語
  freertos: {0: 0, 1: 0, 2: 1, 3: 2}, // リアルタイムカーネル / MQTT・TLS などの接続ライブラリ / OTA アップデート / 長期サポート(LTS)版
  iotcore: {0: 0, 1: 1, 2: 2}, // MQTTでデバイス接続 / ルールエンジン / デバイスシャドウ
  iotwireless: {0: 0, 1: 1}, // LoRaWAN ネットワークサーバー / Amazon Sidewalk 対応
  devicedefender: {0: 0, 1: 1, 2: 2}, // 設定の監査 / 振る舞いの検出 / 緩和アクション
  devicemanagement: {0: 1, 1: 0, 2: 2}, // フリートインデックス / ジョブ(OTA) / セキュアトンネリング
  iotexpresslink: {0: 0, 1: 0}, // Wi-Fi・セルラーなどのモジュール / シリアルの簡単なコマンド
  iotfleetwise: {0: 0, 1: 1, 2: 2}, // シグナルカタログ / 収集キャンペーン / エッジエージェント
  greengrass: {0: 0, 1: 1}, // コンポーネントのデプロイ / ローカル処理と ML 推論
  sitewise: {0: 0, 1: 1}, // アセットモデル / エッジゲートウェイ
  iottwinmaker: {0: 0, 1: 0, 2: 1, 3: 1}, // エンティティとコンポーネントのモデル / 既存のデータソースとの接続 / 3D シーン / Grafana のプラグイン
  deadlinecloud: {0: 1}, // サービス管理のフリート
  elementalinference: {0: 0, 1: 1}, // 縦型動画への自動切り抜き / 重要な場面の検出とハイライト生成
  mediaconvert: {2: 0}, // ジョブキュー
  medialive: {0: 0, 1: 1}, // 冗長化パイプライン / 多様な入力
  mediapackage: {0: 0, 1: 1, 2: 2}, // ジャストインタイムのパッケージング / DRM / タイムシフト
  ivs: {0: 0, 1: 1, 2: 2}, // 低遅延ライブ / リアルタイムストリーミング / チャット
  kvs: {0: 0, 1: 2, 2: 1}, // 映像の取り込みと保存 / WebRTC / HLS 再生
  mediaconnect: {0: 0, 1: 1, 2: 2}, // 高品質なライブ映像の伝送 / 暗号化と権限付き共有 / 冗長な経路
  mediatailor: {0: 0, 1: 1}, // サーバーサイド広告挿入(SSAI) / チャンネルアセンブリ
  connect: {2: 1}, // 通話の録音と分析
  appstudio: {0: 0, 2: 1}, // 自然言語からアプリを生成 / S3・DynamoDB・外部 SaaS との接続
  appfabric: {0: 0, 1: 1, 2: 1}, // SaaS アプリとの接続 / OCSF 形式への正規化 / Security Lake や SIEM への出力
  chimesdk: {0: 0, 1: 2, 2: 1}, // 音声・ビデオ会議 / メッセージング / PSTN 通話・SIP
  connectdecisions: {0: 0, 1: 2}, // 需要予測 / AI エージェントによる計画
  connecthealth: {0: 1, 1: 2}, // 予約の自動化 / 記録作成の支援
  connecttalent: {0: 0, 1: 1, 2: 2}, // 面接計画の自動作成 / AI 音声面接 / 匿名化した評価と記録
  dcv: {0: 0, 1: 0}, // 高画質・低遅延の画面配信 / GPU 対応
  eum: {0: 0, 1: 2}, // SMS・音声 / プッシュ通知
  supplychain: {0: 0, 1: 1, 2: 2}, // データレイクへの統合 / 在庫の可視化とリスク検知 / 需要計画・補充計画
  wickr: {0: 0, 1: 1, 2: 2}, // エンドツーエンド暗号化 / データ保持(コンプライアンス) / 管理者による制御
  workmail: {1: 0, 2: 0}, // AD 連携 / 暗号化
  workspaces: {0: 1, 1: 4, 2: 0}, // 個人用／プール型デスクトップ / AD と連携 / 時間課金／月額
  appstream: {0: 1, 1: 4}, // フリート / SAML 連携
  workspacescore: {0: 0, 1: 0}, // API による基盤の提供 / パートナー製品から管理
  securebrowser: {0: 0, 1: 1, 2: 2}, // クラウド上でブラウザを実行して画面を配信 / コピー・印刷・ダウンロードの制御 / ID プロバイダーと連携
  budgets: {0: 0, 1: 1, 2: 0}, // コスト/使用量の予算 / しきい値アラート / Savings Plansの利用率
  billing: {0: 2, 1: 1, 2: 0, 3: 3}, // 請求書・支払い・一括請求(Organizations) / コスト配分タグのアクティブ化 / コストカテゴリ(コストを任意のグループへ再分類) / Cost Explorer・Budgets・Data Exports などへの入口
  billingconductor: {0: 0, 1: 1, 2: 0}, // 請求グループ / 料金ルール / プロフォーマ請求
  costanomaly: {0: 0, 1: 1, 2: 2}, // モニター / アラートの購読 / 根本原因分析
  ce: {0: 0, 1: 1, 2: 0}, // コストの推移を分析 / 予測とRI推奨 / タグで分類
  dataexports: {0: 0, 1: 0}, // CUR 2.0 / S3 への定期出力
  flatrate: {0: 0, 1: 0, 2: 2, 3: 2}, // 月額固定(超過料金なし) / プランごとの使用量の枠 / しきい値でのメール通知 / アップグレードは即時、ダウングレードは翌月
  pricingcalc: {0: 0, 1: 0}, // サービスごとの見積もり / 見積もりの共有
  savingsplans: {0: 0, 1: 1, 2: 2}, // Compute Savings Plans / EC2 Instance Savings Plans / SageMaker Savings Plans
  braket: {0: 0, 1: 1, 2: 2}, // 複数の量子ハードウェア / シミュレーター / ハイブリッドジョブ
  gamelift: {0: 0, 1: 3}, // フリート / マッチメイキング(FlexMatch)
  gameliftstreams: {2: 0}, // 移植なしで既存ゲームを配信
  groundstation: {0: 0, 1: 1}, // コンタクトのスケジュール / データ配信
  location: {0: 1, 1: 2, 2: 3}, // 地図とジオコーディング / ルート計算 / ジオフェンス
  managedblockchain: {0: 0, 1: 1}, // Hyperledger Fabric / パブリックチェーンのノード
  marketplace: {0: 0, 1: 1, 3: 3}, // AMI・コンテナ・SaaS の購入 / プライベートオファー / ライセンス管理
};
