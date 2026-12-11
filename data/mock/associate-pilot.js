// Original practice scenarios. These are not AWS exam items.
// Each row: domain|source path|scenario|correct options prefixed +, each with :: reason.
const DEA = `
1|glue/latest/dg/monitor-continuations.html|毎時S3に追記されるファイルをGlueで処理。再実行時に処理済み入力を飛ばすが、出力重複は別途防ぎたい。必要な対策を2つ選べ。|+ジョブブックマークと安定したtransformation_ctxを使用::入力の進捗を保持|+出力を業務キーで冪等にする::ブックマークだけでは出力をロールバックしない|Crawlerを毎回削除::進捗管理ではない|S3バージョニングを無効化::入力チェックポイントではない|最大同時実行数を増やす::出力の一意性を保証しない
1|streams/latest/dev/enhanced-consumers.html|4チームが同じKinesisストリームを独立して読み、標準GetRecordsの共有読み取り容量で競合。各チームの低遅延要件を満たすには？|+Enhanced fan-outの登録コンシューマーを使用::専用読み取りスループット|Firehoseのバッファ時間を増加::共有読み取りを解消しない|S3ライフサイクルを設定::ストリームに無関係|パーティションキーを固定::ホットシャードを生じる
1|dms/latest/userguide/CHAP_Task.CDC.html|Oracle移行で初期ロード後も更新を取り込みたい。移行中の欠落を防ぐため2つ選べ。|+フルロードとCDCを組み合わせる::初期データと継続変更を処理|+ソースのログ保持と必要な補足ログを設定::変更取得に必要|フルロードのみで完了::ロード後の更新を逃す|ターゲットのスナップショットだけ取得::変更捕捉にはならない|ソースのアーカイブログを毎分削除::CDCが追随できなくなる
1|firehose/latest/dev/record-format-conversion.html|JSONイベントを分析S3に蓄積。SQLクエリで列選択時のスキャン量を減らし、独自変換サーバーを持ちたくない。|+FirehoseでGlueスキーマを利用しParquetへ変換::列指向ファイルでスキャンを軽減|JSONを非圧縮で保存::必要列だけの読取に不利|各イベントを独立CSVオブジェクトにする::小ファイルが増える|S3 Glacier Deep Archiveへ直接格納::即時分析に不適
1|athena/latest/ug/partition-projection.html|日付と地域が規則的なS3プレフィックス。Athenaで大量のパーティション登録が負担。選ぶ対策は？|+パーティションプロジェクションで値範囲とロケーションを定義::規則からパーティションを生成|SELECT *に変更::メタデータ負荷を減らさない|CTASを毎クエリ実行::新規ファイル生成が必要|日付条件を削除::対象が増える
1|glue/latest/dg/data-quality.html|売上集計で金額NULLとスキーマの変化を早期検出し、不良データを公開したくない。2つ選べ。|+Glue Data Qualityで完全性や型のルールを実行::品質条件を評価|+ルール結果を使い公開工程を条件分岐::不合格バッチを隔離|Crawler成功だけで公開::値の品質は保証しない|NULLをすべて0に置換::異常を隠す|ログ出力を停止::検出を難しくする
1|step-functions/latest/dg/concepts-error-handling.html|ETLオーケストレーションで一時的なAPIスロットリングと恒久的な入力エラーを区別する。|+一時障害をRetry、恒久障害をCatchで隔離::回復可能性に応じて処理|全例外を無制限再試行::恒久障害でも停止しない|並列Mapを最大化::スロットリングを悪化させ得る|常に成功状態に遷移::欠損を隠す
1|emr/latest/ManagementGuide/emr-managed-scaling.html|EMRのバッチは夜間長時間と短い突発処理が混在。タスク負荷に合わせてコストを抑えたい。2つ選べ。|+対応するEMR managed scalingで容量範囲を設定::需要に追従|+中断耐性のあるタスク容量にSpotを検討::計算コスト低減|全ノードを固定最大容量::アイドルコスト|HDFSデータ保持をSpotのみへ依存::中断リスク|S3ログを削除::計算容量に影響しない
1|glue/latest/dg/aws-glue-programming-etl-connect-jdbc-home.html|GlueがプライベートRDSのデータを読みS3に出力。DB公開禁止。接続に必要な2つは？|+VPC接続と適切なサブネット・セキュリティグループ::DBネットワークへ到達|+S3への必要なVPC経路を確保::プライベート環境から出力|RDSにPubliclyAccessibleを強制::禁止条件に反する|DBの認証を無効化::権限管理を損なう|CloudFrontをDBに接続::JDBC経路にならない
1|athena/latest/ug/ctas.html|毎日同じ巨大CSVを集計。元データを保持したまま分析向けコピーを作りたい。|+CTASで列指向・圧縮・適切な分割のテーブルを作る::分析向け物理形式に変換|ビューだけ作成::元ファイルの物理形式は変わらない|クエリ結果のCSVを毎回コピー::変換の効率化にならない|S3のタグを増やす::クエリ読み取り形式は変わらない
1|msk/latest/developerguide/what-is-msk.html|既存Kafka ProducerとConsumerをコード変更最小でAWSに移行したい。ブローカー運用を減らす。|+Amazon MSKを利用::Kafka互換のマネージド環境|SQS Standardへ直接置換::Kafka APIとは異なる|RDSへログをINSERT::Kafkaプロトコル非互換|SNSメール購読::ストリーム処理の互換性なし
1|streams/latest/dev/kinesis-using-sdk-java-add-data-to-stream.html|特定顧客のイベントが集中しKinesisで書き込みスロットリング。顧客内の厳密順序は不要。2つ選べ。|+パーティションキーに適切な分散要素を追加::偏りを軽減|+シャード容量とスロットリングメトリクスを確認::容量不足を切り分け|全イベントのキーを同じ値にする::偏りを悪化|コンシューマー数だけ増やす::書き込み容量解消にならない|S3保存後の圧縮を変更::投入時の競合には無関係
1|glue/latest/dg/add-crawler.html|異なるスキーマのログが同じS3親プレフィックスに混在しCrawlerのテーブル推論が不安定。|+データ種別ごとに包含パスを分離する::異質なスキーマの混在を避ける|全ログを単一ファイルへ結合::異なる構造が混ざる|機密情報を列名へ記載::推論問題を解消しない|Athenaの出力バケット変更::入力の推論には無関係
1|emr/latest/EMR-Serverless-UserGuide/emr-serverless.html|断続的なSpark処理でクラスター運用不要、ジョブに応じた容量確保を希望。|+EMR Serverlessでアプリケーションとジョブを実行::サーバー管理を抽象化|固定EC2 Sparkを24時間起動::常時管理が必要|S3 Selectで任意Sparkジョブ実行::Spark実行基盤ではない|DynamoDB StreamsへPySparkを直接投入::汎用Sparkランタイムではない
1|step-functions/latest/dg/state-map-distributed.html|多数のS3オブジェクトを独立処理したい。下流APIの容量制限も守る。2つ選べ。|+Distributed MapでS3入力を分散処理::大規模反復に対応|+MaxConcurrencyを下流容量に合わせる::並列数を制御|全オブジェクトを単一Lambdaのメモリに格納::メモリ制約|全Mapの失敗を無視::欠損の危険|API制限を無視して最大並列::スロットリングの危険
1|lambda/latest/dg/with-kinesis.html|Kinesisイベントの一部が不正でLambdaのバッチ全体が繰り返し失敗。2つ選べ。|+部分バッチ失敗報告を有効化::再処理範囲を抑制|+失敗時の再試行制限・宛先を設計::毒性レコードを隔離|失敗しても常に成功を返す::処理漏れを隠す|ログを削除::原因調査不能|ストリーム保持時間を最短化::未処理データ喪失リスク
1|glue/latest/dg/aws-glue-programming-etl-format-json-home.html|GlueでネストJSONの配列を行へ展開して集計する。配列要素単位の件数が必要。|+Sparkのexplode等で配列を行へ展開::要素単位へ正規化|列名を変更するだけ::行数は変わらない|全JSONを文字列として集計::内部要素を数えない|Crawler頻度だけ増やす::変換はしない
1|dms/latest/userguide/CHAP_Tasks.CustomizingTasks.TableMapping.html|DMSで一部のテーブルだけ移行し、対象のスキーマ名も変更したい。2つ選べ。|+選択ルールで対象テーブルを指定::移行範囲を制御|+変換ルールで対応するスキーマ名を変更::名前のマッピング|サブネット名をスキーマ名にする::データマッピングではない|CDCを無効化すれば改名される::無関係|ターゲットを全削除::必要な選択ではない
1|firehose/latest/dev/dynamic-partitioning.html|配信イベントの店舗IDでS3プレフィックスを分離してAthenaで絞り込みたい。|+Firehose dynamic partitioningでレコードのキーから配信先を決定::値に応じて分割|S3のバケット名をイベントごとに作る::バケット増加・運用負担|IAMロール名を店舗IDにする::データ配置を変更しない|すべて固定プレフィックス::店舗条件で絞りにくい
1|glue/latest/dg/aws-glue-api-crawler-pyspark-extensions-dynamic-frame.html|入力で同じ属性が数値と文字列の両方として到着。型不一致を明示的に解決したい。|+DynamicFrameのResolveChoiceで型対応を定義::曖昧な型を処理|Crawlerを停止::型変換は起こらない|S3暗号化を解除::型に無関係|全列を削除::全列を削除すると分析に必要な値も失います。型が揺れる属性を明示的に変換し、変換できなかったレコードを検出できるようにします。
1|streams/latest/dev/kinesis-record-processor-scaling.html|KCLアプリでシャード分割後も処理を続け、再起動後に最後の進捗から再開したい。2つ選べ。|+KCLのリース・チェックポイントを維持::シャードの割当と進捗を管理|+チェックポイントと出力処理の冪等性を設計::再処理に対応|常にLATESTから開始::障害前の未処理を飛ばし得る|リーステーブルを毎回削除::進捗を失う|全シャードを手作業で固定::分割後の追従に不利
1|glue/latest/dg/monitor-profile-debug-oom-abnormalities.html|Glue Sparkジョブの一部タスクだけ長時間、他executorはアイドル。特定キーに行が集中。|+Spark UIでスキューを確認し分割・集約戦略を見直す::ボトルネックを直接解消|全ジョブのタイムアウトだけ延長::スキューは残る|S3暗号化方式を変更::タスク偏りに無関係|Crawlerを増やす::計算のスキューを改善しない
2|redshift/latest/dg/c_best-practices-best-dist-key.html|大規模な売上と顧客テーブルを顧客IDで頻繁に結合。キー分布は均一。|+結合キーのDISTKEYを揃える::ノード間データ移動を減らせる|無条件に両方ALL::巨大テーブルの複製負担|両方をランダムに再配置::結合時再分布が生じ得る|IAMロールを共通化::SQL分散に影響しない
2|redshift/latest/dg/c_best-practices-sort-key.html|時系列テーブルで最近1週間を頻繁に選択。スキャン対象ブロックを減らしたい。|+日付を適切なSORTKEYとする::ゾーンマップの絞り込みに有効|全列を文字列に変換::範囲絞り込みを改善しない|クエリのWHEREを外す::対象増加|Redshiftユーザー数を増やす::物理配置は不変
2|amazondynamodb/latest/developerguide/GSI.html|注文テーブルの主キーは注文ID。顧客IDから注文一覧を取得したい。2つ選べ。|+顧客IDをキーにするGSIを定義::別キーでQuery可能|+必要属性を投影し容量を監視::取得性能と費用に影響|常に全表Scan::負荷が大きい|既存主キーに顧客IDを後から追加::既存キー構造は変更不可|TTLを有効化::検索インデックスではない
2|amazondynamodb/latest/developerguide/bp-partition-key-design.html|センサーIDで全書込みの90%が1センサーに集中。時間範囲検索が必要。2つ選べ。|+書き込みシャーディングを検討::分散を改善|+読取時にシャードを照会・統合::分割された結果を収集|パーティションキーを定数化::偏りを悪化|TTLだけ設定::瞬間的な負荷を解消しない|GSIを全て削除::書込偏りへの直接対策ではない
2|AmazonS3/latest/userguide/lifecycle-transition-general-considerations.html|監査ログは最初の30日頻繁、以降は稀にアクセス。7年保持し即時取得が必要な期間もある。|+アクセス要件と最小保管期間に応じライフサイクルを設定::費用と取得条件を満たす|即座にDeep Archiveへ移行::即時取得できない|30日で永久削除::保持要件違反|バケットを毎月複製::費用を増加させる
2|athena/latest/ug/querying-iceberg.html|S3上の分析表で更新・削除があり、同時読取時の一貫性を確保したい。|+対応するApache Icebergテーブルとトランザクション操作::スナップショット管理を活用|CSVを直接上書きし続ける::表単位の原子性なし|Crawlerの回数を増やす::トランザクションではない|S3オブジェクトを公開::一貫性に無関係
2|redshift/latest/dg/c-spectrum-external-tables.html|Redshift内の顧客表とS3上の過去ログを結合。すべてを倉庫にロードしたくない。2つ選べ。|+Spectrumの外部テーブルを定義::S3データを参照|+必要なGlue Catalog・S3権限を付与::外部データアクセス|全ログを毎回COPY::ロード不要条件に反する|クラスターユーザーを匿名化::権限付与にならない|S3 Glacier Deep Archiveを直接SQL検索::復元が必要
2|redshift/latest/dg/materialized-view-overview.html|ダッシュボードで重い集約が繰り返される。数時間の鮮度遅延を許容。|+マテリアライズドビューを適切に更新::計算済み結果を利用|通常ビューだけ作る::結果を物理保持しない|すべての元表を毎回再ロード::負荷を増加|全クエリにLIMIT 1::集約要求を満たさない
2|AmazonS3/latest/userguide/optimizing-performance.html|多数の小Parquetが時間単位に発生し、Athenaの計画とリクエスト負荷が高い。|+適切なサイズへ定期コンパクション::小ファイル負荷を軽減|オブジェクトをさらに細分::負荷悪化|S3リージョンを毎日変更::ファイル問題を解決しない|SQLで全列を読む::スキャン量増加
2|redshift/latest/dg/r_UNLOAD.html|集計結果をデータレイクへ分析用に出力。後続Athenaで必要列だけ読みたい。2つ選べ。|+UNLOADでParquetを指定::列指向出力|+IAMロールに宛先書込権限を付与::S3出力を認可|COPYを使用::方向が逆|全行をコンソールからコピー::自動処理に不適|S3公開ACLを必須にする::不要な公開
2|amazondynamodb/latest/developerguide/TTL.html|不要になったセッションレコードを低運用負荷で削除したい。厳密な時刻での物理削除は不要。|+TTLにUnix epoch秒の属性を設定::期限後非同期削除|有効期限をミリ秒で設定::TTL形式と異なる|GSIを作るだけ::削除しない|毎回全件Scanして同期削除::運用負荷が高い
2|redshift/latest/dg/r_VACUUM_command.html|大量更新したRedshift表でソート状態と削除済み領域を調べ、必要時に保守したい。|+テーブル状態を確認し必要に応じVACUUM::ソートと領域回収の保守|GRANTを繰り返す::物理状態に無関係|SELECT DISTINCTで毎回読取::表状態を改善しない|IAMキー更新::保守にはならない
2|athena/latest/ug/partitioning-data.html|分析クエリの大半が年月で絞られ、将来は地域も必要。2つ選べ。|+頻出条件に対応するS3パーティション設計::スキャンを抑える|+実際のクエリでパーティション条件を指定::プルーニングを利用|全パーティションを毎回参照::スキャン増加|ユーザーIDで過剰分割::小ファイル問題を招き得る|データ形式を無条件に非圧縮へ変更::読取費用増加
2|AmazonS3/latest/userguide/Versioning.html|上書き事故から元のオブジェクトを復元したい。誤削除も対象。2つ選べ。|+バケットのバージョニングを有効化::以前のバージョンを保持|+非現行版のライフサイクルを保持要件に合わせる::復元期間確保と費用管理|最新のみのレプリケーションで必ず復元::旧版保持保証なし|上書き後にバージョニング開始::過去版を遡って作らない|全非現行版を直ちに削除::復元不能
2|redshift/latest/dg/r_COPY.html|多数のS3ファイルをRedshiftへ効率的にロードし、一部ファイルだけ対象にしたい。|+COPYと必要ならmanifestを使用::並列ロードと対象指定|INSERTを1行ずつ発行::バッチ性能に不利|UNLOAD::方向が逆|VACUUM::ロード機能ではない
2|glue/latest/dg/populate-data-catalog.html|複数分析エンジンで同じS3テーブルのスキーマ情報を共有したい。|+Glue Data Catalogを利用::共有メタデータ管理|S3の各オブジェクトにSQLエンジンを埋め込む::実行基盤ではない|各利用者のCSVに定義を分散::不整合のリスク|CloudWatch Logsをテーブルカタログとする::用途が違う
2|redshift/latest/dg/c_workload_mngmt_classification.html|夜間ETLと業務BIが競合し、BIの待機を抑制したい。2つ選べ。|+WLMでワークロードを分類::資源管理を分離|+BIの優先度と実際の待機を監視::競合緩和を検証|全クエリを同じ最優先へ設定::差別化されない|集計を無制限に並列化::競合が悪化し得る|DBの暗号化を無効化::性能制御ではない
3|glue/latest/dg/monitor-cloudwatch.html|Glueジョブが失敗。入力件数は正常だが特定ステージでexecutorが停止。最初の調査は？|+CloudWatchログ・ジョブメトリクスで失敗と資源推移を確認::証拠に基づく原因特定|即座に全データを削除::原因未調査|成功扱いで後段へ::不完全出力|Crawler名だけ変更::実行障害に無関係
3|dms/latest/userguide/CHAP_Monitoring.html|CDCでターゲット遅延が増加、ソース遅延は低い。ターゲットのCPUも高い。2つ選べ。|+ターゲット適用ボトルネックを調査::ソースとの遅延差が示唆|+容量・インデックス・バッチ適用条件を確認::適用性能の改善候補|ソースログを削除::追随を阻害|初期ロード済みデータを全削除::破壊的で根拠なし|ソース時刻だけ変更::実処理遅延は残る
3|athena/latest/ug/workgroups-settings.html|各チームのAthenaスキャン費用を制限し、クエリ結果保存先を強制したい。2つ選べ。|+ワークグループのデータ使用量制御::スキャン量の閾値|+ワークグループ設定の強制::出力先等を統制|すべてのユーザーを管理者::制限と矛盾|結果バケットを公開::セキュリティ悪化|全SQLを禁止::業務要求に反する
3|redshift/latest/dg/r_STL_LOAD_ERRORS.html|COPYが列型変換エラーで失敗。プロビジョニング済みクラスターで失敗行の原因を特定したい。|+ロードエラーのシステムビューを確認::解析に必要な詳細を取得|全列を削除::データ喪失|COPYの全エラーを無制限許可::不良データを見逃す|スナップショットを削除::原因調査にならない
3|streams/latest/dev/monitoring-with-cloudwatch.html|Kinesis処理の遅延が増加。書込みは正常、IteratorAgeMillisecondsが上昇。|+コンシューマー処理能力と遅延を調査::読取進捗が遅れている|Producerを停止して恒久対応::入力要求を満たさない|S3の保存クラス変更::コンシューマー処理能力に無関係|IAMを全面許可::遅延原因の証拠なし
3|glue/latest/dg/data-quality-alerts.html|品質検査で不良率が閾値超過したら担当者に知らせ、未確認のデータを分析表から隔離。2つ選べ。|+品質結果に応じアラートを発行::早期検知|+不合格バッチを隔離パスへ送る::誤公開防止|品質評価を月次に延期::日次異常発見が遅れる|監視ログを停止::検知不能|不合格でも公開::不合格のデータを公開すると、分析表に誤った値が入ります。通知と並行して、合格するまでデータを隔離します。
3|redshift/latest/mgmt/working-with-snapshot.html|Redshiftで誤操作によるデータ消失に備え、復旧時間も確認したい。2つ選べ。|+スナップショット保持を要件に合わせる::復旧ポイント確保|+隔離環境で定期復元試験::RTOを検証|バックアップ存在だけでRTOを保証::実測が必要|監視を停止::検知遅延|本番を破壊して毎日試験::業務影響が大きい
3|step-functions/latest/dg/concepts-view-execution-details.html|Step FunctionsのETL失敗からどの状態のどの入力で失敗したかを調べる。Standard実行。|+実行履歴と状態のエラー詳細を確認::状態遷移を追跡|ステート名を変更::過去障害の原因ではない|S3ライフサイクルを短縮::調査資料を失い得る|履歴を無視してすべてリトライ::原因未特定
3|emr/latest/ManagementGuide/emr-plan-debugging.html|EMRジョブの障害調査でクラスター終了後もログを確認したい。2つ選べ。|+S3等への永続ログ保存を構成::終了後も参照可能|+ジョブIDと時刻で関連ログを追跡::障害との対応付け|ローカルディスクだけに保存::終了後失われ得る|終了時に全ログ削除::調査不能|Spark履歴と無関係なバケットを見る::証拠不足
3|athena/latest/ug/query-stats.html|同じAthena SQLの遅延増加を調査。データ量増加かキュー待ちかを区別したい。|+実行統計のスキャン量・キュー時間・実行時間を比較::原因を分離|SQL名の変更::遅延に無関係|出力先を公開::改善しない|全パーティション削除::データ喪失
3|glue/latest/dg/monitor-continuations.html|Glueブックマークをリセットして過去入力を再処理。既存の出力は残っている。2つ選べ。|+再処理範囲と出力冪等性を確保::重複対策|+別出力先で結果を検証後に切替::既存成果を保護|リセットで既存出力も消えると仮定::ブックマークは出力管理しない|実行結果を確認しない::品質リスク|ソースを削除::再処理できない
3|redshift/latest/dg/r_ANALYZE.html|大規模ロード後にクエリ計画の推定行数が実数と大きく乖離。|+統計情報の状態を確認し必要時ANALYZE::オプティマイザ推定を改善|VACUUMだけで必ず更新されると仮定::統計情報は別概念|ユーザー削除::計画改善に無関係|無条件に全列を文字列化::型と性能に悪影響
3|firehose/latest/dev/monitoring-with-cloudwatch-metrics.html|FirehoseのS3配信先でデータ鮮度が悪化。原因が配信失敗かバッファかを確認したい。|+配信成功・鮮度・エラーログと設定を確認::配信状況を切り分け|IAMを無制限に拡大::原因未確認|保存済データを削除::解消しない|ログを停止::情報を失う
3|awsaccountbilling/latest/aboutv2/cost-alloc-tags.html|複数部門がデータ基盤を利用。適切なリソースと部門別費用を追跡する。2つ選べ。|+対応リソースに一貫したタグを付与::費用帰属のキー|+コスト配分タグを有効化し集計::請求分析に反映|タグを毎日ランダム化::帰属が不安定|すべての費用を1部門に課す::実利用追跡不能|ログを削除::費用配分にならない
4|lake-formation/latest/dg/lf-permissions-overview.html|分析者に特定の表だけ許可し、他部門の表は不可。Lake Formation管理下のデータ。2つ選べ。|+必要テーブルのSELECT等を付与::データ権限を限定|+基盤IAMとアクセス経路も最小権限にする::迂回経路を抑制|S3全面読取を付与::制御迂回の可能性|全カタログ管理者権限付与::カタログ管理者は他部門の表や権限管理まで操作できます。Lake Formationで対象の表だけにSELECTを与えます。|公開バケットに変更::バケットを公開すると指定の分析者だけに制限できず、他部門のデータも露出します。Lake Formationで対象の表を指定してアクセスを許可します。
4|kms/latest/developerguide/key-policies.html|クロスアカウントでSSE-KMSオブジェクトを読む。S3権限は付与済みだがKMS AccessDenied。2つ選べ。|+カスタマー管理キーのキーポリシーで許可::キー側の信頼|+外部ロールのIAMで必要なDecrypt権限::実行主体側の許可|S3 ACLのみ変更::KMS許可にはならない|KMSキーを削除::復号不能|バケットを公開::暗号化権限を解消しない
4|AmazonS3/latest/userguide/amazon-s3-policy-keys.html|機密データ用S3で平文HTTP要求を明示的に拒否したい。|+aws:SecureTransportがfalseの場合のDeny::TLS使用を強制|S3のタグにHTTPSと記載::アクセス制御しない|CloudWatchでHTTPを集計するだけ::拒否しない|暗号化を解除::転送保護ではない
4|lake-formation/latest/dg/data-filters.html|同じテーブルの地域別行と機密列を利用者ごとに制限したい。|+Lake Formationの対応データフィルターで行・列を限定::細粒度アクセス制御|全表SELECTを全員に付与::全員に表全体のSELECTを許すと、担当外の地域の行や機密列も取得できます。データフィルターで行と列を利用者の権限に合わせます。|S3の名前を変えるだけ::行列アクセスを制御しない|分析者に管理者権限を付与::管理者権限は行や列の読み取りに必要な範囲を超えます。読み取り範囲を対象データの行と列で定めます。
4|AmazonS3/latest/userguide/object-lock.html|規制ログの特定オブジェクトバージョンを保持期間中に管理者も削除できないようにする。|+Object LockのComplianceモード::保持期間中の削除・上書きから保護|Governanceで全員にバイパス権限::削除可能|S3ライフサイクルのみ::WORM保護なし|デフォルト暗号化のみ::削除は防がない
4|awscloudtrail/latest/userguide/logging-data-events-with-cloudtrail.html|S3機密オブジェクトを誰が取得したか監査したい。管理イベントのみ設定済み。2つ選べ。|+対象バケットのS3データイベントを設定::GetObject等を記録|+監査ログの保存・アクセスを保護::証跡の完全性|管理イベントだけに依存::オブジェクト操作は対象外|S3アクセスを公開::監査保護に反する|ログ保持を無効化::ログを残さないと、取得者と取得時刻を後から照合できません。対象バケットのCloudTrailデータイベントでオブジェクト取得を記録し保存します。
4|macie/latest/user/what-is-macie.html|S3データレイクに意図せず個人情報が格納された可能性。継続的な分類と検知を行う。|+Macieの機密データ検出を設定::S3内の機密情報を識別|InspectorでS3本文を分類::主用途が異なる|Route 53で内容検査::DNSサービス|S3 Storage Lensのみ::機密データ分類ではない
4|secretsmanager/latest/userguide/rotating-secrets.html|ETLのDB資格情報をコードに埋め込まずローテーションしたい。2つ選べ。|+Secrets Managerに保存し対応するローテーションを構成::資格情報更新|+Glue等の実行ロールに必要なGetSecretValueを限定付与::実行時取得|パスワードを平文ログへ::漏えいリスク|全ユーザーに読み取り許可::全員に読み取りを許すとETL以外もDBの資格情報を取得できます。取得権限をETLの実行ロールに絞り、シークレットのローテーションを設定します。|毎回手動でスクリプトへ書く::運用負担
4|redshift/latest/dg/t_ddm.html|Redshiftで同じ列を権限者には原値、一般利用者にはマスクした値として表示したい。|+Dynamic data maskingのポリシーを対象ロールへ適用::クエリ結果を権限に応じマスク|テーブルを公開する::保護にならない|S3ライフサイクルを設定::SQLの表示制御ではない|全利用者に管理者権限::マスク管理を迂回可能
4|vpc/latest/privatelink/vpc-endpoints-s3.html|プライベートサブネットのETLから同一リージョンS3にアクセス。NAT費用と公開経路を減らす。2つ選べ。|+S3 Gateway endpointを作成しルートテーブルへ関連付け::プライベート経路|+エンドポイント・バケットポリシーを必要範囲に限定::アクセスを制御|全サブネットへPublic IP付与::非公開要件違反|Internet gatewayのみでprivateから直接到達::公開IP等が必要|S3を公開::不要な公開
4|lake-formation/latest/dg/tag-based-access-control.html|数千のデータカタログ表に部門・機密区分ごとの権限を管理したい。手動個別付与を減らす。|+LF-Tagsとタグ式の権限を設計::属性を使うアクセス管理|全表に同一権限::区分を無視|IAMユーザーを表ごとに作る::管理負荷増|S3オブジェクト名のみで制御::カタログ権限ではない
4|glue/latest/dg/encryption-security-configuration.html|Glue ETLで出力・ログ等の暗号化要件を統一し、鍵アクセスも限定したい。2つ選べ。|+Glueセキュリティ設定で対応暗号化項目を構成::実行時の暗号化制御|+実行ロールとKMSキーポリシーで必要権限を限定::キーを安全に利用|暗号化キーをコードに書く::漏えいリスク|全IAM主体にDecryptを付与::全IAM主体にDecryptを許すと、Glue出力やログのキーを利用できる範囲が広がります。キーを使うサービスとロールだけに復号を許可します。|TLSを無効化::転送保護を損なう
`;
const MLA = `
1|sagemaker/latest/dg/processing-job.html|モデルの学習前に複数S3データの正規化と結合を定期実行し、学習とは別の計算資源を使いたい。|+SageMaker Processingジョブで前処理を実行::独立した管理型ジョブ|エンドポイントのAuto Scaling::推論容量管理|モデルレジストリに生データを登録::モデル版の管理用途|CloudFrontでCSVを結合::データ処理用途でない
1|sagemaker/latest/dg/feature-store.html|リアルタイム推論とバッチ学習で同じ特徴量定義を使う。過去時点の特徴と低遅延の最新値が必要。2つ選べ。|+Feature Store offline storeで学習用履歴を保持::履歴特徴量|+online storeで最新特徴量を取得::低遅延推論用|推論時だけ特徴を無関係に算出::training-serving skewを招く|学習時に未来データを使用::未来に計測された値は実際の推論時には使えません。学習では予測時点までに利用可能だった特徴だけを結合します。|すべてCloudWatch Logsへ格納::特徴取得基盤でない
1|sagemaker/latest/dg/clarify-data-bias.html|過去の採用結果データに属性別のラベル比率の偏りが疑われる。学習前の分析として適切なのは？|+SageMaker Clarifyのpre-training bias指標で差を評価::学習前データの偏り|モデル精度だけで公平と判定::属性別差は見えない|属性列の暗号化だけで解決::統計的偏りは残る|全データの削除::分析不能
1|sagemaker/latest/dg/sms.html|画像分類用の大量画像に人手のラベル付けと品質確認が必要。2つ選べ。|+Ground Truthのラベリングジョブを作成::注釈ワークフロー|+適切なワーカーとラベル検証手順を設定::品質管理|モデルレジストリだけ作る::ラベル作成はしない|Auto Scalingを設定::注釈品質に無関係|推論結果を無条件に正解とみなす::誤ラベルリスク
1|sagemaker/latest/dg/canvas-data-prep.html|数値の欠損補完で本番の評価値が過大。データ分割の前に全データの平均を使っていた。|+訓練データだけで補完器をfitし検証・テストへ適用::情報漏えいを防ぐ|全データで補完後再分割::情報が混入|テストデータの平均で学習::評価情報の混入|欠損を含む全データを自動削除::代表性を損ない得る
1|sagemaker/latest/dg/feature-store-create-a-feature-group.html|特徴グループのイベント時刻とレコードIDを設計。履歴と最新値を区別したい。2つ選べ。|+一意性の要件に合うrecord identifierを指定::レコードの識別|+正しいevent timeを記録::時系列・最新性の基準|全顧客を同じIDにする::識別不能|イベント時刻を常に定数::時系列が失われる|S3のオブジェクト名だけを時刻とみなす::Feature Storeの設定にならない
1|glue/latest/dg/data-quality.html|学習データ供給側で重複IDやNULL増加を検出する。失敗時は再学習を止めたい。2つ選べ。|+Glue Data Qualityルールで一意性・完全性を検査::品質ゲート|+不合格なら学習パイプラインを停止::劣化した入力を遮断|モデルだけ暗号化::入力品質を検査しない|学習エポックを増やす::品質不良が残る|結果を無視してデプロイ::安全な更新にならない
1|bedrock/latest/userguide/knowledge-base.html|社内規程を参照するRAGで文書更新に追従し、モデルの再学習を抑えたい。|+Knowledge Basesの対応データソースを同期::検索インデックスを更新|毎日のフル事前学習::運用・コスト負担|温度を最大化::最新情報を取得しない|ベクトルをすべて同一値で保存::意味検索不能
1|bedrock/latest/userguide/knowledge-base-chunking.html|長いPDFの段落をまたぐ質問でRAG検索が失敗。検索品質改善を2つ選べ。|+文書構造に合わせチャンク方式・サイズを評価::関連文脈を維持|+オーバーラップや階層検索を検証::境界の情報欠落軽減|すべてのページを無制限の1チャンク::入力制約と検索精度の問題|生成モデルの温度だけを増やす::検索問題には直接効かない|検索評価用の正解データを削除::改善検証不能
1|sagemaker/latest/dg/processing-job.html|日時で将来の需要を予測するモデルを評価。ランダム分割で未来データが訓練に混入した。|+時系列順で訓練・検証・テストを分割::実運用の予測条件を再現|同一レコードを各集合へ複製::同じレコードを訓練と評価へ入れると、既知のデータで性能を測ることになります。時系列で分け、学習期間より後の独立したデータを評価します。|テスト結果で毎回全特徴を選定::テストへの過適合|訓練誤差のみ評価::汎化を測れない
1|sagemaker/latest/dg/clarify-data-bias.html|異常イベントが0.5%の分類タスク。訓練と評価セットに少数クラスを適切に含めたい。2つ選べ。|+代表性を保つ層化分割を検討::少数クラスの割合を維持|+オーバーサンプリングは訓練集合内に限定::評価汚染を防ぐ|全体を複製してから分割::同じ例が評価へ漏れ得る|Accuracyだけで選定::少数クラスを見逃す|少数クラスを訓練から除外::検出できない
1|sagemaker/latest/dg/model-monitor-data-quality.html|予測利用者から入力の新しいカテゴリが増えた。前処理の想定外値を本番で検出したい。|+基準データの統計・制約と本番データを比較::分布・品質の逸脱を把握|モデルの説明用タグだけ追加::入力検査しない|毎回予測を固定値::業務性能を損なう|IAMロール名変更::カテゴリ監視ではない
1|sagemaker/latest/dg/processing-job.html|大きなデータセットの標準化が学習インスタンスを圧迫。再利用できる変換結果を残したい。2つ選べ。|+Processingで変換を独立実行::学習から分離|+前処理コードとデータ版を記録::再現性|学習の全ログを削除::ログを削除しても学習インスタンス上での前処理負荷は減りません。前処理を別ジョブで行い、変換済みデータを保存して再利用します。|推論後に標準化を学習::データ不整合|データ全体を無条件にメモリへ::容量制約
1|bedrock/latest/userguide/knowledge-base-setup.html|RAGの検索で製品別・版別に対象文書を限定したい。|+対応するメタデータを付与して検索フィルタを適用::不要な版を排除|質問に無関係な全チャンクを渡す::誤参照・費用|温度0だけ設定::参照範囲は変わらない|埋め込みモデルを毎回変更::互換性問題
1|sagemaker/latest/dg/sms.html|ラベル品質の低い外注データを検査する。機密画像を公開ワーカーに渡せない。2つ選べ。|+適切な私有ワークフォースを利用::アクセス範囲を制御|+既存ラベルの検証・調整タスクを行う::品質評価|公開ワーカーへ全画像送信::機密要件違反|ラベルをランダム化::品質悪化|分類指標を一切確認しない::品質を測れない
1|sagemaker/latest/dg/feature-store.html|顧客特徴量の学習時点を取引日より後にすると性能が高い。予測時に利用可能な特徴だけに限定したい。|+point-in-time correctな履歴結合::未来情報の漏えいを防ぐ|常に顧客の最新値を過去の全取引へ結合::未来情報が混入|テストラベルを特徴に採用::直接漏えい|オンラインストアの最新値だけで評価::過去時点を再現しない
1|sagemaker/latest/dg/model-monitor-data-quality.html|センサーデータで突発的に単位が変化。以前の基準では温度は摂氏、最近は華氏が混入。2つ選べ。|+入力の範囲や分布を基準と比較::異常を検出|+単位メタデータと変換ルールを検証::原因を修正|モデルの閾値だけ調整::入力単位不整合は残る|全入力を文字列化::意味的整合性を保証しない|検知閾値を無制限に広げる::異常を見逃す
1|sagemaker/latest/dg/processing-job.html|個人IDを学習から除き、顧客単位で同一人物が学習とテストへ混入しないようにしたい。2つ選べ。|+グループIDでデータ分割::人物間の漏えい防止|+分割後モデル入力から不要な識別子を除外::プライバシーと過適合対策|ランダムに行単位分割だけ::同一人物が混入し得る|IDを目的変数にする::目的と異なる|公開S3へ出す::公開すると入力データの露出につながります。同じ顧客が分割をまたぐ問題は、公開設定に関係なく、顧客単位で分割して防ぎます。
2|sagemaker/latest/dg/automatic-model-tuning.html|学習率と木の深さの組合せを手動で全列挙せず、検証指標最大化を自動化したい。|+SageMaker Automatic Model Tuningで探索範囲と目的指標を設定::ハイパーパラメータ探索|Model Monitorで学習率探索::監視サービス|Endpoint更新を繰り返す::訓練条件を探索しない|全テスト集合で最適化::評価漏えい
2|sagemaker/latest/dg/train-managed-spot.html|中断耐性のある長時間学習。コスト削減と再開能力が必要。2つ選べ。|+Managed Spot Trainingを使う::余剰容量で費用を削減|+対応するチェックポイントをS3へ保存::中断後の復旧|チェックポイントを無効化::やり直しのリスク|エンドポイントを増やす::学習費削減ではない|学習S3データを削除::再開不能
2|sagemaker/latest/dg/xgboost.html|表形式の信用リスク推定。特徴量は数値・カテゴリで、中規模データ。初期ベースラインに適した候補は？|+適切な前処理をしたXGBoost等の木モデル::表形式の教師あり学習に適合|画像セグメンテーション専用モデル::入力・目的不一致|音声文字起こしモデル::分類対象が異なる|検索用埋め込みのみで教師あり学習を不要とする::目的変数予測が必要
2|sagemaker/latest/dg/automatic-model-tuning-define-metrics.html|不正検知でクラス偏りが強い。偽陰性の業務損失が大きい。2つ選べ。|+recallやPR-AUC等を目的に応じて選定::少数正例の検出を評価|+検証集合で業務損失を考慮した閾値調整::precisionとのトレードオフ|Accuracyのみ最大化::多数クラス偏重|テスト集合で繰返し閾値調整::過適合|偽陰性を計測しない::損失評価不能
2|bedrock/latest/userguide/model-customization.html|基盤モデルに企業独自の応答スタイルを習得させたい。毎回プロンプトを長くせず、多数の適切な例を準備可能。|+対応するモデルのファインチューニングを検討::応答特性の適応|ベクトルDBだけを拡張::文体を直接学習しない|温度を上げるだけ::スタイル遵守保証なし|IAMポリシーで語調指定::認可では変更できない
2|bedrock/latest/userguide/evaluation.html|RAG候補を比較し、回答の正確性と参照の妥当性を検証したい。2つ選べ。|+代表的質問・期待回答を含む評価セットを作成::比較基準|+対応する評価機能で回答品質等を比較::客観的検証|学習に使った回答だけ評価::過大評価|トークン数のみで正確性を判定::品質を測れない|誤回答例を全削除::弱点が見えない
2|sagemaker/latest/dg/model-registry.html|複数チームが学習したモデルのメトリクス、版、承認を追跡し本番展開を制御したい。|+Model Registryでモデルパッケージと承認状態を管理::版とリリース管理|S3最新ファイルを無条件デプロイ::承認過程なし|CloudFrontキャッシュ::モデル承認管理ではない|学習ログを削除::追跡性低下
2|sagemaker/latest/dg/automatic-model-tuning-early-stopping.html|性能改善が止まった学習試行がチューニング予算を消費。対応アルゴリズムで改善したい。|+AMTの早期停止を適切に設定::見込みのない試行を削減|全試行の上限を増加::上限時間を増やすと、改善が見込めない試行まで長く稼働して予算を使います。対応する学習試行を早期停止します。|検証指標を計測しない::停止判断不能|本番エンドポイントを削除::学習試行に無関係
2|bedrock/latest/userguide/inference-parameters.html|同じ要約タスクで創作的な内容が混ざり、出力のばらつきを抑えたい。2つ選べ。|+対応するtemperature等の設定を低めに調整::ランダム性低減|+明確な出力制約と代表例で評価::指示遵守を検証|温度を最大にする::ばらつき増|トークン上限を無制限::内容正確性を保証しない|全評価項目を削除::比較不能
2|sagemaker/latest/dg/your-algorithms.html|組織独自の学習ライブラリを使用。管理型学習を維持しつつ依存関係と実行環境を固定したい。|+カスタム学習コンテナをECRに登録して使用::環境を明示|依存を毎回推論時に取得::再現性低下|学習コードをIAMポリシーへ格納::実行されない|S3バケットACLでライブラリを配備::実行環境を定義しない
2|sagemaker/latest/dg/debugger.html|深層学習の損失が突然NaN。原因の手掛かりとしてテンソル等を監視したい。|+対応するSageMaker Debuggerのルール・出力を利用::学習中の異常を調査|Model Monitorの本番データのみ監視::学習テンソルは対象外|全勾配を意図なく固定::学習不能|CloudFrontのTTL変更::学習に無関係
2|bedrock/latest/userguide/model-parameters.html|要約の長さがアプリケーション上限を超える。最大出力トークン設定のあるモデルを利用。2つ選べ。|+モデルの最大生成トークンを設定::出力上限|+完全な要約として成立するか評価::途中切断への対策|入力を無制限にする::コンテキスト制約|temperatureだけで長さを厳密保証::保証されない|結果を暗号化すれば短くなる::長さ制御ではない
2|sagemaker/latest/dg/clarify-model-explainability.html|金融分類モデルの個別予測について、特徴量寄与を説明したい。|+Clarifyの対応するSHAPベース説明を利用::予測への特徴寄与|モデルのバージョン名のみ表示::予測理由ではない|予測精度の平均値のみ::個別説明にならない|入力ログを全消去::分析不能
2|sagemaker/latest/dg/automatic-model-tuning.html|訓練の精度は高いが検証で低い。木モデルの過適合対策を2つ選べ。|+深さや正則化の探索範囲を見直す::モデル複雑度制御|+訓練と独立した検証指標で選定::汎化評価|訓練精度だけを最大化::過適合を見逃す|テスト集合を訓練に混ぜる::テスト集合を混ぜると、モデルが見たデータで評価するため過適合を検出しづらくなります。モデルを正則化し、独立したデータで評価します。|検証を中止::改善が測れない
2|bedrock/latest/userguide/knowledge-base.html|最新のマニュアル情報が毎週変わる。基盤モデル自体の知識更新より、根拠を示す回答を優先したい。|+RAGで更新された文書を検索し根拠を付ける::最新情報の外部参照|全情報をモデルに毎週フル事前学習::高コストで引用の保証なし|temperatureを下げるだけ::知識更新にならない|IAMタグで回答内容を更新::認可属性であり知識でない
2|bedrock/latest/userguide/evaluation.html|小型モデルへの切替で費用削減を検討。品質・応答時間も維持する。2つ選べ。|+同じ未使用評価セットで両モデルを比較::品質差を測定|+実利用に近い負荷で遅延とトークン費用を計測::業務条件を評価|サイズだけで品質を保証::実測が必要|比較時に質問をすべて変える::公平な比較にならない|事前に成功例だけ選ぶ::選択バイアス
3|sagemaker/latest/dg/realtime-endpoints.html|オンライン不正判定で低遅延・継続的なトラフィックが必要。|+リアルタイムエンドポイントを構成::常時推論に適合|毎週のBatch Transformのみ::即時推論不能|手動Notebookで予測::可用性不足|Glue Crawlerで予測::メタデータ検出機能
3|sagemaker/latest/dg/async-inference.html|大きな入力と数分かかる推論を要求。クライアント同期応答は不要。2つ選べ。|+Asynchronous Inferenceを検討::長時間・大入力の非同期推論|+S3入出力と適切な通知・ポーリング::結果取得|同期低遅延を前提に全処理を実施::タイムアウト等の問題|クライアントを常に待機::非同期要件と矛盾|Model Registryのみ::推論実行しない
3|sagemaker/latest/dg/serverless-endpoints.html|不定期な低頻度推論。アイドル容量の費用を抑え、コールドスタートを許容。|+Serverless Inferenceを対応モデルで検討::需要に応じて容量を管理|専用大型GPUを常時起動::アイドル費用|毎回学習を実行::推論に不要|Batch Transformだけで同期応答::オンライン応答には非適
3|sagemaker/latest/dg/batch-transform.html|毎晩5千万レコードをまとめてスコアリングし、オンラインAPIは不要。|+Batch TransformでS3入力を処理::オフライン一括推論|常時リアルタイムエンドポイント必須::不要な常時容量|Ground Truthで推論::ラベル付けサービス|Model Monitorで全件予測::監視用途
3|sagemaker/latest/dg/deployment-guardrails.html|本番モデル更新時に障害率が悪化したら以前のモデルへ自動復帰したい。2つ選べ。|+対応するデプロイガードレールの段階的トラフィック移行::影響範囲を制限|+CloudWatchアラームで自動ロールバック条件を設定::異常検知で復旧|全トラフィックを監視なく切替::影響拡大|旧モデルを直ちに削除::復旧困難|学習精度だけで本番正常と判断::運用指標が必要
3|sagemaker/latest/dg/endpoint-auto-scaling.html|日中の推論負荷が高く、夜間低い。必要な最小容量は維持したい。2つ選べ。|+対象production variantのAuto Scaling::負荷に追従|+適切な最小・最大容量と指標を設定::容量と遅延の制御|全時間最大容量固定::ピーク容量を夜間にも維持すると、使用していない容量にも料金がかかります。必要な最小容量を保ちながら負荷に合わせてスケールします。|最大容量を常に1にする::ピークで不足し得る|学習ジョブを自動増減::推論容量とは別
3|sagemaker/latest/dg/pipelines.html|データ前処理、学習、評価、承認を依存関係で自動化し再現可能にしたい。|+SageMaker Pipelinesでステップを定義::MLワークフロー管理|CloudWatchアラームだけで全依存定義::ジョブ依存管理ではない|Model Monitorでモデル作成::監視機能|人手の順番メモだけ::再現性不足
3|sagemaker/latest/dg/build-and-manage-steps.html|評価指標が閾値未満ならモデルを登録しないパイプライン。2つ選べ。|+評価ステップで指標を出力::条件判定値を供給|+ConditionStepで合格時のみ登録へ::品質ゲート|失敗時も無条件登録::無条件登録では、閾値を下回るモデルも採用候補に入ります。評価後の条件ステップで合格したモデルだけを登録します。|評価前に本番展開::未検証|全ジョブを同時実行::前後依存を破る
3|sagemaker/latest/dg/model-registry-deploy.html|承認したモデルパッケージだけ本番アカウントに展開したい。2つ選べ。|+承認状態をデプロイ工程で確認::未承認モデル排除|+クロスアカウント共有と実行権限を限定::安全な展開|最新時刻のS3ファイルを無条件採用::承認不問|全ユーザーにECR書込::改ざんリスク|本番に学習データを公開::不要な公開
3|sagemaker/latest/dg/multi-model-endpoints.html|多数の小型モデルに個別の常時エンドポイントを持つと費用が高い。呼出頻度は低く、対応コンテナを利用可能。|+Multi-model endpointを検討::複数モデルで推論容量共有|全モデルを巨大な単一モデルに強制変換::目的に不適|常に最大個別容量::低頻度モデルごとに最大容量を維持すると、呼び出されない間もコストが発生します。対応コンテナでモデル間のエンドポイントを共有します。|CloudFrontでモデルを実行::推論基盤ではない
3|bedrock/latest/userguide/agents.html|旅行申請の自然言語入力から社内APIを呼び承認状況を取得。事前定義した操作だけ使う。2つ選べ。|+Bedrock Agentsのアクショングループで操作を定義::ツール呼出を構造化|+対象Lambda等の実行権限と入力検証::安全な外部操作|任意シェルの無制限実行::任意シェルは申請照会以外の処理も実行できます。事前定義した照会APIに実行先を限定し、型と値を検証した引数で呼び出します。|全DBを直接公開::機密性リスク|温度設定のみでAPIアクセス制御::認可ではない
3|bedrock/latest/userguide/agents-deploy.html|エージェントの新バージョンを別環境で検証し、安定版の呼出先を維持したい。|+バージョンとエイリアスで呼出先を管理::展開先を分離|常に作業中ドラフトを本番に使用::安定性不足|S3のリージョン名を変更::エージェント版管理と無関係|すべての古い版を先に削除::復旧困難
3|bedrock/latest/userguide/cross-region-inference.html|基盤モデルのスループット不足。リージョン横断推論を使う場合も許可地域を守りたい。2つ選べ。|+要件に適合する推論プロファイルを選択::対応地域で容量活用|+宛先リージョンを含むIAM・SCPとデータ要件を検証::許容範囲を確認|全リージョンを無条件許可::データ要件に反し得る|モデルIDのつづりだけ変更::容量対策ではない|ログを停止::運用検証不能
3|sagemaker/latest/dg/pipelines-caching.html|前処理の入力と設定が同じでもパイプラインが毎回高価な計算を繰り返す。|+対応ステップのキャッシュ設定と有効期間を検討::入力一致時に結果を再利用|データ版を記録しない::誤った再利用リスク|全ステップを無条件スキップ::必要な変更を無視|モデル承認を省略::別の問題
3|sagemaker/latest/dg/model-ab-testing.html|新旧モデルのオンライン性能比較を小規模なトラフィックで実施したい。2つ選べ。|+production variant等の対応するトラフィック分割::新旧への割当|+業務指標・遅延・エラーを比較::運用判断|全要求を新モデルへ一括切替::対照群を失う|ログをすべて無効化::比較不能|訓練損失のみで本番差を判断::本番評価ではない
4|sagemaker/latest/dg/model-monitor-data-quality.html|本番の入力分布が学習基準から変化。ラベルはまだ入手できない。|+Model Monitorのデータ品質監視::入力の逸脱を検出|精度低下をラベルなしで確定::実測正解が必要|再学習を常に停止::原因に応じた対策が必要|全入力を削除::監視不能
4|sagemaker/latest/dg/model-monitor-model-quality.html|予測の実測正解が数日後到着。モデル精度低下を継続的に測る。2つ選べ。|+推論と正解ラベルを対応付けて保存::評価の入力|+モデル品質監視で適切な指標・制約を評価::性能低下の検出|予測値自体を正解として保存::無意味な評価|CPUだけの監視::予測品質を測らない|正解データを破棄::評価不能
4|sagemaker/latest/dg/model-monitor-data-capture.html|本番推論の入力・出力をサンプリングして監査・監視に利用。個人情報保護も必要。2つ選べ。|+適切なData Capture設定を構成::監視対象を保存|+保存先の暗号化・アクセス・保持を制限::機密性を確保|全データを公開バケットに保存::公開バケットではサンプリングした推論の入力や出力から個人情報が露出します。非公開の保存先と必要な範囲の記録を使います。|元の入力だけで出力を推定::実際の予測が不明|無期限保存を必須にする::保持要件と衝突し得る
4|sagemaker/latest/dg/interface-vpc-endpoint.html|社内VPCからSageMaker APIに公開インターネットを経由せずアクセスしたい。|+対応するInterface VPC endpointを構成::PrivateLink経由|Public IPを全ホストに付与::公開IPを付けても、VPC内からSageMaker APIへプライベートに届く経路は作れません。インターフェイスエンドポイントを使います。|S3ゲートウェイだけでSageMaker APIに接続::サービスが異なる|CloudFrontでAPIを公開::私的経路ではない
4|sagemaker/latest/dg/train-vpc.html|学習コンテナのネットワークをプライベートに限定し、S3から訓練ファイルを読みたい。2つ選べ。|+VPC設定と必要なネットワーク制御を構成::学習通信を限定|+必要なS3経路と実行ロール権限を用意::データ読取を確保|バケットを公開::不要|全ポートを全世界に開放::全送信元を開けてもS3へのプライベート経路は作られません。S3エンドポイントを用意して通信とアクセス権を必要な範囲に限定します。|データを平文ログに出す::漏えいリスク
4|bedrock/latest/userguide/guardrails.html|生成AIの応答で禁止トピックと機密文字列の流出を減らす。2つ選べ。|+Guardrailsの対応フィルター・マスキングを設定::内容の制御|+代表的な攻撃・誤検出ケースで評価::制限の実効性を検証|Guardrailsだけであらゆる漏えいを保証::保証されない|全ての入力を無制限にログ保存::機密性リスク|IAMだけで生成文の内容検査::認可と内容検査は別
4|bedrock/latest/userguide/model-invocation-logging.html|基盤モデル呼出の入出力を調査可能にしたいが、アクセスを厳しく管理する。2つ選べ。|+対応するInvocation loggingを有効化::入出力の監査|+ログ先の暗号化・最小権限・保持期間を設定::機密性保護|全利用者へログ公開::情報漏えい|CloudWatchの請求アラームのみ::呼出内容を記録しない|ログを無期限無制限に保存::保持リスク
4|sagemaker/latest/dg/monitoring-cloudwatch.html|エンドポイントの5xxが増加しp99遅延も悪化。原因を調査する最初の組合せは？|+CloudWatchの推論エラー・遅延・資源指標とコンテナログを照合::障害箇所を切り分け|モデル精度のみ確認::インフラ・処理障害が不明|すぐ全モデルを削除::復旧に影響|ログを無効化::証拠がなくなる
4|kms/latest/developerguide/key-policies.html|学習成果物をカスタマー管理KMSキーで暗号化。新しいデプロイロールの復号が拒否。2つ選べ。|+キーポリシー等のキー利用許可を確認::KMS側の認可|+実行ロールの必要なDecryptとS3読取権限を確認::呼出主体の認可|キーを削除::復号不能|S3を公開::キー権限を解決しない|全IAM主体へkms:*::全主体にkms:*を付けると、デプロイ以外の主体にも復号やキー管理を許します。デプロイロールと成果物のキーに絞って復号を認可します。
4|sagemaker/latest/dg/model-monitor-bias-drift.html|公平性指標は学習時に許容値内だったが、運用中の属性構成変化が疑われる。|+対応するClarifyのバイアスドリフト監視::運用中の公平性変化を評価|全属性を評価対象から除外::差を検出できない|Accuracyだけで公平性を保証::全体のAccuracyでは特定グループの誤差が平均に埋もれます。運用データでグループ別の評価指標と属性構成の変化を確認します。|エンドポイント名を変更::公平性に影響しない
3|bedrock/latest/userguide/security-iam.html|エージェントに複数ツールがあり、読み取りと送金等の変更系操作を分離したい。2つ選べ。|+各ツールのロールを最小権限に設定::操作範囲を限定|+変更操作に明示的確認とサーバー側認可を設計::意図しない実行を防ぐ|プロンプトだけで全認可を実施::強制的な権限制御にならない|全アクションを管理者ロールで実行::管理者ロールを共用すると、読み取り用のツールにも送金などの変更権限が及びます。ツールと実行ロールを操作の種類で分けます。|生成結果を検証せず実行::生成した操作を検証せず実行すると、依頼されていない送金まで行われ得ます。対象と引数を検証し、変更前の承認を確認します。
4|sagemaker/latest/dg/monitoring-cloudwatch.html|推論の負荷は一定だが処理時間が増加。モデル計算とサービスのオーバーヘッドを分けたい。|+ModelLatencyとOverheadLatency等を比較::原因範囲の絞り込み|リクエスト件数だけ計測::内訳不明|IAMのパスを変更::遅延に無関係|毎回モデルの再学習::原因未特定
4|bedrock/latest/userguide/prompt-caching.html|多数のAPI要求で同じ長い静的コンテキストを利用。対応モデルでトークン費用を抑えたい。2つ選べ。|+対応するプロンプトキャッシュを検討::共通部分の再処理削減|+モデル別の最小長・有効期間・実際の利用指標を検証::適用条件を確認|動的なユーザー内容をすべて同じとして扱う::正確性・機密性リスク|キャッシュなしで毎回同じ長文を送る::改善なし|全リクエストを公開::不要な漏えい
4|sagemaker/latest/dg/security.html|Notebookの学習者と本番自動デプロイ主体が同じ管理者権限。分離したい。2つ選べ。|+職務に応じ実行ロールを分離::権限境界|+必要なリソース・操作のみ許可し監査::最小権限|AdministratorAccessを全員に付与::すべての利用者が管理者だと、Notebookの利用者も本番デプロイを変更できます。学習とデプロイに別のロールを割り当てます。|長期アクセスキーを共有::追跡・漏えいリスク|ログを無効化::監査を阻害
4|sagemaker/latest/dg/model-monitor.html|ドリフト検出後に自動再学習する予定。新モデルの劣化を防ぎたい。2つ選べ。|+ドリフトを再学習トリガー候補とする::変化に対応|+独立評価・承認を経て段階的に展開::品質と安定性を検証|異常検知直後に必ず本番を上書き::性能劣化の危険|評価データを全部訓練へ混ぜる::評価不能|古いモデルを全削除::ロールバック困難
4|bedrock/latest/userguide/agents-test.html|エージェントが誤ったツールを選び、同じ操作を反復。障害原因を調べたい。|+対応するトレースで推論・ツール選択・結果を確認::反復の原因を特定|全ツールの権限を無制限に拡大::原因を悪化させ得る|生成温度だけ最大化::安定性低下|トレースを削除::診断情報を失う
`;

import {examByCode} from "../exams.js";
import {quotas} from "../../readiness-engine.js";
export function parseCases(code,raw,prefix,kind="reserved"){
 const ex=examByCode.get(code);
 return raw.trim().split("\n").map((row,i)=>{
  const [d,src,prompt,...opts]=row.split("|"),domain=Number(d);
  const id=code+"-"+prefix+"-"+String(i+1).padStart(3,"0");
  const choices=opts.map(o=>{const [text,explanation]=o.split("::");return {text:text.replace(/^\+/,""),correct:text.startsWith("+"),explanation,marks:[]};});
  const selectCount=choices.filter(c=>c.correct).length;
  if(!ex.domains[domain-1]||!prompt||!src||!choices.every(c=>c.text&&c.explanation)||!(selectCount===1?choices.length===4:selectCount===2&&choices.length===5))throw Error("Invalid authored case "+id);
  return {id,kind,difficulty:4,lines:[],certification:code.split("-")[0],certifications:[code.split("-")[0]],domain:ex.domains[domain-1][0],exams:{[code]:[domain,"common"]},prompt,choices,selectCount,
   explanation:choices.filter(c=>c.correct).map(c=>c.text+"： "+c.explanation).join("。")+"。",
   source:"https://docs.aws.amazon.com/"+src,sources:[{title:"確認用AWS公式資料",url:"https://docs.aws.amazon.com/"+src},{title:"試験ガイド",url:ex.guide}],
   verification:{status:"新規個別作成・未校正",note:"公式試験ガイドの構成に準拠したオリジナル問題。各選択肢の独立技術査読・難度の実測は未実施。"},
   assessmentRole:"standalone",scenarioIndependent:true,decisionKeys:[id],contrastCount:choices.length-selectCount};
 });
}
export const associateSets=Object.fromEntries(Object.entries({"DEA-C01":DEA,"MLA-C02":MLA}).map(([code,raw])=>{
 const ex=examByCode.get(code),questions=parseCases(code,raw,"MOCK-V4-01").map(q=>({...q,mockSet:1,mockVersion:4}));
 const count=ex.domains.map((_,i)=>questions.filter(q=>q.exams[code][0]===i+1).length);
 if(JSON.stringify(count)!==JSON.stringify(quotas(ex.domains,ex.real[0])))throw Error("Pilot quota: "+code+" "+count);
 return [code,[{exam:code,number:1,version:4,questions,scenarioFamilies:[],pilot:true}]];
}));
export const associateQuestions=Object.values(associateSets).flatMap(sets=>sets.flatMap(s=>s.questions));
