// 試験の予約・受験料(#exam): 予約サイトへのリンク、資格ごとの受験料(日本円)、予約の手順。
// 内容は AWS 公式「試験前」ページ(SOURCES)と照合した。料金は少なくとも年 1 回(5 月)見直されるため、更新時は FEES と CHECKED を直す。
import { EXAMS, LEVELS } from "./data/exams.js";

const CHECKED = "2026-12-03";
const BOOK_URL = "https://www.aws.training/certification";
// 試験の種類ごとの受験料(日本円・受験 1 回分・公式の表示は税抜)。画面には消費税 10% を加えた税込額を出す
const TAX_RATE = 0.1;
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

// 手順ごとの画面イメージ図(実画面ではなく、押す場所を示す模式図。ロゴなどは描かない)
const svgWin = (url, body) => `<svg viewBox="0 0 320 190" role="img" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
  <rect x="1" y="1" width="318" height="188" rx="10" fill="#fffdf6" stroke="#22302b" stroke-width="2"/>
  <path d="M1 30h318" stroke="#22302b" stroke-width="2"/><circle cx="16" cy="16" r="4" fill="#e45b5b"/><circle cx="30" cy="16" r="4" fill="#f2c94c"/><circle cx="44" cy="16" r="4" fill="#5fb37a"/>
  <rect x="58" y="8" width="250" height="16" rx="8" fill="#eef1ec" stroke="#b8c2bc"/><text x="68" y="20" font-size="10" fill="#4a5a53">${url}</text>
  ${body}</svg>`;
const btn = (x, y, w, label, hot) => `<rect x="${x}" y="${y}" width="${w}" height="26" rx="6" fill="${hot ? "#ffe066" : "#fff"}" stroke="#22302b" stroke-width="${hot ? 2.5 : 1.5}"/><text x="${x + w / 2}" y="${y + 17}" font-size="11" font-weight="700" text-anchor="middle" fill="#22302b">${label}</text>`;
const ptr = (x, y) => `<path d="M${x} ${y}l0 18 5-5 4 9 4-2-4-9 7 0z" fill="#22302b" stroke="#fff" stroke-width="1"/>`;
const line = (x, y, w) => `<rect x="${x}" y="${y}" width="${w}" height="6" rx="3" fill="#d9e0db"/>`;
const SHOTS = [
  svgWin("aws.training/Certification", `<text x="24" y="62" font-size="14" font-weight="700" fill="#22302b">AWS 認定アカウント</text>${line(24, 74, 180)}${line(24, 86, 140)}${btn(214, 46, 82, "サインイン", true)}${ptr(268, 66)}
    <rect x="24" y="108" width="272" height="64" rx="8" fill="#eef5ef" stroke="#9bb5a6" stroke-dasharray="4 3"/><text x="36" y="130" font-size="11" fill="#22302b">AWS ビルダー ID を作成</text><text x="36" y="148" font-size="10" fill="#4a5a53">メールアドレス・氏名(身分証明書と同じ表記)</text><text x="36" y="163" font-size="10" fill="#4a5a53">※ AWS アカウントとは別のアカウント</text>`),
  svgWin("aws.training/Certification", `<text x="24" y="58" font-size="12" font-weight="700" fill="#22302b">アカウント</text>${btn(24, 68, 180, "試験の特別な配慮をリクエスト", true)}${ptr(170, 88)}
    <rect x="24" y="108" width="272" height="64" rx="8" fill="#fff" stroke="#22302b"/><text x="36" y="128" font-size="10" fill="#4a5a53">特別な配慮の種類</text><rect x="36" y="134" width="150" height="22" rx="4" fill="#fff" stroke="#22302b"/><text x="44" y="149" font-size="11" fill="#22302b">ESL +30 MINUTES ▾</text>${btn(200, 132, 80, "作成", false)}`),
  svgWin("aws.training/Certification", `<text x="24" y="58" font-size="12" font-weight="700" fill="#22302b">ようこそ</text>${line(24, 68, 160)}${btn(24, 84, 120, "アカウントに移動", false)}<text x="154" y="101" font-size="14" fill="#22302b">→</text>${btn(172, 84, 124, "新しい試験を予約", true)}${ptr(250, 104)}
    ${line(24, 130, 272)}${line(24, 144, 220)}${line(24, 158, 250)}`),
  svgWin("aws.training/Certification", `<text x="24" y="56" font-size="12" font-weight="700" fill="#22302b">試験を検索</text><rect x="24" y="62" width="272" height="20" rx="4" fill="#fff" stroke="#22302b"/><text x="32" y="76" font-size="10" fill="#7a8a83">例: Solutions Architect - Associate</text>
    <rect x="24" y="92" width="272" height="80" rx="8" fill="#fff" stroke="#22302b"/><text x="36" y="112" font-size="11" font-weight="700" fill="#22302b">受けたい試験</text>${line(36, 120, 150)}${btn(120, 136, 166, "Pearson VUE で試験日を決定", true)}${ptr(250, 156)}`),
  svgWin("Pearson VUE の予約画面", `<text x="24" y="54" font-size="11" font-weight="700" fill="#22302b">受験方法</text>${btn(24, 60, 128, "テストセンター", true)}${btn(160, 60, 136, "オンライン監督試験", false)}
    <text x="24" y="106" font-size="11" font-weight="700" fill="#22302b">日時</text><g font-size="9" fill="#22302b">${[0,1,2,3,4,5,6].map((d) => `<rect x="${24 + d * 26}" y="112" width="22" height="18" rx="3" fill="${d === 3 ? "#ffe066" : "#fff"}" stroke="#22302b"/><text x="${35 + d * 26}" y="125" text-anchor="middle">${10 + d}</text>`).join("")}</g>
    <rect x="214" y="112" width="82" height="18" rx="3" fill="#fff" stroke="#22302b"/><text x="222" y="125" font-size="9" fill="#22302b">10:00 ▾</text>
    <rect x="24" y="142" width="160" height="30" rx="6" fill="#eef5ef" stroke="#9bb5a6"/><text x="34" y="161" font-size="10" fill="#22302b">カード / バウチャー</text>${btn(196, 144, 100, "購入する", true)}${ptr(262, 164)}`),
  svgWin("メール", `<rect x="24" y="44" width="272" height="128" rx="8" fill="#fff" stroke="#22302b"/><text x="36" y="66" font-size="12" font-weight="700" fill="#22302b">✉ 試験予約の確認</text>
    <text x="36" y="88" font-size="10" fill="#22302b">試験名・日時・会場(またはオンライン)</text>${line(36, 96, 220)}<text x="36" y="120" font-size="10" fill="#22302b">変更・キャンセルの期限 / 当日の持ち物</text>${line(36, 128, 200)}${line(36, 142, 230)}<rect x="30" y="80" width="260" height="56" rx="6" fill="none" stroke="#e45b5b" stroke-width="2" stroke-dasharray="5 3"/>`),
];

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const ext = (label, url, cls) => { const a = el("a", cls, label); a.href = url; a.target = "_blank"; a.rel = "noopener"; return a; };
const yen = (n) => `${n.toLocaleString("ja-JP")} 円`;
const withTax = (n) => Math.round(n * (1 + TAX_RATE));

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
  fee.append(el("h2", "", "受験料(日本円・税込)"));
  const table = el("table", "exam-table");
  table.innerHTML = "<thead><tr><th>種類</th><th>資格</th><th>試験コード</th><th>受験料(税込)</th></tr></thead>";
  const body = el("tbody");
  for (const lv of LEVELS) {
    const list = EXAMS.filter((e) => e.level === lv && !e.retire);
    list.forEach((e, i) => {
      const tr = el("tr");
      if (i === 0) { const th = el("th", "exam-lv", lv); th.rowSpan = list.length; th.scope = "rowgroup"; tr.append(th); }
      const name = el("td", "", `AWS Certified ${e.name}`);
      if (lv === "Business") name.append(el("small", "exam-beta", " ベータ試験"));
      const fee = el("td", "exam-fee", yen(withTax(FEES[lv])));
      fee.append(el("small", "exam-fee-ex", `税抜 ${yen(FEES[lv])}`));
      tr.append(name, el("td", "exam-code", e.code), fee);
      body.append(tr);
    });
  }
  table.append(body);
  const wrap = el("div", "exam-table-wrap");
  wrap.append(table);
  const ul = el("ul", "exam-fine");
  ["受験 1 回分の料金です。税込額は、AWS 公式の日本円価格(税抜)に日本の消費税 10% を加えて計算したものです。AWS 公式サイトには「消費税などの税金が適用される場合があります」と記載されており、最終的な金額は予約画面で確認してください。", "料金は為替レートを反映して、少なくとも年 1 回(5 月)見直されます。申し込み前に予約画面の金額を確認してください。", "ベータ試験は、標準の受験料から割引された料金で受験できます(AI Business Strategist は現在ベータ試験)。表の金額は Business 区分の標準料金です。", "旧版の試験(提供終了)は表に含めていません。"].forEach((t) => ul.append(el("li", "", t)));
  fee.append(wrap, ul);

  // 手順
  const how = el("section", "exam-sec");
  how.append(el("h2", "", "予約の手順"));
  const ol = el("ol", "exam-steps");
  STEPS.forEach(([t, d], i) => {
    const li = el("li");
    const txt = el("div", "exam-step-t");
    txt.append(el("b", "", t), el("p", "", d));
    const fig = el("figure", "exam-shot");
    fig.innerHTML = SHOTS[i];
    fig.append(el("figcaption", "", "画面のイメージ図"));
    li.append(txt, fig);
    ol.append(li);
  });
  how.append(el("p", "exam-fine-p", "図は手順を説明するために作成したイメージで、実際の画面とはデザインや文言が異なる場合があります。押すボタンの名前は公式サイトの手順に合わせています。"), ol);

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
