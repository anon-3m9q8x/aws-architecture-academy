// 複合演習: 添付パッケージで追加した学習用の問題(既存の問題を「ケース」として組み合わせた複合問題と、少数の独立問題)。
// データが大きいので、資格を選んだときに data/composite/<試験>.js を読み込んで、演習画面の形式に展開する。
// kind: "composite"。本番形式・学習計画・定着度・資格ごとの実施数には含めない(上級チャレンジと同じ別枠)。
import { areaOf } from "./questions.js";
import { COUNTS } from "./composite/index.js?v=20261208a";
export { COUNTS as COMPOSITE_COUNTS };
const V = "20261208a";
const STATUS_MIX = "複合演習(既存の問題を「ケース」として組み合わせた学習用の問題 / AI 作成・独立した査読の前。実試験とは形式が異なり、本番形式・成績の集計には含めません)";
const STATUS_IND = "追加の独立問題(AI 作成・独立した査読の前 / 実際の試験問題ではありません)";
const cache = new Map();
/** 資格 1 つ分の複合演習を読み込んで、演習画面の形式の問題の配列を返す(2 回目以降はキャッシュ) */
export function loadComposite(code) {
  if (!COUNTS[code]) return Promise.resolve([]);
  if (!cache.has(code))
    cache.set(
      code,
      import(`./composite/${code}.js?v=${V}`).then(({ default: d }) =>
        d.rows.map(([id, dm, ti, lv, concept, prompt, options, answer, explanation]) => {
          const topic = d.topics[ti];
          const [ind, srcIds, urls] = d.meta[id] || [0, [], []];
          // 独立問題の解説は「A. 不正解：…」の形で、選択肢の並べ替え後の番号と合わない。選択肢ごとの理由は個別に出るので、正解の理由だけを解説にする
          if (ind && /^[A-F]\. /.test(explanation)) explanation = answer.map((i) => `${options[i]}：${d.why[id]?.[i]?.[0] || ""}`).join("\n");
          return {
            id, kind: "composite", independent: !!ind, sourceIds: srcIds,
            prompt, topic, concept, explanation, lines: [],
            domain: areaOf(code, topic),
            difficulty: lv,
            exams: { [code]: [dm, "composite"] },
            certification: code.split("-")[0],
            certifications: [code.split("-")[0]],
            selectCount: answer.length,
            choices: options.map((text, i) => ({ text, correct: answer.includes(i), explanation: d.why[id]?.[i]?.[0] || "", marks: d.why[id]?.[i]?.[1] || [] })),
            reviewStatus: ind ? STATUS_IND : STATUS_MIX,
            ...(urls.length ? { source: urls[0], sources: urls } : {}),
          };
        }),
      ),
    );
  return cache.get(code);
}
