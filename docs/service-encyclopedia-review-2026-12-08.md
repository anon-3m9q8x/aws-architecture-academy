# サービス図鑑の査読（2026-12-08）

## 範囲と方針
- 全264項目（260件のサービス・機能等、一般概念4件）の定義、用途、比較対象の一覧と構造を確認。
- 既存のAWS内部の比較322組の関係性をIDペア単位で分類。判断は data/comparison-review.js に記録。
- 比較グループ15件、AWS外の技術190件の表示範囲を確認。比較グループは用途別で、補完関係を含む旨を明示。外部技術には実装OSS・規格なども含む旨を明示。
- 類似・代替機能（条件付きで同じ要件を満たす選択肢）、実装手段、関連サービス（補完・包含・工程や目的の違い）を区別する。共通要求が薄い比較2組（Location Service / Route 53、Braket / SageMaker）を非表示。データは履歴として残す。
- 16組を補完し、6組のBlue/Green既存比較を更新。表示するAWS内比較は336組（類似・代替127、関連205、実装4）。
- 当初の図鑑全体を公式原文の全行・全機能ごとに個別照合したという意味ではない。提供条件・新仕様などは優先度の高い箇所を公式資料で照合し、残りの教材は検証済み表示に変更していない。既存の公式参照先は維持する。

## 主要な修正
- Blue/Green は手法。ECS Rolling / Canary / Linear、Beanstalk Immutable / Traffic splitting、CodeDeploy In-place / Canary / Linear、Lambda Weighted alias、API Gateway REST Canary、CloudFront Continuous deployment、ASG Instance Refresh、EKS RollingUpdate、CloudFormation UpdatePolicy、SageMaker Rolling deployment を具体的に比較。RDS・Aurora・Route 53・ALB は実装手段、AppConfig は関連機能へ。
- DBのレプリケーション方式・切り替え時間・接続切断・旧環境への逆同期なし・ECSの任意テストリスナー・DNS重みとHTTPリクエスト比率の違い・切り戻し条件を修正。
- EC2 Auto Scaling / ALB、CodePipeline / CodeBuild、RDS / RDS Proxy、DynamoDB / DAX、ECS / Fargate 等の補完関係を明示。
- ALBフェイルオープン、EFS One Zone、EBS Multi-AZ（明示的フェイルオーバー）、NATリージョン型、Security HubとCSPM、SNS FIFOアーカイブ、VPCエンドポイントの種別を更新。
- App Runner、Timestream for LiveAnalytics、CodeCatalyst、FSx File Gateway、WorkMail、Managed Blockchain、IoT FleetWise の提供制限を注意として表示し、既存顧客向け機能と新規利用を区別。
- 公式参照リンクは data/comparison-additions.js と data/service-review-notes.js に記録。

## 検証
- tests/service-encyclopedia-review.test.cjs: 全項目の必須データ・比較ID・双方向リンク・比較グループ参照・分類の検査、および全264詳細ページのブラウザー遷移とBlue/Greenの分類表示。
- 既存の資格演習・アニメーション・学習履歴の仕様は変更しない。既存ブラウザーテスト2ファイルの構文エラーは今回の範囲外のため記録する。
