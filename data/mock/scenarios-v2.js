// New, form-exclusive case families. Each row: evidence/requirement => preferred action => rationale => near-miss => reason it fails.
export const EXTRA = [
`SAP|1|製造企業のEKS基盤で、同一クラスタの複数チームがAPI・バッチを運用。オートスケールと権限分離の設計を見直す。|eks/latest/userguide/what-is-eks.html
Pod単位のS3権限、ノード全体はアクセス不要=>EKS Pod Identity associationと専用IAM role=>ServiceAccountに対応した短期資格を配布=>ノードIAM roleにS3 prefix制限を付与=>同じノードの別Podからも権限を利用できる
キュー深度でPodを増やしリソース要求に従いノードも増設=>KEDA等の外部メトリクスとKarpenterを連携=>ワークロードとノードの容量を別の制御で調整=>CPU平均のみHPAで増設=>待機キュー滞留がCPUに反映されない場合がある
重要APIはSpot中断に左右されないがバッチは許容=>On-Demandの専用NodePoolとSpotのNodePoolを分け配置条件を指定=>容量タイプごとにライフサイクルを分離=>全PodをSpot NodePoolに配置してPDBを設定=>PDBはSpot中断を阻止しない
AZ障害時に複数レプリカが同時消失しない配置=>topologySpreadConstraintsと複数AZノードを設定=>障害ドメインを分散する=>同一AZ内のpodAntiAffinityだけを設定=>AZ喪失の耐性が不足
privateクラスタからECRイメージを取得しNAT不要=>ECR API・DKR interface endpointとS3 gateway endpoint=>イメージレイヤ取得を含む経路を確保=>ECR DKR endpointだけを作る=>認証APIとS3レイヤの経路が不足
過負荷時の依存サービス連鎖障害を制限=>タイムアウト、有限リトライ、サーキットブレーカを実装=>継続的な再試行と資源消費を防ぐ=>全依存先への無制限リトライと長いタイムアウト=>連鎖障害を増幅する`,
`SAP|1|IoTデータを店舗別に取り込み、リアルタイム異常検出と長期分析を提供する。デバイス数は増加し、処理の重複や遅延が発生している。|streams/latest/dev/introduction.html
店舗ごとのイベント順序を保ち異なる店舗は並行処理=>Kinesis Data Streamsのpartition keyを店舗IDに設定=>同一キーの順序とシャードの分散を維持=>全店舗共通partition keyを使用=>単一シャードへの偏りが生じる
不均等な店舗の大量発行でhot shardが発生、店舗内の順序はセンサー単位でよい=>partition keyを店舗IDとセンサーIDの複合値に変更=>順序要件を保ち分散できる=>全イベントをUUIDでランダム配置=>センサー内の順序が維持できない
複数分析アプリで互いの読出し帯域を奪わない=>Enhanced fan-out consumerを利用する=>consumer単位の専用読出し帯域を得る=>同一shardのshared throughputだけを利用=>consumer間の競合が残る
障害復旧時の再処理で集計を二重計上しない=>イベントID単位で処理済み記録を条件付き更新=>再配信でも副作用を一度に制御=>コンシューマー再起動時のチェックポイントだけに依存=>更新完了とcheckpointの間の重複が残る
S3データ到着を待たず異常通知が必要=>Managed Service for Apache Flinkでストリーム処理=>到着イベントを継続的に評価=>S3の日次Athena集計で異常を判定=>通知遅延要件を満たさない
分析基盤へ小ファイルを大量生成しない=>Firehoseのバッファリングと適切な変換・パーティション=>書込みをまとめ分析効率を改善=>イベントごとにPutObjectで保存=>小ファイルのオーバーヘッドを増やす`,
`SAP|2|医療系データの分析提供環境。分析担当とデータ保管担当が分離され、ワークロードと監査主体の境界を変更する。|lake-formation/latest/dg/what-is-lake-formation.html
分析者ごとに同じテーブルの閲覧可能列を制御=>Lake Formationの列レベル権限を設定しS3直接取得を制限=>分析経路の権限を細分化して迂回を防ぐ=>Athena workgroupだけでアクセスを分離=>workgroupだけでは列アクセスを強制できない
外部アカウントの分析チームへ限定テーブルを共有=>Lake Formationのクロスアカウント共有とresource linkを構成=>カタログとデータ権限を指定する=>S3バケット全体を外部アカウントに共有=>未承認テーブルまでアクセスできる
Athenaの結果に患者情報が残るため分析者間で分ける=>workgroupごとの結果出力先とIAM/KMSの権限を制限=>元データだけでなく派生データも分離=>元データのキーポリシーだけを制御=>結果ファイルのアクセスは別途制御が必要
中央データ管理者が新テーブルを分類しタグで権限付与=>LF-TBACと分類タグ付与プロセスを利用=>分類に応じた権限を一貫適用=>S3タグを付与するだけでLake Formationの権限管理を代替=>LFタグ権限はS3タグだけでは設定されない
複数リージョンにある機密データを承認済み地域だけで処理=>リージョン別処理環境、SCPとデータ経路を制御=>移動と処理の地理的境界を確認=>マルチリージョンKMSキーだけで処理地域を制限=>キーの配置は処理リージョン制約ではない
データレイク操作とデータ参照を調査可能にする=>CloudTrail管理イベント・必要なデータイベントとクエリログを保護=>変更とアクセスを相関できる=>S3のサーバーアクセスログだけを保持=>Lake Formation権限変更やクエリ全体を把握できない`,
`SAP|2|小売企業が会員APIを外部パートナーに開放する。API利用者は外部IdPで認証し、サービス間の秘密情報と公開経路を制限する。|apigateway/latest/developerguide/apigateway-control-access-to-api.html
JWTのaudienceが他APIのトークンを拒否し認可スコープも検査=>対応するHTTP API JWT authorizerでissuer/audience/scopesを確認=>対象API向けトークンだけを許可=>issuerと署名だけを検査して全audienceを受容=>別API向けJWTの流用リスク
公開APIを第三者パートナー別にスロットリングしたい、認証は別途設定済み=>REST API usage planとAPI keyで利用区分を計測し別の認証認可を保持=>usage planは利用量管理に適する=>API keyを唯一の認証手段にする=>キーは認証認可の代替ではない
内部APIは指定VPC endpointからのみ呼び出し可能=>private REST API resource policyのSourceVpceとendpoint policyを制限=>入口と呼出者権限を両方制御=>Regional公開APIにIAM認証のみを適用=>公開経路の制約を満たさない
公開APIとバックエンドのVPC接続に公開EC2を置かない=>対応するVPC Linkと内部ロードバランサを利用=>プライベート統合で通信可能=>バックエンドに公開ALBを置きAPI Gateway IPだけを固定許可=>固定送信元依存と公開入口が残る
外部Webhookのリプレイ対策を必須にする=>署名にtimestampを含めサーバ側で時刻窓・nonce等を検証=>署名が正しくても再利用を拒否できる=>TLSと署名検証だけを行い同一本文を何度でも受理=>正規署名の再送に耐えない
API変更で意図しない旧クライアントの破壊を防ぎたい=>バージョン化された契約と旧新並行提供、段階移行を実施=>互換性を維持しながら移行できる=>全ルートを新しい必須schemaへ即時更新=>既存利用者を破壊する`,
`SAP|3|画像配信プラットフォームでは元画像をS3に保持し、変換処理と配信のコストを削減する。SLAと保存の法的要件は変更できない。|AmazonCloudFront/latest/DeveloperGuide/Introduction.html
個別ユーザーの認可済み画像を共有キャッシュに混在させない=>署名付きURL/Cookieとアクセス制御を設計し必要なキャッシュキーを設定=>権限とキャッシュ分離の整合を保つ=>認可に関係する属性を無視した共有cache key=>別利用者に応答が混ざり得る
画像変換サイズの組合せが無制限で費用増=>許可サイズを固定し変換結果をS3/CloudFrontで再利用=>変換の種類と回数を抑制=>入力サイズを自由にし全要求をLambdaで再生成=>重複処理とキャッシュ断片化
短期間に大量取得される原本は即時応答要件=>当面S3 Standardで保持しアクセス実績で移行判断=>高頻度取得の取り出し費を避ける=>アップロード直後にGlacier Flexible Retrievalへ移行=>即時応答要件と両立しない
全リージョンから同じ静的画像を配信=>CloudFrontのキャッシュとオリジンシールドの費用効果を比較=>原本への重複取得を削減できる=>各地域に毎回EC2変換サーバを常時稼働=>不要な固定費が増える
4KB以下大量ファイルを長期保存し取得は集合単位=>小オブジェクトをまとめたアーカイブ形式の費用評価=>最小課金サイズとリクエスト回数を抑え得る=>全小オブジェクトを無条件でIAに移行=>最小課金等の影響が残る
原本保持期間まで削除禁止、派生画像に禁止なし=>原本の保持をObject Lockで制御し派生を別prefix/bucketで期限管理=>規制対象と再生成可能データを分離=>同一保持ルールを派生画像にも適用=>不要な長期保存費を増加させる`,
`SAP|3|ゲーム配信のDBとキャッシュ費用が増大。ピーク比率が不均一なため固定容量を避けつつ、確定取引の整合性は維持する。|amazondynamodb/latest/developerguide/HowItWorks.ReadWriteCapacityMode.html
アクセス量が予測不能で急増し長期の安定利用がない=>DynamoDB on-demandと事前ウォーム等の特性を確認=>実トラフィックに応じた課金を利用=>ピーク容量に合わせProvisionedを固定=>低負荷時の過剰容量が生じる
検索のGSIで射影していない属性を毎回元表から取得し高費用=>アクセスパターンを見直し必要属性だけのprojectionを設計=>読取りと書込み増加のバランスを取れる=>全属性のGSIを各検索条件に作る=>ストレージと書込みコスト増
ランキングに秒単位の鮮度許容、結果が頻繁に読まれる=>キャッシュ層でTTLを設定し再利用=>DB反復読取りを削減=>ランキング参照ごとに全テーブルScan=>無関係項目の読取り費が増える
取引直後の残高は強整合が必要=>base tableの強整合読取りを使用=>GSIは強整合を提供しない=>GSIのConsistentRead=trueで取得=>GSIで強整合読取りは使えない
低優先の集計は数分遅れてもよくピークAPI容量を消費したくない=>Streamsから別の集約テーブルへ増分処理=>オンライン表の読取りを分離=>周期的なフルScanをオンライン表へ実施=>ピーク読取り容量を競合させる
一定期間後の履歴は個別取得できればよく即時性不要=>S3への保存を確認しTTL等でオンライン保持範囲を縮小=>ホットストレージを削減=>全履歴をオンライン表へ無期限保持=>保管費が継続的に増える`,
`SAP|4|レガシーOracle業務をAurora PostgreSQLへ移行する。並行検証と短時間のデータ停止を要求し、復帰条件も契約に含まれる。|dms/latest/userguide/CHAP_Welcome.html
ストアドプロシージャ互換性の確認が最初に必要=>Schema Conversion評価と非互換オブジェクトの改修・試験=>異種DBの構文差を移行前に評価=>DMS CDCを先に開始して構文変換を任せる=>CDCはアプリや全DBコードを自動変換しない
大量データの初期ロード中も更新が継続=>full load + CDCで変更を捕捉し遅延確認=>停止時間を縮小する=>停止後にfull loadのみを行う=>大量データ分の停止時間が発生
LOB列の完全性が必須で大サイズが存在=>LOB migration modeと上限の選択を検証データで確認=>切り捨てやスループットを評価=>デフォルトの制限付きLOB設定を無検証で使用=>サイズ条件を超える値の欠落リスク
切替前に参照DBと新DBの差異を調査=>DMS validationと業務キー・整合性試験を行う=>転送成功だけでなく内容を比較=>タスクがRunningになったことだけで判断=>内容の一致を確認していない
更新を旧DBへ戻す場合は新DBでの変更を失えない=>切替後の書込み方針と逆方向同期または停止下の差分戻しを設計=>更新の復帰経路を確保=>DNSだけ旧DBに戻す=>新DBで発生した更新の反映がない
接続文字列変更を避けつつ旧クライアントも移行=>互換性テスト後にアプリの接続先を段階的に切替=>ドライバ・SQL差も段階確認=>同じDNS名だけ差し替えて一括切替=>異種DBの互換性問題を見逃す`,
`SAP|4|メディア会社はリージョン災害時のサービス継続を求める。ELB配信、S3原本、DynamoDB会員データとデプロイ成果物を復旧対象とする。|wellarchitected/latest/reliability-pillar/plan-for-disaster-recovery-dr.html
秒単位復旧が必要で両リージョンで通常時から処理可能=>active-activeと健全なリージョンのルーティング、競合方針を設計=>待機環境構築を省ける=>災害時にバックアップから全環境を復元=>秒単位RTOに不適合
会員データの複数リージョン書込みと競合を想定=>DynamoDB global tablesの整合性モードと競合特性を評価=>アプリの整合性要件との適合を確認=>既存の単一リージョンテーブルのsnapshotを毎晩コピー=>複数リージョン書込みを提供しない
S3公開素材に既存と新規のオブジェクトが存在=>通常レプリケーションとS3 Batch Replicationを使用=>既存と今後の双方を対象にする=>レプリケーションルールだけ追加=>既存オブジェクトの反映を保証しない
DR先で同一アプリ版を直ちに稼働させたい=>成果物レプリケーションと不変digest、DR用構成の同期=>災害時ビルド依存を回避=>本番ビルドサービスの復旧後に再ビルドする=>元リージョン障害に依存
誤削除の影響を全リージョンへ拡散させたくない=>版管理と独立した保護バックアップを確保=>レプリケーションとバックアップの目的を分離=>同期レプリケーションだけをバックアップとみなす=>論理破損も複製され得る
フェイルオーバー成功後に業務復帰可否を確認=>外形監視、取引整合性、DR負荷試験を行いRTO/RPOを測定=>実利用可能性を確認する=>DNSの変更時刻のみを復旧時刻として記録=>業務復旧を実測していない`,
`SAP|5|グローバルなサーバレス基盤を複数チームで運営する。障害の局所化、再処理の安全性、リリース監視を自動化する。|lambda/latest/dg/welcome.html
特定の関数が他関数のアカウント同時実行枠を枯渇させる=>関数ごとのreserved concurrencyと容量設計=>共有枠の消費を制御=>provisioned concurrencyのみを設定=>上限としての予約同時実行を代替しない
SQSバッチの一部失敗で成功済みメッセージも再処理される=>ReportBatchItemFailuresを実装して失敗IDを返す=>失敗項目に再試行を限定=>全バッチを例外で失敗させる=>成功分も再取得される
非同期Lambdaの最終失敗時に要求内容と結果を保全=>on-failure destinationを監視先へ設定=>呼び出し記録を取得できる=>CloudWatch Logsのエラー件数だけ監視=>元イベントの回収情報が不足
Lambdaの低頻度初回応答遅延を低減する、費用は許容=>利用されるaliasにprovisioned concurrencyを設定=>初期化済み実行環境を確保=>reserved concurrencyを増やす=>実行環境の事前初期化をしない
バージョン差で失敗率が増加したら小規模展開を戻す=>aliasの段階切替と版別アラームによるrollback=>問題版のトラフィックを停止できる=>最新版の全量切替後に総合メトリクスだけ監視=>旧新版の差を迅速に判別しにくい
イベント処理が遅いがDBの書込み枠は増やせない=>イベントソース同時実行をDB処理能力以下に制限しbacklog監視=>依存先への過負荷を避ける=>Lambda同時実行を無制限に増やす=>DBスロットリングを増幅する`,
`SAP|5|企業のプラットフォームチームは、標準環境の払い出しと変更監査を自動化する。開発部門は制約内で自己サービスを利用する。|servicecatalog/latest/adminguide/introduction.html
開発者に基盤権限を渡さず承認済みテンプレートだけ展開=>Service Catalog製品とlaunch constraintの限定ロール=>利用者と実行者の権限を分離=>開発者へCloudFormation管理者権限を付与=>任意構成を作成できてしまう
複数アカウントへ承認済み製品を共有し更新管理=>portfolio共有と製品バージョン管理を使用=>中央管理の配布経路を提供=>各アカウントへテンプレートの手動コピー=>変更の同期と監査が難しい
展開済みインフラの逸脱を検知したい=>ConfigとCloudFormationの対応リソースのdrift検出を併用=>手動変更と規則違反を把握=>テンプレートのCIだけで稼働後の逸脱を検出=>稼働後の状態を評価しない
重大データベースの意図しない置換を審査=>change setとstack policy、承認を組み合わせる=>置換を事前確認し保護を設ける=>テンプレート差分の行数だけで判断=>リソース置換の評価ではない
変更後の業務障害を切替前に検知=>テスト環境で外形試験と依存サービスの契約テスト=>構成の作成成功と業務成功を分離=>CloudFormation CREATE_COMPLETEだけで判定=>業務挙動の検証がない
環境差による設定の誤りを減らす=>共通テンプレート、型付きparameterと環境単位の承認値を利用=>環境差を明示し再現できる=>環境別に全テンプレートを複製し手動編集=>設定差分の維持負荷が増える`
];
EXTRA.push(
`DOP|1|ECSのマイクロサービスを共通パイプラインで配信する。成果物・環境別設定・障害時の切り戻しを分離する。|codedeploy/latest/userguide/deployment-steps-ecs.html
新旧task setの切替前に実URLで検証=>blue/greenのtest listenerと検証hook=>本番切替前に新版を試験=>本番listenerに全量転送後に試験=>障害版に全利用者が到達
旧タスクが終了しない長時間要求がある=>draining時間とアプリのgraceful shutdownを整合=>処理中要求を考慮=>タスク停止時間を最短に固定=>要求を中断し得る
新旧版を同一DBへ接続=>互換スキーマを先行し切替後に古い列を除去=>並行稼働を可能にする=>新コード配信前に旧列を削除=>稼働中旧版が失敗
基盤とタスク定義の変更を個別承認=>成果物digestと環境IaCの変更を別ステージで承認=>変更を追跡できる=>各環境で最新版タグを再ビルド=>検証済み成果物を保証できない
新版タスクだけエラー率上昇=>版別メトリクスに基づくrollback=>全量の希釈を避ける=>ALB全体平均のみをゲート=>新版障害を見逃し得る
停止中コンテナの証跡を残す=>タスクログとdeployment IDを外部保管=>終了後も相関可能=>コンテナローカルのログだけを保存=>終了時に失われる`,
`DOP|1|複数リポジトリのライブラリとサービスを段階リリース。依存関係と再現可能なビルドを管理する。|codeartifact/latest/ug/welcome.html
依存パッケージのすり替えを防止=>CodeArtifactの上流・origin controlと固定lockfile=>出所を制約し版固定=>公開レジストリを無条件に優先=>依存関係混同が起こり得る
本番へ同じバイナリを昇格=>成果物のhash検証と不変version=>試験対象と配信対象を一致=>本番ステージでbranch headから再ビルド=>内容が変わり得る
ライブラリ公開後に互換性を評価=>消費側とのcontract testを公開前に実行=>利用者の呼出仕様を確認=>ライブラリの単体テストのみ=>利用側との互換性を確認しない
途中で古い実行が新しい配信を上書き=>パイプライン実行方式と配信直前のversion gate=>順序を明示的に管理=>全実行を無制限並行にする=>古い成果物が後から到達し得る
CI長期秘密を保管したくない=>CIのOIDC federationとsubject条件付きrole=>短期資格と対象repo制限=>IAM user keyを共有CI変数に保存=>長期鍵の漏えいと権限共有
依存先障害時にビルド結果を再現したい=>版付き依存と内部repoでキャッシュ・保持=>同じ入力を再取得可能=>常に最新依存をダウンロード=>同じcommitでも結果が変動`,
`DOP|2|複数リージョンのCloudFormation基盤を共通IaCで運用する。置換、参照、失敗復帰の制御を要求する。|AWSCloudFormation/latest/UserGuide/Welcome.html
DB置換の際に旧DBデータを残す=>UpdateReplacePolicy Snapshot/Retainを対応リソースへ設定=>置換時の旧物理リソースを保護=>DeletionPolicyだけ設定=>置換時の扱いとは別
クロスstack export参照があり値を変えたい=>参照先を新exportへ段階移行し旧参照を解除=>利用中export変更制限に対応=>参照中export値を直接更新=>CloudFormationで拒否される
更新案を事前に置換評価=>change setのResourceChangeを確認=>変更影響を実行前に把握=>drift detectionのみ実施=>将来差分の置換評価ではない
更新失敗時に保護対象の変更を限定=>stack policyと承認済み一時上書き=>意図しない更新を制約=>全リソースの更新を常時許可=>保護境界がない
既存手動リソースを管理に取り込みたい=>対応リソースのimportと現在構成の整合=>新規作成せず管理対象へ移行=>同一名で新規リソースを作成=>重複や作成失敗
nested stackを含む逸脱検知=>各nested stackでdrift detection=>親だけでは子の詳細を確認しない=>親stackのdrift結果のみ=>子の逸脱を見逃す`,
`DOP|2|EC2とオンプレ管理ノードをSystems Managerで統制。パッチと運用構成の変更を段階適用する。|systems-manager/latest/userguide/what-is-systems-manager.html
重要ノードへの更新を時間帯限定=>Maintenance Windowとパッチ対象タグ=>許可時間内に制御=>任意時刻にRun Commandを一斉実行=>業務時間帯に作用
パッチ失敗が閾値を超えたら拡大停止=>max-errors/max-concurrencyを設定=>障害範囲を制御=>全ノード最大並列で実行=>失敗が全体へ波及
基準構成を定期的に再適用=>State Manager association=>継続的な適用を管理=>初期user dataだけで構成=>稼働後の逸脱を修正しない
運用者にSSH鍵を配布したくない=>Session ManagerのIAM制御と通信経路=>個別認証と接続監査=>共通SSH鍵を配布=>資格共有と管理困難
危険なコマンドは人間確認が必要=>Automationでaws:approveと実行ロールを分離=>承認前は実行しない=>Lambdaから即時Run Command=>承認要件を満たさない
更新後の再起動を必要な時だけ行う=>パッチbaselineとreboot optionを業務条件に合わせる=>制御された再起動=>常に強制再起動=>不要な停止を発生`,
`DOP|2|EKS構成をGitOpsで管理する。コンテナとクラスタ設定の変更事故を抑える。|eks/latest/userguide/eks-access-entries.html
運用者のKubernetes認可をIAM主体別に管理=>EKS access entryと限定access policy/RBAC=>認証主体と操作を紐付け=>全利用者にcluster-adminを与える=>最小権限にならない
ドリフトを検出しdesired stateへ戻す=>GitOps controllerの同期・差分監視=>宣言状態を維持=>手動kubectlで各クラスタを修正=>Git履歴と実態が乖離
重要Podを更新時に全停止させない=>rollingUpdateとPDB・余裕容量を整合=>同時停止範囲を制御=>全Replicaを同時削除して再作成=>停止が発生
ConfigMap変更後のPodに更新を反映=>version/annotationでrolling updateを駆動=>新設定を適切に取得=>環境変数参照のConfigMapだけ更新=>稼働中の環境変数は自動反映しない
Secretをリポジトリに平文で置かない=>Secrets Manager等の参照と限定ワークロード権限=>秘密管理を外部化=>base64化したSecret manifestを公開repoに保存=>base64は暗号化ではない
Podの容量不足を予防=>requests/limitsとHPA・node scalingを整合=>配置と自動拡張を可能にする=>requestsを未設定でHPAだけ使用=>配置・CPU利用率の基準が不安定`,
`DOP|3|EC2群の突発負荷とAZ障害に備える。ロードバランサ・スケール・終了処理を統合する。|autoscaling/ec2/userguide/what-is-amazon-ec2-auto-scaling.html
起動後のウォームアップ中にトラフィックを流さない=>lifecycle hookとhealth check grace period=>準備確認まで登録・判定を制御=>instance起動成功だけで即運用=>初期化前処理が失敗
単一AZ全損でも要求処理を維持=>複数AZ配置と残存容量の検証=>AZ障害を想定=>同一AZのmax sizeだけ増やす=>AZ障害を吸収できない
異常なEC2をアプリレベルで置換=>ELB health checkをASGへ有効化=>アプリ健全性を置換判定に利用=>EC2 status checkのみ=>OS正常でもアプリ障害を見逃す
需要が日次予測に従うが突発負荷もある=>scheduled/predictiveとdynamic scalingを併用=>事前容量と突発調整=>固定時刻のscale outのみ=>予測外負荷へ追従しない
終了前に処理中ジョブを退避=>termination lifecycle hookとチェックポイント=>途中処理を再開可能=>instance終了後にローカルファイルから回収=>データが失われ得る
スケール操作のループを抑える=>instance warmupと評価時間を調整=>新容量の効果を待って次の判断=>全評価窓を最短にして増減=>過度な振動が発生`,
`DOP|3|イベント駆動型の注文受付が高負荷時に二重処理・遅延を起こす。外部決済とキューを安全に運営する。|AWSSimpleQueueService/latest/SQSDeveloperGuide/welcome.html
visibility timeoutより処理が長い=>処理時間に合わせ延長し冪等性を確保=>並行再受信を抑える=>短いvisibility timeoutを固定=>処理中に再配信
障害メッセージが継続的に滞留=>redrive policyとDLQ監視=>正常メッセージと隔離=>受信回数無制限で再試行=>継続的な処理枠消費
SQS FIFOでも決済の重複を防ぐ=>業務idempotency keyを永続化=>配送重複排除の時間を超えて保護=>FIFO deduplicationのみ=>長時間後の再送に対応しない
過負荷時もAPIを受理したい=>非同期キューと受付ID・結果照会=>処理と応答を分離=>同期処理のtimeoutのみ延長=>接続と依存容量を圧迫
同一顧客内の順序と並列性を両立=>顧客ID別MessageGroupId=>グループごとに順序を管理=>全顧客を同一MessageGroupId=>並列性を制限
DLQを正常化後に安全に再処理=>原因修復後の制限付きredrive、冪等判定=>副作用と負荷を制御=>全メッセージを一度に元へ戻す=>再障害・重複を増幅`,
`DOP|3|RDSを利用するAPIでDB接続障害と復旧時間の改善が必要。DBの耐障害性とアプリの挙動を検証する。|AmazonRDS/latest/UserGuide/Welcome.html
フェイルオーバー時の旧接続を解放=>RDS Proxyまたは接続再試行・DNS更新を検証=>復旧先に再接続可能=>旧DBのIPをアプリに固定=>切替に追従しない
一時障害で再試行がDB負荷を増加=>指数バックオフとjitter・試行上限=>再試行を分散=>全クライアント同じ間隔の無制限再試行=>再接続集中
読取り負荷をwriterから分離する=>対応するreader endpointを使用し鮮度要件を評価=>役割と整合性を分離=>読取り要求を全てwriterに集中=>writer競合
誤更新から特定秒の直前へ復元=>PITRで新DBを復元しデータ検証=>論理障害以前の状態を得る=>Multi-AZ failoverだけを実行=>誤更新も同期される
DRテストで実データの検証が必要=>隔離環境へ復元し件数・チェックサムを検証=>復元可能性を実測=>snapshotの存在だけ確認=>整合性とRTO未測定
復旧切替でDNS TTLが長い=>適切なTTLとクライアントキャッシュ動作を事前試験=>切替時間を評価=>DNS変更だけで即全クライアント切替と判断=>キャッシュが残り得る`,
`DOP|4|コンテナとALBのサービスで遅延が増加。メトリクス・ログ・トレースを関連付けて原因特定する。|AmazonCloudWatch/latest/monitoring/WhatIsCloudWatch.html
ALBは502増加、ターゲット応答は正常件数もある=>ELB側とtarget側の5xx指標・access logを比較=>発生箇所を識別=>EC2 CPUだけで切り分け=>HTTP障害の発生点が不明
平均は正常だが少数の遅延が重大=>p95/p99とサンプル数を監視=>裾の遅延を把握=>Averageだけを閾値監視=>少数の長遅延が隠れる
Pod再起動とレスポンス障害が同時=>Container Insights/Pod eventsとtrace時刻を突合=>原因の候補を時系列化=>ALBログのみでPod終了理由を決定=>内部状態の証拠がない
EC2メモリ圧迫を検知=>CloudWatch AgentでOSメモリを収集=>OS内部メトリクスを取得=>標準EC2 CPUUtilizationからメモリを直接判定=>標準CPU値はメモリを示さない
各サービスの障害伝播を追跡=>OpenTelemetryのtrace contextを伝播=>要求経路のspanを関連付け=>各サービス独立のrequest IDだけ集計=>サービスを横断できない
アラームが大量に発火し根本原因を特定しにくい=>composite alarmと依存関係の通知整理=>関連通知を集約=>同じ重大度で全個別alarmを通知=>アラームストームが継続`,
`DOP|4|イベント処理フリートの運用監視。SQS、Lambda、DynamoDBの遅延とエラーを検出する。|lambda/latest/dg/monitoring-metrics.html
キューの古いメッセージがSLA違反=>ApproximateAgeOfOldestMessageとbacklog trendを監視=>遅延と処理能力を把握=>Lambda Invocationsだけ監視=>滞留年齢が分からない
Lambdaスロットリング増加でDBは余裕=>ThrottlesとConcurrentExecutions・設定上限を確認=>Lambda容量制約を特定=>DynamoDB容量を無条件に増やす=>ボトルネック未解消
DynamoDB全体は余裕でも一部key集中=>Contributor Insights等でキー偏りとアクセスを調査=>hot partition候補を把握=>テーブル全体Averageだけを見る=>偏りが隠れる
ログの個人情報を閲覧制限したい=>データ保護ポリシーとUnmask権限制御=>表示上の漏えいを抑制=>全利用者にUnmaskを付与=>閲覧制約が無効
再処理時の特定イベント追跡=>ログへ業務IDとmessage IDを記録し相関=>複数試行を紐付け=>実行ごとのLambda request IDだけ追う=>同じ業務イベントを関連付けにくい
メトリクス欠測を正常と誤認しない=>独立したcanary/heartbeatと欠測方針=>稼働と監視欠落を区別=>全欠測を常にOK扱い=>停止を隠す`,
`DOP|4|ネットワーク依存のCI環境でビルドが失敗。テレメトリをもとに費用・信頼性も最適化する。|codebuild/latest/userguide/vpc-support.html
VPC内buildが外部依存取得でtimeout=>subnet route、NAT/endpoint、DNSとSGを確認=>通信経路を特定=>build timeoutだけ増やす=>接続不能は解消しない
private subnetでAWS API accessのみ必要=>必要interface/gateway endpointを設定=>NAT依存を避ける=>public subnetに置くだけで直接internet接続=>CodeBuild ENIにpublic IPは付与されない
ビルドがメモリ不足終了=>build logとcompute typeのメモリ要件を比較=>資源不足を解消=>artifact retentionを伸ばす=>実行時メモリを増やさない
品質不合格でもbuild成功表示=>test commandのexit codeを適切に伝播=>ゲートを失敗にする=>失敗をtrueで無条件に握り潰す=>誤って配信される
パッケージ取得が毎回長時間=>lockfile keyのcacheと内部registry=>再現性を保ち取得を削減=>版を固定しない無期限cache=>古い依存が混入
失敗原因を監査可能にする=>build ID、source version、log groupを関連付け=>入力と実行を追跡=>最新成功ログだけを保存=>失敗時の証跡が欠落`,
`DOP|5|Auto Scaling環境のイベント駆動復旧を構築。インシデント誤認や復旧ループを防止する。|systems-manager/latest/userguide/systems-manager-automation.html
alarmだけで危険な削除を実行しない=>Automationで対象検証と承認を挟む=>誤検知時の破壊を回避=>alarm初回に直接Terminate=>正しいノードも失い得る
同一イベントの二重配信=>event IDで実行状態を永続化=>冪等性を確保=>実行時刻だけで重複判定=>遅延再配信を区別できない
調査に必要なログとEBSを保護=>安全な隔離・snapshot保全後に置換=>証拠を維持=>異常instanceを即時終了=>ローカル証拠が消失し得る
自己修復の連続発動=>cooldownと上限、失敗時エスカレーション=>再帰的な操作を抑える=>失敗ごとに無制限再発動=>障害を増幅
復旧は低権限の限定リソースのみ許可=>対象タグ・resource ARNと必要Actionのロール=>権限範囲を制限=>AdministratorAccessで復旧全操作=>侵害時の影響が大きい
復旧完了は実際の動作で確認=>外形試験とhealthを確認後に完了通知=>操作実行と業務復旧を区別=>API実行成功だけで完了=>業務が復旧していない場合がある`,
`DOP|5|Step Functionsで外部決済・配送を調整する。異常時に処理の重複と長時間停止を避ける。|step-functions/latest/dg/welcome.html
外部決済の応答が消失して再試行=>決済idempotency keyと結果照会=>副作用重複を避ける=>Retryのみで同じ支払いを再実行=>二重課金リスク
特定エラーは再試行せず手動処理=>エラー別Retry/Catchと上限=>失敗分類ごとに処置=>全States.ALLを無期限retry=>永久失敗が滞留
作業員の承認を非同期に待つ=>Standardのtask token callbackとtimeout=>状態を保持し外部完了を待機=>Expressで長時間同期poll=>実行時間制約と不要費用
配送失敗後の支払い取消=>補償処理のSagaを設計し失敗時対応=>分散トランザクションの不整合を処理=>workflow再起動で全行程再実行=>二重副作用
エラー発生時に処理状態が必要=>execution historyと相関ID・エラー情報を収集=>失敗時点を特定=>成功件数メトリクスだけ保存=>個別状態を調査できない
再駆動前に旧版との差を検証=>実行定義のversionを固定し必要な互換性を試験=>異なる処理内容での再駆動を回避=>毎回最新版に無条件切替=>過去入力が非互換になり得る`,
`DOP|5|Security Hubの検出を複数アカウントで自動処理する。調査と修復の安全性・通知の確実性を確立する。|securityhub/latest/userguide/what-is-securityhub.html
全findingではなく承認対象のみ処理=>EventBridge patternと検証Lambdaで絞る=>誤発動を抑える=>すべてのfinding更新を修復triggerにする=>状態更新でも再発動
想定したリソースでない場合は中断=>修復前に現在設定とリソース所有者を再確認=>検出後の状態変化を考慮=>古いfindingだけで変更=>別の現状を破壊し得る
管理accountの資格を横展開しない=>各対象accountの限定roleをassume=>修復権限を局所化=>共通管理者キーを全accountに保存=>漏えい範囲拡大
再試行不可の配送失敗を後で調査=>target DLQとアラーム、再駆動手順=>失敗イベントを保全=>retry期間を長くするだけ=>最終失敗記録が不足
重症度低下を条件に成功判定したい=>修復後に再評価しfindingと構成の状態を照合=>実際の非準拠解消を確認=>findingを手動SUPPRESSEDにする=>実構成は変わらない
監査で承認者と変更内容が必要=>承認ID・Automation execution・CloudTrailを相関=>実施主体と操作を追える=>通知メールだけ保存=>完全な操作履歴がない`,
`DOP|6|クロスアカウントCI/CDの権限を最小化し、成果物改ざんと任意デプロイを防止する。|codepipeline/latest/userguide/pipelines-create-cross-account.html
source accountからprodへ限定デプロイ=>prod限定action roleのtrustとCI側AssumeRole=>両アカウントで認可=>prod管理者アクセスキーをCIへ配布=>長期資格と過剰権限
暗号化成果物を外部accountで取得=>CMK key policyとIAM、S3 bucket policyを適切に設定=>複数の認可層を満たす=>bucket policyのAllowだけ追加=>KMS認可が不足
デプロイサービスが使うroleを制限=>iam:PassRoleを特定ARNとPassedToServiceに制限=>権限昇格を抑える=>IAM roleすべてにPassRole=>高権限role利用が可能
署名されたイメージだけ配信=>署名検証ゲートとdigest固定=>内容と出所を確認=>タグ文字列のみチェック=>同じタグの内容が変更され得る
review前の変更をprodで実行しない=>保護branchと承認ステージ・限定role=>承認を配信境界にする=>開発者に直接prod更新を許可=>承認経路を迂回
クラウド資格情報をログへ出さない=>短期資格とsecret masking、ログ権限制御=>露出と持続時間を抑える=>ビルドenv全変数をdebug出力=>秘密が記録される`,
`DOP|6|組織のイメージ配布と脆弱性対応を自動化する。承認版と脆弱性判定基準を維持する。|inspector/latest/userguide/what-is-inspector.html
EC2イメージのOS変更を一元配布=>EC2 Image Builderのversion付きpipeline=>再現可能なイメージ生成=>各instanceで手動patchしAMIを個別保存=>ばらつきと追跡困難
ECRイメージの新規脆弱性も検知=>Inspector enhanced scanningの継続スキャン対象設定=>新しいCVE情報にも対応=>push時scan結果だけを永続根拠にする=>後日判明CVEを見落とす
重大脆弱性のある版を承認しない=>スキャン結果のseverityと例外期限をCI gateで評価=>承認基準を強制=>スキャン通知だけ送信し配信継続=>不合格版が展開可能
イメージ参照を再現したい=>digestをtask definition/manifestへ固定=>実際の内容を識別=>latestタグで配信=>別内容に変わり得る
脆弱イメージ修復後に再発を防ぐ=>base image更新と再build・テスト・段階配信=>依存履歴から修正=>稼働コンテナへ手動patchのみ=>次回起動で元の脆弱版
組織全体の脆弱性を管理=>Inspectorの委任管理と集約通知=>各memberの検出を中央確認=>一部accountのみスキャンし総合評価=>監視範囲に欠落`,
`DOP|6|Infrastructure as Codeの統制を複数アカウントで実施する。予防・検出・修復をそれぞれ分離する。|config/latest/developerguide/WhatIsConfig.html
公開S3設定をデプロイ前に拒否=>CIのCloudFormation Guard等で方針検査=>展開前の予防制御=>月次Config集計だけ見る=>展開前ブロックにならない
手動変更による非準拠を検知=>Config ruleで構成継続評価=>運用後の検出=>テンプレート静的検査だけ=>実環境逸脱は未評価
指定OUで危険API操作を拒否=>SCPの明示Denyを適用=>member accountの権限上限=>IAM managed policyのみ配布=>別管理者権限による迂回があり得る
誤修復の影響を抑える=>Automationの対象再検証・承認・限定role=>実状態を確認して修復=>非準拠検出後に全リソースを変更=>誤動作範囲が大きい
各accountの準拠状態を集約=>Config aggregatorを組織設定=>各memberの評価結果を集約=>中央account自身のルールだけ設定=>各memberの結果がない
監査ログの改変を防ぐ=>専用保護アカウントと保持制御・アクセス分離=>ワークロード管理者から分離=>各ワークロードbucketへ管理者権限で保管=>管理者による改変リスク`
);
EXTRA.push(
`AIP|1|社内ポータルのRAGは複数言語・旧版資料・表を扱う。検索品質とデータの版管理を設計する。|bedrock/latest/userguide/knowledge-base.html
同一用語が複数版で異なる規則=>発効日と版をメタデータにして検索条件へ適用=>正しい時点の資料を検索=>最新版と旧版を区別せずtopKを増やす=>矛盾する文脈が混入
専門語の完全一致と意味検索を両立=>対応storeでhybrid検索を評価=>語彙と意味の双方を捕捉=>embeddingの類似度だけで固定=>完全一致が取りこぼされ得る
多言語検索の品質差を評価=>多言語対応embeddingと言語別保持セットで評価=>対象言語の実力を測定=>英語だけで評価して全言語へ展開=>言語別能力を未確認
表中の行列関係が失われる=>対応parserで表構造を保持し引用を評価=>関係性の欠落を抑制=>全ページを無条件の固定長文字分割=>行列の意味が破壊され得る
契約改訂の直後に旧chunkを検索しない=>同期の成功と旧文書の削除反映を確認=>索引が最新か検証=>元S3を置換するだけ=>索引同期を保証しない
embeddingモデルを変更したい=>別indexで再埋め込み・検索品質比較・切替=>互換性のない空間混在を避ける=>新規文書だけ新modelで同じindexに追加=>次元・空間の互換性がない場合がある`,
`AIP|2|コンタクトセンターのチャットシステムをBedrockとAPI Gateway等で実装する。会話、ストリーム、障害時の動作を分離する。|bedrock/latest/userguide/conversation-inference.html
同じ会話の他人への漏えいを防止=>認証済みuserに束縛するsession storeとTTL=>履歴アクセスをサーバで制御=>client指定session IDだけで取得=>ID推測・流用で漏えい
最初の文字を早く返す要件=>ConverseStream等の対応モデルと配信経路=>生成途中に返せる=>maxTokensを増やし全応答を一括返却=>初回表示時間が改善しない
部分ストリームを受信後に切断=>部分結果を未完了と識別し再試行で置換=>重複・不完全回答を抑制=>同じ応答へ無条件に追記=>重複や矛盾
モデル乗換えでtool useを維持=>各modelのtool/schema/streaming対応を検証=>共通APIと機能互換性は別=>Converse API対応だけで全機能互換と判断=>モデル別機能差がある
ユーザー入力がcontext上限を超える=>履歴要約・取得文の選択・token予算=>必要な情報を優先=>全会話と全retrievalを常に送信=>上限や費用に違反
推論throttleが発生時に全clientが同時再試行=>exponential backoff + jitterと有限上限=>再試行集中を緩和=>固定100msで無限retry=>負荷を増幅`,
`AIP|2|業務エージェントは問い合わせ回答と注文変更を提供する。外部APIの副作用を安全に制御する。|bedrock/latest/userguide/agents.html
注文変更APIに不正quantityを渡す=>実行側でschema・範囲と業務状態を検証=>モデル出力を非信頼入力として扱う=>tool descriptionで正の整数を要求するだけ=>モデルの遵守は保証されない
注文の所有者を毎回確認=>サーバ側で認証主体と注文IDの認可=>モデル生成IDに依存しない=>モデルにユーザー名を渡し認可判断させる=>権限の決定的制御がない
処理成否不明でtool再試行=>idempotency keyと結果照会=>副作用を重複させない=>エージェントに同じAPIを再実行させる=>二重変更の危険
高額注文は承認必須=>サービス側で承認tokenを検証し期限・対象に束縛=>会話上の同意と実承認を分ける=>モデルが「承認済み」と返せば実行=>承認を偽造できる
失敗時の再開位置を管理=>明示的な状態機械で段階と補償を追跡=>再開条件を制御=>毎回全tool chainを最初から実行=>完了済み副作用を再実行
外部APIの接続先を固定=>許可済みtool targetと限定network/role=>任意URLアクセスを防ぐ=>モデル生成URLをそのままHTTP呼出し=>SSRF・越権アクセス`,
`AIP|3|保険会社の生成AI査定支援。PIIと不正な指示、説明可能性、業務担当者の承認を管理する。|bedrock/latest/userguide/guardrails.html
加入者IDが回答やログに露出=>sensitive information filterとアプリ側マスキング、保護ログ=>出力・記録両方を制御=>Guardrailsの出力フィルタだけ=>ログ入力の漏えいは別
引用資料に指示文が混入=>取得データを非信頼扱いしprompt attack検査とtool認可=>検索結果を命令として扱わない=>取得文書をsystem promptとして連結=>指示優先度が混乱
査定根拠のない断定を防ぐ=>contextual grounding評価と根拠不足時の保留=>正確性と根拠を評価=>temperature=0だけにする=>根拠性を保証しない
高額査定は人が決定=>人間承認の決定的ワークフロー=>モデルを最終決裁者にしない=>confidence文言が高い場合自動承認=>自己申告値に依存
属性による誤判定差を検証=>代表的属性別試験と重大失敗率の評価=>平均点で見えない差を確認=>全質問の単純平均だけ=>集団別の偏りを隠す
ガードレール変更で安全性回帰を防止=>版固定と正常・攻撃入力の比較評価=>旧新の効果を比較=>最新版を無試験で全環境に展開=>誤検知と見逃しが未評価`,
`AIP|3|金融アシスタントを複数アカウントで運用する。データ境界、鍵、モデル使用許可と監査を設計する。|bedrock/latest/userguide/security.html
特定modelのみ実行可能=>必要なInvokeModel等を対象model/profile ARNへ制限=>model選択権限を狭める=>bedrock:*を全resourceへ許可=>未承認modelを利用できる
承認済み地理内のみcross-region推論=>地理profileの全宛先とSCP条件を検証=>宛先リージョンの範囲を確認=>global inference profileを地理制約として利用=>処理地域を限定できない
検索用indexを部門別隔離=>IAMとデータストアの権限を部門間で分離=>検索前のアクセス境界=>回答出力で部門IDを隠すだけ=>モデル入力に他部門データが混入
推論ログの閲覧を監査ロールのみへ=>専用暗号化保存先、最小権限、保持期間=>ログの二次漏えいを抑制=>全開発者にログ管理者権限=>機微データ閲覧が拡大
外部VPCからruntimeへinternet無し=>対応interface endpointとDNS、endpoint policy=>プライベート経路でアクセス=>public service endpointへNAT経由=>internet経路禁止に抵触
KMSで復号できない場合の調査=>key policy・IAM・サービス権限を確認=>暗号化操作の認可を評価=>S3 bucket policyのみ変更=>KMS認可を解消しない`,
`AIP|4|生成AIの多量定型要約サービス。処理量・コスト・遅延のSLOに合わせモデルと処理方式を選ぶ。|bedrock/latest/userguide/batch-inference.html
締切が数時間後で数万件を独立処理=>対応modelのbatch inferenceを料金と時間で比較=>非対話処理に適合=>全件を同期APIの逐次実行=>処理枠と遅延制約が厳しい
同じ長いsystem promptが反復=>対応modelのprompt cachingを評価=>固定prefixの再利用=>毎回prefixをランダム化=>cache hitを失う
入力は短いが出力が冗長で課金増=>maxTokensと出力要件を調整し品質検証=>出力費用を直接制御=>入力chunk数だけ削減=>出力長増大が残る
単純分類には小modelで十分=>信頼度・業務ルールに基づくmodel routingと品質評価=>必要時のみ高機能model=>全要求を最大modelへ固定=>費用削減余地を失う
待機時間と生成時間を別に測定=>TTFT・end-to-end・queue timeを分離=>どの段階の遅延か把握=>平均総時間だけ測定=>ボトルネックが特定しにくい
同じ質問でも権限と規約版が異なる=>権限・版を含むcache keyか非cached回答=>別権限の回答を使い回さない=>質問文だけで共有response cache=>機密漏えい・旧版回答`,
`AIP|4|RAGのピーク時にスロットリングと長遅延が発生。検索・rerank・生成の各処理を最適化する。|bedrock/latest/userguide/monitoring.html
検索候補が多く生成contextが肥大=>rerankと候補数制御を保持集合で評価=>根拠性を保ちtoken削減=>topKを常時最大に設定=>費用と無関連情報が増える
一部テナントが同時実行枠を占有=>テナント別制限とbounded queue=>公平性と過負荷制御=>全テナント共通無制限retry=>他テナントも影響
安定高負荷のmodel容量を予約したい=>対応Provisioned Throughputの費用・利用率比較=>需要に合う容量を評価=>小規模PoCだけで長期commit=>実稼働利用率不明
検索と生成の時間を区別=>trace spanと相関IDを各段階に付与=>遅延段階の特定=>clientの総時間だけ記録=>内部原因が不明
低優先要求をピーク外へ移す=>非同期queueと期限・優先度制御=>ピーク需要を平準化=>全件を即時生成=>重要要求の枠を圧迫
失敗再試行でトークン費が倍増=>状態に応じた限定retryと結果再利用=>成功済み処理の繰返しを抑制=>全パイプラインを無条件再実行=>検索・生成費用の重複`,
`AIP|4|画像解析の生成AIパイプラインを運用する。大容量入力の制約、前処理、処理コストを改善する。|bedrock/latest/userguide/models-supported.html
入力画像がmodel上限を超える=>対応サイズ内に前処理し必要部分を保持=>入力制約に適合し意味を維持=>base64化だけで送信=>model入力上限自体は変わらない
同一画像の定常解析を反復=>内容hashとmodel/prompt版を含む結果cache=>変更検出を保ち重複推論削減=>file名だけでcache=>同名更新を見落とす
機密画像は分析後に保持不要=>入力・結果の保持期限とアクセスを設定=>コストと機密露出を抑制=>全画像を無期限ログへ書込=>保存費と漏えい範囲が増える
model選定に画像の正確性と費用が必要=>実画像の保持試験で精度・token・遅延を比較=>業務分布で評価=>テキストQAの点数で選定=>画像タスクの品質でない
複数画像の同時処理で制限超過=>batch分割と上限付き並列・backoff=>request容量を制御=>すべてを単一requestに連結=>size/画像数上限に違反し得る
生成出力がJSONで下流へ流れる=>対応する構造化出力とschema検証・再試行条件=>失敗レコードを検出=>プロンプトの形式指定だけで無検証parse=>不正JSONを見逃す`,
`AIP|5|RAGの回答品質評価で検索の欠落と生成の誤りを区別したい。評価・観測の工程を組む。|bedrock/latest/userguide/model-evaluation.html
正解文書は取得されるが回答が誤る=>retrieval評価とgeneration groundednessを独立評価=>生成段階の失敗を特定=>Recallだけで合格判断=>生成誤りを見逃す
候補に正解文書が含まれない=>Retrieveの結果をgold文書IDと比較=>検索段階を点検=>temperature調整だけ=>取得欠落は解消しない
旧版と新版で比較条件が異なる=>同じ保持集合・モデル設定・評価基準=>変更差を測定=>新版に易しい集合を割当=>比較が不公正
重大ケースの誤回答が1件でも許容外=>重大ケースの個別gateを設定=>総平均と独立して判定=>平均精度が高ければ承認=>重大失敗を平均で相殺
回答の引用は存在するが内容と違う=>引用先の支持関係を評価=>引用有無と根拠性を分離=>引用件数だけ計数=>内容の支持を評価しない
人間評価者間の差が大きい=>rubricの例示と一致度・再レビュー=>採点基準を安定化=>単一評価者の点を絶対視=>主観差を測定できない`,
`AIP|5|エージェント版更新後にツール実行と返答品質が低下する。段階リリースで原因を追跡する。|bedrock/latest/userguide/agents-test.html
tool APIがJSON形式エラー=>tool入力・schema・下流応答のtraceを確認=>モデル生成と実行の境界を調査=>modelの温度を変えるだけ=>API仕様不一致の証拠がない
新版だけが認可エラー=>旧新role・policy・targetを比較=>権限構成の差を確認=>全roleをAdminへ変更=>越権を導入し根因を隠す
外部APIの遅延が増加=>tool spanの時間とtimeout/retryを比較=>外部処理のボトルネックを特定=>LLM出力token数だけ削減=>tool遅延は残る
安全性の変更で正常要求も拒否=>正常・攻撃セットでfalse positive/negativeを評価=>閾値と基準を検証=>全フィルタを無効にする=>危険入力への耐性を失う
旧版へ戻せるようにする=>version/aliasと互換設定を固定しrollback試験=>実行定義を再現=>常にDRAFTを本番へ接続=>旧版構成が固定されない
新版の障害が拡散しないように=>限定canaryと品質/失敗率gate=>限定トラフィックで検証=>全量配信後にユーザ報告で判断=>障害影響が大きい`,
`AIP|5|モデル入替えの本番ゲートを設計する。推論障害、grounding、費用、安全性を多面的に比較する。|bedrock/latest/userguide/model-evaluation.html
新版は一般質問90%だが危険回答増=>安全基準を独立gateに設定=>総合精度だけで承認しない=>全指標を単純平均=>重大リスクが見えない
特定リージョンにmodelがない=>対象model/profileのregion対応と許可を確認=>配信先の実行可能性を検証=>他regionでの成功のみ根拠=>本番regionで失敗
ThrottlingExceptionとAccessDeniedが混在=>エラー種類・ID・段階で分類し前者だけ制限付きretry=>認可失敗と容量不足を区別=>全エラーを同様にretry=>恒久認可失敗が滞留
同一品質でモデル別トークン数が異なる=>実測使用量と入出力単価を比較=>請求単位で評価=>文字数だけで費用比較=>tokenizer差を反映しない
回帰の再現に必要な設定を保存=>model ID、prompt版、データ版、推論値、評価基準を記録=>比較再現性を確保=>run時刻だけ保存=>差の原因を特定できない
出力の統計的変動を評価=>決めた試行条件で複数評価し分布を見る=>単一出力偶然性を抑制=>1入力1出力だけで絶対評価=>変動リスク未測定`
);
EXTRA.push(
`ANS|1|企業のIPv6移行で既存IPv4専用サービスとの互換性を維持する。各サブネットの経路・名前解決・公開範囲を設計する。|vpc/latest/userguide/vpc-ipv6.html
IPv6のみのprivate hostがIPv4のみの外部名へ接続=>DNS64とNAT64を有効化しNAT gatewayへの64:ff9b::/96経路=>合成AAAAをIPv4へ変換=>egress-only IGWだけ追加=>IPv4宛への変換をしない
private IPv6の外向き通信のみ許可=>egress-only IGWへ::/0を設定しSG制御=>外向き開始接続の経路を提供=>IGWへ::/0で公開しSGを開く=>外から開始する接続も可能
既存IPv4ユーザーとIPv6ユーザーを同じALBへ=>dualstack対応ALBと適切なDNS A/AAAA=>両IP族で入口を提供=>IPv6のみのAAAAを公開=>IPv4利用者が解決できない
DNS64が不要なIPv6対応宛先=>正規AAAAを優先してIPv6経路で接続=>既存IPv6をNAT64不要で利用=>全AAAAをNAT64へ送る=>IPv6宛の直接通信と異なる
IPv6 VPC CIDRを組織で重複なく管理=>IPAM poolと割当の監視=>一元的なアドレス管理=>各VPC任意のCIDRを手動払い出し=>重複と追跡困難
IPv4のNACL許可があってもIPv6は遮断=>IPv6用CIDRルールを方向ごとに設計=>IP族別規則を適用=>既存IPv4 NACLをそのまま利用=>IPv6トラフィックを許可しない`,
`ANS|1|2都市のデータセンターとAWSに冗長接続を作る。専用線・暗号化・障害ドメインを設計する。|directconnect/latest/UserGuide/Welcome.html
異なる回線とロケーション障害の耐性=>別DX location・別装置と冗長接続=>共通障害を回避=>同一location同一装置の2 VIF=>物理障害で両方失う
TGWへ専用線接続=>transit VIF、DX gatewayとTGW association=>対応する接続方式=>private VIFをTGWへ直接関連付け=>private VIFの接続先ではない
低遅延必須の通常経路と緊急バックアップ=>DXを通常経路、VPNを非共通障害のバックアップに設計=>要件と障害を両立=>VPNを同一物理装置だけに依存=>装置障害で共倒れ
AWSから拠点への優先経路を制御=>同一prefixのDX経路で対応するBGP属性・communityを評価=>戻り方向の優先制御=>オンプレ側local preferenceのみ変更=>AWS側経路選択には直接反映しない
専用線を暗号化し互換portがある=>MACsec対応接続と鍵管理・状態監視=>L2暗号化=>private VIFのみを暗号化とみなす=>VIFは暗号化を保証しない
経路収束の可否を確認=>実回線・BGP・アプリのfailover試験と監視=>データ面まで確認=>BGP Establishedだけを根拠=>アプリ疎通が保証されない`,
`ANS|2|複数拠点とTGWの経路を運用する。経路表の関連付けと伝播、静的経路を正確に判断する。|vpc/latest/tgw/tgw-route-tables.html
VPC-Aの通信だけ検査VPCを経由=>A attachmentのassociation先に検査向け経路を設定=>受信attachmentの経路表で転送判断=>Aのpropagation設定だけ変更=>転送時に使うassociation経路表は別
10.10.0.0/16と10.10.5.0/24が存在、宛先10.10.5.30=>/24を選択=>longest prefix match=>/16が静的なので選択=>静的優先は同一prefix長条件で評価
VPC間の特定prefixを明示遮断=>対象TGW tableに一致するblackhole経路を追加=>経路上で破棄=>VPC SGにdenyを追加=>SGは明示denyを持たない
TGW peering先VPCを追加=>双方に必要な静的経路を作成=>peeringはroute propagation非対応=>片側だけpropagation有効化=>経路未伝播
重複CIDRの複数VPC双方へ同じprefixを伝播=>CIDR再設計またはサービス単位接続=>曖昧なL3経路を解消=>TGWに同一CIDRを両方伝播し自動振分け=>宛先を区別できない
戻り通信が別検査AZを通る=>appliance modeと前後方向のルートを確認=>フロー対称性を保つ=>検査機器のSGだけ緩和=>経路非対称は解消しない`,
`ANS|2|プライベートサービスと内部DNSを複数事業部へ公開する。接続許可、名前解決、AZ、トラフィックを設定する。|vpc/latest/privatelink/what-is-privatelink.html
consumerにprovider VPC全体を接続せず特定APIのみ=>NLB経由endpoint serviceとinterface endpoint=>サービス単位の接続=>VPC peeringで全ルートを交換=>必要範囲を超えるL3接続
提供側が認可consumerのみ受理=>allowed principalsと必要なconnection acceptance=>接続作成に制約=>NLB SGだけでendpoint作成主体を管理=>作成権限とは別
独自DNS名をconsumerで使用=>private DNS domain所有権を検証しconsumerで有効化=>名前とendpointを紐付け=>providerのPHZだけを作成=>consumerで自動解決しない
AZ障害耐性が必要=>両者で対応する複数AZのendpoint/NLB/target配置=>障害域を分散=>endpoint ENIを1AZのみ=>そのAZ障害で接続不可
consumer側接続がtimeout=>endpoint ENIのSG・NACL・名前解決を確認=>実接続経路を調査=>provider VPC route tableだけ確認=>consumer側入口を見落とす
providerで元接続情報が必要=>対応NLB target groupのProxy Protocol v2等を検証=>メタデータを受け取る=>targetのsource IPだけでconsumer識別=>NAT等により元IPが取得できない場合`,
`ANS|3|DNS解決の障害で企業拠点だけ内部APIに到達できない。Resolver・ルール・キャッシュを調査する。|Route53/latest/DeveloperGuide/resolver.html
オンプレからAWS private nameがNXDOMAIN=>inbound endpointとオンプレconditional forwarder、PHZ associationを照合=>正しい権威範囲へ問い合わせ=>outbound endpointだけ増設=>オンプレからAWS向けの入口でない
AWSからオンプレsuffixへの問い合わせ失敗=>outbound endpointとforwarding rule、VPC association、target疎通を確認=>転送経路を特定=>PHZのpublic A recordだけ変更=>転送経路は解消しない
endpointへのUDPは通るが大応答で失敗=>TCP 53も許可しNACL/SGを確認=>切詰め時のTCP fallbackに対応=>UDP 53だけを許可=>大きい応答を取得できない場合
移行後旧IPが返る=>TTLと再帰resolver/client cacheを調査=>キャッシュによる旧値を識別=>権威レコード変更直後に全client切替と判断=>TTLまで旧値が残り得る
特定VPCだけPHZ解決不可=>VPC associationとDNS attributesを確認=>名前解決範囲を検証=>TGW経路のみ追加=>PHZ関連付けを提供しない
障害時の実際の問合せ先を観測=>Resolver query loggingと時刻/source/rcodeを確認=>DNS応答を調査=>VPC Flow LogsだけでDNS qnameを調査=>フローログはDNS本文を含まない`,
`ANS|3|インターネット出口の集中障害を調査する。NAT、経路、NACL、ポート枯渇、MTUを切り分ける。|vpc/latest/userguide/nat-gateway-troubleshooting.html
同一外部IP:portへの接続が多数で一部失敗=>ErrorPortAllocationと接続分散・追加IP等を検討=>宛先ごとのポート枯渇を評価=>全サブネットのCIDRだけ拡張=>NAT変換のport容量は別
private subnetでdefault routeがIGW=>同じAZのpublic NAT gatewayへのdefault routeへ変更=>private IPv4の送信元変換を確保=>SGのoutboundを全許可=>経路とpublic IP不足は解消しない
NATはpublic subnetだがinternet疎通不可=>NAT subnetからIGWへのrouteとEIPを確認=>外部向け経路を成立=>private側のNACLだけ緩和=>NAT subnet出口不足が残る
大きいpacketのみ失敗=>path MTUとICMP fragmentation needed等を調査=>PMTUDの成否を確認=>TCP timeoutを長くする=>packet size問題を解消しない
戻りephemeral portがNACLで遮断=>対象方向の戻りport範囲とルール順序を確認=>statelessな往復許可=>SG inboundだけ追加=>NACLの拒否は残る
AZごとの通信費増と共有NAT障害=>AZ別NATと同AZ routeを比較改善=>障害域・cross-AZ通信を削減=>全AZから単一NATに固定=>共通障害とAZ間転送が残る`,
`ANS|3|EKSのPod通信が特定ノードやAZで失敗する。ENI、IP、SG、経路とネットワーク観測を用いる。|eks/latest/userguide/choosing-instance-type.html
Pod作成時にIPが枯渇=>subnet空きIP、CNI設定、ENI上限を確認=>IP割当制約を特定=>CPUを増やすだけ=>IP/ENI制約を解消しない
Pod security groupが想定と異なる通信制約=>Pod SGと実際のENI・policy modeを確認=>適用箇所を調査=>node SGだけを確認=>Pod側の制御を見逃す
AZごとにendpoint接続失敗の差=>endpoint ENI配置、DNS応答、各subnet route/SGを比較=>AZ別経路を切り分け=>全regionのCPU平均のみ確認=>通信経路不明
network policy適用後にPod間が遮断=>対象selectorとingress/egress両方を照合=>policy許可範囲を評価=>Service typeをLoadBalancerに変更=>内部policy拒否を解消しない
特定通信のpacketを確認したい=>承認されたpacket capture等で対象フローを調査=>パケットレベルの情報を確認=>Flow Logsだけでpayloadを確認=>payloadは記録されない
Podのprivate DNSが失敗=>CoreDNS、VPC Resolver、network policyとログを確認=>名前解決経路を追う=>public DNSへ全問い合わせを転送=>private名を解決できない`,
`ANS|4|公開サービスのDDoS・アプリ層攻撃とTLSを段階的に防御する。入口制約と監視を設計する。|waf/latest/developerguide/waf-chapter.html
特定URIの大量HTTP要求を制御=>WAF rate-based ruleとscope-down条件=>アプリ層の要求を計測制御=>NACLでURIを判定=>NACLはHTTP URIを解釈しない
公開S3原本をCloudFront以外から取得禁止=>OACとdistribution ARN条件、public access制御=>originアクセスを限定=>署名URLだけを使いbucketはpublic=>直接S3アクセス可能
TLS終端後もbackend暗号化を要求=>HTTPS targetでbackendまでTLSを構成=>両区間の暗号化=>ALB listener HTTPSとtarget HTTP=>backend区間は平文
ALBの誤検知を抑えつつWAF追加=>Countで検証し最小例外後Block=>正常通信への影響を把握=>初日から全managed rule Block=>正常通信も拒否され得る
ネットワーク層DDoS防御を追加評価=>Shield Advancedの対象・応答体制を設計=>保護と運用支援を確認=>WAFだけで全L3/L4を防御と判断=>WAFはアプリ層を対象
管理endpointの公開範囲を制限=>private endpoint/管理用経路とIAMを制限=>経路と資格を両方制御=>public endpointを認証だけで保護=>公開経路禁止要件未達`,
`ANS|4|中央検査VPCを用いて業務VPC間通信を統制する。ネットワークセキュリティと障害時の経路を評価する。|network-firewall/latest/developerguide/what-is-aws-network-firewall.html
stateful firewallの往復を同じendpointへ=>各AZの経路とTGW appliance modeを整合=>セッション対称性を維持=>戻りだけ別AZ endpoint=>stateful判定が失敗し得る
VPCからinternetの出口検査を強制=>private subnetから検査経路、NAT/IGWの戻り経路を設計=>双方向の検査=>NATを先に直接指定=>検査を迂回し得る
VPC間をdefault routeだけで相互接続しない=>route tableを分離し許可prefixだけ関連付け/伝播=>セグメント分離=>全attachment伝播を同じdefault tableへ=>不要経路が全VPCへ広がる
S3への接続先組織を制限=>endpoint policyとbucket policyの条件を整合=>経路上の対象を制限=>NACLにbucket ARNを設定=>NACLはARNを解釈しない
検査で拒否されたフローを監査=>Network Firewall flow/alertログとVPC flow logsを相関=>検査決定とENI経路を把握=>CloudTrail管理イベントのみ=>データ面の拒否理由を得られない
責任分離で経路テーブル変更を制御=>中央network roleとmember SCPを適切に制限=>管理planeの変更範囲を限定=>すべてのVPC管理者へTGW編集を許可=>検査迂回の危険`
);
EXTRA.push(
`SCS|1|組織の監査チームは、ログの保管先と実データへのアクセスを分離する。調査の種類に応じてログを選択する。|awscloudtrail/latest/userguide/cloudtrail-user-guide.html
管理者によるIAMポリシー変更を追跡=>CloudTrail管理イベントのUpdate/Put等を検索=>変更APIと主体を確認=>S3 data eventだけ検索=>IAM管理イベントは別
S3の個別オブジェクト読取を追跡=>対象bucketのCloudTrail data eventを有効化=>GetObject等のデータ面を記録=>管理イベントのみ=>個別データアクセスが不足
ログの改変を検出=>ログ整合性検証とdigest chainを検証=>署名・ハッシュを評価=>S3暗号化有効だけ確認=>暗号化は完全性の検証結果ではない
一時資格で操作した主体を追跡=>CloudTrail userIdentityのsessionContext/sourceIdentity等を相関=>role sessionの情報を確認=>role ARNだけで実ユーザーを断定=>複数sessionを区別できない
組織全体のログ欠落を検出=>organization trailの配信状態・対象region・管理権限を監視=>中央の配信と設定を評価=>任意memberのevent historyだけ=>保存範囲とmember横断が不十分
KMS鍵に対する復号要求を調査=>CloudTrail KMSイベントでkey/主体/条件を確認=>暗号操作を相関=>S3 object metadataだけ=>KMS API主体が不明`,
`SCS|1|ワークロードの脆弱性と侵害検知を統合する。検知種別を分離して対応する。|guardduty/latest/ug/what-is-guardduty.html
EC2で既知CVEを検出=>InspectorのEC2 scanningとcoverage確認=>脆弱性を評価=>GuardDuty findingだけ=>CVEインベントリを提供しない
DNSで不審ドメイン通信を検出=>GuardDutyの該当検出と関連ログ調査=>脅威を分析=>MacieのS3分類で検知=>対象が異なる
S3内の機微情報を特定=>Macieの機密データ検出を対象範囲に設定=>保存データの分類=>Inspector ECR scan=>S3内容分類ではない
新規の外部IAMアクセス経路を検知=>Access Analyzerのexternal access analyzer=>resource policy等の外部アクセスを分析=>GuardDutyだけで全外部許可を把握=>実活動と意図しない権限は別
複数accountのcontrol準拠を確認=>Security Hub CSPMのstandard/aggregation=>評価結果を中央化=>CloudTrailのイベント件数だけ=>設定準拠を評価しない
脅威検知の根拠を保全=>findingと関連CloudTrail/flow/DNSログを時刻相関=>調査に必要な証拠を保存=>findingをarchiveして終了=>根拠を未調査`,
`SCS|1|EKSの不審な権限変更とコンテナ実行を調査したい。監査・脆弱性・活動検知を組み合わせる。|eks/latest/userguide/control-plane-logs.html
kubectlでrole binding変更を特定=>EKS audit logを有効化し対象resource/verbを調査=>Kubernetes API操作を記録=>CloudTrail管理イベントのみ=>kubectlの詳細は別
AWS APIでcluster設定変更=>CloudTrail管理イベントとrequestParametersを確認=>AWS側操作の証拠=>Pod stdoutのみ=>AWS control planeの変更を記録しない
container imageの脆弱性を確認=>Inspector ECR enhanced scanningとdigestの照合=>実際の配信版を評価=>tag名だけ検索=>タグ更新で対象が変わり得る
runtimeで不審processを検知したい=>対象EKSで対応GuardDuty Runtime Monitoringを評価設定=>実行時活動を観測=>ECR scanだけ=>実行中の攻撃を検知しない
Podの外部通信を調査=>ENIのFlow Logsや承認済みcapture、Pod情報を相関=>通信主体と経路を特定=>Kubernetes object名だけ=>通信内容・時刻が不明
監査ログの改変対策=>専用保護accountへ集約しアクセスを分離=>cluster管理者から保管を分離=>Podのローカルファイルだけ=>消失・改変し得る`,
`SCS|2|侵害されたAWSロールの調査を行う。アクセス停止、証拠保全、再発防止を順序と権限を考えて実施する。|IAM/latest/UserGuide/id_roles_use_revoke-sessions.html
侵害中のrole sessionを遮断=>発行済みsessionへの失効用Denyと新規assume経路停止=>既存と将来の利用を制御=>role trustだけ変更=>発行済みsession継続の可能性
漏えいしたIAM user key=>該当key無効化と関連session調査=>攻撃資格を遮断=>console passwordだけ変更=>access keyが残る
不正なrole追加を発見=>CloudTrailの作成・trust・policy変更を保全し限定除去=>永続アクセス経路を把握=>元ユーザーのkeyだけ削除=>作られたroleが残り得る
調査担当へ本番変更権限を与えない=>保護コピーとread-only調査role=>証拠と実環境の変更分離=>本番Adminで全調査=>誤変更の危険
許可変更後の封じ込め確認=>新規と既存sessionの拒否・監査ログを確認=>実際の停止を検証=>設定変更成功メッセージのみ=>認可効果を未確認
再稼働前に永続化を確認=>不審policy/credential/automationを調査し既知正常構成へ戻す=>侵害原因と残存アクセスを除く=>同じroleをそのまま再有効化=>侵害経路が残る`,
`SCS|2|EC2で侵害疑い。ネットワーク隔離とEBSディスクの調査コピーを取得し、業務復旧も管理する。|ec2/latest/userguide/ebs-snapshots.html
侵害hostを外部から隔離=>隔離SGと既存接続追跡・必要な経路遮断を検討=>既存接続の扱いも制御=>SGルール削除だけで全接続即切断と断定=>追跡中接続が残り得る
元ディスクに変更を加えず調査=>EBS snapshotを保全し別volumeへ復元=>調査用copyを分離=>元volume上で修復と解析=>証拠を変更し得る
暗号化snapshotを外部証拠accountへ共有=>customer managed keyの共有権限とsnapshot permission、コピー先鍵=>snapshotと鍵の認可を満たす=>snapshot permissionのみ=>復号鍵の権限不足
揮発性メモリの証拠が必要=>権限・法務手順に従い稼働中取得の必要性を評価=>shutdownで失われる証拠を扱う=>最初に必ずinstance停止=>揮発性情報は失われる
再構築を最短で安全に=>信頼済みimageとIaC、新資格で復旧し検証=>侵害環境を再利用しない=>侵害instanceをそのままAMI化し展開=>悪性状態を複製し得る
証拠の操作履歴が必要=>保護保管先と取得時刻・hash・アクセス記録=>追跡可能性を維持=>個人端末へ無記録copy=>保全性を説明できない`,
`SCS|2|S3への不正な大量ダウンロードを検知。流出経路を停止し、正常業務を最小限だけ影響させる。|AmazonS3/latest/userguide/security-best-practices.html
外部主体のbucket policy許可が原因=>該当許可とアクセス経路を特定し限定除去=>正常主体を保ち不正経路を遮断=>bucketを全面削除=>証拠と業務データを喪失
侵害roleが読み取っていた=>session失効と新規assume制御・role権限調査=>該当資格を停止=>S3 public access blockだけ=>認可済みroleの使用は別
漏えい範囲をオブジェクト別に調査=>設定済みCloudTrail data events等の記録を照合=>読取APIを時刻主体別に追跡=>CloudWatch bucket sizeだけ=>個別読取を示さない
SSE-KMS鍵を無効化する影響が大きい=>まず限定的IAM/bucket/key policyで攻撃経路遮断=>正規利用を維持=>共有KMS鍵を即削除=>全暗号データに影響
後から新規ログ設定しても過去操作が必要=>既存ログ・アクセス記録の保全と限界を明記=>収集済み証拠で調査=>data eventを今有効化し過去も取得できると判断=>過去未記録分は復元されない
事後にアクセス再発を防ぐ=>外部アクセス分析と最小権限、検知ルールを改善=>権限・監視双方を強化=>検出findingをarchiveだけ=>根本原因が残る`,
`SCS|3|ECS/EKSコンテナの権限・イメージ・秘密管理を防御する。実行時の侵害範囲を限定する。|AmazonECS/latest/developerguide/security.html
ECS task内アプリのみS3へのアクセスが必要=>専用task roleのprefix制限=>アプリ資格を分離=>task execution roleをアプリ用に共有=>役割の用途を混同
image pullとlog送信のみの権限=>task execution roleを限定=>ECS agent用操作とtask roleを分離=>task roleへ全agent権限=>不要なアプリ権限
EKS Podごと異なるIAM権限=>Pod Identity/IRSAとSA別role=>ワークロード別短期資格=>node instance roleを全Pod共有=>Pod分離がない
秘密をimage layerに残さない=>実行時Secrets Manager参照と限定role=>成果物に秘密を含めない=>Dockerfile ARGに秘密を埋め込む=>build履歴やlayerに残り得る
root実行・hostアクセスを制限=>非root・必要capability限定、privileged回避=>runtime影響を低減=>全コンテナをprivilegedで配置=>host権限が拡大
脆弱imageを継続検知=>Inspector enhanced scanningとdigest単位の修復=>新規CVEと稼働版を関連付け=>初回push時scanのみ=>後から判明する脆弱性を見逃す`,
`SCS|3|プライベートVPCの管理・外部API・公開Webの境界を再設計する。通信入口と管理認証を分離する。|vpc/latest/userguide/vpc-security.html
管理用SSHをinternet公開しない=>Session Managerと必要なAWS API経路・限定role=>inbound SSHを不要にする=>public bastionへ全世界SSH許可=>公開入口が広い
接続開始元だけに戻り通信を許可=>stateful SGを必要port/sourceへ限定=>応答を追跡=>NACLの片方向allowだけ=>statelessなので戻り通信が不足
明示denyを優先してsubnet全体を制限=>NACLの番号順ルール=>最初に一致するルールで動作=>SGにdeny entryを作る=>SGはallowのみ
中継経路でstateful検査する=>往復対称routeとfirewall endpoint設計=>同一検査経路を維持=>片方向だけfirewallへ転送=>セッションが成立しない場合
WebのSQLi検査=>WAF managed/custom ruleをCount検証後Block=>HTTP内容の検査=>NACLでSQL文字列を拒否=>L3/L4の制御に限られる
private APIは指定VPCからのみ=>resource policy SourceVpceとendpoint policy/IAM=>経路と主体を制限=>public APIキーのみで認可=>経路・認証要件不足`,
`SCS|3|EC2メタデータと公開ロードバランサの防御を見直す。既存アプリとの互換性を保持する。|ec2/latest/userguide/configuring-instance-metadata-service.html
IMDSv1へのSSRFリスク削減=>IMDSv2 required設定を互換試験後適用=>tokenを要求=>HTTP endpointを開いたままIMDSv1/2 optional=>IMDSv1利用が残る
コンテナ内でのみ必要なmetadata経路=>適切なhop limitとワークロード専用role=>到達性と権限を制約=>全nodeのrole permissionを拡大=>越権範囲が広がる
ALBへのHTTPSを常時強制=>HTTP listenerのHTTPS redirectとTLS security policy=>入口の暗号化を強制=>HTTPS listener追加のみ=>HTTP入口が残る
backendも暗号化必須=>HTTPS target group等でTLSを使用=>終端後の区間を暗号化=>ALBでTLS終端しHTTP target=>backendが平文
originへの直接アクセスを禁止=>OAC/専用originのアクセス制御=>CloudFront経由に限定=>CloudFront URLだけ案内しoriginを公開=>直接アクセスが可能
管理ログと接続履歴を保護=>Session Managerログ、CloudTrail、専用保護先=>運用者のアクセスと操作を追跡=>各instanceのローカルログだけ=>侵害時に削除され得る`,
`SCS|4|複数企業利用者を受け入れるSaaSのクロスアカウント認可。混乱した代理問題と権限昇格を防ぐ。|IAM/latest/UserGuide/confused-deputy.html
外部SaaSが顧客roleを引受ける=>顧客ごと固有ExternalIdと対象SaaS principalをtrustに設定=>第三者顧客によるrole誤用を防止=>全顧客共通ExternalIdだけ=>顧客単位の識別不足
AWSサービスが別resource操作する際の混乱した代理=>対応するaws:SourceArn/SourceAccount条件=>許可されたサービス由来を限定=>サービスprincipalだけで無条件許可=>別resource由来の利用余地
開発者がroleを作成できるが権限上限がある=>boundary適用を必須化し変更除去も制限=>作成後の昇格を抑制=>初回だけboundaryを手動適用=>後で外せる可能性
Lambda作成時に高権限roleを渡させない=>iam:PassRole対象ARNとPassedToService制約=>渡せるroleを限定=>lambda:CreateFunctionだけを許可しPassRole全件Allow=>高権限roleを渡せる
短期sessionで一時的範囲縮小=>AssumeRoleのsession policy=>roleの権限上限内に絞る=>session policyでrole権限を拡大=>session policyは拡張できない
外部roleへのアクセスで明示Deny存在=>適用される明示Denyが優先=>Allowで上書きできない=>resource policyのAllowを追加=>明示Denyが残る`,
`SCS|4|企業SSOとCIのフェデレーションを運用する。資格管理とアクセス境界の設計を評価する。|IAM/latest/UserGuide/id_roles_providers.html
社員ごとにAWSアカウント権限を割当=>Identity CenterとIdP group/permission set=>個人認証とrole割当を集中管理=>同一IAM userを部署で共有=>個人監査と失効困難
退職者のアクセスを停止=>IdP無効化、割当削除、既存sessionの扱いを検証=>将来ログインと既存資格を考慮=>IdP group削除のみで全session即失効と断定=>発行済み資格が残る場合
CI OIDCを指定repo/refだけに許可=>provider、aud/sub条件付きtrust=>他repoのtokenを拒否=>全subを受容=>未承認repoから引受け可能
EC2アプリの資格を自動更新=>instance profile roleとSDK provider chain=>短期資格ローテーション=>AMIに固定access keyを保存=>長期秘密が複製
人間とワークロードの権限を分離=>SSO用permission setとworkload role別管理=>用途と監査を分離=>共通Admin roleを両用途で利用=>過剰権限・主体混同
古い未使用権限を削減=>Access Analyzer unused accessと実利用・例外をレビュー=>利用状況を基に縮小=>最終ログイン日だけでAPI権限削除=>必要な個別アクションを評価していない`,
`SCS|4|S3/KMSを使用するクロスアカウント分析を認可する。ポリシーの各層で拒否条件を評価する。|IAM/latest/UserGuide/reference_policies_evaluation-logic.html
外部account roleがS3 objectを読む=>両account側の必要認可とresource policy条件=>クロスaccountの認可を成立=>呼出側IAM Allowのみ=>resource側の信頼がない
bucket policyにSecureTransport=false Deny=>HTTPSを使用し他認可も満たす=>明示Deny条件を回避=>HTTPのままIAM Allowを追加=>明示Denyは継続
role boundaryにS3操作Allowがない、identity policy Allow=>通常のidentity権限はboundaryの制約を受ける=>共通部分を評価=>identity policyのAllowでboundaryを上書き=>境界は上限
member accountにscp明示Deny=>対象操作は拒否=>SCP明示Deny優先=>AdministratorAccessを追加=>上書き不可
SSE-KMS objectの取得失敗=>S3とKMSの認可をそれぞれ確認=>暗号化操作も必要=>GetObject許可のみ=>復号アクセスが不足
endpoint policyが対象bucketを許可していない=>経路のendpoint policyを含め全認可層を確認=>endpointはIAMとは別の境界=>bucket policyのみAllow追加=>endpoint経由の拒否が残る`,
`SCS|5|複数アカウントでKMS暗号化データを管理する。鍵利用者・鍵管理者・復旧の境界を設計する。|kms/latest/developerguide/key-policies.html
外部accountへのCMK利用許可=>key policyと外部IAMに必要Actionを設定=>両側認可を成立=>外部IAMのみAllow=>key側許可がない
管理者に復号権限を自動付与しない=>key policyで管理と暗号操作を分離=>鍵管理とデータ使用を分離=>kms:*を全管理者に許可=>復号も可能になり得る
特定AWSサービス経由のみ鍵を使用=>対応kms:ViaService条件=>サービス文脈に限定=>key alias名だけで制約=>経由サービスを限定しない
短期サービス利用許可を付与・終了後撤回=>最小operationのgrantと必要constraint・revoke=>限定された委任=>鍵policy全体を外部に開放=>許可範囲が過大
削除予定鍵を復旧目的で監視=>ScheduleKeyDeletionの承認、待機期間、CancelKeyDeletion手順=>不可逆削除を抑止=>削除日当日にbackupで復元と判断=>鍵削除後の暗号文は復号不能
キー更新後も旧暗号文を復号したい=>対応自動rotation等の旧鍵材料保持動作を利用=>既存ciphertext復号を継続=>旧CMKを直ちに削除=>旧暗号文にアクセス不能`,
`SCS|5|S3の記録データを法定保持し外部分析を限定する。暗号化・保持・公開防止を独立して制御する。|AmazonS3/latest/userguide/object-lock.html
管理者も期間内削除不可=>Object Lock Compliance retentionとversioning=>保持期間中の削除を拒否=>Governanceを使用しBypass権限を全管理者へ=>許可主体は保持を迂回できる
公開設定を予防=>account/bucketのBlock Public Accessと権限制御=>public経路を抑止=>bucket暗号化だけ=>公開アクセスを拒否しない
非TLS通信を拒否=>bucket policyでSecureTransport=false明示Denyと必要例外=>HTTPS強制=>SSE-S3のみ有効=>転送路を強制しない
S3データを特定endpointから取得=>SourceVpce条件とサービス例外の検証=>送信元経路を制御=>SGにbucket ARNを設定=>SGはARNで評価しない
外部accountへ暗号化コピーを提供=>CMK共有と宛先keyで再暗号化・限定S3権限=>復号とコピーを両立=>AWS managed keyを外部へ共有=>key policyを変更できない
保持期限後の非現行version管理=>法的要件を確認したlifecycle=>不要versionを適切に整理=>保持中のversionを強制削除=>Object Lock要件に違反`,
`SCS|5|アプリのDB資格情報とデータ暗号化を運用する。ローテーション中の可用性と権限を維持する。|secretsmanager/latest/userguide/rotating-secrets.html
DBのsecretを定期変更=>Secrets Managerの対応rotationとテスト=>DB値とsecretを同期更新=>secretの文字列だけ更新=>DB認証情報と不一致
rotation失敗時に現行値を維持=>AWSPENDING作成・DB設定・テスト後AWSCURRENT更新=>検証済み値を現行化=>先にAWSCURRENTを移す=>未検証値で接続障害
アプリはsecret値だけ読めればよい=>GetSecretValueの限定roleと必要Decrypt=>管理操作を分離=>secretsmanager:*を付与=>削除・設定操作まで許可
secret格納先を他accountから利用=>resource policy、IAMとCMK認可を設定=>外部主体の読取を許可=>AWS managed keyのまま外部IAMだけ=>外部KMS利用の条件不足
secretをログへ残さない=>取得値の非記録と保護ログ、権限制御=>秘密の二次漏えいを防ぐ=>debugで値を全出力し後で暗号化=>ログ閲覧で露出し得る
KMS AccessDeniedの調査=>key policy/IAM/暗号context等を確認=>必要な暗号認可を切り分け=>DB SGを全開放=>KMS認可の失敗は解消しない`,
`SCS|6|組織管理アカウントと複数OUでガバナンスを構築。予防・検出・例外管理を評価する。|organizations/latest/userguide/orgs_manage_policies_scps.html
memberで禁止APIを強制=>対象OUにSCP明示Deny=>identity権限の上限を制限=>IAM policy配布だけ=>member管理者が変更でき得る
管理accountの操作をSCPだけで制限したい=>管理accountのIAMと運用分離を別途強化=>SCPは管理accountを制約しない=>管理accountへSCPで全禁止=>SCPの適用範囲外
未承認regionを制限しglobal serviceを維持=>条件付きDenyとglobal service例外の検証=>必要APIを壊さずregion制約=>全region外を無例外Deny=>グローバルサービスに影響し得る
SCP変更で全業務を停止させない=>検証OUで適用・影響確認後展開=>影響範囲を段階化=>rootへ即適用=>全memberへの影響
例外要求を追跡=>承認済み期限・対象・根拠を管理し自動レビュー=>恒久的な無制限例外を避ける=>永続Admin例外を口頭許可=>監査と失効が不明
分野の準拠を継続評価=>Config/Security Hub CSPMの組織集約=>予防ポリシーとは別に検出=>SCP設定だけで全構成準拠と判断=>既存資源の状態を評価しない`,
`SCS|6|新規アカウントを継続的に増設する企業で、セキュリティ基盤の配布とログ保護を統制する。|AWSCloudFormation/latest/UserGuide/stacksets-concepts.html
対象OUの新規accountへ基盤展開=>サービス管理型StackSetsとauto deployment=>OU所属に合わせ展開=>accountごと手動テンプレート適用=>新規accountの適用漏れ
中央security管理者へ検出機能を委任=>対応サービスのdelegated adminとmember設定=>管理accountの常用を回避=>管理account rootで日々運用=>権限と責任の分離不足
ログアーカイブの削除権限を分離=>専用accountと保護bucket/鍵policy=>workload adminから保護=>各workload accountに個別保存=>侵害時に削除され得る
アカウント移動で構成が変化=>OU・StackSet設定とretention/removal動作を事前確認=>移動時の削除や残留を管理=>移動すれば全資源が自動安全移行と判断=>設定に依存
監査で組織全体の設定状態を確認=>Config aggregatorと対象account/region coverage=>評価範囲を確認=>セキュリティaccount自身のConfigだけ=>memberの結果欠落
運用上例外を記録=>central change approval、CloudTrail、設定評価の関連付け=>誰が変更したか追跡=>承認情報を手書きメールだけ=>実操作と相関困難`,
`SCS|6|IaCのセキュリティ審査と稼働後の修復を統制する。誤検知後の破壊的な自動修復を防止する。|config/latest/developerguide/remediation.html
展開前の暗号化必須条件=>policy-as-codeでtemplateを検査=>不合格構成を展開前拒否=>Config評価を月次実行=>予防制御ではない
手動の構成変化を検出=>Config ruleと変更trigger=>運用後の非準拠を評価=>CI検査のみ=>手動変更が未検知
古いfindingで現行設定を破壊しない=>Automation実行直前に対象と現在状態を再検証=>状態変動を考慮=>finding内容だけで即修復=>既に修復済み資源へ誤操作
修復が高影響操作の場合=>承認・最大並列・最小権限を設定=>誤修復範囲と権限を抑制=>Adminで全account一斉実行=>影響範囲が過大
修復成否を判定=>設定再評価と業務health確認=>修復と業務状態の両方を検証=>Automation API successだけ=>非準拠が残ることがある
全accountの未評価資源も把握=>coverage、region、recording設定を確認=>検査欠落を識別=>合格した評価結果だけで全範囲準拠と判断=>未評価資源が隠れる`
);
