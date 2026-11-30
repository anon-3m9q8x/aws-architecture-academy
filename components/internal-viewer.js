// 内部ビュー: サービス内部の論理モデルを internal 操作列から決定的に計算して描画する。
// 仕様: data/scenes/SCHEMA.md「4. 内部ビュー」。タイマー・乱数・副作用なし(computeInternal)。
export const INTERNAL_KINDS = ["queue", "cache", "capacity", "replication"];

const clone = (v) => JSON.parse(JSON.stringify(v));

function computeQueue(ops) {
  const s = { messages: [], dlq: [], log: [] };
  const find = (id) => s.messages.find((m) => m.id === id);
  const deliver = (m, note) => {
    m.receiveCount += 1;
    m.state = "inflight";
    m.handle = `rh-${m.id}-${m.receiveCount}`;
    m.note = note;
  };
  for (const op of ops) {
    const id = op.id;
    let m = id == null ? null : find(id);
    switch (op.op) {
      case "send":
        if (!m) s.messages.push({ id, state: "visible", receiveCount: 0, handle: null, note: "" });
        s.log.push(`send ${id}: キューに保持(可視)`);
        break;
      case "receive":
        if (!m || m.state === "deleted") { s.log.push(`receive ${id}: 対象なし`); break; }
        deliver(m, "");
        s.log.push(`receive ${id}: 受信 ${m.receiveCount} 回目・不可視(キューには残る)`);
        break;
      case "duplicate":
        if (!m) { s.log.push(`duplicate ${id}: 対象なし`); break; }
        deliver(m, "重複配信");
        s.log.push(`duplicate ${id}: 同じメッセージが再配信(受信 ${m.receiveCount} 回目)`);
        break;
      case "timeout":
        if (!m) { s.log.push(`timeout ${id}: 対象なし`); break; }
        if (m.state === "inflight") { m.state = "visible"; m.handle = null; m.note = "再可視化"; }
        s.log.push(`timeout ${id}: 可視性タイムアウト → 再び可視`);
        break;
      case "delete":
        if (!m) { s.log.push(`delete ${id}: 対象なし`); break; }
        m.state = "deleted"; m.handle = null; m.note = "";
        s.log.push(`delete ${id}: 削除`);
        break;
      case "toDlq":
        if (!m) { s.log.push(`toDlq ${id}: 対象なし`); break; }
        s.messages = s.messages.filter((x) => x !== m);
        m.state = "dlq"; m.handle = null; m.note = `受信 ${m.receiveCount} 回で移動`;
        s.dlq.push(m);
        s.log.push(`toDlq ${id}: デッドレターキューへ移動`);
        break;
      default:
        s.log.push(`未知の操作 ${op.op}`);
    }
  }
  return s;
}

function computeCache(ops) {
  const s = { entries: [], originRequests: 0, log: [] };
  const get = (key) => {
    let e = s.entries.find((x) => x.key === key);
    if (!e) { e = { key, state: "empty", ttl: null, hits: 0, note: "" }; s.entries.push(e); }
    return e;
  };
  for (const op of ops) {
    const e = get(op.key);
    switch (op.op) {
      case "miss":
        s.originRequests += 1; e.note = "MISS";
        s.log.push(`miss ${op.key}: オリジンへ取得`);
        break;
      case "store":
        e.state = "fresh"; if (op.ttl != null) e.ttl = op.ttl; e.note = "";
        s.log.push(`store ${op.key}: 保存 (TTL ${e.ttl ?? "-"})`);
        break;
      case "hit":
        e.hits += 1; e.note = "HIT";
        s.log.push(`hit ${op.key}: キャッシュから応答(オリジン不要)`);
        break;
      case "expire":
        e.state = "stale"; e.note = "TTL 切れ";
        s.log.push(`expire ${op.key}: TTL 切れ → stale`);
        break;
      case "revalidate":
        s.originRequests += 1; e.state = "fresh"; e.note = "304 (本体転送なし)";
        s.log.push(`revalidate ${op.key}: 条件付きリクエスト → 304、本体は転送しない`);
        break;
      case "invalidateStart":
        e.state = "invalidating"; e.note = "完了待ち";
        s.log.push(`invalidateStart ${op.key}: 無効化を開始(完了まで時間がかかる)`);
        break;
      case "invalidateDone":
        e.state = "empty"; e.note = "無効化完了";
        s.log.push(`invalidateDone ${op.key}: 無効化完了 → 空`);
        break;
      default:
        s.log.push(`未知の操作 ${op.op}`);
    }
  }
  return s;
}

function computeCapacity(ops) {
  const s = { min: 0, max: 0, desired: 0, instances: [], log: [] };
  const get = (id) => {
    let i = s.instances.find((x) => x.id === id);
    if (!i) { i = { id, state: "pending" }; s.instances.push(i); }
    return i;
  };
  for (const op of ops) {
    switch (op.op) {
      case "set":
        for (const k of ["min", "max", "desired"]) if (op[k] != null) s[k] = op[k];
        s.log.push(`set min=${s.min} desired=${s.desired} max=${s.max}`);
        break;
      case "launch": get(op.id).state = "pending"; s.log.push(`launch ${op.id}: 起動中`); break;
      case "inService": get(op.id).state = "inservice"; s.log.push(`inService ${op.id}: 稼働`); break;
      case "terminate": get(op.id).state = "terminating"; s.log.push(`terminate ${op.id}: 終了処理中`); break;
      case "remove": get(op.id).state = "removed"; s.log.push(`remove ${op.id}: 削除済み`); break;
      default: s.log.push(`未知の操作 ${op.op}`);
    }
  }
  s.running = s.instances.filter((i) => i.state === "pending" || i.state === "inservice").length;
  s.inService = s.instances.filter((i) => i.state === "inservice").length;
  s.gap = s.desired - s.running;
  s.atMax = s.max > 0 && (s.desired >= s.max || s.running >= s.max);
  return s;
}

function computeReplication(ops) {
  const s = { nodes: {}, copies: [], dns: {}, writes: 0, log: [] };
  const node = (id) => (s.nodes[id] ||= { role: "replica", failed: false, writes: 0 });
  for (const op of ops) {
    switch (op.op) {
      case "write": {
        const n = node(op.target);
        if (n.failed) { s.log.push(`write ${op.target}: 失敗(ノード障害)`); break; }
        n.writes += 1; s.writes += 1;
        s.log.push(`write ${op.target}: 書き込み`);
        break;
      }
      case "copy": {
        node(op.from); node(op.to);
        const sync = op.sync === true;
        const c = s.copies.find((x) => x.from === op.from && x.to === op.to);
        if (c) c.sync = sync; else s.copies.push({ from: op.from, to: op.to, sync });
        s.log.push(`copy ${op.from} → ${op.to} (${sync ? "同期" : "非同期"})`);
        break;
      }
      case "role": node(op.node).role = op.role; s.log.push(`role ${op.node} = ${op.role}`); break;
      case "fail": node(op.node).failed = true; s.log.push(`fail ${op.node}: 障害`); break;
      case "recover": node(op.node).failed = false; s.log.push(`recover ${op.node}: 復旧`); break;
      case "dns": s.dns[op.name] = op.to; if (op.to != null) node(op.to); s.log.push(`dns ${op.name} → ${op.to}`); break;
      default: s.log.push(`未知の操作 ${op.op}`);
    }
  }
  return s;
}

const COMPUTERS = { queue: computeQueue, cache: computeCache, capacity: computeCapacity, replication: computeReplication };

export function computeInternal(kind, ops) {
  const fn = COMPUTERS[kind];
  if (!fn) throw new Error(`unknown internal kind: ${kind}`);
  return fn(clone(Array.isArray(ops) ? ops.filter(Boolean) : []));
}

// 2 つのスナップショットで変わった項目 id を返す(changed 用の補助)
export function diffInternal(kind, prev, next) {
  const out = new Set();
  if (!next) return out;
  const cmp = (id, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) out.add(id); };
  const p = prev || computeInternal(kind, []);
  if (kind === "queue") {
    const all = (s) => Object.fromEntries([...s.messages, ...s.dlq].map((m) => [m.id, m]));
    const a = all(p), b = all(next);
    for (const id of Object.keys(b)) cmp(id, a[id], b[id]);
  } else if (kind === "cache") {
    const a = Object.fromEntries(p.entries.map((e) => [e.key, e]));
    for (const e of next.entries) cmp(e.key, a[e.key], e);
    if (p.originRequests !== next.originRequests) out.add("originRequests");
  } else if (kind === "capacity") {
    for (const k of ["min", "max", "desired"]) if (p[k] !== next[k]) out.add(k);
    const a = Object.fromEntries(p.instances.map((i) => [i.id, i]));
    for (const i of next.instances) cmp(i.id, a[i.id], i);
  } else if (kind === "replication") {
    for (const id of Object.keys(next.nodes)) cmp(id, p.nodes[id], next.nodes[id]);
    const a = Object.fromEntries(p.copies.map((c) => [`${c.from}>${c.to}`, c]));
    for (const c of next.copies) cmp(`${c.from}>${c.to}`, a[`${c.from}>${c.to}`], c);
    for (const n of Object.keys(next.dns)) cmp(`dns:${n}`, p.dns[n], next.dns[n]);
  }
  return out;
}

// ---- 描画 ----
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const LABEL = {
  visible: "可視", inflight: "処理中(不可視)", deleted: "削除済み", dlq: "DLQ",
  fresh: "有効", stale: "期限切れ", invalidating: "無効化中", empty: "空",
  pending: "起動中", inservice: "稼働", terminating: "終了中", removed: "削除済み",
};
const hl = (changed, id) => (changed && changed.has(id) ? " iv-changed" : "");

function renderQueue(s, ch) {
  const chip = (m) => `<li class="iv-chip iv-q-${m.state}${hl(ch, m.id)}">
    <span class="iv-chip-id">${esc(m.id)}</span>
    <span class="iv-badge">${esc(LABEL[m.state])}</span>
    <span class="iv-chip-meta">受信 ${m.receiveCount} 回</span>
    ${m.handle ? `<span class="iv-chip-meta iv-mono">${esc(m.handle)}</span>` : ""}
    ${m.note ? `<span class="iv-note">${esc(m.note)}</span>` : ""}</li>`;
  const visible = s.messages.filter((m) => m.state !== "deleted").length;
  return `<div class="iv-queue">
    <section class="iv-zone"><h4>キュー <small>保持 ${visible} 件</small></h4>
      ${s.messages.length ? `<ul class="iv-chips">${s.messages.map(chip).join("")}</ul>` : `<p class="iv-empty">メッセージなし</p>`}</section>
    <section class="iv-zone iv-zone-dlq"><h4>DLQ <small>${s.dlq.length} 件</small></h4>
      ${s.dlq.length ? `<ul class="iv-chips">${s.dlq.map(chip).join("")}</ul>` : `<p class="iv-empty">空</p>`}</section>
  </div>`;
}

function renderCache(s, ch) {
  const rows = s.entries.map((e) => `<tr class="iv-c-${e.state}${hl(ch, e.key)}">
    <td class="iv-mono">${esc(e.key)}</td>
    <td><span class="iv-badge">${esc(LABEL[e.state])}</span>${e.note ? ` <span class="iv-note">${esc(e.note)}</span>` : ""}</td>
    <td class="iv-nowrap">${e.ttl == null ? "-" : esc(e.ttl) + "s"}</td><td>${e.hits}</td></tr>`).join("");
  return `<div class="iv-cache">
    <div class="iv-table-wrap"><table class="iv-table"><thead><tr><th>キー</th><th>状態</th><th>TTL</th><th>HIT</th></tr></thead>
    <tbody>${rows || `<tr><td colspan="4" class="iv-empty">エントリなし</td></tr>`}</tbody></table></div>
    <p class="iv-stat${hl(ch, "originRequests")}">オリジンへのリクエスト <strong>${s.originRequests}</strong> 回</p></div>`;
}

function renderCapacity(s, ch) {
  const scale = Math.max(s.max, s.running, s.desired, 1);
  const pct = (n) => `${Math.min(100, (n / scale) * 100)}%`;
  const edge = (n) => { const r = n / scale; return r > 0.8 ? " iv-edge-r" : r < 0.2 ? " iv-edge-l" : ""; };
  const cells = s.instances.map((i) => `<li class="iv-cell iv-i-${i.state}${hl(ch, i.id)}" title="${esc(i.id)}">
    <span class="iv-mono">${esc(i.id)}</span><span class="iv-badge">${esc(LABEL[i.state])}</span></li>`).join("");
  const gap = s.gap === 0 ? "希望数どおり" : s.gap > 0 ? `あと ${s.gap} 台不足` : `${-s.gap} 台超過`;
  return `<div class="iv-capacity">
    <div class="iv-gauge" role="img" aria-label="min ${s.min} / desired ${s.desired} / max ${s.max} / 実台数 ${s.running}">
      <div class="iv-gauge-fill" style="width:${pct(s.running)}"></div>
      <span class="iv-mark iv-mark-min${hl(ch, "min")}" style="left:${pct(s.min)}">min ${s.min}</span>
      <span class="iv-mark iv-mark-des${edge(s.desired)}${hl(ch, "desired")}" style="left:${pct(s.desired)}">desired ${s.desired}</span>
      <span class="iv-mark iv-mark-max${hl(ch, "max")}" style="left:${pct(s.max)}">max ${s.max}</span>
    </div>
    <p class="iv-stat">起動中+稼働 <strong>${s.running}</strong> 台 / 稼働 <strong>${s.inService}</strong> 台 ・ ${esc(gap)}
      ${s.atMax ? `<span class="iv-limit">上限</span>` : ""}</p>
    ${cells ? `<ul class="iv-cells">${cells}</ul>` : `<p class="iv-empty">インスタンスなし</p>`}</div>`;
}

function renderReplication(s, ch) {
  const nodes = Object.entries(s.nodes).map(([id, n]) => `<li class="iv-node${n.failed ? " iv-failed" : ""} iv-role-${esc(n.role)}${hl(ch, id)}">
    <span class="iv-mono">${esc(id)}</span><span class="iv-badge">${esc(n.role)}</span>
    ${n.failed ? `<span class="iv-badge iv-badge-bad">障害</span>` : ""}<span class="iv-chip-meta">書込 ${n.writes}</span></li>`).join("");
  const copies = s.copies.map((c) => `<li class="iv-copy ${c.sync ? "iv-sync" : "iv-async"}${hl(ch, `${c.from}>${c.to}`)}">
    <span class="iv-mono">${esc(c.from)}</span><span class="iv-arrow" aria-hidden="true"></span><span class="iv-mono">${esc(c.to)}</span>
    <span class="iv-badge">${c.sync ? "同期" : "非同期"}</span></li>`).join("");
  const dns = Object.entries(s.dns).map(([n, t]) => `<li class="iv-dns${hl(ch, `dns:${n}`)}"><span class="iv-mono">${esc(n)}</span> → <strong class="iv-mono">${esc(t)}</strong></li>`).join("");
  return `<div class="iv-repl">
    ${nodes ? `<ul class="iv-nodes">${nodes}</ul>` : `<p class="iv-empty">ノードなし</p>`}
    ${copies ? `<h4>複製</h4><ul class="iv-copies">${copies}</ul>` : ""}
    ${dns ? `<h4>DNS の向き先</h4><ul class="iv-dnslist">${dns}</ul>` : ""}
    <p class="iv-stat">書き込み合計 <strong>${s.writes}</strong> 回</p></div>`;
}

const RENDERERS = { queue: renderQueue, cache: renderCache, capacity: renderCapacity, replication: renderReplication };
const DEFAULT_TITLE = { queue: "キューの中身", cache: "キャッシュの中身", capacity: "Auto Scaling の容量", replication: "DB の複製と役割" };

export function renderInternal(host, kind, snap, { title, changed } = {}) {
  if (!host) return;
  const fn = RENDERERS[kind];
  if (!fn) { host.textContent = ""; return; }
  const ch = changed instanceof Set ? changed : new Set(changed || []);
  const s = snap || computeInternal(kind, []);
  const last = s.log && s.log.length ? s.log[s.log.length - 1] : "";
  host.innerHTML = `<div class="iv-card iv-kind-${kind}">
    <div class="iv-head"><h3>${esc(title || DEFAULT_TITLE[kind])}</h3></div>
    ${fn(s, ch)}
    ${last ? `<p class="iv-last">直近: ${esc(last)}</p>` : ""}
    <p class="iv-disclaimer">論理モデル(AWS の内部実装そのものではありません)</p></div>`;
}
