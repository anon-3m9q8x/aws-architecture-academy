// 詳細解説(旧称: 用語集): 問題文・選択肢・解説に出てくる専門用語(LLM-as-a-judge、RAG、RPO など)の詳しい解説。
// データ: data/glossary-data.js = [{ id, term, aliases, cat, short, body, example, exam, parts, services }]
// ・findTerms(text) で文章中の用語を見つけ、termify() で用語をクリックできるボタンにする(資格問題演習で使用)
// ・openTerm(id) で解説のダイアログを開く(構成要素の用語・関係するサービスへ移動できる)
// ・renderGlossary(box) で図鑑の「詳細解説」タブを描く
import DATA from "./data/glossary-data.js?v=20261225onepage";
import MARKS from "./data/glossary-marks.js?v=20261225onepage";
import { AWS_OPERATION_TERMS } from "./data/aws-operation-terms.js?v=20261224detail";
import { byId as svcById } from "./services.js";
import { textRows, textBlocks } from "./text-lists.js?v=20261225onepage";

export const TERMS = [...DATA.filter((t) => t && t.id && t.term && t.body), ...AWS_OPERATION_TERMS];
export const termById = new Map(TERMS.map((t) => [t.id, t]));
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
// 表記 → 用語(長い表記から順に照合する)
const forms = [];
for (const t of TERMS) for (const f of [t.term, ...(t.aliases || [])]) if (f && f.length >= 2) forms.push([f, t.id]);
forms.sort((a, b) => b[0].length - a[0].length);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const RE = forms.length ? new RegExp(forms.map(([f]) => esc(f)).join("|"), "gi") : null;
const lookup = new Map(forms.map(([f, id]) => [f.toLowerCase(), { form: f, id }]));
const isAsciiWord = (c) => !!c && /[A-Za-z0-9]/.test(c);
// カタカナの用語はカタカナ語の途中では一致させない(例:「コントロール」の中の「ロール」を IAM ロールにしない)
const isKana = (c) => !!c && /[\u30A1-\u30FA\u30FC]/.test(c);

/** 文章中の用語の位置 [{ start, end, id }](英字の用語は単語の途中では一致させない) */
export function findTerms(text) {
  const out = [];
  if (!RE || !text) return out;
  for (const m of text.matchAll(RE)) {
    const match = lookup.get(m[0].toLowerCase());
    if (!match) continue;
    const { form, id } = match;
    const s = m.index, e = s + m[0].length;
    if (termById.get(id).caseSensitive &&
        (form !== m[0] || /[A-Za-z0-9_-]/.test(text[s - 1] || "") || /[A-Za-z0-9_-]/.test(text[e] || ""))) continue;
    if (/^[A-Za-z0-9]/.test(m[0]) && isAsciiWord(text[s - 1])) continue;
    if (/[A-Za-z0-9]$/.test(m[0]) && isAsciiWord(text[e])) continue;
    if (isKana(m[0][0]) && isKana(text[s - 1])) continue;
    if (isKana(m[0][m[0].length - 1]) && isKana(text[e])) continue;
    out.push({ start: s, end: e, id });
  }
  return out;
}
/** 用語のボタン */
export function termButton(id, label) {
  const b = el("button", "term-link", label);
  b.type = "button";
  b.dataset.term = id;
  b.title = `詳細解説：${termById.get(id)?.short || ""}`;
  return b;
}
/** 文章を、用語をボタンにして parent に追加する。seen に入っている用語は 2 回目以降ボタンにしない */
export function termify(text, parent, seen = new Set()) {
  let p = 0;
  for (const { start, end, id } of findTerms(text)) {
    if (start < p || seen.has(id)) continue;
    seen.add(id);
    parent.append(document.createTextNode(text.slice(p, start)), termButton(id, text.slice(start, end)));
    p = end;
  }
  parent.append(document.createTextNode(text.slice(p)));
  return parent;
}

/** 重要ラインと注意の範囲を、文章の中の記号(==重要== / !!注意!!)にする */
export function withMarks(text, marks, warns) {
  const rs = [];
  const add = (list, sign) => (list || []).forEach((p) => { const i = p ? text.indexOf(p) : -1; if (i >= 0) rs.push([i, i + p.length, sign]); });
  add(warns, "!!");
  add(marks, "==");
  rs.sort((a, b) => a[0] - b[0]);
  let out = "", pos = 0;
  for (const [s, e, sign] of rs) {
    if (s < pos) continue;
    out += text.slice(pos, s) + sign + text.slice(s, e) + sign;
    pos = e;
  }
  return out + text.slice(pos);
}

/* ---------- 解説のダイアログ ---------- */
// 背景(ダイアログの枠の外)を 1 回押しただけで閉じる。click は Safari で 1 回目のタップが届かないことがあるため、
// 押した位置と離した位置がどちらも枠の外のとき、指・マウスを離した時点で閉じる。
function lightDismiss(d) {
  d.setAttribute("closedby", "any"); // 対応ブラウザでは標準の「外側で閉じる」も有効にする
  const outside = (e) => {
    const r = d.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  let downOut = false;
  d.addEventListener("pointerdown", (e) => (downOut = e.target === d && outside(e)));
  d.addEventListener("pointerup", (e) => {
    if (downOut && e.target === d && outside(e) && d.open) d.close();
    downOut = false;
  });
  d.addEventListener("pointercancel", () => (downOut = false));
}

// 操作・設定の解説(図・値・使用例)は量が多いので data/command-detail/ に分け、開いたときに読み込む
const shards = new Map();
function loadDetail(t) {
  if (!shards.has(t.shard)) {
    const url = new URL(`./data/command-detail/${t.shard}.json?v=20261225onepage`, import.meta.url);
    shards.set(t.shard, fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))));
  }
  return shards.get(t.shard).then((list) => {
    const d = list.find((x) => x.term === t.term);
    if (!d) throw new Error(`解説がありません: ${t.term}`);
    t.detail = d;
  }).catch((e) => {
    shards.delete(t.shard); // 次に開いたときに読み直す
    throw e;
  });
}
/** 仕組みの図。lanes = [{ label, tone, path: [箱, 矢印, 箱, …], result }]。2 本以上なら並べて違いを見比べる */
function figure(lanes) {
  const box = el("div", "term-fig");
  for (const l of lanes) {
    const lane = el("div", `term-lane${l.tone ? ` is-${l.tone}` : ""}`);
    const path = el("div", "term-path");
    l.path.forEach((p, i) => {
      if (i % 2 === 0) return path.append(el("span", "term-node", p));
      const link = el("span", `term-link-line${p[0] === "✕" ? " is-cut" : ""}`);
      link.append(el("small", "", p.slice(1).trim()), el("i", "", p[0]));
      path.append(link);
    });
    lane.append(el("b", "term-lane-label", l.label), path, el("p", "term-lane-result", l.result));
    box.append(lane);
  }
  return box;
}

// 欄ごとの枠の色(styles/desk-services.css の .term-sec.is-*)
const TONE = { "解説": "main", "どんな機能か": "main", "AWS での使われ方": "use", "使う場面": "use", "試験のポイント": "exam", "注意・違い": "warn" };
const section = (title, cls = "") => {
  const d = el("div", ["term-sec", TONE[title] && `is-${TONE[title]}`, cls].filter(Boolean).join(" "));
  d.append(el("h3", "", title));
  return d;
};

let dlg = null;
const history = [];
export function openTerm(id, push = true) {
  const t = termById.get(id);
  if (!t) return;
  if (!dlg) {
    dlg = el("dialog", "term-dialog");
    dlg.setAttribute("aria-label", "詳細解説");
    lightDismiss(dlg);
    dlg.addEventListener("click", (e) => {
      const b = e.target.closest("[data-term]");
      if (b && dlg.contains(b)) openTerm(b.dataset.term);
      const back = e.target.closest(".term-back");
      if (back) {
        history.pop();
        openTerm(history.pop(), true);
      }
    });
    dlg.addEventListener("close", () => (history.length = 0));
    document.body.append(dlg);
  }
  if (push) history.push(id);
  dlg.dataset.current = id;
  dlg.replaceChildren();
  const head = el("div", "term-head");
  if (history.length > 1) {
    const back = el("button", "term-back", "← 戻る");
    back.type = "button";
    head.append(back);
  }
  head.append(el("span", "term-kind", "詳細解説"), el("span", "term-cat", t.kind || t.cat || "用語"));
  const x = el("button", "term-x", "×");
  x.type = "button";
  x.setAttribute("aria-label", "閉じる");
  x.addEventListener("click", () => dlg.close());
  head.append(x);
  dlg.append(head, el("h2", "term-title", t.term));
  if (t.aliases?.length) dlg.append(el("p", "term-alias", `別の表記：${t.aliases.join("・")}`));
  dlg.append(el("p", "term-short", t.short || ""));
  const wordList = (list) => {
    if (!list?.length) return;
    const box = section("単語ごとの意味");
    const words = el("dl", "term-operation-words");
    for (const [word, meaning] of list) {
      const name = el("dt");
      name.append(el("code", "", word));
      words.append(name, el("dd", "", meaning));
    }
    box.append(words);
    dlg.append(box);
  };
  wordList(t.words);
  const seen = new Set([t.id]);
  // 操作・設定の用語の重要ラインは、解説と一緒に data/command-detail/ に入れてある(warn = 「注意・違い」の欄)
  const mk = t.detail?.marks || MARKS[t.id] || {};
  if (["body", "exam", "example", "when", "warn"].some((k) => mk[k])) {
    const legend = el("p", "kind-legend term-legend");
    [["mark", "kmark", "重要", "試験で問われる要点"], ["strong", "kwarn", "注意", "ひっかけ・制限・費用"]].forEach(([tag, cls, chip, text]) => {
      if (cls === "kwarn" ? !mk.warn : !["body", "exam", "example", "when"].some((k) => mk[k])) return;
      const item = el("span", "kind-legend-item");
      item.append(el(tag, cls, chip), el("span", "", text));
      legend.append(item);
    });
    dlg.append(legend);
  }
  const sec = (title, text, key) => {
    if (!text) return;
    const d = section(title);
    const rich = (tag, part) => {
      const box = el(tag);
      part.split(/(==[^=]+?==|!![^!]+?!!)/).forEach((x) => {
        const m = x.match(/^(==|!!)(.+)\1$/s);
        if (m) box.append(termify(m[2], el(m[1] === "==" ? "mark" : "strong", m[1] === "==" ? "kmark" : "kwarn"), seen));
        else if (x) termify(x, box, seen);
      });
      return box;
    };
    d.append(...textBlocks(textRows(withMarks(text, key === "warn" ? [] : mk[key], t.detail && key !== "warn" ? [] : mk.warn), key === "exam", true), rich));
    dlg.append(d);
  };
  const detail = t.detail;
  if (detail) {
    const block = (title, node) => {
      const d = section(title);
      d.append(node);
      dlg.append(d);
    };
    block("図で見る", figure(detail.fig.lanes));
    sec("どんな機能か", detail.body, "body");
    if (detail.values.length) {
      const list = el("dl", "term-values");
      for (const [value, meaning] of detail.values) {
        const name = el("dt");
        name.append(el("code", "", value));
        list.append(name, el("dd", "", meaning));
      }
      block("主な値・引数", list);
    }
    sec("使う場面", detail.when, "when");
    sec("注意・違い", detail.warn, "warn");
    if (detail.code) {
      const pre = el("pre", "term-operation-example");
      pre.tabIndex = 0;
      pre.append(el("code", "", detail.code));
      block("使用例", pre);
    }
    wordList(detail.words);
  } else if (t.shard !== undefined) {
    const status = el("p", "term-loading", "解説を読み込んでいます…");
    status.setAttribute("role", "status");
    dlg.append(status);
    loadDetail(t).then(() => {
      if (dlg.open && dlg.dataset.current === id) openTerm(id, false);
    }, () => { status.textContent = "解説を読み込めませんでした。通信を確認して、もう一度開いてください。"; });
  } else sec("解説", t.body, "body");
  // 構成要素の用語(例: LLM-as-a-judge の「LLM」)
  const parts = (t.parts || []).filter((p) => termById.has(p) && p !== t.id);
  if (parts.length) {
    const d = section("構成する用語", "term-parts");
    parts.forEach((p) => {
      const pt = termById.get(p);
      const row = el("div", "term-part");
      row.append(termButton(p, pt.term), el("span", "", ` — ${pt.short}`));
      d.append(row);
    });
    dlg.append(d);
  }
  sec("AWS での使われ方", t.example, "example");
  if (t.config) {
    const box = section("設定例（抜粋）");
    const example = el("pre", "term-operation-example");
    example.append(el("code", "", JSON.stringify(t.config, null, 2)));
    box.append(example);
    dlg.append(box);
  }
  sec("試験のポイント", t.exam, "exam");
  if (t.source) {
    const source = el("a", "term-svc", /\.amazon\.com\//.test(t.source) ? "AWS 公式ドキュメント ↗" : "公式ドキュメント ↗");
    source.href = t.source;
    source.target = "_blank";
    source.rel = "noopener noreferrer";
    dlg.append(source);
  }
  const svcs = (t.services || []).filter((s) => svcById.has(s));
  const users = TERMS.filter((u) => u.id !== t.id && (u.parts || []).includes(t.id));
  if (svcs.length) {
    const d = section("関係するサービス");
    const w = el("div", "term-chips");
    svcs.forEach((s) => {
      const a = el("a", "term-svc", svcById.get(s).name);
      a.href = `#services/${s}`;
      a.addEventListener("click", () => dlg.close());
      w.append(a);
    });
    d.append(w);
    dlg.append(d);
  }
  if (users.length) {
    const d = section("この用語を含む用語");
    const w = el("div", "term-chips");
    users.forEach((u) => w.append(termButton(u.id, u.term)));
    d.append(w);
    dlg.append(d);
  }
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
}
// ページ内のどこでも、用語のボタンを押したら解説を開く
document.addEventListener("click", (e) => {
  const b = e.target.closest?.(".term-link[data-term]");
  if (!b || (dlg && dlg.contains(b))) return;
  e.preventDefault();
  e.stopPropagation();
  openTerm(b.dataset.term);
}, true);

/* ---------- 図鑑の「詳細解説」タブ ---------- */
const CAT_ORDER = ["生成AI", "機械学習", "ネットワーク", "セキュリティ", "可用性・信頼性", "データ・分析", "開発・運用", "AWS 操作・設定", "アーキテクチャ", "ビジネス・ガバナンス"];
let gq = "", gcat = "all";
export function renderGlossary(box) {
  box.replaceChildren();
  const tools = el("div", "ex-tools gl-tools");
  const input = el("input");
  input.type = "search";
  input.placeholder = "用語を検索(例: LLM、RAG、RPO、べき等)";
  input.value = gq;
  const chips = el("div", "ex-cats");
  const cats = CAT_ORDER.filter((c) => TERMS.some((t) => t.cat === c));
  const other = TERMS.some((t) => !CAT_ORDER.includes(t.cat));
  [["all", `すべて`, TERMS.length], ...cats.map((c) => [c, c, TERMS.filter((t) => t.cat === c).length]), ...(other ? [["other", "その他", TERMS.filter((t) => !CAT_ORDER.includes(t.cat)).length]] : [])].forEach(([v, t, n]) => {
    const b = el("button", "ex-cat");
    b.type = "button";
    b.setAttribute("aria-pressed", String(v === gcat));
    b.append(document.createTextNode(t), el("small", "", String(n)));
    b.addEventListener("click", () => {
      gcat = v;
      renderGlossary(box);
    });
    chips.append(b);
  });
  tools.append(input, chips);
  const list = el("div", "gl-grid");
  const draw = () => {
    const q = gq.trim().toLowerCase();
    const hit = TERMS.filter((t) => (gcat === "all" || (gcat === "other" ? !CAT_ORDER.includes(t.cat) : t.cat === gcat)) && (!q || [t.term, ...(t.aliases || []), t.short, t.body].join(" ").toLowerCase().includes(q)))
      .sort((a, b) => a.term.localeCompare(b.term, "ja"));
    list.replaceChildren(
      ...hit.map((t) => {
        const c = el("button", "gl-card");
        c.type = "button";
        c.dataset.term = t.id;
        c.classList.add("term-link");
        c.append(el("span", "gl-cat", t.cat || ""), el("b", "", t.term), el("span", "gl-short", t.short || ""));
        return c;
      }),
    );
    if (!hit.length) list.append(el("p", "muted", "該当する用語がありません。"));
  };
  input.addEventListener("input", () => {
    gq = input.value;
    draw();
  });
  box.append(tools, list);
  draw();
}
