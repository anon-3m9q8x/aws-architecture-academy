// 合格判定(サイト内の根拠に基づく推定)。
// 使う根拠: ①初見の回答(各問の最初の回答)の分野別正答率 ②初回本番形式(専用模試の初回)の分野別成績
// ③出題範囲の消化率 ④直近 30 日の定着(各問の最新回答)。
// 分野は試験ガイドの配点比率で重み付けし、信頼区間(Wilson, 片側 95%)の下限で判定する。
// AWS の尺度スコアへの換算ではない。目標正答率は合格スコア(700/720/750)より余裕を持たせたサイトの基準。
export const TARGET = { Foundational: 0.72, Business: 0.72, Associate: 0.74, Professional: 0.76, Specialty: 0.76 };
const Z = 1.645;
const MOCK_WEIGHT = 2; // 本番形式の初回 1 問を、通常演習の初見 2 問分として数える

export function wilson(k, n, z = Z) {
  if (!n) return { p: null, lower: 0, upper: 1 };
  const p = k / n, z2 = z * z, d = 1 + z2 / n;
  const c = (p + z2 / (2 * n)) / d, h = (z * Math.sqrt(p * (1 - p) / n + z2 / (4 * n * n))) / d;
  return { p, lower: Math.max(0, c - h), upper: Math.min(1, c + h) };
}

/**
 * @param {object} o
 * @param {{code:string, level:string, domains:[string,number][]}} o.exam
 * @param {{id:string, exams:object}[]} o.questions その資格の問題
 * @param {{id:string, correct:boolean, at:string}[]} o.attempts 全回答履歴
 * @param {{domains:{n:number, correct:number}[], at:string}[]} o.mocks 初回本番形式の記録(関連問題への接触なし)
 * @param {boolean} o.mockAvailable その資格に専用模試があるか
 * @param {number} o.now
 */
export function judgePass({ exam, questions, attempts, mocks = [], mockAvailable = false, now = Date.now() }) {
  const code = exam.code, target = TARGET[exam.level] ?? 0.74;
  const dom = exam.domains.map(([name, weight]) => ({ name, weight, total: 0, seen: 0, firstN: 0, firstK: 0, mockN: 0, mockK: 0, recentN: 0, recentK: 0 }));
  const domainOf = new Map();
  for (const q of questions) {
    const d = dom[(q.exams?.[code]?.[0] ?? 0) - 1];
    if (!d) continue;
    d.total++;
    domainOf.set(q.id, d);
  }
  const byQ = new Map();
  for (const a of attempts) {
    if (!domainOf.has(a.id)) continue;
    const t = Date.parse(a.at);
    if (!Number.isFinite(t)) continue;
    (byQ.get(a.id) || byQ.set(a.id, []).get(a.id)).push({ t, correct: !!a.correct });
  }
  const recentFrom = now - 30 * 864e5;
  for (const [id, list] of byQ) {
    list.sort((a, b) => a.t - b.t);
    const d = domainOf.get(id), first = list[0], last = list[list.length - 1];
    d.seen++; d.firstN++; if (first.correct) d.firstK++;
    if (last.t >= recentFrom) { d.recentN++; if (last.correct) d.recentK++; }
  }
  for (const m of mocks) (m.domains || []).forEach((x, i) => { if (dom[i] && x.n) { dom[i].mockN += x.n; dom[i].mockK += x.correct; } });

  let est = 0, nEff = 0, wSum = 0;
  for (const d of dom) {
    const n = d.firstN + MOCK_WEIGHT * d.mockN, k = d.firstK + MOCK_WEIGHT * d.mockK;
    d.estimate = n ? k / n : null;
    d.coverage = d.total ? d.seen / d.total : 0;
    d.interval = wilson(k, n);
    d.recent = d.recentN ? d.recentK / d.recentN : null;
    if (d.estimate !== null) { est += d.weight * d.estimate; wSum += d.weight; }
    nEff += n;
  }
  const estimate = wSum ? est / wSum : null;
  const first = dom.reduce((a, d) => [a[0] + d.firstK, a[1] + d.firstN], [0, 0]);
  const mockTotal = dom.reduce((a, d) => [a[0] + d.mockK, a[1] + d.mockN], [0, 0]);
  const coverage = dom.reduce((a, d) => a + d.weight * d.coverage, 0) / dom.reduce((a, d) => a + d.weight, 0);
  const interval = estimate === null ? { lower: 0, upper: 1 } : wilson(estimate * nEff, nEff);
  const recent = dom.reduce((a, d) => [a[0] + d.recentK, a[1] + d.recentN], [0, 0]);
  const retention = recent[1] ? recent[0] / recent[1] : null;

  const reasons = [], actions = [];
  const minFirst = Math.max(40, Math.round(questions.length * 0.15));
  const thinDomains = dom.filter((d) => d.firstN + d.mockN < 5);
  if (first[1] + mockTotal[1] < minFirst || thinDomains.length) {
    if (first[1] + mockTotal[1] < minFirst) reasons.push("初見の回答が " + (first[1] + mockTotal[1]) + " 問で、判定に必要な " + minFirst + " 問に届いていません。");
    for (const d of thinDomains) reasons.push("「" + d.name + "」の回答が 5 問未満です。");
    actions.push("未回答の問題を中心に、全分野から出題して初見の回答を増やしてください。");
    return { code, target, verdict: "hold", label: "判定保留", estimate, interval, coverage, retention, mockForms: mocks.length, first, mockTotal, domains: dom, reasons, actions, confidence: "低" };
  }
  const weak = dom.filter((d) => d.estimate < target - 0.08);
  const shaky = dom.filter((d) => d.interval.upper < target);
  const lowCover = coverage < (mockAvailable ? 0.6 : 0.8);
  const needMock = mockAvailable && !mocks.length;
  const forgetting = retention !== null && estimate !== null && retention < estimate - 0.1 && recent[1] >= 20;

  let verdict;
  if (interval.lower >= target && !weak.length && !lowCover && !needMock && !forgetting) verdict = "pass";
  else if (estimate >= target - 0.03 && !shaky.length) verdict = "border";
  else verdict = "study";

  if (interval.lower >= target) reasons.push("推定正答率の下限 " + pct(interval.lower) + " が目標 " + pct(target) + " を上回っています。");
  else reasons.push("推定正答率 " + pct(estimate) + "(下限 " + pct(interval.lower) + ")で、目標 " + pct(target) + " に対して" + (estimate >= target ? "余裕が足りません。" : "届いていません。"));
  for (const d of weak) reasons.push("「" + d.name + "」が " + pct(d.estimate) + " で、目標を大きく下回っています。");
  if (lowCover) reasons.push("出題範囲の消化が " + pct(coverage) + " で、未回答の論点が残っています。");
  if (needMock) reasons.push("初回本番形式(専用模試)の成績がまだありません。");
  if (forgetting) reasons.push("直近 30 日の最新回答の正答率が " + pct(retention) + " で、初見より下がっています(忘れている論点があります)。");

  const order = [...dom].sort((a, b) => (a.estimate ?? 0) - (b.estimate ?? 0));
  for (const d of order.slice(0, 2)) if (d.estimate < target + 0.05) actions.push("「" + d.name + "」(配点 " + d.weight + "%)を、直近の誤答から復習してください。");
  if (lowCover) actions.push("未回答の問題を優先して出題し、消化率を " + (mockAvailable ? "60" : "80") + "% 以上にしてください。");
  if (needMock) actions.push("専用模試の初回を、本番と同じ時間で 1 回受けてください。");
  if (forgetting) actions.push("前日の復習と直近の誤答の解き直しで、定着を確認してください。");
  if (verdict === "pass") actions.push("試験の予約を検討できます。受験までは直近の誤答の解き直しで維持してください。");

  const confidence = nEff >= 300 && mocks.length >= 2 ? "高" : nEff >= 150 && (mocks.length >= 1 || !mockAvailable) ? "中" : "低";
  return { code, target, verdict, label: { pass: "合格圏", border: "ボーダー", study: "要強化" }[verdict], estimate, interval, coverage, retention, mockForms: mocks.length, first, mockTotal, domains: dom, reasons, actions, confidence };
}
const pct = (x) => (x === null || x === undefined ? "—" : Math.round(x * 100) + "%");
export { pct };

/**
 * 判定の検証(バックテスト): 過去の本番形式(実試験と同じ問題数・制限時間)の各回について、
 * その回より前の記録だけで出した推定正答率と、その回の初見の問題の実際の正答率を比べる。
 */
export function backtestJudgment({ exam, questions, attempts, mocks = [], mockAvailable = false, minSize = 20 }) {
  const ids = new Set(questions.map((q) => q.id));
  const groups = new Map();
  for (const a of attempts) if (a.mode === "mock" && ids.has(a.id)) (groups.get(a.at) || groups.set(a.at, []).get(a.at)).push(a);
  const rows = [];
  for (const [at, list] of groups) {
    const t = Date.parse(at);
    if (!Number.isFinite(t) || list.length < minSize) continue;
    const prior = attempts.filter((a) => Date.parse(a.at) < t);
    const seen = new Set(prior.map((a) => a.id));
    const fresh = list.filter((a) => !seen.has(a.id));
    if (fresh.length < minSize) continue;
    const j = judgePass({ exam, questions, attempts: prior, mocks: mocks.filter((m) => Date.parse(m.at) < t), mockAvailable, now: t });
    if (j.verdict === "hold" || j.estimate === null) continue;
    const actual = fresh.filter((a) => a.correct).length / fresh.length;
    rows.push({ at, n: fresh.length, predicted: j.estimate, lower: j.interval.lower, upper: j.interval.upper, actual, diff: actual - j.estimate });
  }
  if (!rows.length) return { n: 0, rows };
  const mae = rows.reduce((s, r) => s + Math.abs(r.diff), 0) / rows.length;
  const bias = rows.reduce((s, r) => s + r.diff, 0) / rows.length;
  // 1 回分(数十問)の成績自体のばらつきを含めた範囲に入ったか
  const inside = rows.filter((r) => { const w = wilson(r.actual * r.n, r.n); return w.upper >= r.lower && w.lower <= r.upper; }).length;
  return { n: rows.length, mae, bias, inside, rows };
}
