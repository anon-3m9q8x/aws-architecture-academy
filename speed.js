// speed.js — 資格・難易度別の目標回答時間と、回答速度の S〜D 評価(学習評価仕様 2026-11-30)
// 目標時間は学習管理用の独自基準で、AWS 公式の合格基準ではない。基準を変えたら SPEED_VERSION を上げる(旧評価と区別するため)。
// 依存なしの ES モジュール(ブラウザ・Node 共通)。

export const SPEED_VERSION = "2026-11-30.1";

/** 難易度の列: 基礎・標準・応用(通常の資格問題の difficulty 1〜3)と 上級(上級チャレンジ) */
export const SPEED_TIERS = ["basic", "standard", "advanced", "expert"];
export const TIER_LABEL = { basic: "基礎", standard: "標準", advanced: "応用", expert: "上級" };

/** 資格レベル別の目標時間(秒) [基礎, 標準, 応用, 上級] */
export const LEVEL_TARGETS = {
  Foundational: [30, 60, 90, 150],
  Business: [45, 90, 135, 210],
  Associate: [45, 90, 135, 210],
  Professional: [60, 120, 180, 270],
  Specialty: [60, 135, 195, 300],
};
/** 資格(family)→ レベル。AIB は Business として扱う */
export const FAMILY_LEVEL = {
  CLF: "Foundational", AIF: "Foundational", AIB: "Business",
  SAA: "Associate", DVA: "Associate", SOA: "Associate", DEA: "Associate", MLA: "Associate",
  SAP: "Professional", DOP: "Professional", AIP: "Professional",
  ANS: "Specialty", SCS: "Specialty",
};

/** S〜D の境界(目標時間比 %)。判定は丸め前の比率で、S から順に「以下」で判定する */
export const GRADES = [
  { grade: "S", max: 50, label: "非常に速い" },
  { grade: "A", max: 75, label: "速い" },
  { grade: "B", max: 100, label: "標準" },
  { grade: "C", max: 150, label: "やや遅い" },
  { grade: "D", max: Infinity, label: "遅い" },
];

/** 正誤 × 速度の復習指針 */
export const ADVICE = {
  S: { ok: "非常に良好", ng: "早とちり・誤認を確認" },
  A: { ok: "良好", ng: "知識を再確認" },
  B: { ok: "標準", ng: "理解不足の可能性" },
  C: { ok: "判断速度を改善", ng: "重点復習" },
  D: { ok: "判断過程を再確認", ng: "優先的な再学習" },
};

/** 複数選択の補正(初期状態では無効。実測データで妥当性を確認してから有効にする) */
export const MULTI_FACTOR = 1.25;

/** 資格コード(SAA-C03 など)または family(SAA)→ family */
export const familyOf = (code) => String(code || "").split("-")[0].toUpperCase();

/** 難易度(1〜3)と上級フラグ → 列 */
export function tierOf(difficulty, expert = false) {
  if (expert) return "expert";
  return SPEED_TIERS[Math.min(3, Math.max(1, Number(difficulty) || 2)) - 1];
}

/**
 * 目標時間(ミリ秒)。資格が不明・サービス知識問題などで基準が無いときは null(評価対象外)
 *  opts.multi: 複数選択か、opts.multiAdjust: 複数選択の補正を使うか(既定 false)
 */
export function targetMs(exam, tier, { multi = false, multiAdjust = false } = {}) {
  const lv = FAMILY_LEVEL[familyOf(exam)];
  const row = lv && LEVEL_TARGETS[lv];
  const i = SPEED_TIERS.indexOf(tier);
  if (!row || i < 0) return null;
  const factor = multi && multiAdjust ? MULTI_FACTOR : 1;
  return row[i] * 1000 * factor;
}

/** 目標時間比(%・丸め前) */
export const ratioOf = (ms, target) => (target > 0 ? (ms / target) * 100 : null);

/** 比率(%・丸め前)→ 評価 */
export function gradeOf(ratio) {
  if (ratio == null || !Number.isFinite(ratio)) return null;
  return GRADES.find((g) => ratio <= g.max).grade;
}
export const gradeLabel = (g) => GRADES.find((x) => x.grade === g)?.label || "";

/** 1 問の評価(表示用の値もまとめて返す) */
export function evaluate(ms, target, correct = null) {
  if (!(target > 0) || !(ms >= 0)) return null;
  const ratio = ratioOf(ms, target);
  const grade = gradeOf(ratio);
  return {
    ms, target, ratio, grade, label: gradeLabel(grade),
    ratioText: `${(Math.round(ratio * 10) / 10).toFixed(1)}%`,
    diffMs: target - ms, // 正 = 目標より速い
    advice: correct == null ? null : ADVICE[grade][correct ? "ok" : "ng"],
    version: SPEED_VERSION,
  };
}

/**
 * 集計。items: [{ ms, target, correct, tier?, group? }](回答確定した問題のみ。target が無いものは速度の集計から除外)
 * 正答率 = 正解 ÷ 回答確定、目標達成率 = 目標以内 ÷ 速度評価対象、平均回答時間、総合速度評価 = 時間比の平均を S〜D で判定
 */
export function aggregate(items) {
  const done = items.filter((x) => x && x.ms >= 0);
  const rated = done.filter((x) => x.target > 0);
  const ratios = rated.map((x) => ratioOf(x.ms, x.target));
  const avgRatio = ratios.length ? ratios.reduce((s, r) => s + r, 0) / ratios.length : null;
  const dist = Object.fromEntries(GRADES.map((g) => [g.grade, 0]));
  ratios.forEach((r) => dist[gradeOf(r)]++);
  return {
    answered: done.length,
    correct: done.filter((x) => x.correct).length,
    accuracy: done.length ? done.filter((x) => x.correct).length / done.length : null,
    avgMs: done.length ? done.reduce((s, x) => s + x.ms, 0) / done.length : null,
    rated: rated.length,
    withinTarget: rated.filter((x) => x.ms <= x.target).length,
    achievement: rated.length ? rated.filter((x) => x.ms <= x.target).length / rated.length : null,
    avgRatio,
    grade: gradeOf(avgRatio),
    dist,
  };
}

/** m:ss 表示 */
export const mmss = (ms) => {
  const t = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};
