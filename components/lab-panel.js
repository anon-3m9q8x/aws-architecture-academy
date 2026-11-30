// components/lab-panel.js — 操作型ラボ(Phase 4)と障害対応(Phase 5)の画面
// 入力 → 検証 → ラボの run(仮想時刻のシミュレーション)→ 結果・ログ・メトリクス → trace をアニメーションで再生。
// 実際の AWS API は呼ばない教育用モデル。仕様: engine/LAB-SPEC.md
import { validateParams } from "../engine/sim-engine.js?v=20261130g";
import { ArchPlayer } from "../arch-player.js?v=20261130g";
import { sceneToPlayer, EDGE_KIND } from "../arch-adapter.js?v=20261130g";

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
  run.append(go, seedL);
  const out = h("div", "lab-out");
  let view = null;
  go.addEventListener("click", () => {
    view?._destroy?.();
    out.replaceChildren();
    const r = runLab(lab, values, Number(seed.value) || 1);
    if (r.errors) {
      const e = h("div", "lab-errors");
      e.append(h("b", null, "設定を確認してください"));
      const ul = h("ul");
      r.errors.forEach((x) => ul.append(h("li", null, x)));
      e.append(ul);
      out.append(e);
      return;
    }
    view = resultView(lab, r.result, opts);
    out.append(view);
  });
  host.append(top, presets, form, run, out, footer(lab));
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
  const paintInv = () => {
    inv.replaceChildren(h("b", null, "調査ツール(模擬)"));
    let panels = [];
    try { panels = cs.investigate(values, lastResult) || []; } catch (e) { panels = []; }
    const tabs = h("div", "fault-tabs");
    const body = h("div", "fault-tabbody");
    const show = (i) => {
      [...tabs.children].forEach((b, k) => b.setAttribute("aria-selected", String(k === i)));
      const p = panels[i];
      body.replaceChildren();
      if (!p) return;
      body.append(h("div", "fault-panel-t", p.title || p.tab));
      const tb = h("table");
      (p.rows || []).forEach((r, k) => { const tr = h("tr"); r.forEach((c) => tr.append(h(k === 0 ? "th" : "td", null, String(c)))); tb.append(tr); });
      body.append(tb);
      if (p.note) body.append(h("p", "muted", p.note));
    };
    panels.forEach((p, i) => { const b = h("button", "fault-tab", p.tab); b.type = "button"; b.addEventListener("click", () => show(i)); tabs.append(b); });
    inv.append(tabs, body);
    show(0);
  };
  paintInv();

  // ヒント(弱い順に 1 つずつ)
  const hints = h("div", "fault-hints");
  let shown = 0;
  const hintBtn = h("button", "ap-btn", "ヒントを見る");
  hintBtn.type = "button";
  const hintList = h("ol");
  hintBtn.addEventListener("click", () => {
    if (shown < (cs.hints || []).length) hintList.append(h("li", null, cs.hints[shown++]));
    if (shown >= (cs.hints || []).length) hintBtn.disabled = true;
  });
  hints.append(hintBtn, hintList);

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
    if (r.errors) {
      const e = h("div", "lab-errors");
      e.append(h("b", null, "設定を確認してください"));
      const ul2 = h("ul");
      r.errors.forEach((x) => ul2.append(h("li", null, x)));
      e.append(ul2);
      out.append(e);
      return;
    }
    lastResult = r.result;
    paintInv();
    const sc = cs.score(values, r.result, cs.broken);
    const card = h("div", "fault-score " + (sc.pass ? "ok" : "ng"));
    card.append(h("b", null, `${sc.total} 点 — ${sc.pass ? "合格" : "不合格"}`));
    const tb = h("table");
    (sc.items || []).forEach((it) => { const tr = h("tr"); tr.append(h("td", null, it.label), h("td", null, `${it.got} / ${it.max}`), h("td", null, it.note || "")); tb.append(tr); });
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
