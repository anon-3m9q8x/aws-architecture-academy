// 詳しい解説の「概要」の文章を、箇条書きの項目に分ける。
// 返り値: { lead: 前置きの文, items: [{ term: 見出しにする名前, text }] }。1 項目にしかならないときは items が空。
const OPEN = "(（「『【[", CLOSE = ")）」』】]";
// 前の文を受けて続く文は、前の項目につなげる
const FOLLOWS = /^(たとえば|例えば|これ|それ|その|この|こう|そう|ここ|そこ|どちら|どれも|いずれ|いずれも|両方|両者|同じく|つまり|そのため|ただし|しかし|一方|だから|すると)/;
const plain = (t) => t.replace(/==|!!/g, "");

// 「。」で文に分ける。かっこの中と、強調(==…== / !!…!!)の途中では分けない
export function sentences(t) {
  const out = [];
  let buf = "", depth = 0, mark = "";
  for (let i = 0; i < t.length; i++) {
    const two = t.slice(i, i + 2);
    if ((two === "==" || two === "!!") && (!mark || mark === two)) {
      mark = mark ? "" : two;
      buf += two;
      i++;
      continue;
    }
    const c = t[i];
    if (OPEN.includes(c)) depth++;
    else if (CLOSE.includes(c)) depth = Math.max(0, depth - 1);
    buf += c;
    if (c === "。" && !depth && !mark) { out.push(buf.trim()); buf = ""; }
  }
  if (buf.trim()) out.push(buf.trim());
  return out;
}

export function overviewBullets(name, detail) {
  const list = sentences(detail);
  // 名前が「A / B / C」の形で、「Aは…」「Bは…」と順に説明しているときは、A・B を項目の見出しにする
  const parts = name.replace(/[(（].*?[)）]/g, "").split(/\s*[\/／・]\s*/).filter((x) => x.length > 1);
  const termOf = (s) => {
    const head = s.match(/^(==|!!)?/)[0];
    const body = s.slice(head.length);
    const m = parts.find((x) => body.startsWith(x) && /^\s?は/.test(body.slice(x.length)));
    return m ? { term: m, text: head + body.slice(m.length).replace(/^\s?は[、\s]*/, "") } : null;
  };
  const terms = list.map(termOf);
  const labelled = new Set(terms.filter(Boolean).map((x) => x.term)).size >= 2;
  const items = [];
  let lead = "";
  list.forEach((s, i) => {
    if (labelled && terms[i]) items.push(terms[i]);
    else if (labelled && i === 0) lead = s;
    else if (items.length && FOLLOWS.test(plain(s))) items.at(-1).text += s;
    else items.push({ term: "", text: s });
  });
  return items.length > 1 ? { lead, items } : { lead: detail, items: [] };
}
