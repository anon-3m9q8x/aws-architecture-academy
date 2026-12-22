// 上級チャレンジ: 各資格の試験の想定レベルより難しい、専門性の高い問題(通常の資格問題演習とは別枠)。
// データは data/expert/<試験コード>.json(tools で生成)。問題 ID は <試験コード>-X01 〜。
// 通常の問題と同じ形に整え、kind: "expert" を付ける(学習計画・前日の復習・成績の集計には含めない)。
import { examByCode } from "./exams.js";
import { expertRaw as raw, loadExpertExp } from "./bank-web/index.js?v=20261222pooltab";

export const expertQuestions = raw
  .filter((q) => q && examByCode.has(q.id.split("-").slice(0, 2).join("-")))
  .map((q) => {
    const code = q.id.split("-").slice(0, 2).join("-");
    const ex = examByCode.get(code);
    return {
      id: q.id,
      kind: "expert",
      prompt: q.prompt,
      topic: q.topic,
      concept: q.concept,
      why: q.why,
      explanation: "", // loadExpertExplanations() で書き込む
      lines: [],
      domain: ex.domains[q.domain - 1]?.[0] || "",
      difficulty: 3,
      exams: { [code]: [q.domain, "expert"] },
      certification: code.split("-")[0],
      certifications: [code.split("-")[0]],
      selectCount: q.selectCount || 1,
      choices: q.choices.map((c) => ({ text: c.text, correct: !!c.correct, explanation: c.explanation || "", marks: [] })),
      reviewStatus: "上級チャレンジ(オリジナル問題 / 試験の想定レベルを超える難度。実際の試験問題ではありません)",
    };
  });

let expLoad = null;
/** 解説と選択肢ごとの理由を読み込み、問題に書き込む。読み終えたら window に exp-ready を送る */
export function loadExpertExplanations() {
  return (expLoad ||= loadExpertExp().then((exp) => {
    for (const q of expertQuestions) {
      const [text, choices] = exp[q.id] || ["", []];
      q.explanation = text;
      q.choices.forEach((c, i) => (c.explanation = choices[i] || ""));
    }
    globalThis.window?.dispatchEvent(new CustomEvent("exp-ready"));
  }).catch((err) => { expLoad = null; console.error(err); }));
}
if (typeof window === "undefined") await loadExpertExplanations();
