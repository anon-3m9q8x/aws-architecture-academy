# アニメーション教材 拡充レビュー報告(2026-12-02)

- 基準コミット: `16c680c`(登録済み 23 本)
- 追加: 55 本(CloudTrail 4 本、仕様書 6 章の横展開候補 P1 37 本・P2 14 本)。合計 78 本
- 棚卸し表: `docs/reports/animation-inventory.csv`(`node tools/build-animation-inventory.mjs` で再生成)
- 登録: `node tools/register-scenes.mjs <版>`(検査に合格した教材だけを index.js に追加)

## 集計(図鑑 264 項目、対象外 3 件 = user / internet / onprem)
| 状態 | 件数 |
|---|---|
| complete(主役の教材あり) | 74 |
| partial(関連サービスとして登場するだけ) | 11 |
| reference_only(専用教材なし) | 176 |
| exempt | 3 |

完成率 = 74 / 261 = 28.4%(作業前 8.8%)。

## 検証結果
- `node tools/check-scenes.mjs`: 78 本すべて OK(参照整合性・向き・状態遷移・メトリクス・出典・照合日)
- `node --test`(scenario / internal-viewer / content / speed / lab*): 91 件合格、失敗 0
- ブラウザ(Chromium 1280px): 78 本すべてで、図鑑ページから教材を選択 → 最後までシーク → 先頭へ戻す、を実行しコンソールエラー 0、照合済み表示あり
- 未実施: 320 / 768px 幅、キーボード操作、動き低減設定、公開環境での確認、`browser.test.cjs` / `command-lab.test.cjs`(実行が終わらないため)

## 照合方法
各教材の sources に載せた AWS 公式ドキュメントを取得し、主要な主張(数値・制限・否定の主張)を本文で確認した日を reviewed に設定した。照合は AI エージェントによるもので、人による技術レビューは未実施。

## 公式ページで直接確認できていない記述(人のレビューで優先して見る箇所)
- shield-ddos ステップ 5: L3/L4 攻撃が「CloudFront の処理には届かない」という内部挙動の言い切り
- acm-dns-validation: 「ALB では同じリージョンの証明書を使う」
- cloudtrail-data-events: 「設定前の操作は遡及記録されない」、ステップ 12「ログバケット自体を対象にすると記録が記録を生む」
- redshift-query: 最終ステップ「OLTP には RDS や Aurora が向く」
- opensearch-index: 「ノード復帰後にレプリカが作り直され緑に戻る」
- msk-consumer-group: オフセットのコミット・リバランス・min.insync.replicas の動作(Apache Kafka の一般動作として記述)
- eks-deploy: 「利用者通信は API サーバーを経由しない」(Kubernetes の一般構成として記述)
- kinesis-shards: 「読んでもレコードは消えない」「読み取り上限を同じシャードを読むアプリで分け合う」
- backup-plan: RPO の定義(AWS Backup のページには RTO のみ)
- apigw-request: 「認可拒否時は統合を呼ばない」(公式記述からの読み取り)
- batch-jobs: 同一キューで EC2 と Fargate を混在できないという前提

## 例外・残課題
- App Mesh など提供終了予定のサービス: 図鑑に項目が無いため対象外
- 残り 187 項目(reference_only 176 + partial 11)は未着手。棚卸し表の status で追跡する
- CloudTrail のイベント項目(eventTime など)を見せる専用の内部ビューは未実装(字幕と操作ラベルで架空値を表示)
