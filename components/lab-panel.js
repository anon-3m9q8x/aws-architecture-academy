// components/lab-panel.js — 操作型ラボ(Phase 4)と障害対応(Phase 5)の画面
// 入力 → 検証 → ラボの run(仮想時刻のシミュレーション)→ 結果・ログ・メトリクス → trace をアニメーションで再生。
// 実際の AWS API は呼ばない教育用モデル。仕様: engine/LAB-SPEC.md
import { validateParams } from "../engine/sim-engine.js?v=20261130g";
import { ArchPlayer } from "../arch-player.js?v=20261130l";
import { sceneToPlayer, EDGE_KIND } from "../arch-adapter.js?v=20261130k";

const h = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const fmtT = (ms) => (ms >= 60000 ? `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}` : `${(ms / 1000).toFixed(ms % 1000 ? 1 : 0)}s`);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* noop */ } },
};

/** ラボの trace → 再生用シナリオ。edge は trace に現れた組と種類から作る(図に無い経路は作らない) */
export function traceToScene(lab, result) {
  const d = lab.diagram || {};
  const ids = new Set((d.nodes || []).map((n) => n.id));
  const edges = new Map();
  const steps = [];
  for (const t of result.trace || []) {
    if (!ids.has(t.from) || !ids.has(t.to)) continue;
    const label = t.label || "";
    const base = { title: label.length > 26 ? label.slice(0, 25) + "…" : label, operation: label.length > 14 ? "" : label, description: [t.note, `(仮想時刻 ${fmtT(t.t || 0)})`].filter(Boolean).join(" "), duration_ms: 1300 };
    if (t.from === t.to || t.kind === "process") {
      steps.push({ ...base, node: t.from, process: "evaluate", badge: t.ok === false ? "deny" : t.badge || null });
      continue;
    }
    const kind = EDGE_KIND[t.kind] ? t.kind : "request";
    const id = `${t.from}>${t.to}>${kind}`;
    if (!edges.has(id)) edges.set(id, { id, from: t.from, to: t.to, kind });
    steps.push({ ...base, edge: id, expect: t.ok === false ? "fail" : undefined, badge: t.badge || undefined });
  }
  // 長いシミュレーション(数百イベント)は再生しきれないので、失敗・判定・ノード内処理を必ず残し、
  // 同じ経路が続く通常の通信は間引いて最大 MAX_STEPS ステップにする(結果・ログ・メトリクスは全イベントから計算済み)
  const MAX_STEPS = 48;
  if (steps.length > MAX_STEPS) {
    const keep = new Set(steps.map((st, i) => (st.expect === "fail" || st.badge || st.node ? i : -1)).filter((i) => i >= 0));
    keep.add(0); keep.add(steps.length - 1);
    const rest = steps.map((_, i) => i).filter((i) => !keep.has(i));
    const room = Math.max(0, MAX_STEPS - keep.size);
    for (let k = 0; k < room && rest.length; k++) keep.add(rest[Math.floor((k * rest.length) / room)]);
    const total = steps.length;
    const kept = steps.filter((_, i) => keep.has(i)).slice(0, Math.max(MAX_STEPS, 2));
    steps.length = 0;
    steps.push(...kept);
    if (steps[0]) steps[0].description = `【全 ${total} イベントのうち主要な ${steps.length} ステップを再生】 ` + steps[0].description;
  }
  return {
    id: `lab-${lab.id}`, title: lab.title, canvas: d.canvas || { width: 900, height: 420 }, zones: d.zones || [],
    nodes: d.nodes || [], edges: [...edges.values()], steps, metrics: [],
    objective: result.summary, assumptions: [], sources: [],
  };
}

function field(def, value, onChange) {
  const wrap = h("label", "lab-field");
  const lab = h("span", "lab-field-l", def.label);
  let input;
  if (def.type === "select") {
    input = h("select");
    for (const o of def.options || []) {
      const opt = h("option", null, o.label ?? String(o.value ?? o));
      opt.value = String(o.value ?? o);
      input.append(opt);
    }
    input.value = String(value ?? "");
  } else if (def.type === "bool") {
    input = h("input");
    input.type = "checkbox";
    input.checked = !!value;
    wrap.classList.add("lab-field-bool");
  } else {
    input = h("input");
    input.type = def.type === "int" || def.type === "number" ? "number" : "text";
    if (def.min != null) input.min = def.min;
    if (def.max != null) input.max = def.max;
    if (def.type === "number") input.step = "any";
    input.value = value ?? "";
  }
  input.name = def.key;
  const read = () => {
    if (def.type === "bool") return input.checked;
    if (def.type === "int" || def.type === "number") return input.value === "" ? "" : Number(input.value);
    if (def.type === "select") {
      const o = (def.options || []).find((x) => String(x.value ?? x) === input.value);
      return o ? (o.value ?? o) : input.value;
    }
    return input.value;
  };
  input.addEventListener("change", () => onChange(def.key, read()));
  input.addEventListener("input", () => onChange(def.key, read()));
  wrap.append(lab, input);
  if (def.help) wrap.append(h("small", "lab-field-h", def.help));
  wrap._set = (v) => { if (def.type === "bool") input.checked = !!v; else input.value = v ?? ""; };
  return wrap;
}

/** 設定フォーム。values は呼び出し側のオブジェクトをその場で更新する */
function paramForm(lab, values, { onChange } = {}) {
  const form = h("div", "lab-form");
  const groups = new Map();
  const fields = new Map();
  for (const d of lab.params || []) {
    const g = d.group || "設定";
    if (!groups.has(g)) {
      const fs = h("fieldset", "lab-group");
      fs.append(h("legend", null, g));
      groups.set(g, fs);
      form.append(fs);
    }
    const f = field(d, values[d.key], (k, v) => { values[k] = v; onChange && onChange(k, v); });
    fields.set(d.key, f);
    groups.get(g).append(f);
  }
  form._fill = (vals) => { for (const [k, f] of fields) f._set(vals[k]); };
  return form;
}

const defaults = (lab) => Object.fromEntries((lab.params || []).map((d) => [d.key, d.default]));

/** 実行: 型・範囲の検証 → ラボ固有の検証 → run。エラーなら { errors } */
export function runLab(lab, values, seed = 1) {
  const errors = [...validateParams(lab.params || [], values), ...((lab.validate && lab.validate(values)) || [])];
  if (errors.length) return { errors };
  return { result: lab.run(values, { seed }) };
}

/** 難易度ごとのヒント規則(純関数)。initial: 最初から表示する数、max: 押して見られる上限、penalty: 1 個あたりの減点 */
export function hintPolicy(level) {
  switch (level) {
    case "Beginner": return { level, enabled: true, initial: 1, max: Infinity, penalty: 0, hidePath: false, desc: "Beginner: 最初からヒント 1 を表示。ヒントは何度でも見られます(減点なし)。" };
    case "Professional": return { level, enabled: true, initial: 0, max: 2, penalty: 5, hidePath: false, desc: "Professional: ヒントは 2 個まで。使うと 1 個につき 5 点減点します。" };
    case "Expert": return { level, enabled: false, initial: 0, max: 0, penalty: 0, hidePath: true, desc: "Expert: ヒントなし。調査ツールの「経路」も使えません。ログと設定から原因を特定してください。" };
    default: return { level: "Associate", enabled: true, initial: 0, max: Infinity, penalty: 0, hidePath: false, desc: "Associate: ヒントは押すたびに 1 つずつ表示されます(減点なし)。" };
  }
}

/** 調査パネルのタブ名: 重複するときは title を併記して区別する */
export function tabLabels(panels) {
  const count = new Map();
  panels.forEach((p) => count.set(p.tab, (count.get(p.tab) || 0) + 1));
  const used = new Map();
  return panels.map((p) => {
    let l = count.get(p.tab) > 1 && p.title ? `${p.tab}: ${p.title}` : p.tab;
    const n = (used.get(l) || 0) + 1;
    used.set(l, n);
    if (n > 1) l = `${l} (${n})`;
    return l;
  });
}

const fmtNum = (v) => (typeof v === "number" ? (Math.abs(v) >= 1 || v === 0 ? String(Math.round(v * 100) / 100) : String(Number(v.toPrecision(4)))) : String(v));
const fmtUsd = (v) => `$${Number(v).toLocaleString("en-US", { maximumFractionDigits: 6 })}`;

/** コスト概算(P4-08): lab.cost があれば単価を編集できる表を出す */
function costView(lab, values, result) {
  if (typeof lab.cost !== "function") return null;
  let c;
  try { c = lab.cost(values, result); } catch { return null; }
  if (!c || !(c.items || []).length) return null;
  const prices = {};
  const box = h("div", "lab-cost");
  box.append(h("b", null, "コスト概算(入力した単価による参考値。最新の AWS 料金ではありません)"));
  const regL = h("label", "lab-cost-reg", "リージョン ");
  const reg = h("input");
  reg.type = "text";
  reg.value = c.region || "ap-northeast-1";
  reg.setAttribute("aria-label", "リージョン");
  regL.append(reg);
  box.append(regL);
  const wrap = h("div", "lab-cost-wrap");
  const tb = h("table");
  const tr0 = h("tr");
  ["項目", "数量", `単価 (${c.currency || "USD"})`, "小計"].forEach((x) => tr0.append(h("th", null, x)));
  tb.append(tr0);
  const cells = [];
  c.items.forEach((it, i) => {
    const tr = h("tr");
    const inp = h("input");
    inp.type = "number";
    inp.step = "any";
    inp.min = "0";
    inp.value = String(it.unitPrice);
    inp.setAttribute("aria-label", `${it.label} の単価`);
    const k = it.key || String(i);
    inp.addEventListener("input", () => { if (inp.value !== "" && Number(inp.value) >= 0) { prices[k] = Number(inp.value); repaint(); } });
    const tdU = h("td");
    tdU.append(inp, h("small", null, ` / ${it.unit}`));
    const qty = h("td", null, `${fmtNum(it.qty)} ${it.unit}`);
    const sub = h("td", "num", fmtUsd(it.subtotal));
    tr.append(h("td", null, it.label), qty, tdU, sub);
    cells.push({ qty, sub });
    tb.append(tr);
  });
  const trT = h("tr", "lab-cost-total");
  const tot = h("td", "num", fmtUsd(c.total));
  const tdL = h("td", null, "合計");
  tdL.colSpan = 3;
  trT.append(tdL, tot);
  tb.append(trT);
  wrap.append(tb);
  box.append(wrap);
  if (c.note) box.append(h("p", "muted", c.note));
  const repaint = () => {
    const r = lab.cost(values, result, prices);
    r.items.forEach((it, i) => { if (cells[i]) cells[i].sub.textContent = fmtUsd(it.subtotal); });
    tot.textContent = fmtUsd(r.total);
  };
  return box;
}

function errorBox(errors, title = "設定を確認してください") {
  const e = h("div", "lab-errors");
  e.append(h("b", null, title));
  const ul = h("ul");
  errors.forEach((x) => ul.append(h("li", null, x)));
  e.append(ul);
  return e;
}

/** 比較再生: A・B の結果と、2 つのアニメーションを論理ステップ番号で同期して再生する */
function compareView(lab, rA, rB, valsA, valsB, opts) {
  const box = h("div", "lab-cmp");
  const outs = h("div", "lab-cmp-outs");
  [["A", rA], ["B", rB]].forEach(([k, r]) => {
    const c = h("div", "lab-outcome " + (r.ok ? "ok" : "ng"));
    c.append(h("b", null, `設定 ${k}: ${r.ok ? "✓ 成功" : "✕ 失敗"}`), h("span", null, r.summary || ""));
    if (!r.ok && r.reason) c.append(h("p", "lab-reason", `理由: ${r.reason}`));
    outs.append(c);
  });
  box.append(outs);
  // メトリクス差分表
  const keys = [...new Set([...Object.keys(rA.metrics || {}), ...Object.keys(rB.metrics || {})])];
  const costTotal = (vals, r) => { try { return typeof lab.cost === "function" ? lab.cost(vals, r).total : undefined; } catch { return undefined; } };
  const rows = keys.map((k) => [k, rA.metrics?.[k], rB.metrics?.[k]]);
  const cA = costTotal(valsA, rA), cB = costTotal(valsB, rB);
  if (cA != null && cB != null) rows.push(["コスト概算 (USD・仮単価)", cA, cB]);
  if (rows.length) {
    const wrap = h("div", "lab-cmp-diff");
    const tb = h("table");
    const tr0 = h("tr");
    ["メトリクス", "A", "B", "差 (B − A)"].forEach((x) => tr0.append(h("th", null, x)));
    tb.append(tr0);
    for (const [k, a, b] of rows) {
      const tr = h("tr");
      const d = typeof a === "number" && typeof b === "number" ? b - a : null;
      const dc = h("td", "num" + (d ? (d > 0 ? " up" : " down") : ""), d == null ? (String(a) === String(b) ? "同じ" : "異なる") : d === 0 ? "0" : (d > 0 ? "+" : "") + fmtNum(d));
      tr.append(h("td", null, k), h("td", "num", a == null ? "-" : fmtNum(a)), h("td", "num", b == null ? "-" : fmtNum(b)), dc);
      tb.append(tr);
    }
    wrap.append(tb);
    box.append(wrap);
  }
  // 2 つのアニメーション
  const ctrl = h("div", "lab-cmp-ctrl");
  const playB = h("button", "ap-btn ap-btn-primary", "▶ 両方を再生");
  const resetB = h("button", "ap-btn", "⟲ 最初から");
  playB.type = resetB.type = "button";
  const stepL = h("span", "muted");
  ctrl.append(playB, resetB, stepL);
  box.append(ctrl);
  const grid = h("div", "lab-cmp-players");
  const players = [];
  [["A", rA], ["B", rB]].forEach(([k, r]) => {
    const col = h("div", "lab-cmp-col");
    col.append(h("b", "lab-cmp-h", `設定 ${k}`));
    const stage = h("div", "ex-player lab-player");
    col.append(stage);
    const sc = traceToScene(lab, r);
    if (sc.steps.length) {
      const p = new ArchPlayer(stage, { kinds: EDGE_KIND, meta: opts.meta, onNode: opts.onNode });
      p.load(sceneToPlayer(sc, opts.desc || (() => "")), { autoplay: false });
      players.push({ p, n: sc.steps.length });
    } else stage.append(h("p", "muted", "表示できる通信の記録がありません。"));
    grid.append(col);
  });
  box.append(grid);
  const total = Math.max(0, ...players.map((x) => x.n));
  const STEP_MS = 2300;
  let i = 0, timer = 0, playing = false;
  const label = () => { stepL.textContent = `ステップ ${Math.min(i, total)} / ${total}(A ${players[0]?.n ?? 0} ・ B ${players[1]?.n ?? 0} ステップ)`; };
  const tick = () => {
    if (i >= total) { stop(); i = total; label(); return; }
    for (const { p, n } of players) {
      p.pause();
      if (i < n) { p.go(i); p.play(); } else p.go(n);
    }
    i++;
    label();
    timer = setTimeout(tick, STEP_MS);
  };
  const stop = () => { clearTimeout(timer); timer = 0; playing = false; playB.textContent = "▶ 両方を再生"; };
  playB.addEventListener("click", () => {
    if (!players.length) return;
    if (playing) { stop(); players.forEach(({ p }) => p.pause()); return; }
    if (i >= total) { i = 0; players.forEach(({ p }) => p.reset()); }
    else if (i > 0) i--; // 一時停止したステップから再開
    playing = true;
    playB.textContent = "⏸ 一時停止";
    tick();
  });
  resetB.addEventListener("click", () => { stop(); i = 0; players.forEach(({ p }) => p.reset()); label(); });
  label();
  if (players.length && !matchMedia("(prefers-reduced-motion: reduce)").matches) { playing = true; playB.textContent = "⏸ 一時停止"; tick(); }
  box._destroy = () => { stop(); players.forEach(({ p }) => p.destroy()); };
  return box;
}

function resultView(lab, result, opts) {
  const box = h("div", "lab-result");
  const head = h("div", "lab-outcome " + (result.ok ? "ok" : "ng"));
  head.append(h("b", null, result.ok ? "✓ 成功" : "✕ 失敗"), h("span", null, result.summary || ""));
  box.append(head);
  if (!result.ok && result.reason) box.append(h("p", "lab-reason", `理由: ${result.reason}`));
  const ms = Object.entries(result.metrics || {});
  if (ms.length) {
    const row = h("div", "lab-metrics");
    for (const [k, v] of ms) { const c = h("span", "lab-metric"); c.append(h("small", null, k), h("b", null, typeof v === "number" ? String(Math.round(v * 10) / 10) : String(v))); row.append(c); }
    box.append(row);
  }
  // アニメーション(trace の再生)
  const sc = traceToScene(lab, result);
  const stage = h("div", "ex-player lab-player");
  box.append(stage);
  let player = null;
  if (sc.steps.length) {
    player = new ArchPlayer(stage, { kinds: EDGE_KIND, meta: opts.meta, onNode: opts.onNode });
    player.load(sceneToPlayer(sc, opts.desc || (() => "")), { autoplay: !matchMedia("(prefers-reduced-motion: reduce)").matches });
  } else stage.append(h("p", "muted", "表示できる通信の記録がありません。"));
  // ログ
  const logs = result.logs || [];
  if (logs.length) {
    const det = h("details", "lab-logs");
    det.open = logs.length <= 12;
    det.append(h("summary", null, `ログ(${logs.length} 件・教育用の簡略ログ)`));
    const tb = h("table");
    const tr0 = h("tr");
    ["時刻", "レベル", "発生元", "内容"].forEach((x) => tr0.append(h("th", null, x)));
    tb.append(tr0);
    for (const l of logs) {
      const tr = h("tr", "lv-" + (l.level || "info"));
      tr.append(h("td", null, fmtT(l.t || 0)), h("td", null, l.level || "info"), h("td", null, l.source || ""), h("td", null, l.msg || ""));
      tb.append(tr);
    }
    det.append(tb);
    box.append(det);
  }
  box._destroy = () => player?.destroy();
  return box;
}

function footer(lab) {
  const f = h("div", "lab-foot");
  if ((lab.limitations || []).length) {
    const ul = h("ul");
    lab.limitations.forEach((x) => ul.append(h("li", null, x)));
    f.append(h("b", null, "簡略化・前提(実際の AWS の動作とは異なる点)"), ul);
  }
  if ((lab.sources || []).length) {
    const p = h("p", "lab-src");
    p.append("公式資料: ");
    lab.sources.forEach((s, i) => { const a = h("a", null, s.title + " ↗"); a.href = s.url; a.target = "_blank"; a.rel = "noopener noreferrer"; if (i) p.append(" / "); p.append(a); });
    f.append(p);
  }
  return f;
}

/** 操作型ラボを host に表示する */
export function mountLab(host, lab, opts = {}) {
  host.replaceChildren();
  host.classList.add("lab-root");
  const values = { ...defaults(lab), ...store.get(`aaa.lab.${lab.id}`, {}) };
  const top = h("div", "lab-head");
  top.append(h("span", "lab-tag", "操作型ラボ・教育用の模擬モデル"), h("h3", null, lab.title), h("p", null, lab.summary || ""));
  const presets = h("div", "lab-presets");
  const form = paramForm(lab, values, { onChange: () => store.set(`aaa.lab.${lab.id}`, values) });
  // 比較モード: 設定 B(A のコピーから開始)
  const valuesB = { ...values };
  const formB = paramForm(lab, valuesB);
  const forms = h("div", "lab-forms");
  const colA = h("div", "lab-form-col");
  const colB = h("div", "lab-form-col");
  const hA = h("b", "lab-cmp-h", "設定 A");
  const hB = h("div", "lab-cmp-hb");
  const copyB = h("button", "ap-btn", "A をコピー");
  copyB.type = "button";
  copyB.addEventListener("click", () => { Object.assign(valuesB, values); formB._fill(valuesB); });
  hB.append(h("b", "lab-cmp-h", "設定 B"), copyB);
  colA.append(hA, form);
  colB.append(hB, formB);
  forms.append(colA, colB);
  const cmpL = h("label", "lab-cmp-toggle");
  const cmp = h("input");
  cmp.type = "checkbox";
  cmpL.append(cmp, " 比較モード(設定 A / B を同じ seed で実行して並べて再生)");
  const setCmp = () => {
    forms.classList.toggle("on", cmp.checked);
    hA.hidden = colB.hidden = !cmp.checked;
    if (cmp.checked) { Object.assign(valuesB, values); formB._fill(valuesB); }
  };
  cmp.addEventListener("change", setCmp);
  setCmp();
  const resetBtn = h("button", "ap-btn", "初期値に戻す");
  resetBtn.type = "button";
  resetBtn.addEventListener("click", () => { Object.assign(values, defaults(lab)); form._fill(values); store.set(`aaa.lab.${lab.id}`, values); });
  presets.append(resetBtn);
  for (const p of lab.presets || []) {
    const b = h("button", "ap-btn", p.label);
    b.type = "button";
    b.addEventListener("click", () => { Object.assign(values, p.values); form._fill(values); store.set(`aaa.lab.${lab.id}`, values); });
    presets.append(b);
  }
  const run = h("div", "lab-run");
  const seedL = h("label", "lab-seed", "seed ");
  const seed = h("input");
  seed.type = "number";
  seed.value = "1";
  seed.title = "乱数の種。同じ設定と seed なら同じ結果になります";
  seedL.append(seed);
  const go = h("button", "ap-btn ap-btn-primary", "▶ 実行");
  go.type = "button";
  run.append(go, seedL, cmpL);
  const out = h("div", "lab-out");
  let view = null;
  go.addEventListener("click", () => {
    view?._destroy?.();
    out.replaceChildren();
    const sd = Number(seed.value) || 1;
    const r = runLab(lab, values, sd);
    if (cmp.checked) {
      const rB = runLab(lab, valuesB, sd);
      if (r.errors || rB.errors) {
        if (r.errors) out.append(errorBox(r.errors, "設定 A を確認してください"));
        if (rB.errors) out.append(errorBox(rB.errors, "設定 B を確認してください"));
        return;
      }
      view = compareView(lab, r.result, rB.result, values, valuesB, opts);
      out.append(view);
      return;
    }
    if (r.errors) { out.append(errorBox(r.errors)); return; }
    view = resultView(lab, r.result, opts);
    out.append(view);
    const cv = costView(lab, values, r.result);
    if (cv) out.append(cv);
  });
  host.append(top, presets, forms, run, out, footer(lab));
  return { destroy() { view?._destroy?.(); host.replaceChildren(); } };
}

/** 障害対応ケースを host に表示する: 障害報告 → 調査 → 設定修復 → 再テスト → 採点・解説 */
export function mountFault(host, cs, lab, opts = {}) {
  host.replaceChildren();
  host.classList.add("lab-root", "fault-root");
  const key = `aaa.fault.${cs.id}`;
  const hist = store.get(key, { attempts: [] });
  const values = { ...defaults(lab), ...cs.broken };
  let lastResult = runLab(lab, values).result;

  const top = h("div", "lab-head");
  top.append(h("span", "lab-tag fault", `障害対応 ${cs.id} · ${cs.level || ""}`), h("h3", null, cs.title));
  const rep = h("div", "fault-report");
  rep.append(h("b", null, "障害報告"), h("p", null, cs.report || ""));
  const req = h("div", "fault-req");
  req.append(h("b", null, "守るべき要件"));
  const ul = h("ul");
  (cs.requirements || []).forEach((x) => ul.append(h("li", null, x)));
  req.append(ul);

  // 調査パネル(現在の設定と、その設定での実行結果から作る。答えは直接は出さない)
  const inv = h("div", "fault-inv");
  const policy = hintPolicy(cs.level);
  const paintInv = () => {
    inv.replaceChildren(h("b", null, "調査ツール(模擬)"));
    let panels = [];
    try { panels = cs.investigate(values, lastResult) || []; } catch (e) { panels = []; }
    if (policy.hidePath) panels = panels.filter((p) => !String(p.tab).startsWith("経路"));
    if (Array.isArray(cs.cli) && cs.cli.length) panels.push({ tab: "CLI", title: "AWS CLI(模擬)", cli: cs.cli });
    const labels = tabLabels(panels);
    const tabs = h("div", "fault-tabs");
    const body = h("div", "fault-tabbody");
    const show = (i) => {
      [...tabs.children].forEach((b, k) => b.setAttribute("aria-selected", String(k === i)));
      const p = panels[i];
      body.replaceChildren();
      if (!p) return;
      body.append(h("div", "fault-panel-t", p.title || p.tab));
      if (p.cli) {
        body.append(h("p", "fault-cli-note", "実際の AWS には接続しない模擬出力です(現在の設定を反映)。"));
        const cmds = h("div", "fault-cli-cmds");
        const pre = h("pre", "fault-cli-out");
        const runCmd = (c, b) => {
          [...cmds.children].forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
          let o;
          try { o = c.output(values, lastResult); } catch (e) { o = `(出力を作れませんでした: ${e.message})`; }
          pre.textContent = `$ ${c.cmd}\n${o}`;
        };
        p.cli.forEach((c, k) => { const b = h("button", "fault-cli-cmd", c.cmd); b.type = "button"; b.addEventListener("click", () => runCmd(c, b)); cmds.append(b); if (k === 0) queueMicrotask(() => runCmd(c, b)); });
        body.append(cmds, pre);
        return;
      }
      const tb = h("table");
      (p.rows || []).forEach((r, k) => { const tr = h("tr"); r.forEach((c) => tr.append(h(k === 0 ? "th" : "td", null, String(c)))); tb.append(tr); });
      body.append(tb);
      if (p.note) body.append(h("p", "muted", p.note));
    };
    panels.forEach((p, i) => { const b = h("button", "fault-tab", labels[i]); b.type = "button"; b.addEventListener("click", () => show(i)); tabs.append(b); });
    inv.append(tabs, body);
    show(0);
  };
  paintInv();

  // ヒント(弱い順に 1 つずつ。難易度で出し方が変わる)
  const hints = h("div", "fault-hints");
  const allHints = cs.hints || [];
  let shown = 0;
  const hintBtn = h("button", "ap-btn", "ヒントを見る");
  hintBtn.type = "button";
  const hintInfo = h("span", "muted fault-hint-info");
  const hintList = h("ol");
  const limit = Math.min(allHints.length, policy.initial + policy.max);
  const used = () => Math.max(0, shown - policy.initial);
  const hintPenalty = () => used() * policy.penalty;
  const paintHintInfo = () => {
    hintBtn.disabled = shown >= limit;
    const rest = Number.isFinite(policy.max) ? `残り ${Math.max(0, limit - shown)} 個` : "";
    hintInfo.textContent = [rest, policy.penalty ? `減点 ${hintPenalty()} 点` : ""].filter(Boolean).join(" · ");
  };
  const showHint = () => { if (shown < limit) hintList.append(h("li", null, allHints[shown++])); paintHintInfo(); };
  hintBtn.addEventListener("click", showHint);
  hints.append(h("p", "fault-level", policy.desc));
  if (policy.enabled && allHints.length) {
    const row = h("div", "fault-hint-row");
    row.append(hintBtn, hintInfo);
    hints.append(row, hintList);
    for (let k = 0; k < policy.initial; k++) showHint();
    paintHintInfo();
  }

  const formT = h("b", "fault-sec", "設定を修復する");
  const form = paramForm(lab, values);
  const run = h("div", "lab-run");
  const go = h("button", "ap-btn ap-btn-primary", "▶ 再テスト");
  go.type = "button";
  const undo = h("button", "ap-btn", "障害発生時の設定に戻す");
  undo.type = "button";
  run.append(go, undo);
  const out = h("div", "lab-out");
  const histEl = h("div", "fault-hist");
  const expl = h("div", "fault-expl");
  const paintHist = () => {
    histEl.replaceChildren();
    if (!hist.attempts.length) return;
    histEl.append(h("b", null, `試行履歴(${hist.attempts.length} 回)`));
    const ol = h("ol");
    hist.attempts.slice(-8).forEach((a) => ol.append(h("li", a.pass ? "ok" : "ng", `${new Date(a.at).toLocaleString("ja-JP")} — ${a.total} 点 ${a.pass ? "合格" : "不合格"}`)));
    histEl.append(ol);
  };
  const paintExpl = () => {
    expl.replaceChildren();
    if (!hist.attempts.length) return;
    const det = h("details");
    det.open = hist.attempts.some((a) => a.pass);
    det.append(h("summary", null, "解説(原因・正しい修復例・再発防止)"));
    const e = cs.explanation || {};
    [["原因", e.cause], ["正しい修復例", e.fix], ["再発防止", e.prevent]].forEach(([k, v]) => { if (v) { det.append(h("b", null, k)); det.append(h("p", null, v)); } });
    expl.append(det);
  };
  let view = null;
  undo.addEventListener("click", () => { Object.assign(values, defaults(lab), cs.broken); form._fill(values); lastResult = runLab(lab, values).result; paintInv(); });
  go.addEventListener("click", () => {
    view?._destroy?.();
    out.replaceChildren();
    const r = runLab(lab, values);
    if (r.errors) { out.append(errorBox(r.errors)); return; }
    lastResult = r.result;
    paintInv();
    const sc0 = cs.score(values, r.result, cs.broken);
    const pen = hintPenalty();
    const adj = Math.max(0, sc0.total - pen);
    const sc = pen ? { ...sc0, total: adj, pass: sc0.pass && adj >= 70, items: [...(sc0.items || []), { label: "ヒント減点", max: 0, got: -pen, note: `ヒント ${used()} 個 × ${policy.penalty} 点(${policy.level})` }] } : sc0;
    const card = h("div", "fault-score " + (sc.pass ? "ok" : "ng"));
    card.append(h("b", null, `${sc.total} 点 — ${sc.pass ? "合格" : "不合格"}`));
    const tb = h("table");
    (sc.items || []).forEach((it) => { const tr = h("tr"); tr.append(h("td", null, it.label), h("td", null, it.max ? `${it.got} / ${it.max}` : String(it.got)), h("td", null, it.note || "")); tb.append(tr); });
    card.append(tb);
    if (sc.feedback) card.append(h("p", null, sc.feedback));
    view = resultView(lab, r.result, opts);
    out.append(card, view);
    hist.attempts.push({ at: Date.now(), total: sc.total, pass: !!sc.pass });
    store.set(key, hist);
    paintHist();
    paintExpl();
  });
  paintHist();
  paintExpl();
  host.append(top, rep, req, inv, hints, formT, form, run, out, histEl, expl, footer(lab));
  return { destroy() { view?._destroy?.(); host.replaceChildren(); } };
}
