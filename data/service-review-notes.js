// 公式情報で確認した変更・制限。サービス提供自体と新規顧客受付を区別する。
const D = "https://docs.aws.amazon.com/";
export const SERVICE_NOTICES = {
  ebs: ["単一 AZ ボリュームのほか、対応 gp3/io2 の Multi-AZ ボリュームは2 AZ に同期複製する。切り替えは明示的な FailoverVolumes API で実行し、自動フェイルオーバーではない。Multi-Attach とは別機能。", D+"ebs/latest/userguide/ebs-multi-az-volumes.html"],
  efs: ["Regional ファイルシステムは複数 AZ に冗長化。One Zone は単一 AZ に保存する。", D+"efs/latest/ug/creating-using-create-fs.html"],
  sns: ["標準トピックは SQS のようなキューではないが、FIFO トピックは任意のアーカイブ・再配信機能を提供する。", D+"sns/latest/dg/message-archiving-and-analytics.html"],
  apprunner: ["2026年4月30日から新規顧客の受付を終了。既存顧客は継続利用可能。新規は ECS Express Mode を検討。", D+"decision-guides/latest/decision-guides/modern-apps-strategy-on-aws-how-to-choose.html"],
  timestream: ["Timestream for LiveAnalytics は2025年6月20日から新規顧客の受付を終了。新規は Timestream for InfluxDB を検討。Timestream 全体の終了ではない。", D+"timestream/latest/developerguide/AmazonTimestreamForLiveAnalytics-availability-change.html"],
  codecatalyst: ["2025年11月7日から新規顧客の受付を終了。新規開発では CodePipeline、CodeBuild、CodeDeploy などの組み合わせを検討。", D+"codecatalyst/latest/userguide/migration.html"],
  storagegw: ["FSx File Gateway は2024年10月28日から新規顧客の受付を終了。他のゲートウェイ種別は別扱い。", D+"filegateway/latest/filefsxw/DocumentHistory.html"],
  managedblockchain: ["2026年10月29日に新規顧客の受付を終了。既存顧客も2027年9月29日にサポート終了。移行計画が必要。", D+"managed-blockchain/latest/APIReference/Welcome.html"],
  workmail: ["2026年4月30日に新規顧客の受付を終了。2027年3月31日にサービスのサポート終了予定。既存顧客は移行計画が必要。", D+"workmail/latest/adminguide/workmail-end-of-support.html"],
  iotfleetwise: ["新規顧客の受付を終了。既存顧客は継続利用可能。", D+"iot-fleetwise/latest/developerguide/iotfleetwise-availability-change.html"],
  natgw: ["ゾーン型とリージョン型で配置要件が違う。リージョン型 NAT はパブリックサブネット不要で、ワークロードの AZ に自動拡張。", D+"vpc/latest/userguide/nat-gateways-regional.html"],
  securityhub: ["Security Hub は検出結果を相関分析し対応を優先付けする。Security Hub CSPM は設定の標準準拠を評価する別のサービス。両者は補完関係。", D+"securityhub/latest/userguide/"],
  alb: ["通常は正常ターゲットに転送するが、正常ターゲットがしきい値未満になるとフェイルオープンで異常ターゲットにも転送する場合がある。", D+"elasticloadbalancing/latest/application/edit-target-group-attributes.html"],
  bluegreen: ["停止時間ゼロや即時ロールバックを保証する方式ではない。DNS キャッシュ、旧環境の保持、データ整合性に注意。DB の切り替え後の逆同期は自動では行われない。", D+"AmazonRDS/latest/UserGuide/blue-green-deployments-switching.html"],
  ecs: ["ECS コントローラーは Rolling、Blue/Green、Linear、Canary をサポートする。CodeDeploy は別のデプロイコントローラー。Fargate は実行基盤。", D+"AmazonECS/latest/developerguide/ecs_service-options.html"],
};
