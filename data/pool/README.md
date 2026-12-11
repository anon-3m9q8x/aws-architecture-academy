# data/pool — 保管中の新規問題(まだ演習の問題データに組み込んでいない)

`data/pool/<試験コード>/<段階>.json` に、通常(standard)・上級(advanced)・最高難易度(expert)の 3 段階で保管する。
作業中は `parts/<段階>-NN.json` に分けて書き、`node tools/merge-pool.mjs <試験コード>` で段階ごとの 1 ファイルにまとめる。
検査は `node tools/check-pool.mjs <試験コード>`。

- ID: `<試験コード>-S001`(通常)/ `-A001`(上級)/ `-X001`(最高難易度)。既存の問題 ID(〜999)とは重ならない。
- 1 問の形: data/added と同じ `{ d, t, lv, c, q, o, a, e, why, src }` に、`tier`、補強データ `x`(data/qx/README.md の形: 判断軸・比較表・選択肢ごとの構成図・おさらい)、不正解の 4 段落 `w`(`{ wrong, alone?, role? }`、data/qx の .exp.json と同じ形)を足す。
- lv: standard = 2、advanced = 3、expert = 4。
- 構成図で「各○○」のように複数あるものは、同じサービスを複数のノードで描く。
