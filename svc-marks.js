// サービス図鑑のマーク: 資格問題演習で解いた問題に登場したサービスごとに、回答 1 回につき
//   不正解なら ✗ を 1 つ、正解なら ○ を 1 つ数える(問題文・選択肢・解説に登場するサービスが対象)。
// 集計は問題データを持つ practice.js が回答履歴(aaa.practice.attempts.v1)から作り直して aaa.svcMarks.v1 に保存する。
// 図鑑はこの保存結果だけを読むので、約 40MB の問題データを読み込まずにマークを出せる(アカウントにも同期する)。
import { store } from "./storage.js";

export const MARKS_KEY = "aaa.svcMarks.v1";
const ATT_KEY = "aaa.practice.attempts.v1";
/** ◎(得意)とみなす条件: 回答が GOOD_MIN 回以上あり、正答率が GOOD_RATE 以上 */
export const GOOD_MIN = 5;
export const GOOD_RATE = 0.8;

/** { [サービスid]: { ng: 不正解の回数, ok: 正解の回数 } } */
export function readMarks() {
  const raw = store.get(MARKS_KEY, null);
  const out = {};
  if (!raw || typeof raw !== "object" || !raw.marks || typeof raw.marks !== "object") return out;
  for (const [id, v] of Object.entries(raw.marks)) {
    if (!Array.isArray(v)) continue;
    const ng = Math.max(0, Math.floor(+v[0] || 0)), ok = Math.max(0, Math.floor(+v[1] || 0));
    if (ng || ok) out[id] = { ng, ok };
  }
  return out;
}

/** 保存した集計が今の回答履歴に追いついていないか(別の端末で解いた回答が同期されたときなど) */
export function marksStale() {
  const raw = store.get(MARKS_KEY, null);
  const atts = store.get(ATT_KEY, []);
  const n = Array.isArray(atts) ? atts.length : 0;
  return n > 0 && (!raw || raw.n !== n);
}

/** ✗ の段階(0〜4): 多いほど目立たせる */
export const ngLevel = (ng) => (ng >= 10 ? 4 : ng >= 6 ? 3 : ng >= 3 ? 2 : ng >= 1 ? 1 : 0);
/** ◎(正答率のよいサービス)か */
export const isGood = (m) => !!m && m.ok + m.ng >= GOOD_MIN && m.ok / (m.ok + m.ng) >= GOOD_RATE;
export const rateOf = (m) => (m && m.ok + m.ng ? Math.round((m.ok / (m.ok + m.ng)) * 100) : 0);

/**
 * 回答履歴から集計を作り直して保存する(practice.js から呼ぶ)。
 * @param {Array} attempts 回答履歴
 * @param {(id: string) => Iterable<string> | null} servicesOf 問題 id → 登場するサービス id
 */
export function rebuildMarks(attempts, servicesOf) {
  const marks = {};
  for (const a of attempts || []) {
    if (!a || typeof a.id !== "string" || typeof a.correct !== "boolean") continue;
    const ids = servicesOf(a.id);
    if (!ids) continue;
    for (const id of ids) {
      const m = marks[id] || (marks[id] = [0, 0]);
      m[a.correct ? 1 : 0]++;
    }
  }
  const prev = store.get(MARKS_KEY, null);
  // 図鑑側の marksStale() と同じ基準で、保存されている回答履歴の件数を記録する
  const saved = store.get(ATT_KEY, []);
  const n = Array.isArray(saved) ? saved.length : 0;
  // 中身が変わらないときは保存しない(アカウント同期を無駄に起こさない)
  if (prev && prev.n === n && JSON.stringify(prev.marks) === JSON.stringify(marks)) return;
  store.set(MARKS_KEY, { v: 1, n, marks });
  window.dispatchEvent(new Event("svc-marks-change"));
}
