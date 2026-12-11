# DVA(Developer – Associate)出題スタイルガイド

外部の分野別演習(DVA の 12 分野、各 10 問以上・計 121 問)を実際に解き、解説を読んで読み取った「傾向」だけを自分の言葉でまとめたもの。外部の問題文・選択肢・解説・状況設定は写していない。共通の型は docs/question-style-guide.md を参照。保管中の新規問題は data/pool/DVA-C03/。

## 全体
- 問題文は 4〜6 文・平均 230 字前後。「ある企業は〜を運用しています」→ 現状の構成(サービス名と設定値を具体的に。バッチサイズ 10、タイムアウト 60 秒など数値が入る)→ 症状(重複処理、古いデータで上書き、失われる、IteratorAge 増加)→ 要件(「〜する必要があります」)→ 問い、の順。
- 選択肢は 1 つ 100〜115 字と長めで、API 名・パラメータ名を英語で書いた「手順文」(例: 「〜の設定で ○○ を △△ に変更し、〜を指定します。」)。
- 誤答は「設定する場所の取り違え」が非常に多い: 非同期呼び出し設定 ↔ イベントソースマッピング ↔ キュー側のリドライブポリシー、DLQ ↔ 送信先(destinations)、on-success ↔ on-failure、NEW_IMAGE ↔ NEW_AND_OLD_IMAGES、プロキシ統合 ↔ 非プロキシ統合 ↔ オーソライザー。
- 数値を絡めた問題がある(推奨値の計算式、600 秒=10 分のような換算)。誤答側に「関数タイムアウトと同じ値」など、それらしいが推奨に反する数値を置く。
- 同じ論点を条件違いで連続して出す(部分バッチ応答を、最小変更・スループット維持・単純な再試行限定、の 3 通りで)。
- 2 つ選択は 2〜3 割。2 つの役割が違う設定の組み合わせ(処理時間の確保+再試行時間の確保、切り分け+退避)で 1 つの要件を満たす形。
- 問いの修飾: 「最も少ない変更で」「最も少ない開発工数で」「運用上のオーバーヘッドを最小限に」「AWS の推奨に沿って」。

## 解説の型(全問共通)
- 冒頭に判断軸の問い 1 行(「〜できるか」「〜はどれか」)+ 比較表(列は 3〜4 個: 設定対象 / 要件ごとの○× / 運用負荷 など)。
- 正解の段: 選択肢の再掲 + 1000〜1300 字の説明(仕組み → 決め手 → 他との違い → 動き)。
- 「なぜ他の選択肢は不正解なのか」: 誤答ごとに「この選択肢では〜」で始まる 500〜700 字。何をするか → 使いどころ → 本問の要件に合わない点 → 正解との差。
- おさらい: 答えを書かず、注目すべき点を問いかけ形で 1 段落。最後に公式ドキュメントへのリンク。
- 解説全体は 3500〜5000 字。

## 分野1: Lambda の開発(11 問回答・全問正解)
- 論点: ランタイム変更時に直す設定(Handler と Runtime)、非同期呼び出しの失敗時の送信先(DLQ ではなく destinations で応答・版・試行回数を残す)、イベントの最大経過時間と OnFailure、SQS ソースのリドライブポリシー(ESM の OnFailure は SQS ソースでは使えない)、Kinesis ソースのバッチ二分割+再試行制限+OnFailure、部分バッチ応答 ReportBatchItemFailures(3 問)、DynamoDB Streams の StreamViewType と Lambda トリガー、REST API のプロキシ統合、SQS 可視性タイムアウトの推奨値(関数タイムアウトの 6 倍+バッチウィンドウ)、非同期呼び出しの OnFailure 送信先に S3 バケット。
- ひっかけ: 非同期呼び出し用の設定を、ポーリング型(ESM)の問題に当てはめた選択肢。DLQ を SNS や SQS に変えるだけの選択肢。タイムアウト値だけ延ばす選択肢。

## 分野1: アプリケーションコードの開発(10 問回答・全問正解)
- 問題文がやや長め(平均 300 字)。API Gateway(REST API)の機能を細かく問う問題が多い。
- 論点: 同期呼び出しの下流停止に備えたキューによる疎結合、1 つのイベントを複数処理に配るファンアウト(SNS+SQS)、SDK の標準の再試行モード(ジッター付き指数バックオフ)で自前の再試行ループを置き換える、標準キューの DLQ は標準キュー(FIFO 不可)、非同期呼び出しの再試行回数・最大経過時間と OnFailure、Step Functions の Retry(エラー名指定+BackoffRate)と Catch(既定値で継続)、DynamoDB の TransactWriteItems と ClientRequestToken による冪等化、API Gateway のリクエストバリデーター(validateRequestBody とモデル)、非プロキシ統合の統合リクエストのマッピングテンプレート、ゲートウェイレスポンス(DEFAULT_4XX など)で 4xx 形式をそろえる、ステージを分けた API のバージョン管理(既存ステージは再デプロイしない)、API キーと使用量プラン(取引先ごとのスロットリングとクォータ)。
- ひっかけ: パラメータ名 1 語違い(validateRequestBody ↔ validateRequestParameters)、同じ機能を別の場所に設定(統合リクエスト ↔ 統合レスポンス、プロキシ統合にマッピングテンプレート)、WAF や CloudFront Functions のような「別レイヤーで無理やり」解決する選択肢、Amazon MQ のような運用負荷の大きい選択肢、FIFO を DLQ にする選択肢。
- 2 つ選択は「新しい仕組みを作る」+「既存は触らない」の組み合わせ(API バージョン管理)。

## 分野1: データストアの利用(10 問回答・全問正解)
- 論点: S3 ライフサイクル(NoncurrentVersionExpiration)、DynamoDB TTL(属性は Number のエポック秒、削除は遅れるので読み取り側で FilterExpression)、Lambda ロググループの保持期間を IaC で明示定義、S3 Object Lock のコンプライアンスモード(ガバナンスとの違い)、DLQ の保持期間(標準キューでは元の受信時刻が引き継がれるので DLQ を長く)、キーバリューアクセス+急増にはオンデマンドの DynamoDB、参照整合性・トランザクション・任意の結合集計には RDS(リレーショナル)、400 KB の項目上限を超える本体は S3+DynamoDB にメタデータ(Query 用のキー設計)、ランキングは ElastiCache のソート済みセット、全文検索・関連度順は OpenSearch Service(DynamoDB と同期)。
- ひっかけ: 数値の単位違い(エポック秒 ↔ ミリ秒)、似た名前のアクション(Expiration ↔ NoncurrentVersionExpiration ↔ ExpiredObjectDeleteMarker ↔ Transition)、ガバナンス ↔ コンプライアンス、保持期間を延ばすキューの取り違え(ソース ↔ DLQ)、「上限緩和を申請する」(できない上限)、Memcached(ソート機能なし)、Redshift(OLTP 不向き)、Scan+DAX の高速化。
- データストア選定問題は「要件の語 → データモデル」を 1 対 1 で結ぶ形(参照整合性 → リレーショナル、順位 → ソート済みセット、関連度 → 全文検索)。

## 分野2: AI サービス利用時のセキュリティ(10 問回答・9 問正解)
- 2 つ選択が半数と多い。問題文も長め(平均 310 字)。Amazon Bedrock の API・パラメータ名を正確に問う。
- 論点: Bedrock 外のモデルの入出力検査に ApplyGuardrail(source = INPUT / OUTPUT)、プロンプト攻撃フィルターは入力側(inputStrength)+利用者入力だけを入力タグで囲む、拒否トピック(topicPolicyConfig の DENY)と独自書式の正規表現(sensitiveInformationPolicyConfig の regexesConfig)、エージェントから呼ぶ Lambda はリソースベースポリシー(bedrock.amazonaws.com+aws:SourceArn にエージェント ARN)+実行ロールの最小権限、副作用のある操作の前に利用者の確認(関数定義の requireConfirmation)や Step Functions のタスクトークン待ち、AgentCore Runtime のセッション ID はユーザーと会話ごとに一意、認可に使う ID はアプリが検証した値を sessionAttributes で渡す(モデルに渡る promptSessionAttributes ではない)、CloudWatch Logs のデータ保護ポリシー(Deidentify)+logs:Unmask 権限の限定、モデル呼び出しログの大きな本文は S3 側にも出るのでバケットの権限も絞る、CloudTrail にはプロンプト本文が残らない。
- ひっかけ: 似た API の取り違え(InvokeModel の guardrail 指定 / Converse の guardrailConfig / RetrieveAndGenerate / ApplyGuardrail)、入力側と出力側の設定の取り違え(inputStrength ↔ outputStrength)、タグで囲む対象の逆転、SourceArn ↔ SourceAccount(広すぎる)、暗号化(KMS)で「閲覧者を限定した」つもりになる選択肢、Audit だけ(検出のみでマスクしない)、ガードレールの ANONYMIZE(元の値が残らず調査できない)。
- 「プロンプトで指示する」「モデルに判断させる」選択肢は、確実性がないとして不正解側に置かれる。

## 分野2: 暗号化と機密データの管理(10 問回答・全問正解。判定表示の取りこぼし 1 件は正解を確認済み)
- 論点: 鍵の使用者を鍵側で管理し履歴を追うなら顧客管理キー+キーポリシー(aws/s3 のマネージドキーはキーポリシーを編集できない)、鍵を AWS に置かないなら SSE-C(新しいバケットでは SSE-C が既定でブロックされるので許可設定を変える、という新しい仕様が問われた)、エンベロープ暗号化(GenerateDataKey の平文キーで暗号化し、暗号化済みデータキーを一緒に保存、復号は Decrypt)、ファイルごとに別のデータキー、Encrypt API は 4 KB まで、クロスアカウント復号はキーポリシーと IAM ポリシーの両方、暗号化コンテキストでテナントを束縛し CloudTrail に残す、Encryption SDK のデータキーキャッシュ(しきい値付き)で KMS 呼び出しを減らす、ALB 用のパブリック証明書は同じリージョンの ACM で DNS 検証、社内ホスト名の TLS は AWS Private CA、SSH は公開鍵だけをインポート。
- ひっかけ: 平文キーをメタデータに保存、ReEncrypt と Decrypt の取り違え、GenerateDataKeyWithoutPlaintext で直接暗号化、平文データキーを全ファイルで再利用、AWS RAM で KMS キーを共有(できない)、エイリアスをクロスアカウントで作る、条件キーが「存在するか」だけを見る(値の一致を見ない)、CloudHSM への置き換え(コスト大)、自己署名証明書、KMS の非対称キーで TLS を自作。
- 問題文はこの分野だけ短め(平均 230 字)。用語の正確さ(どの API・どのポリシー)で差がつく。

## 分野2: 認証と認可(10 問回答・全問正解)
- 論点: MFA 必須化(Bool の aws:MultiFactorAuthPresent が true のときだけ許可し、GetSessionToken で MFA 付き一時認証情報。Deny+false 条件はアクセスキーではキーが存在せず効かない)、ポリシーシミュレーター(SimulatePrincipalPolicy にコンテキストキーを渡す)、ABAC(s3:ExistingObjectTag と aws:PrincipalTag の一致。RequestObjectTag は書き込み時用)、認証情報の優先順位(環境変数が IAM ロールより先に使われる)、長期キーの廃止(IAM Identity Center の aws configure sso / CloudShell)、ECS のタスクロール(taskRoleArn)とタスク実行ロールの違い、Lambda 実行ロール、署名付き URL の有効期限は署名した認証情報の期限に縛られる(ロールの一時認証情報では最長でもセッションの期限まで)、署名付き URL の Content-Type も署名対象、CloudFront の署名付き URL+信頼されたキーグループ+OAC。
- ひっかけ: 似た条件キー(RequestObjectTag / ExistingObjectTag / ResourceTag)、Deny と Allow の組み立ての違い、似たロールの取り違え(executionRoleArn / taskRoleArn / サービスの role)、バケットポリシーに lambda.amazonaws.com を書く、Secrets Manager でキーを回すだけ(長期キー自体は残る)、CORS の設定変更(署名エラーとは無関係)、IMDSv2 の設定変更(原因と無関係)。
- 「エラーの症状 → 原因 → 修正」の順で考えさせる問題が多い(AccessDenied、SignatureDoesNotMatch、ExpiredToken)。

## CI/CDによるデプロイ（10問・全正解）
- 平均: 問題文約275字 / 選択肢約115字 / 解説約3900字 / 複数選択 2/10
- 論点: CFN パラメータで環境差分の吸収、変更セットで本番更新前の差分確認、SAM の Transform と短い記述(Serverless::Function の Events で API も生成)、CodeDeploy EC2 のフック順(ApplicationStop で旧停止、AfterInstall で新ファイル配置後の書き換え)、デプロイグループの対象指定(タグ/ASG)とインスタンスロール+エージェント、Lambda の BeforeAllowTraffic フックで検証→PutLifecycleEventHookExecutionStatus で明示報告(報告しないと約1時間でタイムアウト失敗)、CodePipeline V2 トリガーの push フィルター(branch+filePaths)と PENDING 接続の有効化、同一アーティファクトをステージング→本番へ順に渡す(再ビルドしない)、クロスアカウント配布(カスタマー管理 KMS+バケットポリシー+roleArn で相手アカウントのロール)、SAM DeploymentPreference の Canary と Linear の違い+Alarms で自動ロールバック。
- ひっかけ: ほぼ同じ文で「フック名だけ違う」「ValidateService(EC2用)を Lambda に使う」「正常終了で成功扱いになると思わせる」「AfterAllowTraffic(移行後)で検証」「aws/s3 マネージドキーは他アカウントに共有不可」「Linear と Canary の取り違え」「ロードバランサー設定は配置対象の選定ではない」「OneAtATime は配置速度の設定で対象選定ではない」「PR フィルターを push の代わりに」「CodeBuild 側ウェブフックで代替(パイプラインは起動しない)」。
- 問題文の型: 前の試行で何が起きたか(症状)を一文入れて、原因を潰す選択を問う型が多い。

## テストの実装と自動化（10問・全正解）
- 平均: 問題文約316字 / 選択肢約122字 / 解説約3900字 / 複数選択 1/10
- 論点: SAM ローカル実行の使い分け(start-api=HTTPルーティングまで / start-lambda=Lambda エンドポイントのみ / invoke -e=単発 / generate-event で正しい形のイベント雛形)、sam sync --code --watch で CFN を経由せず開発スタックへ即反映、CDK assertions(Template.fromStack+hasResourceProperties / resourceCountIs、Annotations は警告検証用、integ-tests はデプロイが必要)、変更セットの Replacement で置換有無を事前確認(validate-template やドリフト検出では分からない)、API Gateway MOCK 統合(REST API のみ、統合リクエストのテンプレートで statusCode を決め統合レスポンスで本文、OpenAPI の x-amazon-apigateway-integration type: mock で IaC 化)、ステージ変数で統合先 URL だけ切替、Lambda プロキシ統合のテストイベントは body を JSON 文字列で。
- ひっかけ: 「HTTP API/WebSocket API でも MOCK が同じように使える」と思わせる、「本文を統合リクエスト側に書く」、「gateway-responses で正常応答を返す」、「aws_proxy で Lambda を作る(バックエンド禁止条件違反)」、「body をオブジェクトのまま」「ペイロード形式2.0のテンプレート(REST なのに)」、「--cached/--parallel で速くするが CFN 経由のまま」、「カナリアのステージ変数上書きで test を代用」。
- 問題文の型: 現状の手順と所要時間/失敗の症状を書き、「最も短い所要時間」「最も少ない開発労力」を問う型が多い。

## デプロイ用アーティファクトの準備（10問・全正解）
- 平均: 問題文約293字 / 選択肢約124字 / 解説約3870字 / 複数選択 1/10
- 論点: Lambda レイヤーで共通ライブラリを分離(CodeArtifact は再ビルド要、EFS は VPC 要、/tmp ダウンロードは自作)、非機密の環境差分は環境変数(AppConfig/Parameter Store は工数過大)、.zip 上限超えはコンテナイメージ+push ごとに UpdateFunctionCode(タグは作成時に解決されダイジェスト固定、zip→Image の変更は不可)、ネイティブ拡張は sam build --use-container、ECR タグの不変化(IMMUTABLE)、ライフサイクルポリシー untagged+sinceImagePushed 14日、CodeBuild から ECR push には GetAuthorizationToken(リソースポリシー不可)+get-login-password|docker login、ECS タスク定義でダイジェスト指定、EventBridge で CodeCommit の referenceUpdated → パイプライン起動+PollForSourceChanges false、実行履歴から実行ごとのソースリビジョン。
- ひっかけ: 「latest は呼び出しごとに再解決される」誤解、「PackageType を後から変更」、「imageCountMoreThan と sinceImagePushed の取り違え」、「リポジトリポリシーで GetAuthorizationToken」、「アクセスキーを Secrets Manager」(長期認証情報)、「versionConsistency/prefer-cached/サーキットブレーカーで固定したつもり」、「get-pipeline-state の currentRevision は今の状態」「時刻から git log で推定」、「リポジトリトリガー/通知ルールでパイプラインを直接起動」。
- 正解の選択肢にも「〜します。これにより…」と補足が付くことがあり、誤答側も同じ長さで揃えている。

## アプリケーションの最適化（10問・全正解）
- 平均: 問題文約296字 / 選択肢約91字 / 解説約3550字 / 複数選択 1/10
- 論点: 時間帯の急増にはエイリアスのプロビジョンド同時実行+スケジュール(SnapStart や温め呼び出しより確実)、Lambda→RDS の接続枯渇は RDS Proxy、I/O 待ち主体の API は ALBRequestCountPerTarget のターゲット追跡、SQS→Lambda の同時実行上限は ESM の MaximumConcurrency(予約同時実行だとスロットリングで受信回数が増え DLQ へ)、CPU 律速は MemorySize 引き上げ、メモリ過大判定は REPORT 行の Max Memory Used、ECS の終了コード137 はハード上限 memory、T 系のクレジット枯渇は unlimited か固定性能タイプへ、SQS 空受信はロングポーリング(ReceiveMessageWaitTimeSeconds 20)、送信要求削減は SendMessageBatch+Failed のみ再送。
- ひっかけ: 「予約同時実行=事前初期化」誤解、「プロビジョンド同時実行で接続数が減る」、「CPU 目標値を下げる」、「VisibilityTimeout/DelaySeconds で空受信が減る」、「memoryReservation(ソフト)を上げる」「タスクレベル memory だけ上げる」、「エフェメラルストレージ拡張で速くなる」、「Lambda Insights/X-Ray を追加(追加実装禁止条件違反)」、「max_connections 引き上げ(インスタンス変更禁止)」、「RI で CPU 確保」。
- 数値が問題文に出る型が多い(毎分600件、同時接続50、1,500MiB、30%で頭打ち)。数値と条件を照らす判断。

## ログと監視とオブザーバビリティ（10問・全正解）
- 平均: 問題文約237字 / 選択肢約108字 / 解説約3690字 / 複数選択 0/10
- 論点: Lambda ネイティブの JSON ログ形式+ApplicationLogLevel 切替(コード改修なし、リクエストIDが自動付与)、既存ログの集計は Logs Insights(メトリクスフィルターは作成後のログのみ)、ログの個人情報はデータ保護ポリシー+logs:Unmask(KMS は保管時の暗号化で閲覧は隠さない)、Fargate は JSON を STDOUT→awslogs、アプリ内の値は PutMetricData(標準メトリクス/タグでは不可)、高カーディナリティ(リクエストID)をディメンションにしない、ログから低工数でメトリクスは EMF、最も遅い値は Maximum(p99 は最大ではない)、メール通知はアラーム→SNS、M out of N(Period 60/EvaluationPeriods 5/DatapointsToAlarm 3)。
- ひっかけ: 「SystemLogLevel と ApplicationLogLevel の取り違え」、「Powertools(コード改修が要る)」、「ログトランスフォーマー」、「Contributor Insights は作成後のみ」、「Macie はロググループを対象にしない」、「サイドカーのエージェント(管理が増える)」「EFS に書く」、「テキストのまま awslogs」、「p99/高解像度/異常検出バンドで最大値の代わり」、「サブスクリプションフィルターから SNS へ直接」「OpsCenter」「非同期の失敗時送信先」、「EvaluationPeriods 3/3 で別条件」。
- 単一選択のみで、問題文は短め。設定名・API 名の正確さで差を付ける。

## 根本原因分析（10問・全正解）
- 平均: 問題文約214字 / 選択肢約101字 / 解説約3580字 / 複数選択 0/10
- 論点: SQS イベントフィルターと本文形式(JSON 前提のパターンはプレーンテキストに一致せず、一致しないメッセージは削除される)、プロキシ統合の 502 は戻り値形式(statusCode+文字列化した body)、SSE-KMS オブジェクトの読み取りは kms:Decrypt(書き込みは GenerateDataKey)、VPC 内 Lambda の外部通信は NAT ゲートウェイ(パブリックサブネットに置き、プライベート側のルートを向ける)、楽観的ロック失敗時は強い整合性で最新 version を再取得、件数ではなく率(Errors/Invocations)、平均ではなくパーセンタイル、非同期を跨ぐ相関 ID の伝播、X-Ray のトレースマップでサブセグメント比較、Errors と Throttles の切り分け。
- ひっかけ: 「権限不足に見せる(ロール追加)」、「可視性タイムアウト」、「マッピングテンプレートで直す(プロキシ統合では使えない)」、「body をオブジェクトのまま」、「GenerateDataKey とDecrypt の取り違え」「バケットキーで KMS 権限不要と誤解」、「IGW をプライベートサブネットに向ける」「NAT をプライベートサブネットに置く」、「同じ条件でリトライ」「TransactWriteItems の冪等トークンで解決したつもり」「DAX(結果整合)から version」、「awsRequestId は関数ごとに変わる」「API Gateway の requestId は後段に伝わらない」、「Lambda Insights で依存先が分かると誤解」。
- 症状(何が起きていて、何は正常か)を2〜3文で示し、原因の層を一つに絞らせる型。
