// 内部ビュー: サービス内部の論理モデルを internal 操作列から決定的に計算して描画する。
// 仕様: data/scenes/SCHEMA.md「4. 内部ビュー」。タイマー・乱数・副作用なし(computeInternal)。
export const INTERNAL_KINDS = ["queue", "cache", "capacity", "replication", "iam", "route", "workflow"];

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

// ---- iam: ポリシー評価 ----
// 評価順: 明示的 Deny → SCP・権限境界・セッションポリシー(Allow が必要) → アイデンティティ / リソースの Allow → 暗黙の拒否
const IAM_GUARDS = ["scp", "boundary", "session"];
export function evaluateIam(checks) {
  const list = Array.isArray(checks) ? checks : [];
  if (list.some((c) => c.effect === "deny")) return "explicitDeny";
  for (const t of IAM_GUARDS) {
    const g = list.filter((c) => c.type === t);
    if (g.length && !g.some((c) => c.effect === "allow")) return "implicitDeny";
  }
  if (list.some((c) => (c.type === "identity" || c.type === "resource") && c.effect === "allow")) return "allow";
  return "implicitDeny";
}

function computeIam(ops) {
  const s = { request: null, checks: [], decision: null, computed: "implicitDeny", credentials: [], log: [] };
  for (const op of ops) {
    switch (op.op) {
      case "request":
        s.request = { principal: op.principal ?? "", action: op.action ?? "", resource: op.resource ?? "" };
        s.checks = []; s.decision = null;
        s.log.push(`request ${op.principal} → ${op.action} on ${op.resource}`);
        break;
      case "check": {
        const effect = ["allow", "deny"].includes(op.effect) ? op.effect : "none";
        const c = { policy: op.policy ?? "", type: op.type || "identity", effect, reason: op.reason || "" };
        const i = s.checks.findIndex((x) => x.policy === c.policy);
        if (i >= 0) s.checks[i] = c; else s.checks.push(c);
        s.log.push(`check ${c.policy} (${c.type}): ${effect}`);
        break;
      }
      case "decide":
        s.decision = ["allow", "implicitDeny", "explicitDeny"].includes(op.result) ? op.result : evaluateIam(s.checks);
        s.log.push(`decide: ${s.decision}`);
        break;
      case "assume":
        s.credentials.push({ role: op.role ?? "", expires: op.expires ?? "" });
        s.log.push(`assume ${op.role}: 一時認証情報を発行`);
        break;
      default:
        s.log.push(`未知の操作 ${op.op}`);
    }
  }
  s.computed = evaluateIam(s.checks);
  return s;
}

// ---- route: 経路選択(最長一致) ----
export function parseIPv4(ip) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(ip ?? "").trim());
  if (!m) return null;
  const p = m.slice(1).map(Number);
  if (p.some((n) => n > 255)) return null;
  return (((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3]) >>> 0;
}
export function parseCidr(cidr) {
  const [ip, len = "32"] = String(cidr ?? "").trim().split("/");
  const base = parseIPv4(ip);
  const prefix = Number(len);
  if (base == null || !/^\d{1,2}$/.test(len) || prefix > 32) return null;
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return { base: (base & mask) >>> 0, prefix, mask };
}
export function cidrContains(cidr, ip) {
  const c = typeof cidr === "string" ? parseCidr(cidr) : cidr;
  const a = parseIPv4(ip);
  if (!c || a == null) return false;
  return ((a & c.mask) >>> 0) === c.base;
}

function computeRoute(ops) {
  const s = { tables: {}, lookup: null, nat: [], packet: { state: "idle", target: null, reason: "" }, log: [] };
  for (const op of ops) {
    switch (op.op) {
      case "table":
        s.tables[op.id] = (Array.isArray(op.routes) ? op.routes : []).map((r) => ({ dest: r.dest, target: r.target }));
        s.log.push(`table ${op.id}: ルート ${s.tables[op.id].length} 件`);
        break;
      case "lookup": {
        const routes = s.tables[op.table] || [];
        const rows = routes.map((r) => {
          const c = parseCidr(r.dest);
          return { dest: r.dest, target: r.target, prefix: c ? c.prefix : -1, match: !!c && cidrContains(c, op.dest), valid: !!c };
        });
        let best = -1;
        rows.forEach((r, i) => { if (r.match && (best < 0 || r.prefix > rows[best].prefix)) best = i; });
        rows.forEach((r, i) => { r.result = i === best ? "best" : r.match ? "shorter" : "nomatch"; });
        s.lookup = { table: op.table, dest: op.dest, rows, best: best >= 0 ? { ...rows[best] } : null };
        s.packet = { state: best >= 0 ? "routed" : "noroute", target: best >= 0 ? rows[best].target : null, reason: best >= 0 ? "" : "一致するルートなし" };
        s.log.push(best >= 0 ? `lookup ${op.dest}: ${rows[best].dest} (/${rows[best].prefix}) → ${rows[best].target}` : `lookup ${op.dest}: 一致なし`);
        break;
      }
      case "nat":
        s.nat.push({ from: op.from ?? "", to: op.to ?? "" });
        s.log.push(`nat ${op.from} → ${op.to}: 送信元を変換`);
        break;
      case "forward":
        s.packet = { state: "forwarded", target: op.target ?? s.packet.target, reason: "" };
        s.log.push(`forward → ${s.packet.target}`);
        break;
      case "drop":
        s.packet = { state: "dropped", target: s.packet.target, reason: op.reason || "" };
        s.log.push(`drop: ${op.reason || "理由不明"}`);
        break;
      default:
        s.log.push(`未知の操作 ${op.op}`);
    }
  }
  return s;
}

// ---- workflow: Step Functions ----
const normStatus = (v) => { const t = String(v || "").toLowerCase(); return t === "failed" ? "Failed" : t === "succeeded" || t === "success" ? "Succeeded" : t === "aborted" ? "Aborted" : t === "timedout" || t === "timed_out" ? "TimedOut" : "Succeeded"; };

function computeWorkflow(ops) {
  const s = { execution: null, status: "NotStarted", states: [], current: null, log: [] };
  const get = (name, type) => {
    let st = s.states.find((x) => x.name === name);
    if (!st) { st = { name, type: type || "Task", status: "pending", retries: 0, error: "", next: null, choice: null, branches: [] }; s.states.push(st); }
    if (type) st.type = type;
    return st;
  };
  for (const op of ops) {
    switch (op.op) {
      case "start":
        s.execution = op.execution ?? ""; s.status = "Running";
        s.log.push(`start ${op.execution}: 実行開始`);
        break;
      case "enter": {
        const st = get(op.state, op.type); st.status = "running"; s.current = st.name;
        if (s.status === "NotStarted") s.status = "Running";
        s.log.push(`enter ${op.state} (${st.type})`);
        break;
      }
      case "succeed": { const st = get(op.state); st.status = "succeeded"; s.log.push(`succeed ${op.state}`); break; }
      case "fail": { const st = get(op.state); st.status = "failed"; st.error = op.error || ""; s.log.push(`fail ${op.state}: ${op.error || "エラー"}`); break; }
      case "retry": {
        const st = get(op.state);
        st.retries = op.attempt != null ? Number(op.attempt) : st.retries + 1;
        st.status = "retrying"; s.current = st.name;
        s.log.push(`retry ${op.state}: 再試行 ${st.retries} 回目`);
        break;
      }
      case "catch": {
        const st = get(op.state); st.status = "caught"; st.next = op.next ?? null;
        s.log.push(`catch ${op.state} → ${op.next}`);
        break;
      }
      case "branch": { const st = get(op.state, "Choice"); st.choice = op.choice ?? null; s.log.push(`branch ${op.state} → ${op.choice}`); break; }
      case "parallel": {
        const st = get(op.state, "Parallel"); st.branches = (Array.isArray(op.branches) ? op.branches : []).map(String);
        s.log.push(`parallel ${op.state}: ブランチ ${st.branches.length} 本を同時実行`);
        break;
      }
      case "end":
        s.status = normStatus(op.status); s.current = null;
        s.log.push(`end: ${s.status}`);
        break;
      default:
        s.log.push(`未知の操作 ${op.op}`);
    }
  }
  return s;
}

const COMPUTERS = { queue: computeQueue, cache: computeCache, capacity: computeCapacity, replication: computeReplication, iam: computeIam, route: computeRoute, workflow: computeWorkflow };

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
  } else if (kind === "iam") {
    cmp("request", p.request, next.request);
    const a = Object.fromEntries(p.checks.map((c) => [c.policy, c]));
    for (const c of next.checks) cmp(`check:${c.policy}`, a[c.policy], c);
    cmp("decision", p.decision, next.decision);
    next.credentials.forEach((c, i) => cmp(`cred:${i}`, p.credentials[i], c));
  } else if (kind === "route") {
    for (const id of Object.keys(next.tables)) cmp(`table:${id}`, p.tables[id], next.tables[id]);
    cmp("lookup", p.lookup, next.lookup);
    next.nat.forEach((n, i) => cmp(`nat:${i}`, p.nat[i], n));
    cmp("packet", p.packet, next.packet);
  } else if (kind === "workflow") {
    const a = Object.fromEntries(p.states.map((x) => [x.name, x]));
    for (const x of next.states) cmp(x.name, a[x.name], x);
    if (p.status !== next.status) out.add("status");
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

const IAM_TYPE = { identity: ["👤", "アイデンティティ"], resource: ["📦", "リソース"], scp: ["🏢", "SCP"], boundary: ["🧱", "権限境界"], session: ["⏱", "セッション"], trust: ["🤝", "信頼ポリシー"] };
const IAM_EFFECT = { allow: "Allow", deny: "Deny", none: "該当なし" };
const IAM_RESULT = { allow: ["許可", "Allow"], implicitDeny: ["暗黙の拒否", "Implicit Deny"], explicitDeny: ["明示的な拒否", "Explicit Deny"] };

function renderIam(s, ch) {
  const r = s.request;
  const req = r ? `<dl class="iv-req${hl(ch, "request")}">
      <div><dt>誰が</dt><dd class="iv-mono">${esc(r.principal)}</dd></div>
      <div><dt>何を</dt><dd class="iv-mono">${esc(r.action)}</dd></div>
      <div><dt>どこに</dt><dd class="iv-mono">${esc(r.resource)}</dd></div></dl>` : `<p class="iv-empty">リクエストなし</p>`;
  const checks = s.checks.map((c) => {
    const [icon, tname] = IAM_TYPE[c.type] || ["📄", c.type];
    return `<li class="iv-pol iv-eff-${c.effect}${hl(ch, `check:${c.policy}`)}">
      <span class="iv-pol-icon" aria-hidden="true">${icon}</span>
      <span class="iv-pol-body"><span class="iv-mono iv-pol-name">${esc(c.policy)}</span> <span class="iv-chip-meta">${esc(tname)}</span>
      ${c.reason ? `<span class="iv-note iv-block">${esc(c.reason)}</span>` : ""}</span>
      <span class="iv-badge">${esc(IAM_EFFECT[c.effect])}</span></li>`;
  }).join("");
  const d = s.decision;
  const verdict = d ? `<div class="iv-verdict iv-v-${d}${hl(ch, "decision")}" role="status"><span class="iv-verdict-label">${esc(IAM_RESULT[d][0])}</span><span class="iv-mono">${esc(IAM_RESULT[d][1])}</span></div>`
    : `<div class="iv-verdict iv-v-pending">評価中…</div>`;
  const creds = s.credentials.map((c, i) => `<li class="iv-cred${hl(ch, `cred:${i}`)}"><span class="iv-chip-meta">STS 一時認証情報</span>
      <span class="iv-mono iv-chip-id">${esc(c.role)}</span><span class="iv-chip-meta">有効期限 ${esc(c.expires || "-")}</span></li>`).join("");
  return `<div class="iv-iam">
    ${req}
    <h4>評価したポリシー <small>${s.checks.length} 件</small></h4>
    ${checks ? `<ul class="iv-pols">${checks}</ul>` : `<p class="iv-empty">まだ評価していない</p>`}
    ${verdict}
    ${creds ? `<h4>一時認証情報</h4><ul class="iv-creds">${creds}</ul>` : ""}
    <ol class="iv-legend iv-order"><li>明示的な Deny があれば拒否(最優先)</li><li>SCP・権限境界・セッションポリシーが Allow しなければ拒否</li><li>アイデンティティ / リソースポリシーの Allow で許可</li><li>どれも無ければ暗黙の拒否</li></ol>
  </div>`;
}

const PACKET = { idle: "未処理", routed: "経路決定", noroute: "経路なし", forwarded: "転送", dropped: "破棄" };
function renderRoute(s, ch) {
  const L = s.lookup;
  const tables = Object.entries(s.tables).map(([id, routes]) => {
    const isL = L && L.table === id;
    const rows = routes.map((r, i) => {
      const res = isL ? L.rows[i].result : "";
      const lab = res === "best" ? "最長一致" : res === "shorter" ? "一致したが短い" : isL ? "不一致" : "";
      return `<tr class="${res ? `iv-r-${res}` : ""}"><td class="iv-mono iv-nowrap">${esc(r.dest)}</td><td class="iv-mono">${esc(r.target)}</td>${isL ? `<td>${lab ? `<span class="iv-badge">${lab}</span>` : ""}</td>` : ""}</tr>`;
    }).join("");
    return `<section class="iv-rt${hl(ch, `table:${id}`)}${isL ? hl(ch, "lookup") : ""}"><h4>ルートテーブル <span class="iv-mono">${esc(id)}</span>${isL ? ` <small>宛先 <strong class="iv-mono">${esc(L.dest)}</strong></small>` : ""}</h4>
      <div class="iv-table-wrap"><table class="iv-table"><thead><tr><th>宛先 CIDR</th><th>ターゲット</th>${isL ? "<th>判定</th>" : ""}</tr></thead>
      <tbody>${rows || `<tr><td colspan="3" class="iv-empty">ルートなし</td></tr>`}</tbody></table></div></section>`;
  }).join("");
  const nat = s.nat.map((n, i) => `<li class="iv-copy iv-sync${hl(ch, `nat:${i}`)}"><span class="iv-badge">NAT</span><span class="iv-mono">${esc(n.from)}</span><span class="iv-arrow" aria-hidden="true"></span><span class="iv-mono">${esc(n.to)}</span></li>`).join("");
  const pk = s.packet;
  return `<div class="iv-route">
    ${tables || `<p class="iv-empty">ルートテーブルなし</p>`}
    ${L && L.best ? `<p class="iv-stat">選ばれたルート <strong class="iv-mono">${esc(L.best.dest)}</strong>(/${L.best.prefix}) → <strong class="iv-mono">${esc(L.best.target)}</strong></p>` : ""}
    ${nat ? `<h4>送信元アドレス変換</h4><ul class="iv-copies">${nat}</ul>` : ""}
    <p class="iv-packet iv-p-${pk.state}${hl(ch, "packet")}"><span class="iv-badge">${esc(PACKET[pk.state])}</span>
      ${pk.target && pk.state !== "dropped" ? ` <span class="iv-mono">→ ${esc(pk.target)}</span>` : ""}${pk.reason ? ` <span class="iv-note">理由: ${esc(pk.reason)}</span>` : ""}</p>
    <p class="iv-legend">宛先に一致するルートのうちプレフィックス長が最大(最も具体的)なものが選ばれる</p>
  </div>`;
}

const WF_STATE = { pending: "未実行", running: "実行中", succeeded: "成功", failed: "失敗", retrying: "再試行中", caught: "Catch" };
const WF_EXEC = { NotStarted: "未開始", Running: "実行中", Succeeded: "成功", Failed: "失敗", Aborted: "中止", TimedOut: "タイムアウト" };
function renderWorkflow(s, ch) {
  const items = s.states.map((x) => `<li class="iv-st iv-st-${x.status}${s.current === x.name ? " iv-current" : ""}${hl(ch, x.name)}">
    <span class="iv-st-head"><span class="iv-mono iv-chip-id">${esc(x.name)}</span><span class="iv-chip-meta">${esc(x.type)}</span><span class="iv-badge">${esc(WF_STATE[x.status] || x.status)}</span></span>
    ${x.retries ? `<span class="iv-chip-meta">再試行 ${x.retries} 回</span>` : ""}
    ${x.error ? `<span class="iv-note">エラー: <span class="iv-mono">${esc(x.error)}</span></span>` : ""}
    ${x.next ? `<span class="iv-note">Catch → <strong class="iv-mono">${esc(x.next)}</strong></span>` : ""}
    ${x.choice ? `<span class="iv-note">選ばれた分岐 → <strong class="iv-mono">${esc(x.choice)}</strong></span>` : ""}
    ${x.branches.length ? `<span class="iv-branches">${x.branches.map((b) => `<span class="iv-branch iv-mono">${esc(b)}</span>`).join("")}</span>` : ""}</li>`).join("");
  return `<div class="iv-wf">
    <p class="iv-exec iv-x-${s.status}${hl(ch, "status")}">実行 <span class="iv-mono">${esc(s.execution || "-")}</span> <span class="iv-badge">${esc(s.status)}</span> <span class="iv-chip-meta">${esc(WF_EXEC[s.status] || "")}</span></p>
    ${items ? `<ol class="iv-states">${items}</ol>` : `<p class="iv-empty">ステートなし</p>`}</div>`;
}

const RENDERERS = { queue: renderQueue, cache: renderCache, capacity: renderCapacity, replication: renderReplication, iam: renderIam, route: renderRoute, workflow: renderWorkflow };
const DEFAULT_TITLE = { queue: "キューの中身", cache: "キャッシュの中身", capacity: "Auto Scaling の容量", replication: "DB の複製と役割", iam: "IAM ポリシー評価", route: "経路選択(ルートテーブル)", workflow: "Step Functions の実行" };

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
