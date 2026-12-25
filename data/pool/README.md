# data/pool — 保管中の新規問題

2026-12-22 から、演習に出すのは `data/question-set.json` に載せた問題だけ(各資格 300 問)。ここには外した問題も保管として残しており、「新規問題」タブで出題する(`node tools/build-pool-web.mjs` で `data/pool-web` を生成)。

2026-12-25 から、「新規問題」タブに出すのは `data/pool-set.json` に載せた問題だけ(各資格 通常 300・上級 200・最高難易度 150 問まで)。内容が近い問題と、公式資料での確認が済んでいない問題から外し、分野の比率は保った。外した問題もここに残しているので、`data/pool-set.json` を直して生成し直せば戻せる。

2026-12-17 から SAA-C03・SAP-C03・SOA-C03 の <段階>.json は演習に出している(tools/apply-added.mjs の POOL_LIVE。補強データは tools/build-pool-qx.mjs が data/qx/pool/ に書き出す)。ほかの資格はまだ演習に組み込んでいない。

`data/pool/<試験コード>/<段階>.json` に、通常(standard)・上級(advanced)・最高難易度(expert)の 3 段階で保管する。
作業中は `parts/<段階>-NN.json` に分けて書き、`node tools/merge-pool.mjs <試験コード>` で段階ごとの 1 ファイルにまとめる。
検査は `node tools/check-pool.mjs <試験コード>`。

- ID: `<試験コード>-S001`(通常)/ `-A001`(上級)/ `-X001`(最高難易度)。既存の問題 ID(〜999)とは重ならない。
- 1 問の形: data/added と同じ `{ d, t, lv, c, q, o, a, e, why, src }` に、`tier`、補強データ `x`(data/qx/README.md の形: 判断軸・比較表・選択肢ごとの構成図・おさらい)、不正解の 4 段落 `w`(`{ wrong, alone?, role? }`、data/qx の .exp.json と同じ形)を足す。
- lv: standard = 2、advanced = 3、expert = 4。
- 構成図で「各○○」のように複数あるものは、同じサービスを複数のノードで描く。

## drafts/(下書き: 問題本体だけ)
`data/pool/<試験コード>/drafts/<段階>.json` は、docs/question-style-guide.md に沿って先に書いた問題本体(q/o/a/e/why/src と tier・lv)だけの下書き。補強データ `x` と不正解の 4 段落 `w` はまだ無いので、check-pool の対象外(フォルダが別)。
`tools/check-added.mjs` と同じ基準(文字数は従来の試験レベル別の目安)は満たしている。保管用に仕上げるときは `x` と `w` を足し、段階の文字数基準に合わせてから `parts/` へ移す。
- ID: SAA-C03 は `S001`〜、ほかの資格は保管分と重ならないよう `S601`〜 / `A601`〜 / `X601`〜。
- 2026-12-11 時点: 9 資格で通常 400・上級 350・最高難易度 200(計 950)問。各資格およそ 105 問。
- SAA-C03 は 950 問(通常 400・上級 350・最高難易度 200)を SAA だけで作る。drafts/ の問題を構成図と 4 段落解説つきに仕上げたものは、同じ ID のまま parts/ と <段階>.json に入れる(仕上げ済みは drafts/ より <段階>.json を正とする)。
