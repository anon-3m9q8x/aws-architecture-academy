// 試験の予約・受験料(#exam): 予約サイトへのリンク、資格ごとの受験料(日本円)、予約の手順。
// 内容は AWS 公式「試験前」ページ(SOURCES)と照合した。料金は少なくとも年 1 回(5 月)見直されるため、更新時は FEES と CHECKED を直す。
import { EXAMS, LEVELS } from "./data/exams.js";

const CHECKED = "2026-12-03";
const BOOK_URL = "https://www.aws.training/certification";
// 試験の種類ごとの受験料(日本円・受験 1 回分。税が加算される場合がある)
const FEES = { Foundational: 15000, Business: 15000, Associate: 20000, Professional: 40000, Specialty: 40000 };
const SOURCES = [
  ["AWS 認定: 試験前(料金・予約・変更とキャンセル・支払い方法)", "https://aws.amazon.com/jp/certification/policies/before-testing/"],
  ["AWS 認定アカウント(予約の入口)", BOOK_URL],
  ["Pearson VUE: AWS 認定(試験会場の検索・試験のデモ)", "https://www.pearsonvue.com/us/en/aws.html"],
];
const STEPS = [
  ["AWS 認定アカウントを作る", "aws.training/Certification を開いて [サインイン] を選び、案内に従って AWS ビルダー ID を作ります。AWS アカウント(マネジメントコンソール用)とは別のアカウントです。登録する氏名は、当日に提示する身分証明書と一致させます。"],
  ["(必要な人だけ)試験時間の延長を申請する", "英語が母語でない人が英語で受験する場合は、30 分の延長「ESL +30」を申請できます。[アカウントへ移動] → [試験の特別な配慮をリクエスト] から、試験を予約する前に 1 度だけ申請します。日本語で受験する場合は対象外です。"],
  ["新しい試験を予約する", "サインインして [アカウントに移動] → [新しい試験を予約] の順に選びます。"],
  ["受ける試験を選ぶ", "受験したい試験を見つけて [Pearson VUE で試験日を決定] を選びます。Pearson VUE(試験の配信会社)の画面に移動します。"],
  ["受験方法・日時を選んで支払う", "テストセンターで受けるか、自宅などで受けるオンライン監督試験かを選び、場所と日時を決めて画面に従って購入します。支払いはクレジットカード(Visa / American Express / Mastercard / JCB)か、試験バウチャーです。"],
  ["確認メールを読む", "購入すると確認メールが届きます。予約のポリシーと当日の条件が書かれているので、最後まで読みます。"],
];
const NOTES = [
  ["日程の変更", "予約した試験時刻の 24 時間前まで変更できます。1 つの予約につき変更は 2 回までです。3 回目が必要なときは、いったんキャンセルして予約し直します。"],
  ["キャンセルと返金", "24 時間前までにキャンセルすれば受験料は返金されます。24 時間前を過ぎたキャンセルや、当日の欠席は返金されません。"],
  ["オンライン監督試験", "すべての AWS 認定試験で利用できます。日本語の試験監督は 月〜土の 9:00〜16:00(日本時間)、英語の試験監督は 24 時間です。"],
  ["身分証明書", "有効な政府発行の身分証明書が必要です。オンライン受験とテストセンター受験で要件が異なるため、確認メールと Pearson VUE の案内で確認します。"],
  ["結果", "試験結果は試験終了後 5 営業日以内に、AWS 認定アカウントの [試験履歴] で確認できます。"],
];

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const ext = (label, url, cls) => { const a = el("a", cls, label); a.href = url; a.target = "_blank"; a.rel = "noopener"; return a; };
const yen = (n) => `${n.toLocaleString("ja-JP")} 円`;

function render() {
  const root = document.getElementById("exam");
  if (!root || root.dataset.ready) return;
  root.dataset.ready = "1";
  const head = el("div", "exam-head");
  head.append(el("p", "eyebrow", "EXAM BOOKING"), el("h1", "", "試験の予約・受験料"), el("p", "exam-lead", "AWS 認定試験は、AWS 認定アカウントから Pearson VUE の予約画面に進んで申し込みます。受験料と手順は AWS 公式サイトの記載をまとめたものです。"));
  const cta = el("p", "exam-cta");
  cta.append(ext("試験を予約する(AWS 認定アカウント) ↗", BOOK_URL, "button exam-book"), el("span", "exam-checked", `公式サイトで確認した日: ${CHECKED}`));
  head.append(cta);

  // 受験料
  const fee = el("section", "exam-sec");
  fee.append(el("h2", "", "受験料(日本円)"));
  const table = el("table", "exam-table");
  table.innerHTML = "<thead><tr><th>種類</th><th>資格</th><th>試験コード</th><th>受験料</th></tr></thead>";
  const body = el("tbody");
  for (const lv of LEVELS) {
    const list = EXAMS.filter((e) => e.level === lv && !e.retire);
    list.forEach((e, i) => {
      const tr = el("tr");
      if (i === 0) { const th = el("th", "exam-lv", lv); th.rowSpan = list.length; th.scope = "rowgroup"; tr.append(th); }
      const name = el("td", "", `AWS Certified ${e.name}`);
      if (lv === "Business") name.append(el("small", "exam-beta", " ベータ試験"));
      tr.append(name, el("td", "exam-code", e.code), el("td", "exam-fee", yen(FEES[lv])));
      body.append(tr);
    });
  }
  table.append(body);
  const wrap = el("div", "exam-table-wrap");
  wrap.append(table);
  const ul = el("ul", "exam-fine");
  ["受験 1 回分の料金です。税が加算される場合があります。", "料金は為替レートを反映して、少なくとも年 1 回(5 月)見直されます。申し込み前に予約画面の金額を確認してください。", "ベータ試験は、標準の受験料から割引された料金で受験できます(AI Business Strategist は現在ベータ試験)。表の金額は Business 区分の標準料金です。", "旧版の試験(提供終了)は表に含めていません。"].forEach((t) => ul.append(el("li", "", t)));
  fee.append(wrap, ul);

  // 手順
  const how = el("section", "exam-sec");
  how.append(el("h2", "", "予約の手順"));
  const ol = el("ol", "exam-steps");
  STEPS.forEach(([t, d]) => { const li = el("li"); li.append(el("b", "", t), el("p", "", d)); ol.append(li); });
  how.append(ol);

  const note = el("section", "exam-sec");
  note.append(el("h2", "", "予約したあとの決まり"));
  const dl = el("dl", "exam-notes");
  NOTES.forEach(([t, d]) => dl.append(el("dt", "", t), el("dd", "", d)));
  note.append(dl);

  const src = el("section", "exam-sec exam-src");
  src.append(el("h2", "", "出典(公式サイト)"));
  const sl = el("ul");
  SOURCES.forEach(([t, u]) => { const li = el("li"); li.append(ext(`${t} ↗`, u)); sl.append(li); });
  src.append(sl, el("p", "exam-fine-p", "料金や手順は変更されることがあります。申し込みの前に、必ず公式サイトで最新の内容を確認してください。"));

  root.append(head, fee, how, note, src);
}
window.addEventListener("route-change", (e) => e.detail.page === "exam" && render());
if (location.hash.slice(1).split("/")[0] === "exam") render();
