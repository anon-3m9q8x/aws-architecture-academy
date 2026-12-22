# AWS Architecture Academy

日本語の AWS 資格学習ワークスペース。HTML / CSS / JavaScript と、同梱した公式Supabase SDKで動作します。

公開サイト:
- GitHub Pages: https://anon-3m9q8x.github.io/aws-architecture-academy/
- Render: https://aws-architecture-academy.onrender.com/ （リポジトリ直下の `render.yaml` で静的サイトとして公開。main への push で自動更新）

どちらも同じコードですが、学習データの保存先はブラウザごとに分かれます。アカウントでログインすると、Supabase 経由で同じ内容を共有できます。

## アカウントログイン・学習同期

NutriPathと共通のメールアカウントでログインし、学習メモ・学習済み・演習の回答履歴・構築問題の進捗と配置を端末間で共有できます。
**初回はSupabaseにAcademy専用SQLを実行し、認証のRedirect URLを追加してください。[設定手順](ACCOUNT_SETUP.md)**
DB準備が済むまでは `config.js` の `enabled: false` により従来の端末内保存で動作します。

## 学習機能

- 学習ノート107項目: 目的・機能・使いどころ・比較67組・関連269件。検索、学習済み、お気に入り、個人メモ、JSONバックアップ・非破壊の取り込み。AWSサービス以外にリソース・一般概念も含みます。
- 従来の図鑑42項目: AWSサービス・関連項目40件＋一般概念2件。カテゴリ・キーワード検索。S3 Glacier は独立サービスではなくストレージクラスとして分類。
- 学習演習3900問: 全13資格×300問。出題する問題は `data/question-set.json` で管理し、試験ガイドの配点比率に合わせて、論点が重ならず質の高い問題を選んでいます。根拠ライン・図鑑リンク付きの解説。資格レベルは教材上の目安で、公式試験問題ではなく全試験範囲の網羅を保証しません。専門家レビュー未実施。
- 出題フィルター: 資格レベル・分野・難易度・未回答・直近誤答、5問・10問・該当全問。出題順はセッションごとにシャッフル。
- 学習モード: 各問で回答後に採点と解説を表示。複数選択は正解集合との完全一致で判定。試験スコアへの換算は行いません。
- 合格判定(全 13 資格): 初見の回答と専用模試の初回成績を配点比率で重み付けし、信頼区間の下限・分野別の成績・消化率・定着から「合格圏 / ボーダー / 要強化 / 判定保留」と次にやることを表示(pass-judgment.js、尺度スコアへの換算ではない)。
- 仕様変更の記録(data/spec-changes.js): AWS の仕様が新しくなるたびに 1 件追記する。関係する問題の解説に変更日・以前と現在の仕様・試験での扱い・出典を表示。
- 回答回数、全回答ベースの正答率、分野別成績、直近の誤答に基づく復習対象。セッション中断時も提出済み回答は保持しますが、未提出の回答はページの再読み込みで失われます。
- 従来の3教材に、添付Labの10教材を追加した13シーン。再生・停止・前後・先頭・速度・シーク。
- ダッシュボード型のホーム: 受験日まで・今日・連続学習・7日間の正答率のタイル、各ページへの学習メニュー、学習スタンプ(5週間)、直近7日間の回答数。ライト表示のみ(ダークモードは廃止)、モバイル対応。

変更の記録は [CHANGELOG.md](CHANGELOG.md) にまとめています。

## 起動

```sh
python3 -m http.server 3300 --bind 127.0.0.1
```

JSON／ES Modulesを使うため、ファイルの直接オープンではなくHTTP経由で利用します。

## ファイル構成

```text
index.html             共通シェルと各学習ページ
script.js              ルーティング・ホーム・ナビゲーション(エントリ)
academy.js / ui.js     画面全体の操作感・共通 UI 部品
practice.js            資格問題演習(出題・採点・解説・成績)
qx.js / qdiagram.js    演習解説の補強・構成図付きモード
glossary.js            詳細解説(問題文の用語をクリックで解説)
choice-rate.js         選択肢の「選んだらまずい度」
review.js / report.js  日ごとの演習記録・前日の復習・学習時間と振り返り
plan.js / goal.js      学習計画・取得目標の資格
explorer.js / services.js / memo.js  サービス図鑑・サービスデータ・メモと学習済み
memopad.js             メモ(ワークスペース・どの画面からでも)
build.js               サービス構築問題
flow.js / arch-*.js    連携アニメーションの再生
command-lab.js         コマンド・ポリシー演習
certs.js / exam-info.js 資格ガイド・試験の予約と受験料
account.js / storage.js / config.js  ログイン・学習同期(Supabase)
*.css / styles/        スタイル(styles/desk-*.css が現行の「自習机のノート」デザイン)
components/            内部ビュー・ラボパネル
engine/ / lab-engine/  操作型ラボ・障害対応・CLI/IAM/CloudFormation シミュレーター
data/                  教材データ(bank=資格問題、scenes=アニメーション、glossary-*=詳細解説 ほか)
assets/                ロゴ・独自 SVG(docs/ASSETS.md 参照)
vendor/                同梱の Supabase SDK とライセンス
src/                   vendor/supabase.js のビルド元
supabase/              Academy 用 SQL
tools/                 教材の生成・検証スクリプト(npm run validate)
data/question-set.json  出題する問題のID(各資格300問)。変えたら node tools/apply-added.mjs
data/pool-web/          「新規問題」タブのデータ(tools/build-pool-web.mjs で生成)
data/improve/           問題の改良(最後に反映される。node tools/apply-added.mjs)
data/bank-web/          演習画面が読む問題データ(data/bank から node tools/build-web-data.mjs で生成。直接編集しない)
tests/                 自動テスト(npm test)
docs/reports/          要件・検証・品質などの記録
docs/screenshots/      画面キャプチャ(旧デザインを含む)
docs/legacy-scripts/   以前の版向けの検証スクリプト(現在の合否判定には使わない)
CHANGELOG.md           更新履歴
```

## 保存データ

未ログイン時は従来のlocalStorageキーを保持します。ログイン中はアカウントID別のキャッシュとSupabaseの `academy_accounts` に保存します。
旧メモ・回答履歴・構築途中の配置は「端末データを取り込む」から確認後に移行できます。保存の範囲・競合解決・検証は [ACCOUNT_SETUP.md](ACCOUNT_SETUP.md) を参照してください。


## 検証

アカウント対応の現在の検証は `npm test` です。公式SDKは同梱済みです。以下は以前の版向けに保存した検証スクリプトで、古い問題数・画面構成・廃止したテーマ切り替えを前提とするため、現在の合否判定には使いません。

```sh
node --check script.js
node --check practice.js
python3 docs/legacy-scripts/browser-check.py
python3 docs/legacy-scripts/browser-edge-check.py
python3 docs/legacy-scripts/check-sources.py
python3 docs/legacy-scripts/notebook-check.py
```

最新の検証結果は `docs/reports/STUDYHUB_REPORT.md`、取り込み元と実装範囲は `docs/reports/REFERENCE_INTEGRATION.md` を参照してください。`docs/reports/LEARNING_EDITION_REPORT.md` は前回更新の記録です。以前のStep 1の結果は `docs/reports/TEST_REPORT.md` に履歴として残しています。

## 配信と制限

mainブランチのルートをGitHub Pagesで公開。相対URLとハッシュナビゲーションに対応。API、DB、管理認証、構成シミュレーター、障害ラボ、比較プレイヤー、公式模擬試験は未実装です。静的学習サイトのため正解は配信ファイル内に含まれます。本物の試験の秘匿採点やパスワード保護を提供するものではありません。AWS認証情報・実環境操作・課金は不要です。
