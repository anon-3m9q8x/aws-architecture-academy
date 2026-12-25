// 解説の文章を、見て分かる行に分ける。文章そのものは書き換えない(区切りの「、」「。」と、文末の「です」だけを外す)。
// 返り値は行の配列:
//   { t: "pair", cues: [問題文の言葉], ans }        「〜」→ 答え
//   { t: "vs", rows: [[名前, 説明], …] }             A は〜、B は〜(違いの対比)
//   { t: "if", rows: [[条件, 選ぶもの], …] }         〜なら A、〜なら B(選び分け)
//   { t: "flow", head, steps: [手順, …] }            A→B→C(terms のときだけ)
//   { t: "warn", text } / { t: "text", text }        注意を含む文 / そのほかの文。terms のときは label(「例」「ただし」など)が付くことがある
import { sentences } from "./overview-bullets.js";
const OPEN = "(（「『【[", CLOSE = ")）」』】]";
const plain = (t) => t.replace(/==|!!/g, "");
const FOLLOWS = /^(これ|それ|その|この|こう|そう|ここ|そこ|同じく|つまり|そのため|ただし|しかし|だから|すると|また|なお)/;

// かっこの中と、強調(==…== / !!…!!)の途中を避けて、区切り文字で分ける
function split(t, sep) {
  const out = [];
  let buf = "", depth = 0, mark = "";
  for (let i = 0; i < t.length; i++) {
    const two = t.slice(i, i + 2);
    if ((two === "==" || two === "!!") && (!mark || mark === two)) { mark = mark ? "" : two; buf += two; i++; continue; }
    if (OPEN.includes(t[i])) depth++;
    else if (CLOSE.includes(t[i])) depth = Math.max(0, depth - 1);
    if (t[i] === sep && !depth && !mark) { out.push(buf); buf = ""; } else buf += t[i];
  }
  return [...out, buf].map((x) => x.trim());
}
// 文の全体(文末の「です。」などを除く)が 1 つの強調のとき、強調を外して中を分けられるようにする
function unwrap(t) {
  const m = t.match(/^(==|!!)([\s\S]+)\1(です|ます)?。?$/);
  return m && !m[2].includes(m[1]) ? { mark: m[1], text: m[2] } : { mark: "", text: t };
}
const wrap = (mark, t) => (mark && !t.includes(mark) ? mark + t + mark : t);
const tidy = (t) => t.replace(/。$/, "").replace(/(?<=.)、?という(使い分け|違い|区別)(が|は|を)[^、。]*$/, "").replace(/(です|でした)$/, (m) => (m === "です" ? "" : m)).trim();

// 「問題文の言葉」→ 答え
function pair(s) {
  const { mark, text } = unwrap(s);
  const at = split(text, "→");
  if (at.length !== 2 || !at[0] || !at[1] || !/^(==|!!)?「/.test(at[0])) return null;
  const cues = at[0].match(/(==|!!)?「[\s\S]*?」(==|!!)?(?=$|「|==「|!!「|[・+]|\s)/g);
  const all = cues && plain(cues.join("")).replace(/[・+\s]/g, "") === plain(at[0]).replace(/[・+\s]/g, "") && cues.every((c) => (c.match(/==/g) || []).length % 2 === 0 && (c.match(/!!/g) || []).length % 2 === 0);
  return { t: "pair", cues: (all ? cues : [at[0]]).map((c) => c.trim()), ans: wrap(mark, tidy(at[1])) };
}
const NOT_NAME = /([をがもにでへと、]|場合|とき|時|際|から|まで|前者|後者|両者|両方|^(違い|目的|料金|どちら|どれ|これ|それ|こちら|いずれ|ここ|実際|正確|基本|1 つ|2 つ))$/;
// 途中で切れた行の終わり(「〜を決め」「〜を複製し」)を、言い切りの形にする
const ENDS = [
  ["出起返渡残消戻流示移通足落探試話回外直こか指", "し", "す"], ["一-龠ァ-ヶー々くに", "し", "する"], ["決認求集止進含まとか", "め", "める"],
  ["向引置書動働効", "き", "く"], ["で", "き", "できる", 1], ["送作守走配残わな", "り", "る"], ["使行担扱", "い", "う"], ["選運", "び", "ぶ"],
  ["与加備伝捉整考耐変", "え", "える"], ["受助続設つ", "け", "ける"], ["さられ", "れ", "れる"], ["任見載ら", "せ", "せる"], ["持", "ち", "つ"], ["なぎ防", "ぎ", "ぐ"],
].map(([before, end, to, drop]) => [new RegExp(`(${drop ? "" : `[${before}]`})${drop ? before : ""}((?:==|!!)?)${end}$`), `$1$2${to}`]);
const finish = (t) => {
  const last = plain(t).split(/[をにがはで]/).at(-1);
  if (/の/.test(last) || /(引っ越|下書|見積も|橋渡|写|絞り込|切り替|入れ替)[しきりみえ]$|[うくすつむぶる]動き$/.test(plain(t))) return t.replace(/(?<=[一-龠ァ-ヶー々A-Za-z0-9)=!]|もの|こと|ため)で$/, "").trim(); // 「〜の下書き」のような名詞
  const e = ENDS.find(([re]) => re.test(t));
  return e ? t.replace(e[0], e[1]) : t.replace(/(?<=[一-龠ァ-ヶー々A-Za-z0-9)=!]|もの|こと|ため)で$/, "").trim();
};
const VERBAL = /[るうくすつぬむぶい]の$/;
const ASPECT = /^(通信|本体|実体|データ|冗長化|標準|ノードの世話|転送の仕組み|電源や物理的な安全|キー|.*そのもの|.*見せる係|[0-9] つ)$/;
// 理由・逆接で次へつながる文や、打ち消しだけの行は、対比ではないので分けない
const LINKED = /(ので|ため|が|を|に|は|も|て|から|で|と|の|や|あり|なく|おらず|ず)$/;
const DENIES = /^(行|でき|あり|なり|届|使え|不要|変わり|かかり|含まれ|開始|しま|いけ|与え|要り|必要)[^、]{0,8}$/;
// 「A は〜、B は〜」「〜なら A、〜なら B」を行に分ける
function rows(s, word) {
  // 1 つの強調の中に対比が並ぶときは、強調を行ごとに分ける
  const { mark, text } = unwrap(s.replace(/(==|!!)([^=!]+)\1/g, (m, k, inner) => (inner.split("、").filter((x) => x.includes(word)).length > 1 ? inner.split("、").map((x) => k + x + k).join("、") : m)));
  const out = [];
  const re = word === "は" ? /^((?:==|!!)?)([^=!、。]{1,44}?)((?:==|!!)?)\s?は(?![じず])、?\s?([\s\S]+)$/ : /^((?:==|!!)?)([^=!、。]{1,40}?)((?:==|!!)?)\s?なら((?:==|!!)?)、?\s?([\s\S]+)$/;
  for (const c of split(text, "、")) {
    const m = c.match(re);
    const name = m?.[2].trim();
    const ok = m && !(word === "は" && (NOT_NAME.test(name) || /[をがもで]\s?[^\s]*[るいた]$/.test(name)));
    if (!ok) {
      if (!out.length) return null; // 前置きのある文は分けない
      out.at(-1)[1] += `、${c}`;
      continue;
    }
    // 強調の始まりだけが名前に付いているときは、説明の側にも強調を戻す
    const open = m[1], shut = m[3];
    if (word === "は") {
      if (open && !shut) out.push([name, open + m[4]]);
      else if (!open && shut) return null;
      else out.push([open + name + shut, m[4]]);
    } else {
      const inner = m[4];
      if (open && !shut && inner === open) out.push([open + name + open, m[5]]);
      else if (open && !shut && !inner) out.push([name, open + m[5]]);
      else if (!open === !shut && !inner) out.push([open + name + shut, m[5]]);
      else if (!open && !shut) out.push([name, inner + m[5]]);
      else return null;
    }
  }
  if (out.length < (word === "は" ? 2 : 1)) return null;
  if (word === "は" && out.some(([, b], i) => DENIES.test(plain(tidy(b))) || /^.{0,8}(ません|ない)$/.test(plain(tidy(b))) || (i < out.length - 1 && LINKED.test(plain(finish(b)))))) return null;
  // 2 つ目以降が 1 つ目の性質の説明(「SG は〜の門で、書けるのは〜」)のときは、対比ではないので分けない
  if (word === "は" && out.some(([a], i) => i && (ASPECT.test(plain(a)) || VERBAL.test(plain(a)) !== VERBAL.test(plain(out[0][0]))))) return null;
  if (word === "なら" && out.some(([a]) => /は|^(それ|これ|その|この|ここ|そこ)/.test(plain(a).replace(/「[^」]*」/g, "")))) return null;
  const even = (t) => ["==", "!!"].every((k) => (t.split(k).length - 1) % 2 === 0);
  const res = out.map(([a, b], i) => [a.replace(/(?<=[るうくすつぬむぶ])の$/, "もの"), wrap(mark, i < out.length - 1 ? finish(b) : tidy(b))]);
  return res.every(([a, b]) => even(a) && even(b) && plain(b).length > 1) ? res : null;
}
// 「問題文の言葉」は / なら / には → 答え
function quoted(s) {
  const { mark, text } = unwrap(s);
  const m = text.match(/^((?:(?:==|!!)?「[^」]{5,}」(?:==|!!)?(?:や|、|・|と)?)+)\s?(?:なら|は|には|の場合は?|ときは)、?\s?([^、。]{2,60})。?$/);
  return m && !/^(、|どちら|誤り)/.test(m[2]) ? pair(wrap(mark, `${m[1].replace(/」((?:==|!!)?)(や|、|・|と)/g, "」$1")}→${m[2]}`)) : null;
}
// 「〜は、A→B→C、という流れです」
function flow(s) {
  const { text } = unwrap(s);
  const steps = split(text, "→");
  if (steps.length < 3 || steps.some((x) => !x || plain(x).length > 60)) return null;
  const m = steps[0].match(/^([\s\S]*?は)、\s?([\s\S]+)$/);
  if (m) steps[0] = m[2];
  steps.push(tidy(steps.pop()).replace(/、?(という|の)(流れ|順(番|序)?)(で(す|行う|進める|進みます))?$/, ""));
  if (!m && !/(流れ|順)/.test(text)) return null; // 経路(宛先→ターゲット)などの矢印は手順ではない
  return steps.every((x) => ["==", "!!"].every((k) => (x.split(k).length - 1) % 2 === 0)) ? { t: "flow", head: m ? m[1].replace(/は$/, "") : "", steps } : null;
}
// 答えの欄で重ねて言わなくてよい言い回し(「〜が正解になりやすい」「〜と区別します」)を外す
const FILLER = /(、?の?(が|は)(正解|答え|定番|有力)(になりやすい|になります|の(調整|答え|組み合わせ))?|、?と(、?(特性|方向)で)?(区別|使い分け)します|、と(特性|方向)で選びます|、?という(違い|組み合わせ|区別|使い分け)(も|が|は|を)[^、。]*)((?:==|!!)?)$/;
const trim = (t) => { const u = t.replace(FILLER, "$9"); return plain(u).trim().length > 1 && ["==", "!!"].every((k) => (u.split(k).length - 1) % 2 === 0) ? u : t; };
const LABELS = [[/^(たとえば|例えば)、?\s?/, "例"], [/^(ただし|しかし)、?\s?/, "ただし"], [/^一方(で|では)?、\s?/, "一方"]];
// compare: true のとき「A は〜、B は〜」の対比も分ける(「混同しやすいもの・違い」の欄)
// terms: true のとき、詳細解説(用語)と問題の解説の文章向けに、引用の言い換え・手順・札も使う
export function textRows(t = "", compare = false, terms = false) {
  const out = [];
  sentences(t).forEach((s) => {
    const p = pair(s) || (terms && (flow(s) || quoted(s)));
    if (p) return out.push(terms && p.ans ? { ...p, ans: trim(p.ans) } : p);
    for (const [word, kind] of compare ? [["は", "vs"], ["なら", "if"]] : [["なら", "if"]]) {
      const r = rows(s, word);
      // 用語の本文では、「〜なら」が 2 つ以上並ぶときだけ表にする
      if (r && !(terms && !compare && r.length < 2)) return out.push({ t: kind, rows: terms ? r.map(([a, b]) => [a, trim(b.replace(/(ます)が$/, "$1"))]) : r });
    }
    const lab = terms && LABELS.find(([re]) => re.test(s));
    if (lab) return out.push({ t: s.includes("!!") ? "warn" : "text", text: s.replace(lab[0], ""), label: lab[1] });
    const prev = out.at(-1);
    if (prev && (prev.t === "text" || prev.t === "warn") && FOLLOWS.test(plain(s)) && plain(prev.text + s).length < 90) {
      prev.text += s;
      if (s.includes("!!")) prev.t = "warn";
    } else out.push({ t: s.includes("!!") ? "warn" : "text", text: s });
  });
  return out;
}
// 解説の文章を、見て分かる形の部品にする(分け方は text-lists.js)。続けて出る同じ種類の行は 1 つの表・箇条書きにまとめる
//   pair: 問題文の言葉 → 選ぶもの / vs: 名前 | 説明 の対比 / if: 条件 なら → 選ぶもの / warn・text: 箇条書き
//   flow: 手順を → でつなぐ / label: 「例」「ただし」などの札
// rich(tag, text) は、==重要== / !!注意!! を含む文を要素にする関数(用語のボタンを付けるかどうかなどは呼び出す側で決める)
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
export function textBlocks(list, rich) {
  if (list.length === 1 && list[0].t === "text" && !list[0].label) return [rich("p", list[0].text)];
  const out = [];
  let now = "", box = null;
  const start = (kind, tag, cls, head) => {
    if (now === kind) return;
    now = kind;
    box = el(tag, cls);
    if (head) {
      const h = el("div", "tx-row tx-head");
      h.append(...head.map((x) => el("span", "", x)));
      box.append(h);
    }
    out.push(box);
  };
  const row = (a, b) => {
    const r = el("div", "tx-row");
    r.append(a, b);
    box.append(r);
  };
  list.forEach((x) => {
    if (x.t === "pair") {
      start("pair", "div", "tx tx-pair", ["問題文の言葉", "選ぶもの"]);
      const cues = el("div", "tx-cues");
      cues.append(...x.cues.map((c) => rich("span", c)));
      const ans = rich("div", x.ans);
      ans.className = "tx-ans";
      row(cues, ans);
    } else if (x.rows) {
      if (x.t === "vs") now = ""; // 対比は文ごとに別の表にする
      start(x.t, "div", `tx tx-${x.t}`);
      x.rows.forEach(([a, b]) => {
        const name = rich("div", a);
        name.className = "tx-name";
        if (x.t === "if") name.append(el("small", "", " なら"));
        const text = rich("div", b);
        text.className = x.t === "if" ? "tx-ans" : "tx-text";
        row(name, text);
      });
    } else if (x.t === "flow") {
      now = "";
      start("flow", "div", "tx tx-flow");
      if (x.head) box.append(rich("p", x.head));
      const ol = el("ol", "tx-steps");
      ol.append(...x.steps.map((s) => rich("li", s)));
      box.append(ol);
    } else {
      start("list", "ul", "kind-points");
      const li = rich("li", x.text);
      if (x.label) li.prepend(el("b", "kind-term", x.label));
      if (x.t === "warn") li.className = "is-warn";
      box.append(li);
    }
  });
  return out;
}
