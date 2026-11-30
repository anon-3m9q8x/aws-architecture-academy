// engine/sim-engine.js — 教育用シミュレーションの共通エンジン(仕様書 P4-01)
// 仮想時刻・イベントキュー・決定的実行。実際の AWS API は呼ばない。乱数は seed 付きの mulberry32 だけを使う。
// 依存なしの ES モジュール。ブラウザと Node の両方で動く。

/** seed 付き疑似乱数(0 以上 1 未満)。同じ seed なら同じ列 */
export function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * シミュレーションを作る。
 *  handlers: { [eventType]: (sim, event) => void } — イベントを処理し、state を変え、log / metric / trace / schedule を呼ぶ
 *  state: 初期状態(深いコピーをして使う)
 */
export function createSim({ seed = 1, state = {}, handlers = {} } = {}) {
  const queue = []; // { t, seq, ev }
  let seq = 0;
  const sim = {
    seed,
    time: 0,
    rand: mulberry32(seed),
    state: JSON.parse(JSON.stringify(state)),
    logs: [],      // { t, level: "info"|"warn"|"error", source, msg }
    metrics: {},   // 最新値
    series: [],    // { t, key, value } 時系列
    trace: [],     // 描画用の通信・処理イベント { t, from, to, kind, label, ok, note }
    handled: 0,
    /** delay ミリ秒後(仮想時刻)にイベントを積む。同時刻は積んだ順 */
    schedule(delay, ev) { queue.push({ t: sim.time + Math.max(0, delay), seq: seq++, ev }); },
    log(level, source, msg) { sim.logs.push({ t: sim.time, level, source, msg }); },
    metric(key, value) { sim.metrics[key] = value; sim.series.push({ t: sim.time, key, value }); },
    emit(item) { sim.trace.push({ t: sim.time, ok: true, ...item }); },
    /** until(仮想ミリ秒)まで、または maxEvents 件までイベントを処理する */
    run(until = Infinity, maxEvents = 10000) {
      while (queue.length && sim.handled < maxEvents) {
        queue.sort((a, b) => a.t - b.t || a.seq - b.seq);
        if (queue[0].t > until) break;
        const { t, ev } = queue.shift();
        sim.time = t;
        const h = handlers[ev.type];
        if (!h) throw new Error(`未定義のイベント: ${ev.type}`);
        h(sim, ev);
        sim.handled++;
      }
      if (until !== Infinity && sim.time < until) sim.time = until;
      return sim;
    },
    pending() { return queue.length; },
  };
  return sim;
}

/** 設定値の検証(P4-02)。params 定義に対して型・範囲・選択肢を確認し、理由付きのエラー一覧を返す */
export function validateParams(defs, values) {
  const errs = [];
  for (const d of defs) {
    const v = values[d.key];
    if (v == null || v === "") { if (d.required !== false) errs.push(`${d.label}: 値を入力してください`); continue; }
    if (d.type === "number" || d.type === "int") {
      const n = Number(v);
      if (!Number.isFinite(n)) errs.push(`${d.label}: 数値で入力してください`);
      else {
        if (d.type === "int" && !Number.isInteger(n)) errs.push(`${d.label}: 整数で入力してください`);
        if (d.min != null && n < d.min) errs.push(`${d.label}: ${d.min} 以上にしてください`);
        if (d.max != null && n > d.max) errs.push(`${d.label}: ${d.max} 以下にしてください`);
      }
    } else if (d.type === "select" && !(d.options || []).some((o) => (o.value ?? o) === v)) errs.push(`${d.label}: 選択肢から選んでください`);
    else if (d.type === "cidr" && !parseCidr(v)) errs.push(`${d.label}: CIDR(例 10.0.0.0/16)の形式で入力してください`);
  }
  return errs;
}

/** "10.0.1.0/24" → { net, bits } / 不正なら null */
export function parseCidr(s) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/.exec(String(s).trim());
  if (!m) return null;
  const o = m.slice(1, 5).map(Number);
  const bits = +m[5];
  if (o.some((x) => x > 255) || bits > 32) return null;
  const ip = ((o[0] << 24) | (o[1] << 16) | (o[2] << 8) | o[3]) >>> 0;
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return { net: (ip & mask) >>> 0, bits, mask };
}
/** "10.0.1.5" → 数値 / 不正なら null */
export function parseIp(s) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(s).trim());
  if (!m) return null;
  const o = m.slice(1, 5).map(Number);
  if (o.some((x) => x > 255)) return null;
  return ((o[0] << 24) | (o[1] << 16) | (o[2] << 8) | o[3]) >>> 0;
}
export function cidrContains(cidr, ip) {
  const c = typeof cidr === "string" ? parseCidr(cidr) : cidr;
  const i = typeof ip === "string" ? parseIp(ip) : ip;
  return !!c && i != null && ((i & c.mask) >>> 0) === c.net;
}
