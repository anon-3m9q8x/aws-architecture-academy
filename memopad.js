// メモ：ワークスペース「メモ」と、どの画面からでも開ける「メモ」パネル。
// 保存キー aaa.memo.v1 は学習データとしてアカウントに同期される（ログイン中はアカウントごとに共有、未ログインはこの端末に保存）。
import { store } from "./storage.js";

const KEY = "aaa.memo.v1";
const UI_KEY = "aaa.memo.ui"; // 最後に開いたメモ（端末ごとの表示の都合なので同期しない）
const MAX = { notes: 500, title: 200, body: 50000, marks: 2000, pins: 30 };
/** マーカーの色: [キー, 名前] */
const MARK_COLORS = [["y", "黄"], ["g", "緑"], ["p", "ピンク"], ["b", "青"]];
const MARK_KEYS = new Set(MARK_COLORS.map(([k]) => k));
/** マーカー [開始, 終了, 色] の並びを、本文の長さに収め、重なりを除き、隣り合う同じ色をつなげる */
function normMarks(marks, len) {
  const list = (Array.isArray(marks) ? marks : [])
    .filter((m) => Array.isArray(m) && Number.isInteger(m[0]) && Number.isInteger(m[1]) && MARK_KEYS.has(m[2]))
    .map(([a, b, c]) => [Math.max(0, Math.min(a, len)), Math.max(0, Math.min(b, len)), c])
    .filter(([a, b]) => a < b)
    .sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const m of list) {
    const last = out[out.length - 1];
    if (last && m[0] < last[1]) m[0] = last[1]; // 重なりは先のマーカーを優先
    if (m[0] >= m[1]) continue;
    if (last && last[1] === m[0] && last[2] === m[2]) last[1] = m[1];
    else out.push(m);
  }
  return out.slice(0, MAX.marks);
}
/** 範囲 [a, b) に色 c を引く(c が null なら消す) */
function paintRange(marks, a, b, c, len) {
  const out = [];
  for (const [s, e, k] of marks) {
    if (e <= a || s >= b) out.push([s, e, k]);
    else {
      if (s < a) out.push([s, a, k]);
      if (e > b) out.push([b, e, k]);
    }
  }
  if (c) out.push([a, b, c]);
  return normMarks(out, len);
}
/** ピックアップ [開始, 終了] の並び: 本文の長さに収め、空の範囲と重複を除き、ピックアップした順のまま残す */
function normPins(pins, len) {
  const seen = new Set();
  return (Array.isArray(pins) ? pins : [])
    .filter((m) => Array.isArray(m) && Number.isInteger(m[0]) && Number.isInteger(m[1]))
    .map(([a, b]) => [Math.max(0, Math.min(a, len)), Math.max(0, Math.min(b, len))])
    .filter(([a, b]) => a < b && !seen.has(a + ":" + b) && seen.add(a + ":" + b))
    .slice(0, MAX.pins);
}
function shiftPins(pins, before, after) {
  if (!pins.length || before === after) return pins;
  return normPins(shiftMarks(pins.map(([a, b]) => [a, b, "y"]), before, after, true).map(([a, b]) => [a, b]), after.length);
}
/** 本文が書き換わったとき、マーカーの位置を追従させる(変わった部分の前は据え置き、後ろはずらす) */
function shiftMarks(marks, before, after, raw) {
  if (!marks.length || before === after) return marks;
  let p = 0;
  const min = Math.min(before.length, after.length);
  while (p < min && before[p] === after[p]) p++;
  let q = 0;
  while (q < min - p && before[before.length - 1 - q] === after[after.length - 1 - q]) q++;
  const oldEnd = before.length - q, newEnd = after.length - q, d = newEnd - oldEnd;
  const map = (x, isEnd) => (x < p || (x === p && isEnd) ? x : x >= oldEnd ? x + d : isEnd ? newEnd : p);
  const out = marks.map(([s, e, c]) => [map(s, false), map(e, true), c]);
  return raw ? out : normMarks(out, after.length);
}
const $ = (id) => document.getElementById(id);

/* ---------- データ ---------- */
function clean(raw) {
  const out = { v: 1, notes: [] };
  if (!raw || !Array.isArray(raw.notes)) return out;
  const seen = new Set();
  for (const n of raw.notes) {
    if (!n || typeof n.id !== "string" || seen.has(n.id) || !/^[A-Za-z0-9_-]{1,40}$/.test(n.id)) continue;
    seen.add(n.id);
    out.notes.push({
      id: n.id,
      title: String(n.title || "").slice(0, MAX.title),
      body: String(n.body || "").slice(0, MAX.body),
      marks: normMarks(n.marks, String(n.body || "").slice(0, MAX.body).length),
      pins: normPins(n.pins, String(n.body || "").slice(0, MAX.body).length),
      created: Number(n.created) || Date.now(),
      updated: Number(n.updated) || Date.now(),
      ctx: n.ctx && typeof n.ctx === "object" ? { label: String(n.ctx.label || "").slice(0, 80), hash: String(n.ctx.hash || "").slice(0, 200) } : null,
    });
    if (out.notes.length >= MAX.notes) break;
  }
  return out;
}
let state = clean(store.get(KEY, null));
let timer = null;
let status = "saved";
function persist() {
  clearTimeout(timer);
  timer = null;
  const ok = store.set(KEY, state);
  status = ok ? "saved" : "error";
  paintStatus();
}
function schedule() {
  status = "saving";
  paintStatus();
  clearTimeout(timer);
  timer = setTimeout(persist, 600);
}
// 画面を閉じる・切り替える直前に、入力中の内容を保存する
addEventListener("pagehide", () => timer && persist());
document.addEventListener("visibilitychange", () => document.hidden && timer && persist());

const sorted = () => [...state.notes].sort((a, b) => b.updated - a.updated);
const find = (id) => state.notes.find((n) => n.id === id);
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
function ctxNow() {
  const label = $("page-label")?.textContent || "";
  return { label, hash: location.hash || "#home" };
}
function create(ctx) {
  if (state.notes.length >= MAX.notes) {
    alert(`メモは${MAX.notes}件までです。不要なメモを削除してください。`);
    return null;
  }
  const t = Date.now();
  const n = { id: newId(), title: "", body: "", marks: [], pins: [], created: t, updated: t, ctx: ctx || null };
  state.notes.push(n);
  return n;
}
function update(id, patch) {
  const n = find(id);
  if (!n) return;
  if (patch.title != null) n.title = patch.title.slice(0, MAX.title);
  if (patch.body != null) {
    const body = patch.body.slice(0, MAX.body);
    n.marks = patch.marks ? normMarks(patch.marks, body.length) : shiftMarks(n.marks || [], n.body, body);
    n.pins = shiftPins(n.pins || [], n.body, body);
    n.body = body;
  } else if (patch.marks) n.marks = normMarks(patch.marks, n.body.length);
  if (patch.pins) n.pins = normPins(patch.pins, n.body.length);
  n.updated = Date.now();
  schedule();
  window.dispatchEvent(new CustomEvent("memo-change", { detail: { id } }));
}
function remove(id) {
  state.notes = state.notes.filter((n) => n.id !== id);
  persist();
  window.dispatchEvent(new CustomEvent("memo-change", { detail: { id, removed: true } }));
}
const titleOf = (n) => n.title.trim() || n.body.trim().split("\n")[0].replace(/^([ \u3000]*・ ?)+/, "").slice(0, 40) || "無題のメモ";
function when(t) {
  const d = new Date(t), now = new Date();
  const hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
  return d.toDateString() === now.toDateString() ? `今日 ${hm}` : `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
}
const uiGet = () => { try { return JSON.parse(localStorage.getItem(UI_KEY) || "{}"); } catch { return {}; } };
const uiSet = (v) => { try { localStorage.setItem(UI_KEY, JSON.stringify({ ...uiGet(), ...v })); } catch {} };
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
const statusText = () => (status === "saving" ? "保存中…" : status === "error" ? "保存できませんでした" : window.AcademyAccount?.isSignedIn?.() ? "保存済み（アカウントに同期）" : "保存済み（この端末）");
function paintStatus() {
  document.querySelectorAll("[data-memo-status]").forEach((x) => {
    x.textContent = statusText();
    x.dataset.state = status;
  });
}

/* ---------- 1つのメモを編集する部品（ページとパネルで共用） ---------- */
function editor(root, opt) {
  // opt: { getId, setId, ctx }  まだメモが無いときは、最初に入力した時点で作る
  const title = el("input", "mp-title");
  title.type = "text";
  title.placeholder = "タイトル（省略可）";
  title.maxLength = MAX.title;
  title.setAttribute("aria-label", "メモのタイトル");
  const body = el("textarea", "mp-body");
  body.placeholder = "ここにメモを書きます。入力すると自動で保存されます。";
  body.setAttribute("aria-label", "メモの本文");
  const meta = el("p", "mp-meta");
  // マーカー: 先に色(または「消す」)を選び、本文の文字をなぞる(選択する)と、その色で塗る。もう一度同じボタンを押すと終わる。
  // 本文はそのままの文字で保存し、色を引いた範囲だけを別に記録する
  const bar = el("div", "mp-markbar");
  bar.setAttribute("role", "toolbar");
  bar.setAttribute("aria-label", "マーカー");
  bar.append(el("span", "mp-markbar-l", "マーカー"));
  let pen = null; // 選んでいる道具: 色のキー / "erase"(消す) / null(使っていない)
  const penName = (k) => (k === "erase" ? "消しゴム" : `${MARK_COLORS.find(([c]) => c === k)?.[1]}のマーカー`);
  const pens = [];
  const markBtn = (k, label, tip) => {
    const b = el("button", `mp-mk${k === "erase" ? " mk-off" : " mk-" + k}`, label);
    b.type = "button";
    b.title = tip;
    b.setAttribute("aria-label", tip);
    b.setAttribute("aria-pressed", "false");
    b.dataset.pen = k;
    b.addEventListener("mousedown", (e) => e.preventDefault()); // 本文のフォーカスを保ったまま押せるように
    b.addEventListener("click", () => setPen(pen === k ? null : k));
    pens.push(b);
    bar.append(b);
  };
  MARK_COLORS.forEach(([c, name]) => markBtn(c, "", `${name}のマーカーを選ぶ（もう一度押すと終了）`));
  markBtn("erase", "消す", "マーカーを消す（もう一度押すと終了）");
  const hint = el("span", "mp-markbar-hint");
  bar.append(hint);
  function setPen(k) {
    pen = k;
    pens.forEach((b) => {
      const on = b.dataset.pen === k;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
    });
    body.classList.toggle("mp-penning", !!k);
    hint.classList.toggle("active", !!k);
    hint.textContent = k === "pin" ? "📌 ピックアップしたい文字をなぞって選んでください（もう一度押すとやめる）" : k ? `${penName(k)}：文字をなぞると${k === "erase" ? "消えます" : "塗れます"}（同じボタンで終了）` : "色を選んでから、文字をなぞって塗ります";
    if (k) body.focus();
  }
  /* ピックアップ: 本文の好きな文字を選んで「📌」を押すと、本文の上の帯にいつでも出しておける(LINE のアナウンスのように)。
   * 帯を押すとその文字へ飛んで選択する。何も選ばずに押すと、カーソルのある行をピックアップする。 */
  const pinBtn = el("button", "mp-pinbtn", "📌 ピックアップ");
  pinBtn.type = "button";
  pinBtn.title = "押してから文字をなぞると、その文字をピックアップして上の帯からいつでも飛べるようにする（もう一度押すとやめる）";
  pinBtn.dataset.pen = "pin";
  pinBtn.setAttribute("aria-pressed", "false");
  pens.push(pinBtn);
  pinBtn.addEventListener("mousedown", (e) => e.preventDefault());
  const pinbar = el("div", "mp-pins");
  pinbar.hidden = true;
  let pinsOpen = false, shownId;
  const pinText = (n, [a, b]) => n.body.slice(a, b).replace(/^[ \u3000]*・ /gm, "").replace(/\s+/g, " ").trim() || "（空白）";
  function drawPins() {
    const n = find(opt.getId());
    const pins = n?.pins || [];
    pinbar.hidden = !pins.length;
    if (!pins.length) return pinbar.replaceChildren();
    const row = (pin, i, first) => {
      const r = el("div", `mp-pin${first ? " mp-pin-top" : ""}`);
      const go = el("button", "mp-pin-go");
      go.type = "button";
      go.title = "この文字へ移動";
      go.append(el("span", "mp-pin-ic", "📌"), el("span", "mp-pin-t", pinText(n, pin)));
      go.addEventListener("click", () => jump(pin));
      r.append(go);
      if (first && pins.length > 1) {
        const more = el("button", "mp-pin-more", pinsOpen ? "▴ 閉じる" : `▾ 他${pins.length - 1}件`);
        more.type = "button";
        more.setAttribute("aria-expanded", String(pinsOpen));
        more.addEventListener("click", () => { pinsOpen = !pinsOpen; drawPins(); });
        r.append(more);
      }
      const x = el("button", "mp-pin-x", "×");
      x.type = "button";
      x.title = "ピックアップを外す（本文は消えません）";
      x.setAttribute("aria-label", "ピックアップを外す");
      x.addEventListener("click", () => {
        const cur = find(opt.getId());
        if (cur) update(cur.id, { pins: cur.pins.filter((_, j) => j !== i) });
        drawPins();
      });
      r.append(x);
      return r;
    };
    // 新しくピックアップしたものを一番上に出す
    const order = pins.map((p, i) => [p, i]).reverse();
    pinbar.replaceChildren(row(order[0][0], order[0][1], true), ...(pinsOpen ? order.slice(1).map(([p, i]) => row(p, i, false)) : []));
  }
  /** 本文の pos の位置が、テキストエリアの上から何 px にあるか(折り返しも含めて測る) */
  function caretTop(pos) {
    const cs = getComputedStyle(body);
    const m = el("div");
    for (const k of MIRROR) m.style[k] = cs[k];
    Object.assign(m.style, { position: "absolute", visibility: "hidden", whiteSpace: "pre-wrap", overflowWrap: "break-word", width: body.clientWidth + "px", borderStyle: "solid", borderColor: "transparent", top: "0", left: "-9999px" });
    m.append(body.value.slice(0, pos));
    const mk = el("span", "", "\u200b");
    m.append(mk);
    document.body.append(m);
    const top = mk.offsetTop;
    m.remove();
    return top;
  }
  function jump([a, b]) {
    body.focus({ preventScroll: true });
    body.setSelectionRange(a, b);
    body.scrollTop = Math.max(0, caretTop(a) - body.clientHeight / 3);
    hl.scrollTop = body.scrollTop;
    const r = body.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight) body.scrollIntoView({ block: "nearest" });
    wrap.classList.remove("mp-flash");
    void wrap.offsetWidth;
    wrap.classList.add("mp-flash");
  }
  // ボタンを押してから文字をなぞると、なぞり終えた時点でピックアップする(1回ピックアップしたら元に戻る)
  pinBtn.addEventListener("click", () => {
    if (pen === "pin") return setPen(null);
    setPen("pin");
    if (body.selectionStart !== body.selectionEnd) addPin(); // 先に選んであればすぐピックアップ
  });
  function addPin() {
    let a = Math.min(body.selectionStart, body.selectionEnd), b = Math.max(body.selectionStart, body.selectionEnd);
    setPen(null);
    while (a < b && /\s/.test(body.value[a])) a++;
    while (b > a && /\s/.test(body.value[b - 1])) b--;
    if (a >= b) return;
    const id = ensure();
    if (!id) return;
    const n = find(id);
    if (n.body !== body.value) update(id, { title: title.value, body: body.value });
    const pins = n.pins || [];
    const same = pins.findIndex(([s, e]) => s === a && e === b);
    if (same >= 0) update(id, { pins: pins.filter((_, j) => j !== same) }); // 同じ所をもう一度押すと外す
    else {
      if (pins.length >= MAX.pins) return alert(`ピックアップは1つのメモに${MAX.pins}件までです。`);
      update(id, { pins: [...pins, [a, b]] });
    }
    drawPins();
    body.focus();
    body.setSelectionRange(b, b);
  }
  const wrap = el("div", "mp-bodywrap");
  const hl = el("div", "mp-hl");
  hl.setAttribute("aria-hidden", "true");
  wrap.append(body, hl);
  root.append(title, meta, bar, pinbar, wrap);
  const MIRROR = ["fontFamily", "fontSize", "fontWeight", "fontStyle", "letterSpacing", "lineHeight", "textIndent", "tabSize", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth", "wordSpacing", "textTransform"];
  function drawMarks() {
    const n = find(opt.getId());
    const marks = n?.marks || [];
    hl.hidden = !marks.length;
    if (!marks.length) return hl.replaceChildren();
    const cs = getComputedStyle(body);
    for (const k of MIRROR) hl.style[k] = cs[k];
    hl.style.borderStyle = "solid";
    hl.style.borderColor = "transparent";
    Object.assign(hl.style, { top: body.offsetTop + "px", left: body.offsetLeft + "px", width: body.offsetWidth + "px", height: body.offsetHeight + "px" });
    // スクロールバーの分だけ折り返し幅を合わせる
    hl.style.paddingRight = parseFloat(cs.paddingRight) + (body.offsetWidth - body.clientWidth - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth)) + "px";
    const text = body.value;
    const inner = el("div", "mp-hl-in");
    let at = 0;
    for (const [a, b, c] of marks) {
      if (a > at) inner.append(text.slice(at, a));
      inner.append(el("mark", "mk-" + c, text.slice(a, b)));
      at = b;
    }
    inner.append(text.slice(at) + "\n");
    hl.replaceChildren(inner);
    hl.scrollTop = body.scrollTop;
  }
  function applyMark(c) {
    const a = Math.min(body.selectionStart, body.selectionEnd), b = Math.max(body.selectionStart, body.selectionEnd);
    if (a === b) return;
    const id = ensure();
    if (!id) return;
    const n = find(id);
    if (n.body !== body.value) update(id, { title: title.value, body: body.value });
    update(id, { marks: paintRange(n.marks || [], a, b, c, body.value.length) });
    body.focus();
    body.setSelectionRange(b, b);
    drawMarks();
  }
  body.addEventListener("scroll", () => (hl.scrollTop = body.scrollTop));
  // 道具を選んでいるときは、なぞり終えた(選択を確定した)時点で塗る
  const paintSel = () => pen && body.selectionStart !== body.selectionEnd && (pen === "pin" ? addPin() : applyMark(pen === "erase" ? null : pen));
  body.addEventListener("pointerup", () => setTimeout(paintSel, 0));
  body.addEventListener("keyup", (e) => e.key === "Shift" && paintSel()); // Shift + 矢印キーで選んだとき
  // スマホ: 選択のつまみを動かし終えたら塗る
  let touchTimer = null;
  document.addEventListener("selectionchange", () => {
    if (!pen || document.activeElement !== body || !matchMedia("(pointer: coarse)").matches) return;
    clearTimeout(touchTimer);
    touchTimer = setTimeout(paintSel, 700);
  });
  body.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "h") {
      e.preventDefault();
      setPen(pen === "y" ? null : "y");
      paintSel();
    }
  });
  setPen(null);

  /* 箇条書き: 行の頭に「・ 」を自動で付ける。Enter で次の行にも付け、中身のない行で Enter を押すと箇条書きを抜ける。
   * 「・ 」の直後で Backspace を押すと、その行の「・ 」を消す。Tab / Shift+Tab で字下げ。ボタンで自動の箇条書きを切り替えられる(端末ごとに保存)。 */
  const BUL = "・ ";
  const bulletOn = () => uiGet().bullet !== false;
  const bulBtn = el("button", "mp-bul", "・ 箇条書き");
  bulBtn.type = "button";
  bulBtn.addEventListener("mousedown", (e) => e.preventDefault());
  bulBtn.addEventListener("click", () => {
    uiSet({ bullet: !bulletOn() });
    paintBul();
    body.focus();
  });
  const paintBul = () => {
    const on = bulletOn();
    bulBtn.classList.toggle("on", on);
    bulBtn.setAttribute("aria-pressed", String(on));
    bulBtn.title = on ? "自動の箇条書き：オン（押すとオフ）" : "自動の箇条書き：オフ（押すとオン）";
  };
  bar.prepend(bulBtn);
  bulBtn.after(pinBtn);
  paintBul();
  /** 本文の [a, b) を text に置き換え、カーソルを at に置いて、入力として保存する */
  function edit(a, b, text, at) {
    body.setRangeText(text, a, b, "end");
    if (at != null) body.setSelectionRange(at, at);
    body.dispatchEvent(new Event("input", { bubbles: true }));
  }
  const lineStart = (pos) => body.value.lastIndexOf("\n", pos - 1) + 1;
  body.addEventListener("focus", () => {
    if (bulletOn() && body.value === "") {
      body.value = BUL; // 書き始めたときに保存する(何も書かずに離れたら消す)
      body.setSelectionRange(BUL.length, BUL.length);
    }
  });
  body.addEventListener("blur", () => {
    if (body.value === BUL && !find(opt.getId())?.body) body.value = "";
  });
  body.addEventListener("keydown", (e) => {
    if (e.isComposing || e.keyCode === 229) return; // 日本語の変換中の Enter は確定に使う
    const a = body.selectionStart, b = body.selectionEnd;
    const ls = lineStart(a);
    const line = body.value.slice(ls, a);
    const m = line.match(/^([ \u3000]*)・ /);
    if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (!bulletOn() && !m) return;
      e.preventDefault();
      if (m && a === b && line === m[0] && body.value.slice(a, body.value.indexOf("\n", a) < 0 ? undefined : body.value.indexOf("\n", a)) === "") {
        // 中身のない箇条書きの行: 字下げがあれば 1 段戻し、なければ箇条書きを抜ける
        const ind = m[1];
        return ind ? edit(ls, a, ind.slice(0, -1) + BUL, ls + ind.length - 1 + BUL.length) : edit(ls, a, "", ls);
      }
      const prefix = m ? m[0] : BUL;
      return edit(a, b, "\n" + prefix, a + 1 + prefix.length);
    }
    if (e.key === "Backspace" && a === b && m && line === m[0]) {
      e.preventDefault();
      return edit(ls + m[1].length, a, "", ls + m[1].length); // 「・ 」だけを消す(字下げは残す)
    }
    if (e.key === "Tab" && m && a === b) {
      e.preventDefault();
      if (e.shiftKey) {
        if (m[1]) edit(ls, ls + 1, "", a - 1);
      } else edit(ls, ls, "\u3000", a + 1);
    }
  });
  if (typeof ResizeObserver === "function") new ResizeObserver(() => drawMarks()).observe(body);
  function ensure() {
    let id = opt.getId();
    if (id && find(id)) return id;
    const n = create(opt.ctx());
    if (!n) return null;
    opt.setId(n.id);
    return n.id;
  }
  const onInput = () => {
    const id = ensure();
    if (id) update(id, { title: title.value, body: body.value });
    drawMarks();
    drawPins();
  };
  title.addEventListener("input", onInput);
  body.addEventListener("input", onInput);
  function load() {
    const n = find(opt.getId());
    if (document.activeElement !== title) title.value = n ? n.title : "";
    if (document.activeElement !== body) body.value = n ? n.body : "";
    drawMarks();
    if (shownId !== opt.getId()) pinsOpen = false;
    shownId = opt.getId();
    drawPins();
    meta.replaceChildren();
    if (n) {
      meta.append(el("span", "", `更新 ${when(n.updated)}`));
      if (n.ctx && n.ctx.label) {
        const a = el("a", "mp-ctx", `書いた場所：${n.ctx.label}`);
        a.href = n.ctx.hash || "#home";
        meta.append(a);
      }
    } else meta.append(el("span", "", "新しいメモ"));
  }
  return { load, focus: () => (title.value ? body : title).focus(), title, body };
}

/* ---------- メモをすぐ切り替えるタブ（新しく作った順で並びが動かない） ---------- */
const tabOrder = () => [...state.notes].sort((a, b) => b.created - a.created);
function tabStrip(host, getId, go) {
  host.classList.add("mp-tabs");
  host.setAttribute("role", "tablist");
  host.setAttribute("aria-label", "メモを切り替え（Alt+1〜9 / Alt+PageUp・PageDown）");
  host.addEventListener("click", (e) => {
    const b = e.target.closest(".mp-tab");
    if (b) go(b.dataset.id || null);
  });
  function draw() {
    const cur = find(getId()) ? getId() : null;
    const tabs = tabOrder().map((n, i) => {
      const b = el("button", `mp-tab${n.id === cur ? " on" : ""}`, titleOf(n).slice(0, 18));
      b.type = "button";
      b.dataset.id = n.id;
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(n.id === cur));
      b.title = titleOf(n) + (i < 9 ? `（Alt+${i + 1}）` : "");
      return b;
    });
    const add = el("button", `mp-tab mp-tab-new${cur ? "" : " on"}`, "＋");
    add.type = "button";
    add.dataset.id = "";
    add.title = "新しいメモ";
    add.setAttribute("aria-label", "新しいメモ");
    host.replaceChildren(...tabs, add);
    host.querySelector(".mp-tab.on")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  return draw;
}
// Alt+数字で n 番目のメモへ、Alt+PageUp/PageDown で前後のメモへ
function tabKey(e, getId, go) {
  if (!e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return false;
  const list = tabOrder();
  const m = /^Digit([1-9])$/.exec(e.code);
  let target;
  if (m) target = list[Number(m[1]) - 1];
  else if (e.key === "PageDown" || e.key === "PageUp") {
    if (!list.length) return false;
    const i = list.findIndex((n) => n.id === getId());
    const d = e.key === "PageDown" ? 1 : -1;
    target = list[i < 0 ? (d > 0 ? 0 : list.length - 1) : (i + d + list.length) % list.length];
  } else return false;
  e.preventDefault();
  if (target) go(target.id);
  return true;
}

/* ---------- ワークスペース「メモ」 ---------- */
const page = $("memo");
let pageId = uiGet().last || null;
let query = "";
if (page) {
  page.innerHTML = `<div class="mp-page">
    <div class="mp-head"><h1>メモ</h1>
      <button type="button" class="mp-btn primary" id="mp-new">＋ 新しいメモ</button></div>
    <div class="mp-grid">
      <aside class="mp-side" aria-label="メモの一覧">
        <input type="search" id="mp-q" class="mp-search" placeholder="メモを検索" aria-label="メモを検索" />
        <p class="mp-count" id="mp-count"></p>
        <ul class="mp-list" id="mp-list"></ul>
      </aside>
      <section class="mp-main" id="mp-main" aria-label="メモの編集">
        <div class="mp-main-top"><span class="mp-status" data-memo-status></span><button type="button" class="mp-btn mp-del" id="mp-del">削除</button></div>
        <div id="mp-tabs"></div>
        <div id="mp-ed" class="mp-ed"></div>
      </section>
    </div>
  </div>`;
  const ed = editor($("mp-ed"), { getId: () => pageId, setId: (id) => { pageId = id; uiSet({ last: id }); drawList(); }, ctx: () => null });
  const drawTabs = tabStrip($("mp-tabs"), () => pageId, (id) => { open(id); ed.focus(); });
  page.addEventListener("keydown", (e) => tabKey(e, () => pageId, (id) => { open(id); ed.focus(); }));
  function drawList() {
    drawTabs();
    const list = $("mp-list");
    const q = query.trim().toLowerCase();
    const notes = sorted().filter((n) => !q || (n.title + "\n" + n.body).toLowerCase().includes(q));
    $("mp-count").replaceChildren(el("b", "mp-count-n", String(q ? notes.length : state.notes.length)), q ? ` 件ヒット（全 ${state.notes.length} 件）` : " 件のメモ");
    list.replaceChildren(
      ...notes.map((n) => {
        const li = el("li");
        const b = el("button", `mp-item${n.id === pageId ? " on" : ""}`);
        b.type = "button";
        b.dataset.id = n.id;
        b.append(el("b", "", titleOf(n)), el("span", "mp-snip", n.body.trim().replace(/\s+/g, " ").slice(0, 70) || "（本文なし）"), el("small", "", `${when(n.updated)}${n.ctx && n.ctx.label ? ` ・ ${n.ctx.label}` : ""}`));
        li.append(b);
        return li;
      }),
    );
    if (!notes.length) list.append(el("li", "mp-empty", q ? "見つかりませんでした。" : "まだメモがありません。「＋ 新しいメモ」から書き始めましょう。"));
  }
  function open(id) {
    pageId = id;
    uiSet({ last: id });
    ed.load();
    drawList();
    $("mp-del").hidden = !find(id);
  }
  $("mp-list").addEventListener("click", (e) => {
    const b = e.target.closest(".mp-item");
    if (b) open(b.dataset.id);
  });
  $("mp-new").addEventListener("click", () => {
    open(null);
    ed.focus();
  });
  $("mp-del").addEventListener("click", () => {
    const n = find(pageId);
    if (!n || !confirm(`「${titleOf(n)}」を削除しますか？\nこの操作は元に戻せません。`)) return;
    remove(pageId);
    open(sorted()[0]?.id || null);
  });
  $("mp-q").addEventListener("input", (e) => {
    query = e.target.value;
    drawList();
  });
  window.addEventListener("memo-change", () => {
    drawList();
    ed.load();
    $("mp-del").hidden = !find(pageId);
  });
  window.addEventListener("route-change", (e) => {
    if (e.detail?.page !== "memo") return;
    if (!find(pageId)) pageId = sorted()[0]?.id || null;
    ed.load();
    drawList();
    $("mp-del").hidden = !find(pageId);
    paintStatus();
  });
}

/* ---------- どの画面からでも開ける「メモ」パネル ---------- */
const fab = el("button", "mp-fab");
fab.type = "button";
fab.innerHTML = '<span aria-hidden="true">✎</span> メモ';
fab.setAttribute("aria-label", "メモを開く");
fab.setAttribute("aria-expanded", "false");
const panel = el("aside", "mp-panel");
panel.hidden = true;
panel.setAttribute("aria-label", "メモ");
panel.innerHTML = `<div class="mp-ph" title="ドラッグで移動・ダブルクリックで元の位置と大きさへ"><span class="mp-grip" aria-hidden="true">⠿</span><b>✎ メモ</b><select class="mp-pick" aria-label="編集するメモを選ぶ"></select><button type="button" class="mp-pnew" title="新しいメモ">＋ 新規</button><button type="button" class="mp-size" title="大きさを切り替え（小→中→大→特大）">⤢</button><button type="button" class="mp-x" aria-label="メモを閉じる">×</button></div>
  <div class="mp-ptabs"></div>
  <div class="mp-ped"></div>
  <div class="mp-pf"><span class="mp-status" data-memo-status></span><button type="button" class="mp-pdel" title="このメモを削除">削除</button><a href="#memo" class="mp-all">メモ一覧を開く →</a></div>
  <span class="mp-resize" title="ドラッグで大きさを変更" aria-hidden="true"></span>`;
document.body.append(fab, panel);
// 演習中は、画面右下の浮いたボタンではなく、問題のツールバー(「問題一覧」の隣)の「メモ」ボタンで開く
const tbBtn = document.getElementById("quiz-memo");
const opener = () => (tbBtn && !tbBtn.closest("[hidden]") ? tbBtn : fab);
let panelId = null;
const ped = editor(panel.querySelector(".mp-ped"), { getId: () => panelId, setId: (id) => { panelId = id; uiSet({ last: id }); drawPick(); }, ctx: ctxNow });
const pick = panel.querySelector(".mp-pick");
function goPanel(id) {
  if (timer) persist();
  panelId = find(id) ? id : null;
  if (panelId) uiSet({ last: panelId });
  drawPick();
  ped.load();
  ped.focus();
}
const drawPTabs = tabStrip(panel.querySelector(".mp-ptabs"), () => panelId, goPanel);
function drawPick() {
  drawPTabs();
  pick.replaceChildren(el("option", "", "＋ 新しいメモ"));
  pick.firstChild.value = "";
  for (const n of sorted()) {
    const o = el("option", "", titleOf(n));
    o.value = n.id;
    pick.append(o);
  }
  pick.value = find(panelId) ? panelId : "";
  panel.querySelector(".mp-pdel").hidden = !find(panelId);
}
/* ---------- メモを画面内で移動する ----------
 * 「メモ」ボタンはそのままドラッグ、パネルは見出し部分をドラッグして動かせる。位置は端末ごとに保存し(aaa.memo.ui の fab / pos)、
 * 画面の外にはみ出さないように収める。見出しをダブルクリックすると元の位置(右下)に戻る。
 */
/* PC 幅では html に zoom(.88) を掛けているため、getBoundingClientRect / innerWidth / clientX は画面上の大きさ、
 * style.left などは zoom 前の CSS px になる。両者を混ぜると右端・下端まで動かせないので、すべて CSS px にそろえる。 */
const zoom = () => parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
const vw = () => innerWidth / zoom(), vh = () => innerHeight / zoom();
function rectOf(elm) {
  const r = elm.getBoundingClientRect(), z = zoom();
  return { left: r.left / z, top: r.top / z, right: r.right / z, bottom: r.bottom / z, width: r.width / z, height: r.height / z };
}
const clampXY = (x, y, w, h) => [Math.min(Math.max(8, x), Math.max(8, vw() - w - 8)), Math.min(Math.max(8, y), Math.max(8, vh() - h - 8))];
function place(elm, pos) {
  if (!pos) {
    elm.style.left = elm.style.top = elm.style.right = elm.style.bottom = "";
    return;
  }
  const r = rectOf(elm);
  const [x, y] = clampXY(pos.x, pos.y, r.width, r.height);
  Object.assign(elm.style, { left: x + "px", top: y + "px", right: "auto", bottom: "auto" });
}
/** パネルの位置: 移動していなければ、ボタンの近く(上、入らなければ下)に出す */
function placePanel() {
  const pos = uiGet().pos;
  if (pos) return place(panel, pos);
  if (opener() === tbBtn) {
    // ツールバーのボタンの真下に、右端をそろえて出す
    const t = rectOf(tbBtn), r = rectOf(panel);
    return place(panel, { x: t.right - r.width, y: t.bottom + 8 });
  }
  const fp = uiGet().fab;
  if (!fp) return place(panel, null);
  const f = rectOf(fab), r = rectOf(panel);
  const y = f.top - r.height - 10 >= 8 ? f.top - r.height - 10 : f.bottom + 10;
  place(panel, { x: f.right - r.width, y });
}
function draggable(handle, target, key, { onTap } = {}) {
  let start = null, moved = false;
  handle.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    if (handle !== target && e.target.closest("select,button,input,textarea,a")) return; // 見出しの中の操作部品はドラッグしない
    const r = rectOf(target);
    start = { px: e.clientX / zoom(), py: e.clientY / zoom(), x: r.left, y: r.top, w: r.width, h: r.height };
    moved = false;
    handle.setPointerCapture(e.pointerId);
  });
  handle.addEventListener("pointermove", (e) => {
    if (!start) return;
    const dx = e.clientX / zoom() - start.px, dy = e.clientY / zoom() - start.py;
    if (!moved && Math.hypot(dx, dy) < 5) return;
    moved = true;
    document.body.classList.add("mp-dragging");
    const [x, y] = clampXY(start.x + dx, start.y + dy, start.w, start.h);
    Object.assign(target.style, { left: x + "px", top: y + "px", right: "auto", bottom: "auto" });
    if (target === fab && !panel.hidden && !uiGet().pos) placePanel();
  });
  const end = (e) => {
    if (!start) return;
    start = null;
    document.body.classList.remove("mp-dragging");
    if (moved) {
      const r = rectOf(target);
      uiSet({ [key]: { x: Math.round(r.left), y: Math.round(r.top) } });
      if (target === fab) handle.dataset.dragged = "1"; // 直後の click を開閉にしない
    } else onTap?.(e);
  };
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
}
/* ---------- メモの大きさ ----------
 * 見出しの「⤢」をクリックするたびに 小 → 中 → 大 → 特大 の順に切り替える。右下の角をドラッグすると自由な大きさにできる。
 * 大きさは端末ごとに保存(aaa.memo.ui の size = { w, h, step })。画面に入りきらないときは収まる大きさに縮める。
 */
const SIZES = [
  ["小", 320, 400],
  ["中", 380, 560],
  ["大", 520, 680],
  ["特大", 760, 820],
];
function applySize() {
  const sz = uiGet().size;
  const btn = panel.querySelector(".mp-size");
  if (!sz) {
    panel.style.width = panel.style.height = panel.style.maxHeight = "";
    btn.title = "大きさを切り替え（いまは標準。小→中→大→特大）";
    return;
  }
  // 右下の定位置(ボタンの上)に出すときは、ボタンの分だけ高さを控える
  const w = Math.min(sz.w, vw() - 16), h = Math.min(sz.h, vh() - (uiGet().pos || uiGet().fab ? 16 : 92));
  Object.assign(panel.style, { width: w + "px", height: h + "px", maxHeight: "none" });
  btn.title = `大きさを切り替え（いまは${sz.step != null ? SIZES[sz.step][0] : "自由な大きさ"}。小→中→大→特大）`;
}
panel.querySelector(".mp-size").addEventListener("click", () => {
  const cur = uiGet().size;
  const step = cur?.step != null ? (cur.step + 1) % SIZES.length : 2; // 標準・自由な大きさからは「大」へ
  const [, w, h] = SIZES[step];
  uiSet({ size: { w, h, step } });
  applySize();
  placePanel();
});
{
  const grip = panel.querySelector(".mp-resize");
  let st = null;
  grip.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const r = rectOf(panel);
    // 左上を固定して右下へ広げる(位置を左上基準にそろえる)
    Object.assign(panel.style, { left: r.left + "px", top: r.top + "px", right: "auto", bottom: "auto" });
    uiSet({ pos: { x: Math.round(r.left), y: Math.round(r.top) } });
    st = { px: e.clientX / zoom(), py: e.clientY / zoom(), w: r.width, h: r.height, x: r.left, y: r.top };
    grip.setPointerCapture(e.pointerId);
    document.body.classList.add("mp-resizing");
  });
  grip.addEventListener("pointermove", (e) => {
    if (!st) return;
    const w = Math.max(280, Math.min(vw() - st.x - 8, st.w + e.clientX / zoom() - st.px));
    const h = Math.max(260, Math.min(vh() - st.y - 8, st.h + e.clientY / zoom() - st.py));
    Object.assign(panel.style, { width: w + "px", height: h + "px", maxHeight: "none" });
  });
  const end = () => {
    if (!st) return;
    st = null;
    document.body.classList.remove("mp-resizing");
    const r = rectOf(panel);
    uiSet({ size: { w: Math.round(r.width), h: Math.round(r.height), step: null } });
    applySize();
  };
  grip.addEventListener("pointerup", end);
  grip.addEventListener("pointercancel", end);
}
draggable(fab, fab, "fab");
draggable(panel.querySelector(".mp-ph"), panel, "pos");
fab.addEventListener("click", (e) => {
  if (fab.dataset.dragged) {
    delete fab.dataset.dragged;
    e.stopImmediatePropagation();
  }
}, true);
panel.querySelector(".mp-ph").addEventListener("dblclick", (e) => {
  if (e.target.closest("select,button")) return;
  uiSet({ pos: null, fab: null, size: null });
  place(fab, null);
  applySize();
  place(panel, null);
});
place(fab, uiGet().fab);
addEventListener("resize", () => {
  place(fab, uiGet().fab);
  if (!panel.hidden) {
    applySize();
    placePanel();
  }
});
function openPanel() {
  const last = uiGet().last;
  panelId = find(panelId) ? panelId : find(last) ? last : null;
  panel.hidden = false;
  applySize();
  placePanel();
  fab.setAttribute("aria-expanded", "true");
  tbBtn?.setAttribute("aria-expanded", "true");
  document.body.classList.add("memo-open");
  drawPick();
  ped.load();
  paintStatus();
  ped.focus();
}
function closePanel(keepFocus) {
  if (timer) persist();
  panel.hidden = true;
  fab.setAttribute("aria-expanded", "false");
  tbBtn?.setAttribute("aria-expanded", "false");
  document.body.classList.remove("memo-open");
  if (!keepFocus) opener().focus({ preventScroll: true });
}
// メモ以外の場所を触ったら閉じる(書きかけの内容は保存してから閉じる。触った先の操作やフォーカスはそのまま生かす)
document.addEventListener("pointerdown", (e) => {
  if (panel.hidden || panel.contains(e.target) || fab.contains(e.target) || tbBtn?.contains(e.target)) return;
  closePanel(true);
}, true);
fab.addEventListener("click", () => (panel.hidden ? openPanel() : closePanel()));
tbBtn?.addEventListener("click", () => (panel.hidden ? openPanel() : closePanel()));
panel.querySelector(".mp-x").addEventListener("click", () => closePanel());
const pdel = panel.querySelector(".mp-pdel");
pdel.addEventListener("click", () => {
  const n = find(panelId);
  if (!n || !confirm(`「${titleOf(n)}」を削除しますか？\nこの操作は元に戻せません。`)) return;
  remove(panelId);
  panelId = null;
  drawPick();
  ped.load();
});
panel.querySelector(".mp-pnew").addEventListener("click", () => {
  panelId = null;
  drawPick();
  ped.load();
  ped.focus();
});
pick.addEventListener("change", () => goPanel(pick.value || null));
panel.querySelector(".mp-all").addEventListener("click", () => {
  if (panelId) {
    pageId = panelId;
    uiSet({ last: panelId });
  }
  closePanel();
});
panel.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closePanel();
  else tabKey(e, () => panelId, goPanel);
});
window.addEventListener("memo-change", () => {
  if (panel.hidden) return;
  drawPick();
  ped.load();
});
// メモは資格問題演習で問題を解いている間(#quiz-workspace が表示中)だけ、ツールバーの「メモ」ボタンから開く。
// 右下の浮いたボタンは出さない。演習以外の画面に移ったら、開いていたパネルも閉じる
function syncFab(page = document.body.dataset.route) {
  const ws = document.getElementById("quiz-workspace");
  const on = page === "practice" && !!ws && !ws.hidden;
  fab.hidden = !!tbBtn || !on;
  if (!on && !panel.hidden) closePanel(true);
}
window.addEventListener("route-change", (e) => syncFab(e.detail?.page));
{
  const ws = document.getElementById("quiz-workspace");
  if (ws) new MutationObserver(() => syncFab()).observe(ws, { attributes: true, attributeFilter: ["hidden"] });
}
syncFab();

// サイドバーの「メモ」に件数を表示
function paintBadge() {
  document.querySelectorAll("[data-memo-count]").forEach((b) => {
    b.textContent = String(state.notes.length);
    b.hidden = !state.notes.length;
  });
}
paintBadge();
window.addEventListener("memo-change", paintBadge);
