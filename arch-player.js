// arch-player.js — AWS アーキテクチャ通信アニメーションプレーヤー
// data/aws-animation/*.json 形式(拡張あり)を SVG で再生する。依存なしの ES モジュール。
import { SVC_ICONS } from './data/service-icons.js?v=20261130a';
import { MOTION } from './data/service-motion.js?v=20261130a';
import { STATE_AXES, initialStates } from './arch-adapter.js?v=20261224ver2';
import { computeInternal, renderInternal } from './components/internal-viewer.js?v=20261130g';
const NS = 'http://www.w3.org/2000/svg';
const SPEEDS = [0.5, 1, 1.5, 2];
const MOTIONS = new Set(['spin', 'store', 'query', 'route', 'queue', 'fanout', 'guard', 'watch', 'think']);
// 移動時間の倍率(元データの duration_ms をそのまま使うと 1 区間が長く感じるため少し速める)
const TRAVEL = 0.78;
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const DEF_PACKET = '#ffb347';
const DEF_EDGE = '#ed922b';
const DEF_DUR = 1900;
const NODE_H = 40;
const BADGE = { hit: ['HIT', 'ok'], miss: ['MISS', 'warn'], allow: ['ALLOW', 'ok'], deny: ['DENY', 'bad'], fail: ['FAIL', 'bad'], ok: ['OK', 'ok'], retry: ['RETRY', 'warn'] };
const KIND_LABEL = { alternate_route: '代替経路', association: '関連付け', async: '非同期', replication: 'レプリケーション' };

const el = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) if (attrs[k] != null) n.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(n);
  return n;
};
const h = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const textW = (s, size = 13) => {
  let w = 0;
  for (const ch of String(s)) w += /[　-鿿＀-￯]/.test(ch) ? size : (/[A-Z0-9]/.test(ch) ? size * 0.64 : size * 0.54);
  return w;
};
const splitName = (s) => {
  const words = String(s).split(' ');
  if (words.length < 2) return [s];
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
    const m = Math.max(textW(a), textW(b));
    if (!best || m < best.m) best = { m, lines: [a, b] };
  }
  return best.lines;
};

// カテゴリ(色)ごとの線画アイコン(24×24)
const ICONS = {
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c.8-3.6 3.8-5.5 7.5-5.5s6.7 1.9 7.5 5.5',
  onprem: 'M4 21V5l8-2v18M12 8h8v13M7 8h2M7 12h2M7 16h2M15 12h2M15 16h2M2 21h20',
  violet: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.5 3.6 5.5 3.6 9s-1.1 6.5-3.6 9c-2.5-2.5-3.6-5.5-3.6-9S9.5 5.5 12 3z',
  orange: 'M7 7h10v10H7zM10 10h4v4h-4zM9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4',
  blue: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  green: 'M4 6h16l-1.6 13.2a2 2 0 0 1-2 1.8H7.6a2 2 0 0 1-2-1.8L4 6zM4 6c0-1.7 3.6-3 8-3s8 1.3 8 3',
  red: 'M12 3l8 3v5.5c0 4.7-3.4 8.4-8 9.5-4.6-1.1-8-4.8-8-9.5V6l8-3zM9 12l2 2 4-4',
  pink: 'M3 6h18v12H3zM3 7l9 6 9-6',
  teal: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  slate: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 15H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 9 4.6V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 19.4 9H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 2z',
  sky: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16',
  amber: 'M4 12h14M13 6l6 6-6 6M4 5v14',
  purple: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z',
  lime: 'M5 12a7 7 0 0 1 14 0M8.5 12a3.5 3.5 0 0 1 7 0M12 12v8M9 20h6',
  rose: 'M4 5h16v14H4zM10 9l5 3-5 3V9z',
  cyan: 'M3 5h18v12H3zM8 21h8M12 17v4',
  olive: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .9-3 2s1.3 1.7 3 2 3 .9 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6v12',
  gray: 'M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zM12 12l8-4.5M12 12v9M12 12L4 7.5',
};

export class ArchPlayer {
  constructor(host, opts = {}) {
    this.host = host;
    this.opts = opts;
    this.speed = 1;
    this.playing = false;
    this.stepOnce = false;
    this.idx = 0;
    this.t = 0;
    this.raf = 0;
    this.last = 0;
    this.selected = null;
    this.arch = null;
    this.reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this._build();
  }

  /* ---------- DOM skeleton ---------- */
  _build() {
    const host = this.host;
    host.classList.add('ap-root');
    this.root = host;
    if (!host.hasAttribute('tabindex')) host.tabIndex = 0;
    host.innerHTML = '';
    this.cap = h('div', 'ap-caption');
    this.capHead = h('div', 'ap-cap-head');
    this.capDesc = h('div', 'ap-cap-desc');
    this.cap.append(this.capHead, this.capDesc);
    this.cap.setAttribute('aria-live', 'polite');
    this.stage = h('div', 'ap-stage');
    const head = h('div', 'ap-head');
    const ht = h('div', 'ap-head-t');
    this.titleEl = h('div', 'ap-title');
    ht.append(h('div', 'ap-eyebrow', 'AWS ARCHITECTURE LAB'), this.titleEl);
    this.statusEl = h('span', 'ap-status', 'PAUSED');
    // 表示モード(P3-07)・ズーム・全画面
    const tools = h('div', 'ap-tools');
    const mk = (txt, title, cls = '') => { const b = h('button', 'ap-tool ' + cls, txt); b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); tools.append(b); return b; };
    this.btnZoomIn = mk('＋', '拡大');
    this.btnZoomOut = mk('－', '縮小');
    this.btnFit = mk('⤢', '全体を表示');
    this.btnFull = mk('⛶', '全画面表示');
    this.modeBtns = [['metrics', '数値'], ['internal', '内部'], ['caption', '説明']].map(([k, t]) => {
      const b = mk(t, `${t}の表示を切り替え`, 'ap-mode');
      b.dataset.mode = k;
      b.setAttribute('aria-pressed', 'true');
      return b;
    });
    head.append(ht, tools, this.statusEl);
    this.headEl = head;
    this.notesEl = h('div', 'ap-notes');
    this.legendEl = h('div', 'ap-legend');

    const bar = h('div', 'ap-controls');
    this.btnPlay = h('button', 'ap-btn ap-btn-primary', '▶ 通信開始');
    this.btnStep = h('button', 'ap-btn', '次の工程');
    this.btnReset = h('button', 'ap-btn ap-btn-icon', '↺');
    this.btnReset.setAttribute('aria-label', '最初に戻す');
    for (const b of [this.btnPlay, this.btnStep, this.btnReset]) b.type = 'button';
    this.btnStep.title = '1ステップ進める (→)';
    this.btnReset.title = '最初に戻す (Home)';
    this.btnPlay.title = '再生 / 一時停止 (Space)';
    const seg = h('select', 'ap-btn ap-speed');
    seg.setAttribute('aria-label', '再生速度');
    for (const sp of SPEEDS) { const o = h('option', null, `${sp}×`); o.value = sp; seg.append(o); }
    this.speedSel = seg;
    this.speedBtns = [];
    this.progress = h('span', 'ap-progress', '0 / 0');
    this.btnList = h('button', 'ap-btn ap-btn-list', '☰ ステップの説明');
    this.btnList.type = 'button';
    bar.append(this.btnPlay, this.btnStep, this.btnReset, seg, this.btnList, this.progress);

    // 各ステップで止めるか(説明をじっくり読むため)
    const hold = h('label', 'ap-hold');
    this.chkHold = h('input');
    this.chkHold.type = 'checkbox';
    try { this.chkHold.checked = localStorage.getItem('aaa.ap.hold') === '1'; } catch (e) { /* noop */ }
    hold.append(this.chkHold, ' 1ステップごとに止める');
    bar.insertBefore(hold, this.progress);

    this.info = h('div', 'ap-info');
    // 図は横幅いっぱいに使う(ステップの説明は図の下の字幕に表示)。
    // ステップは区切りのある進行バーで表し、区切りを押すとそのステップへ移動できる
    const main = h('div', 'ap-main');
    // ステップの説明一覧(開閉できる。閉じると図が横幅いっぱいになる)
    this.listBox = h('div', 'ap-logbox');
    const lh = h('div', 'ap-logbox-head');
    lh.append(h('div', 'ap-sub', 'ステップの説明(押すとそのステップへ)'));
    this.btnListClose = h('button', 'ap-list-close', '✕');
    this.btnListClose.type = 'button';
    this.btnListClose.title = 'ステップの説明を閉じる';
    this.btnListClose.setAttribute('aria-label', 'ステップの説明を閉じる');
    lh.append(this.btnListClose);
    this.listEl = h('ol', 'ap-log');
    this.listBox.append(lh, this.listEl);
    main.append(this.stage, this.listBox);
    this.mainEl = main;
    this.logEl = h('ol', 'ap-segs');
    this.logEl.setAttribute('aria-label', 'ステップ(押すとそのステップへ)');
    const below = h('div', 'ap-below');
    this.ivEl = h('div', 'ap-internal');
    below.append(this.logEl, bar, this.ivEl, this.legendEl, this.notesEl, this.info);

    host.append(head, main, below);

    // listeners
    this._on = [];
    const on = (t, ev, fn) => { t.addEventListener(ev, fn); this._on.push([t, ev, fn]); };
    on(this.btnPlay, 'click', () => this.toggle());
    on(this.btnZoomIn, 'click', () => this._zoom(1 / 1.25));
    on(this.btnZoomOut, 'click', () => this._zoom(1.25));
    on(this.btnFit, 'click', () => this._zoomReset());
    on(this.btnFull, 'click', () => {
      if (document.fullscreenElement) document.exitFullscreen?.();
      else (host.requestFullscreen?.() || Promise.resolve()).catch?.(() => host.classList.toggle('ap-fullfake'));
      if (!host.requestFullscreen) host.classList.toggle('ap-fullfake');
    });
    for (const b of this.modeBtns) on(b, 'click', () => {
      const off = b.getAttribute('aria-pressed') === 'true';
      b.setAttribute('aria-pressed', String(!off));
      host.classList.toggle('ap-hide-' + b.dataset.mode, off);
    });
    // ズーム: Ctrl / ⌘ + ホイール、ドラッグで移動(拡大中のみ)
    on(this.stage, 'wheel', (e) => { if (!(e.ctrlKey || e.metaKey) || !this._vb0) return; e.preventDefault(); this._zoom(e.deltaY > 0 ? 1.12 : 1 / 1.12); });
    let drag = null;
    on(this.stage, 'pointerdown', (e) => { if (!this._vb || !this._zoomed || e.target.closest('.ap-node')) return; drag = { x: e.clientX, y: e.clientY, vb: { ...this._vb } }; this.stage.setPointerCapture?.(e.pointerId); });
    on(this.stage, 'pointermove', (e) => {
      if (!drag || !this.svg) return;
      const r = this.svg.getBoundingClientRect();
      const k = Math.max(drag.vb.w / r.width, drag.vb.h / r.height);
      this._setVb({ ...drag.vb, x: drag.vb.x - (e.clientX - drag.x) * k, y: drag.vb.y - (e.clientY - drag.y) * k });
    });
    on(this.stage, 'pointerup', () => { drag = null; });
    on(this.btnStep, 'click', () => this.step());
    on(this.btnReset, 'click', () => this.reset());
    on(this.chkHold, 'change', () => { try { localStorage.setItem('aaa.ap.hold', this.chkHold.checked ? '1' : '0'); } catch (e) { /* noop */ } });
    const setList = (open) => {
      this.listOpen = open;
      this.listBox.hidden = !open;
      this.mainEl.classList.toggle('ap-list-open', open);
      this.btnList.setAttribute('aria-pressed', String(open));
      this.btnList.textContent = open ? '☰ ステップの説明を閉じる' : '☰ ステップの説明';
      try { localStorage.setItem('aaa.ap.list', open ? '1' : '0'); } catch (e) { /* noop */ }
      if (open) this._markSteps();
    };
    let open0 = false;
    try { open0 = localStorage.getItem('aaa.ap.list') === '1'; } catch (e) { /* noop */ }
    setList(open0);
    on(this.btnList, 'click', () => setList(!this.listOpen));
    on(this.btnListClose, 'click', () => setList(false));
    on(this.listEl, 'click', (e) => {
      const li = e.target.closest && e.target.closest('[data-k]');
      if (!li) return;
      const wasPlaying = this.playing;
      this.pause();
      this.go(+li.dataset.k);
      if (wasPlaying) this.play();
    });
    on(this.logEl, 'click', (e) => {
      const li = e.target.closest && e.target.closest('[data-k]');
      if (!li) return;
      const wasPlaying = this.playing;
      this.pause();
      this.go(+li.dataset.k);
      if (wasPlaying) this.play();
    });
    on(this.speedSel, 'change', () => this.setSpeed(+this.speedSel.value));
    on(host, 'keydown', (e) => {
      if (e.target.closest && e.target.closest('button') && (e.key === ' ' || e.key === 'Enter')) return;
      if (e.target.closest && e.target.closest('.ap-node') && e.key === 'Enter') return;
      const item = e.target.closest && e.target.closest('.ap-log-item');
      if (item && e.key === 'Enter') { e.preventDefault(); item.click(); return; }
      const seg = e.target.closest && e.target.closest('.ap-seg');
      if (seg && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); seg.click(); return; }
      if (e.key === ' ') { e.preventDefault(); this.toggle(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); this.step(); }
      else if (e.key === 'Home') { e.preventDefault(); this.reset(); }
    });
    if (typeof IntersectionObserver === 'function') {
      this.io = new IntersectionObserver((ents) => {
        for (const en of ents) {
          if (!en.isIntersecting && this.playing) this.pause();
          // 画面に入ったら自動で再生を始める(最初の 1 回だけ。読み込み直後に押さなくても動きが見える)
          else if (en.isIntersecting && en.intersectionRatio >= 0.35 && this.opts.autoView && !this._autoDone && !this.reduce && this.idx === 0 && !this.playing && this.steps?.length) {
            this._autoDone = true;
            this.play();
          }
        }
      }, { threshold: [0.05, 0.35] });
      this.io.observe(host);
    }
    this._syncSpeed();
  }

  /* ---------- zoom ---------- */
  _setVb(v) { this._vb = v; this.svg?.setAttribute('viewBox', `${v.x.toFixed(1)} ${v.y.toFixed(1)} ${v.w.toFixed(1)} ${v.h.toFixed(1)}`); }
  _zoom(k) {
    if (!this._vb0) return;
    const v = this._vb, cx = v.x + v.w / 2, cy = v.y + v.h / 2;
    const w = Math.max(this._vb0.w / 5, Math.min(this._vb0.w * 1.5, v.w * k));
    const hh = w * (this._vb0.h / this._vb0.w);
    this._setVb({ x: cx - w / 2, y: cy - hh / 2, w, h: hh });
    this._zoomed = Math.abs(w - this._vb0.w) > 1;
    this.root.classList.toggle('ap-zoomed', this._zoomed);
  }
  _zoomReset() { if (this._vb0) { this._setVb({ ...this._vb0 }); this._zoomed = false; this.root.classList.remove('ap-zoomed'); } }

  /* ---------- public API ---------- */
  load(arch, { autoplay = false, start = 0 } = {}) {
    this._stop();
    this.playing = false;
    this.stepOnce = false;
    this.selected = null;
    // 横幅が十分あるときは流れを横向き(左 → 右)に、狭い画面では縦向き(上 → 下)に並べる
    this.arch = ArchPlayer.vertical(arch || { nodes: [], steps: [] }, this.host.clientWidth < 640);
    // 関連図の枠は、中にある箱がはみ出さない大きさにする
    const inZone = this.arch.reference ? (this.arch.zones || []).map((z) => this.arch.nodes.filter((n) => n.x > z.x && n.x < z.x + z.width && n.y > z.y && n.y < z.y + z.height)) : [];
    this._spread();
    inZone.forEach((ns, i) => {
      if (!ns.length) return;
      const z = this.arch.zones[i], pad = 14, bs = ns.map((n) => [n, this._box(n)]);
      const x = Math.min(z.x, ...bs.map(([n, b]) => n.x - b.w / 2 - pad)), r = Math.max(z.x + z.width, ...bs.map(([n, b]) => n.x + b.w / 2 + pad));
      const y = Math.min(z.y, ...bs.map(([n, b]) => n.y - b.h / 2 - pad)), d = Math.max(z.y + z.height, ...bs.map(([n, b]) => n.y + b.h / 2 + pad));
      this.arch.zones[i] = { ...z, x, y, width: r - x, height: d - y };
    });
    const nodes = this.arch.nodes || [];
    this.nodeMap = new Map(nodes.map((n) => [n.id, n]));
    this.steps = [...(this.arch.steps || [])]
      .filter((s) => this.nodeMap.has(s.source) && this.nodeMap.has(s.target))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    this.titleEl.textContent = this.arch.title || '通信フロー';
    // 状態は軸(lifecycle / health / role など)ごとに管理する。v1 の単一 state は軸に読み替える
    nodes.forEach((n) => { n._axes = initialStates(n); });
    this.hasState = nodes.some((n) => Object.keys(n._axes).length) || this.steps.some((s) => s.states && s.states.length);
    // 状態のバッジは、初期状態を持つか途中で状態が変わるノードにだけ付ける
    this.stateNodes = new Set([...nodes.filter((n) => Object.keys(n._axes).length).map((n) => n.id), ...this.steps.flatMap((s) => (s.states || []).map((c) => c.node))]);
    this.root.classList.toggle('ap-reference', !!this.arch.reference);
    this._renderSvg();
    this._renderMetrics();
    this.ivEl.hidden = !this.arch.internalView;
    if (!this.arch.internalView) this.ivEl.textContent = '';
    this._renderNotes();
    this._renderLegend();
    this._renderInfo();
    this.go(start);
    if (autoplay) this.play();
  }

  /** 流れの向きをそろえる: down = true なら縦向き(上 → 下)、false なら横向き(左 → 右)。必要なら x と y を入れ替える */
  static vertical(a, down = true) {
    const nodes = a.nodes || [];
    const pos = new Map(nodes.map((n) => [n.id, n]));
    let dx = 0, dy = 0;
    for (const st of a.steps || []) {
      const path = [st.source, ...(st.via || []), st.target].map((id) => pos.get(id)).filter(Boolean);
      for (let i = 1; i < path.length; i++) { dx += Math.abs(path[i].x - path[i - 1].x); dy += Math.abs(path[i].y - path[i - 1].y); }
    }
    if (down ? !(dx > dy * 1.1) : !(dy > dx * 1.1)) return { ...a, nodes: nodes.map((n) => ({ ...n })) };
    const W = a.canvas?.width || 660, H = a.canvas?.height || 450;
    return {
      ...a,
      canvas: { width: H, height: W },
      nodes: nodes.map((n) => ({ ...n, x: n.y, y: n.x, _box: undefined })),
      zones: (a.zones || []).map((z) => ({ ...z, x: z.y, y: z.x, width: z.height, height: z.width })),
    };
  }

  /** ノードの枠が重なる場合は、座標(とゾーン)を引き伸ばして重ならないようにする */
  _spread() {
    const a = this.arch, ns = a.nodes || [];
    let kx = 1, ky = 1;
    for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) {
      const p = ns[i], q = ns[j], bp = this._box(p), bq = this._box(q);
      const dx = Math.abs(p.x - q.x), dy = Math.abs(p.y - q.y);
      const needX = (bp.w + bq.w) / 2 + 18, needY = (bp.h + bq.h) / 2 + 22;
      if (dx >= needX || dy >= needY) continue;
      if (dx >= dy && dx > 0) kx = Math.max(kx, needX / dx);
      else if (dy > 0) ky = Math.max(ky, needY / dy);
      else kx = Math.max(kx, 2);
    }
    kx = Math.min(kx, 3); ky = Math.min(ky, 3);
    if (kx === 1 && ky === 1) return;
    ns.forEach((n) => { n.x *= kx; n.y *= ky; });
    a.zones = (a.zones || []).map((z) => ({ ...z, x: z.x * kx, y: z.y * ky, width: z.width * kx, height: z.height * ky }));
    a.canvas = { width: (a.canvas?.width || 660) * kx, height: (a.canvas?.height || 450) * ky };
    // 引き伸ばしても重なる箱(同じ位置に置かれたものなど)は、右へずらす
    for (let pass = 0, moved = true; moved && pass < 12; pass++) {
      moved = false;
      for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) {
        const [p, q] = ns[i].x <= ns[j].x ? [ns[i], ns[j]] : [ns[j], ns[i]];
        const bp = this._box(p), bq = this._box(q), needX = (bp.w + bq.w) / 2 + 18;
        if (q.x - p.x >= needX - 0.5 || Math.abs(p.y - q.y) >= (bp.h + bq.h) / 2) continue;
        q.x = p.x + needX;
        moved = true;
      }
    }
  }

  play() {
    if (!this.steps || !this.steps.length) return;
    if (this.idx >= this.steps.length) this.go(0);
    this.playing = true;
    if (this.t === 0) this._beginStep();
    this._loop();
    this._ui();
  }

  pause() {
    this.playing = false;
    this.stepOnce = false;
    this._stop();
    this._ui();
  }

  toggle() { this.playing ? this.pause() : this.play(); }

  step() {
    if (!this.steps || !this.steps.length) return;
    if (this.idx >= this.steps.length) return;
    this.stepOnce = true;
    if (!this.playing) {
      this.playing = true;
      if (this.t === 0) this._beginStep();
      this._loop();
    }
    this._ui();
  }

  reset() {
    this.pause();
    this.go(0);
  }

  go(i) {
    if (!this.steps) return;
    const n = this.steps.length;
    i = Math.max(0, Math.min(n, Math.floor(+i || 0)));
    this.idx = i;
    this.t = 0;
    this._curArrow = null;
    this._par = null;
    if (this.parLayer) this.parLayer.textContent = '';
    this._drawHistory();
    this._renderSteps();

    this._hidePacket();
    this._clearActive();
    if (this.bubbleLayer) this.bubbleLayer.textContent = '';
    this.root.classList.toggle('ap-focus', i > 0 && i < n);
    this._applyState(i);
    if (this.playing && i < n) this._beginStep();
    else if (i < n) this._previewStep();
    this._caption();
    this._ui();
  }

  setSpeed(s) {
    if (SPEEDS.includes(s)) this.speed = s;
    this._syncSpeed();
  }

  destroy() {
    this._stop();
    this.playing = false;
    for (const [t, ev, fn] of this._on || []) t.removeEventListener(ev, fn);
    this._on = [];
    if (this.io) this.io.disconnect();
    this.io = null;
    this.host.classList.remove('ap-root');
    this.host.innerHTML = '';
  }

  /* ---------- rendering ---------- */
  _box(n) {
    if (n._box) return n._box;
    const name = String(n.name ?? n.id);
    let lines = [name];
    let fs = 14;
    if (textW(name) + 24 > 150) {
      const sp = splitName(name);
      if (sp.length === 2) lines = sp;
      else fs = Math.max(10, Math.floor(13 * 150 / (textW(name) + 24)));
    }
    const w = Math.max(104, Math.ceil(Math.max(...lines.map((l) => textW(l, fs)))) + 28);
    const hh = lines.length > 1 ? 72 : 60;
    n._box = { w, h: hh, lines, fs };
    return n._box;
  }

  _renderSvg() {
    const a = this.arch;
    const W = a.canvas?.width || 660, H = a.canvas?.height || 450;
    this.stage.textContent = '';
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ap-svg', role: 'img', 'aria-label': a.title || 'アーキテクチャ図' });
    this.svg = svg;
    this.defs = el('defs', {}, svg);
    this.markers = new Map();
    const zl = el('g', { class: 'ap-zones' }, svg);
    for (const z of a.zones || []) {
      const az = /availability zone|^az\b|subnet/i.test(z.label || '');
      el('rect', { x: z.x, y: z.y, width: z.width, height: z.height, rx: 12, class: 'ap-zone' + (az ? ' ap-zone-az' : '') }, zl);
      const t = el('text', { x: z.x + 10, y: z.y + 17, class: 'ap-zone-label' }, zl);
      t.textContent = z.label || '';
    }
    const xl = el('g', { class: 'ap-extras' }, svg);
    for (const c of a.extra_connections || []) {
      const s = this.nodeMap.get(c.source), t = this.nodeMap.get(c.target);
      if (!s || !t) continue;
      const [p, q] = this._clipSeg(s, t);
      const g = el('g', { class: 'ap-extra' }, xl);
      el('line', { x1: p.x, y1: p.y, x2: q.x, y2: q.y }, g);
      el('line', { x1: p.x, y1: p.y, x2: q.x, y2: q.y, class: 'ap-extra-hit' }, g);
      el('title', {}, g).textContent = `${c.label || KIND_LABEL[c.kind] || c.kind || '関連'}: ${s.name} ↔ ${t.name}`;
    }
    // 通信する組み合わせを、細い灰色の点線で最初から表示する
    const ll = el('g', { class: 'ap-links' }, svg);
    const pairs = new Set();
    const linkPaths = [...(this.steps || []).map((st) => [st.source, ...(st.via || []), st.target]), ...(a.links || [])];
    for (const ids of linkPaths) {
      for (let i = 1; i < ids.length; i++) {
        const k = [ids[i - 1], ids[i]].sort().join('|');
        if (ids[i - 1] === ids[i] || pairs.has(k)) continue;
        pairs.add(k);
        const s1 = this.nodeMap.get(ids[i - 1]), t1 = this.nodeMap.get(ids[i]);
        if (!s1 || !t1) continue;
        const [p, q] = this._clipSeg(s1, t1);
        el('line', { x1: p.x, y1: p.y, x2: q.x, y2: q.y, class: 'ap-link', 'data-a': ids[i - 1], 'data-b': ids[i] }, ll);
      }
    }
    this.arrowLayer = el('g', { class: 'ap-arrows' }, svg);
    const nl = el('g', { class: 'ap-nodes' }, svg);
    this.nodeEls = new Map();
    for (const n of a.nodes || []) {
      const b = this._box(n);
      const g = el('g', { class: 'ap-node', transform: `translate(${n.x},${n.y})`, tabindex: 0, role: 'button', 'aria-label': `${n.name}: ${n.description || ''}` }, nl);
      el('rect', { x: -b.w / 2 - 5, y: -b.h / 2 - 5, width: b.w + 10, height: b.h + 10, rx: 13, class: 'ap-node-glow' }, g);
      el('rect', { x: -b.w / 2, y: -b.h / 2, width: b.w, height: b.h, rx: 9, class: 'ap-node-box' }, g);
      // サービスの所属(カテゴリ)ごとに枠の色を分け、アイコン(略称)を上に表示
      const m = this._meta(n);
      g.classList.add('c-' + m.color);
      const ik = n.svc === 'onprem' ? 'onprem' : (!n.svc || n.svc === 'user' || n.svc === 'internet') ? 'user' : (ICONS[m.color] ? m.color : 'gray');
      const mo = this._motion(n);
      g.classList.add('m-' + mo[1]);
      // 処理中の枠(カテゴリ色の点線が回る)と、到着時の波紋のための層
      el('rect', { x: -b.w / 2 - 4, y: -b.h / 2 - 4, width: b.w + 8, height: b.h + 8, rx: 12, class: 'ap-node-ring' }, g);
      const ig = el('g', { class: 'ap-node-icon', transform: `translate(-11,${-b.h / 2 + 7}) scale(0.92)` }, g);
      const ic = el('g', { class: 'ap-ic' }, ig);
      el('rect', { x: 0, y: 0, width: 24, height: 24, fill: 'none', stroke: 'none' }, ic);
      el('path', { d: SVC_ICONS[n.svc] || ICONS[ik], fill: 'none', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, ic);
      const lh = b.fs + 3;
      const top = -b.h / 2 + 41;
      b.lines.forEach((l, i) => {
        const t = el('text', { x: 0, y: top + i * lh, class: 'ap-node-text', 'font-size': b.fs, 'dominant-baseline': 'central', 'text-anchor': 'middle' }, g);
        t.textContent = l;
      });
      // 状態(稼働中・起動中・異常 など)のバッジ。状態を持つシナリオだけ表示
      if (this.hasState && this.stateNodes.has(n.id)) {
        const sg = el('g', { class: 'ap-state', transform: `translate(0,${b.h / 2})` }, g);
        n._stRect = el('rect', { x: -30, y: -9, width: 60, height: 18, rx: 9 }, sg);
        n._stText = el('text', { x: 0, y: 0.5, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, sg);
      }
      const sel = () => this._select(n.id);
      g.addEventListener('click', sel);
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); sel(); } });
      this.nodeEls.set(n.id, g);
    }
    // packet
    this.bubbleLayer = el('g', { class: 'ap-bubbles' }, svg);
    this.parLayer = el('g', { class: 'ap-par' }, svg);
    this._par = null;
    // パケット: 尾(軌跡)+ 光の輪 + 本体 + 操作名のラベル
    this.trail = el('g', { class: 'ap-trail', style: 'display:none' }, svg);
    this.trailDots = [0, 1, 2, 3, 4, 5].map((k) => el('circle', { r: 6 - k * 0.8, opacity: (0.42 - k * 0.065).toFixed(2) }, this.trail));
    this.pkt = el('g', { class: 'ap-packet', style: 'display:none' }, svg);
    this.pktHalo = el('circle', { r: 15, class: 'ap-packet-halo' }, this.pkt);
    this.pktCircle = el('circle', { r: 8, class: 'ap-packet-core' }, this.pkt);
    el('circle', { r: 2.6, class: 'ap-packet-dot' }, this.pkt);
    this.pktTag = el('g', { class: 'ap-packet-tag' }, this.pkt);
    this.pktTagBg = el('rect', { rx: 8, height: 18, y: -36 }, this.pktTag);
    this.pktLabel = el('text', { y: -27, 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'ap-packet-label' }, this.pktTag);
    this.stage.appendChild(svg);
    this.stage.appendChild(this.cap);
    this.metricsEl = h('div', 'ap-metrics');
    this.stage.appendChild(this.metricsEl);
    // 余白を詰めて、図の内容がある範囲だけを表示する(スマホで図が小さくなりすぎないように)
    {
      const xs = [], ys = [];
      (a.zones || []).forEach((z) => { xs.push(z.x, z.x + z.width); ys.push(z.y, z.y + z.height); });
      (a.nodes || []).forEach((n) => { const b = n._box || { w: 96, h: 40 }; xs.push(n.x - b.w / 2 - 6, n.x + b.w / 2 + 6); ys.push(n.y - b.h / 2 - 8, n.y + b.h / 2 + 6); });
      if (xs.length) {
        const pad = 6;
        const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad;
        const x1 = Math.max(...xs) + pad, y1 = Math.max(...ys) + pad;
        if (x1 - x0 > 80 && y1 - y0 > 60) svg.setAttribute('viewBox', `${x0} ${y0} ${x1 - x0} ${y1 - y0}`);
      }
    }
    const vb = svg.viewBox.baseVal;
    this._vb0 = { x: vb.x, y: vb.y, w: vb.width, h: vb.height };
    this._vb = { ...this._vb0 };
    this._zoomed = false;
  }

  _renderNotes() {
    const notes = this.arch.notes;
    this.notesEl.textContent = '';
    const list = [...(Array.isArray(notes) ? notes : (notes ? [notes] : []))];
    // 時間は説明用の縮尺(レビュー 2026-11-30 の表示ルール)
    if ((this.steps || []).length) list.push('アニメーションの時間・速さは説明用の縮尺で、実際のレイテンシや処理時間ではありません。同時に動くパケットも、完了時刻が一致することを意味しません。');
    if (!list.length) { this.notesEl.hidden = true; return; }
    this.notesEl.hidden = false;
    const ul = h('ul', 'ap-notes-list');
    for (const s of list) ul.append(h('li', null, s));
    this.notesEl.append(h('span', 'ap-notes-head', '注記'), ul);
  }

  _renderInfo() {
    this.info.textContent = '';
    this.info.append(h('div', 'ap-sub', 'ノード詳細'));
    const n = this.selected && this.nodeMap.get(this.selected);
    if (!n) {
      this.info.append(h('p', 'ap-info-empty', '図のノードをクリックすると、役割の説明を表示します。'));
      return;
    }
    this.info.append(h('div', 'ap-info-name', n.name), h('p', 'ap-info-desc', n.description || '説明はありません。'));
    if (n.svc && typeof this.opts.onNode === 'function') {
      const b = h('button', 'ap-btn ap-btn-link', 'このサービスの解説へ →');
      b.type = 'button';
      b.addEventListener('click', () => this.opts.onNode(n.svc));
      this.info.append(b);
    }
  }

  /** 状態とメトリクスを「初期値 + ステップ 0〜upto-1 の差分」から求めて表示する(シーク・巻き戻しでも一致する) */
  _applyState(upto, flash = false) {
    if (!this.nodeEls) return;
    const axes = new Map((this.arch.nodes || []).map((n) => [n.id, { ...(n._axes || {}) }]));
    const met = new Map((this.arch.metrics || []).map((m) => [m.key, typeof m.initial === 'string' && isNaN(+m.initial) ? m.initial : +m.initial || 0]));
    const changed = new Set();
    const ops = [];
    let lastOps = [];
    for (let k = 0; k < Math.min(upto, this.steps.length); k++) {
      const st = this.steps[k];
      for (const c of st.states || []) {
        const ax = c.axis || (c.state === 'unhealthy' ? 'health' : c.state === 'standby' ? 'role' : 'lifecycle');
        const v = !c.axis && c.state === 'stopped' ? 'shutting-down' : c.state;
        if (!axes.has(c.node)) axes.set(c.node, {});
        axes.get(c.node)[ax] = v;
      }
      for (const m of st.metrics || []) { met.set(m.key, m.op === 'set' ? (isNaN(+m.value) ? m.value : +m.value) : (met.get(m.key) || 0) + (+m.value || 0)); if (k === upto - 1) changed.add(m.key); }
      for (const op of st.internal || []) ops.push(op);
      if (k === upto - 1) lastOps = st.internal || [];
    }
    const gone = new Set();
    for (const [id, g] of this.nodeEls) {
      const a = axes.get(id) || {};
      for (const c of [...g.classList]) if (c.startsWith('st-')) g.classList.remove(c);
      // 見た目: 未作成は隠す、終了・停止は薄く、起動中は点線、異常は赤
      const lc = a.lifecycle;
      if (lc === 'absent' || lc === 'terminated') { g.classList.add('st-absent'); gone.add(id); }
      else if (lc === 'shutting-down' || lc === 'stopping' || lc === 'stopped' || a.asg === 'terminating') g.classList.add('st-stopped');
      else if (lc === 'pending' || a.asg === 'pending' || a.status === 'pending') g.classList.add('st-pending');
      if (a.health === 'unhealthy' || a.app === 'error' || a.status === 'unavailable') g.classList.add('st-unhealthy');
      else if (a.health === 'draining' || a.status === 'failover' || a.app === 'not-listening') g.classList.add('st-warn');
      if (a.role === 'standby' || a.role === 'reader') g.classList.add('st-standby');
      const n = this.nodeMap.get(id);
      if (n && n._stText) {
        // 軸ごとの値を並べる(例: 実行中 · healthy)。Running と Healthy を混同しないよう両方出す
        const order = ['role', 'lifecycle', 'asg', 'health', 'app', 'status'];
        const txt = order.filter((k) => a[k] && !(k === 'lifecycle' && a[k] === 'absent')).map((k) => STATE_AXES[k]?.values[a[k]] ?? a[k]).join(' · ');
        n._stText.textContent = txt;
        const w = Math.max(44, Math.ceil(textW(txt, 10.5)) + 16);
        n._stRect.setAttribute('width', w);
        n._stRect.setAttribute('x', -w / 2);
      }
    }
    // 図に無い(未作成・終了済み)ノードにつながる線は隠す
    for (const ln of this.svg.querySelectorAll('.ap-link, .ap-arrow-done')) ln.style.display = gone.has(ln.dataset.a) || gone.has(ln.dataset.b) ? 'none' : '';
    this._absent = gone;
    this._metricVals = met;
    this._paintMetrics(flash ? changed : new Set());
    // 内部ビュー: 同じステップ列から論理モデルの状態を計算して描く(独自のタイマーは持たない)
    if (this.ivEl && this.arch.internalView) {
      try {
        const snap = computeInternal(this.arch.internalView.kind, ops);
        const ch = new Set(lastOps.map((o) => o.id || o.key || o.node || o.target).filter(Boolean));
        renderInternal(this.ivEl, this.arch.internalView.kind, snap, { title: this.arch.internalView.title, changed: flash ? ch : new Set() });
      } catch (e) { this.ivEl.textContent = ''; }
    }
  }

  _renderMetrics() {
    this.metricsEl.textContent = '';
    this.metricEls = new Map();
    const ms = this.arch.metrics || [];
    this.metricsEl.hidden = !ms.length;
    for (const m of ms) {
      const c = h('div', 'ap-metric');
      const v = h('b', 'ap-metric-v');
      c.append(h('span', 'ap-metric-l', m.label || m.key), v, h('span', 'ap-metric-u', m.unit || ''));
      this.metricsEl.append(c);
      this.metricEls.set(m.key, { c, v });
    }
  }

  _paintMetrics(changed) {
    if (!this.metricEls) return;
    for (const [k, { c, v }] of this.metricEls) {
      const val = this._metricVals?.get(k) ?? 0;
      const t = typeof val === 'number' ? String(Math.round(val * 10) / 10) : String(val);
      if (v.textContent !== t) {
        v.textContent = t;
        if (changed.has(k)) { c.classList.remove('ap-metric-flash'); void c.offsetWidth; c.classList.add('ap-metric-flash'); }
      }
    }
  }

  /** サービス(svc)のノードを選択状態にする */
  pick(svc) {
    const n = [...this.nodeMap.values()].find((x) => (x.svc || x.id) === svc);
    if (n && this.selected !== n.id) this._select(n.id);
    return !!n;
  }

  _select(id) {
    this.selected = this.selected === id ? null : id;
    for (const [k, g] of this.nodeEls) g.classList.toggle('ap-selected', k === this.selected);
    this._renderInfo();
  }

  /* ---------- geometry ---------- */
  /** ノードの所属(カテゴリ)・色・アイコン。meta が無いノードは外部(利用者・オンプレミス)扱い */
  _meta(n) {
    let m = null;
    if (n.svc && typeof this.opts.meta === 'function') { try { m = this.opts.meta(n.svc) || null; } catch { m = null; } }
    const ext = !n.svc || ['user', 'onprem', 'internet'].includes(n.svc);
    return {
      color: (!ext && m?.color) || 'gray',
      abbr: ext ? (n.svc === 'onprem' ? '⌂' : '◎') : (m?.abbr || String(n.name || n.id).slice(0, 3)),
      cat: ext ? '利用者・外部' : (m?.cat || 'その他'),
    };
  }

  _renderLegend() {
    if (this.arch.kinds && this.arch.kinds.length && this.opts.kinds) {
      this.legendEl.textContent = '';
      this.legendEl.hidden = false;
      for (const k of this.arch.kinds) {
        const d = this.opts.kinds[k];
        if (!d) continue;
        const c = h('span', 'ap-leg ap-leg-kind' + (k === 'association' ? ' ap-leg-assoc' : ''));
        const i = h('i');
        i.style.setProperty('--kc', d.e);
        c.append(i, d.label);
        this.legendEl.append(c);
      }
      if ((this.arch.modes || []).length) {
        for (const m of this.arch.modes) { const c = h('span', 'ap-leg ap-leg-mode ' + m); c.append(h('i'), m === 'sync' ? '▶ 同期(応答を待つ)' : '▷ 非同期(待たない)'); this.legendEl.append(c); }
      }
      if ((this.arch.planes || []).includes('control')) { const c = h('span', 'ap-leg ap-leg-plane'); c.append(h('i'), '制御プレーン(管理操作・半透明の線)'); this.legendEl.append(c); }
      return;
    }
    const seen = new Map();
    for (const n of this.arch.nodes || []) { const m = this._meta(n); if (!seen.has(m.cat)) seen.set(m.cat, m.color); }
    this.legendEl.textContent = '';
    this.legendEl.hidden = seen.size < 2;
    for (const [cat, color] of seen) {
      const c = h('span', 'ap-leg c-' + color);
      c.append(h('i'), cat);
      this.legendEl.append(c);
    }
  }

  _edgePt(n, toward) {
    const b = this._box(n);
    const dx = toward.x - n.x, dy = toward.y - n.y;
    if (!dx && !dy) return { x: n.x, y: n.y };
    const hw = b.w / 2 + 3, hh = b.h / 2 + 3;
    const s = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
    return { x: n.x + dx * s, y: n.y + dy * s };
  }
  _clipSeg(a, b) { return [this._edgePt(a, b), this._edgePt(b, a)]; }

  _segments(st) {
    const ids = [st.source, ...((st.via || []).filter((v) => this.nodeMap.has(v))), st.target];
    const segs = [];
    for (let i = 0; i < ids.length - 1; i++) {
      const a = this.nodeMap.get(ids[i]), b = this.nodeMap.get(ids[i + 1]);
      if (a === b) continue;
      let [p, q] = this._clipSeg(a, b);
      // 往復の矢印が重ならないよう方向ごとに少しずらす
      const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy) || 1;
      const off = 6; // 法線は進行方向で反転するので往路・復路が左右に分かれる
      const ox = (-dy / len) * off, oy = (dx / len) * off;
      p = { x: p.x + ox, y: p.y + oy };
      q = { x: q.x + ox, y: q.y + oy };
      segs.push({ p, q, len: Math.hypot(q.x - p.x, q.y - p.y) });
    }
    return segs;
  }

  /** 矢じり。同期 = 塗りつぶしの三角(応答を待つ)、非同期 = 白抜きの三角(送ったら待たない)、指定なし = 線の矢じり */
  _marker(color, mode = null) {
    const key = color + '|' + (mode || '');
    if (this.markers.has(key)) return this.markers.get(key);
    const id = `ap-m-${Math.random().toString(36).slice(2, 8)}`;
    const m = el('marker', { id, viewBox: '0 0 10 10', refX: 8.5, refY: 5, markerWidth: mode ? 7 : 6, markerHeight: mode ? 7 : 6, orient: 'auto-start-reverse' }, this.defs);
    if (mode === 'sync') el('path', { d: 'M1,1 L9,5 L1,9 Z', fill: color, stroke: color, 'stroke-width': 1.2, 'stroke-linejoin': 'round' }, m);
    else if (mode === 'async') el('path', { d: 'M1.5,1.5 L9,5 L1.5,8.5 Z', fill: '#fff', stroke: color, 'stroke-width': 1.6, 'stroke-linejoin': 'round' }, m);
    else el('path', { d: 'M1,1 L9,5 L1,9', fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, m);
    this.markers.set(key, id);
    return id;
  }

  /** 矢印を描く。current = 再生中(パケットに合わせて線が伸びる)、それ以外 = 通過済み(細い実線で残す) */
  _drawArrow(st, current) {
    if (st.source === st.target) return null;
    const color = st.edge_color || DEF_EDGE;
    const mk = this._marker(color, st.mode);
    const g = el('g', { class: 'ap-arrow ' + (current ? 'ap-arrow-current' : 'ap-arrow-done') + (st.plane === 'control' ? ' ap-plane-control' : '') + (st.expect === 'fail' ? ' ap-arrow-fail' : ''), 'data-a': st.source, 'data-b': st.target }, this.arrowLayer);
    g.style.setProperty('--ac', color);
    const segs = this._segments(st);
    const total = segs.reduce((s, x) => s + x.len, 0) || 1;
    let acc = 0;
    const draws = [];
    segs.forEach((s, i) => {
      const last = i === segs.length - 1;
      if (current) el('line', { x1: s.p.x, y1: s.p.y, x2: s.q.x, y2: s.q.y, stroke: color, class: 'ap-arrow-flow' }, g);
      const ln = el('line', { x1: s.p.x, y1: s.p.y, x2: s.q.x, y2: s.q.y, stroke: color, class: 'ap-arrow-line', 'marker-end': last ? `url(#${mk})` : null }, g);
      // 通過済みの線は種類ごとの線種(色だけに頼らない)
      if (!current && st.dash) ln.setAttribute('stroke-dasharray', st.dash);
      if (current) {
        ln.setAttribute('stroke-dasharray', `${s.len.toFixed(1)} ${s.len.toFixed(1)}`);
        ln.setAttribute('stroke-dashoffset', s.len.toFixed(1));
        if (last) ln.setAttribute('marker-end', 'none');
        draws.push({ ln, a: acc / total, b: (acc + s.len) / total, len: s.len, last, mk });
      }
      acc += s.len;
    });
    g._draws = draws;
    // 操作名(GetItem など)はパケットのラベルとして一緒に動かす(矢印の横には重ねて出さない)
    el('title', {}, g).textContent = `${st.order ?? ''}. ${st.title || ''} (${st.operation || ''})`;
    return g;
  }

  /** 再生中の矢印を、パケットの位置(0〜1)まで伸ばす */
  _growArrow(f, g = this._curArrow) {
    if (!g || !g._draws) return;
    for (const d of g._draws) {
      const r = Math.max(0, Math.min(1, (f - d.a) / ((d.b - d.a) || 1)));
      d.ln.setAttribute('stroke-dashoffset', (d.len * (1 - r)).toFixed(1));
      if (d.last) d.ln.setAttribute('marker-end', r >= 0.98 ? `url(#${d.mk})` : 'none');
    }
  }

  /** 通過済みのステップの矢印を描き直す(ジャンプ・リセット時) */
  _drawHistory() {
    this.arrowLayer.textContent = '';
    for (let k = 0; k < Math.min(this.idx, this.steps.length); k++) for (const x of this.steps[k].par || [this.steps[k]]) this._drawArrow(x, false);
  }

  /* ---------- playback ---------- */
  /** サービスの「働き」: [動詞句, 動きの種類] */
  _motion(n) {
    const m = (n && n.svc && MOTION[n.svc]) || null;
    const kind = m && MOTIONS.has(m[1]) ? m[1] : 'query';
    return [m ? m[0] : '', kind];
  }

  /** 到着後の短い余韻(説明はパケットの移動中から表示しているので、待たせない) */
  _hold(st) {
    return (st.source === st.target ? 1500 : 520) / this.speed;
  }

  _stepBar(f) {
    const li = this.logEl.children[this.idx];
    if (li) li.style.setProperty('--ap-p', (f * 100).toFixed(1) + '%');
  }

  _dur(st) {
    if (st.source === st.target) return 700 / this.speed;
    return ((+st.duration_ms > 0 ? +st.duration_ms : DEF_DUR) * TRAVEL) / this.speed;
  }

  _clearActive() {
    for (const g of this.nodeEls.values()) g.classList.remove('ap-active', 'ap-pulse', 'ap-proc', 'ap-dim', 'ap-src', 'ap-tgt', 'ap-ghost');
    for (const g of this.arrowLayer.querySelectorAll('.ap-arrow-current')) g.classList.remove('ap-arrow-current');
  }

  _markActive(st) {
    this._clearActive();
    const ids = st.par ? [...new Set(st.par.flatMap((x) => [x.source, x.target]))] : st.source === st.target ? [st.source] : [st.source, ...(st.via || []), st.target];
    if (st.par) for (const x of st.par) this.nodeEls.get(x.target)?.classList.add('ap-tgt');
    if (st.source === st.target) this.nodeEls.get(st.source)?.classList.add('ap-active', 'ap-pulse');
    else for (const id of ids) this.nodeEls.get(id)?.classList.add('ap-active');
    this.nodeEls.get(st.source)?.classList.add('ap-src');
    if (st.source !== st.target) this.nodeEls.get(st.target)?.classList.add('ap-tgt');
    // まだ図に無い(これから起動する)ノードへ向かうときは、点線の枠で行き先を見せる
    for (const id of ids) { const g = this.nodeEls.get(id); if (g && g.classList.contains('st-absent')) g.classList.add('ap-ghost'); }
    // 関係しないノードは薄くして、いま動いている所に目が行くようにする
    for (const [id, g] of this.nodeEls) if (!ids.includes(id)) g.classList.add('ap-dim');
  }

  _previewStep() {
    // 一時停止中に現在ステップを開始位置で表示
    const st = this.steps[this.idx];
    if (!st) return;
    this._markActive(st);
    this._curSegs = this._segments(st);
    if (st.source !== st.target && this._curSegs.length && this.idx > 0) this._placePacket(st, 0);
    else this._hidePacket();
  }

  _beginStep() {
    const st = this.steps[this.idx];
    if (!st) return;
    this.t = 0;
    this._arrived = false;
    this._markActive(st);
    this._curSegs = this._segments(st);
    if (this._curArrow) this._curArrow.remove();
    this._clearPar();
    this.root?.classList.add('ap-focus');
    if (st.par) {
      // 並行ステップ: 複数のパケットを同時に流す(同時に描いても完了時刻が一致する意味ではない)
      this._curArrow = null;
      this._hidePacket();
      this._par = st.par.map((x) => {
        const g = el('g', { class: 'ap-ppkt' }, this.parLayer);
        el('circle', { r: 7, fill: x.packet_color, class: 'ap-packet-core' }, g);
        el('circle', { r: 2.4, class: 'ap-packet-dot' }, g);
        return { x, segs: this._segments(x), arrow: this._drawArrow(x, true), g };
      });
      this._parStep(0);
      this._caption();
      return;
    }
    this._curArrow = this._drawArrow(st, true);
    if (st.source === st.target || !this._curSegs.length) {
      this._hidePacket();
      this._arrive(st);
    } else {
      this._placePacket(st, this.reduce ? 1 : 0);
      this._growArrow(this.reduce ? 1 : 0);
    }
    this._caption();
  }

  /** パケットが届いた(またはノード内の処理): 波紋 + サービスの働きの動き + 吹き出し */
  _arrive(st) {
    if (this._arrived) return;
    this._arrived = true;
    if ((st.states && st.states.length) || (st.metrics && st.metrics.length)) this._applyState(this.idx + 1, true);
    const id = st.target;
    const g = this.nodeEls.get(id);
    const n = this.nodeMap.get(id);
    if (!g || !n) return;
    g.classList.remove('ap-proc');
    void g.getBBox; // 再付与でアニメーションをやり直す
    requestAnimationFrame(() => g.classList.add('ap-proc'));
    const b = this._box(n);
    const rp = el('rect', { x: n.x - b.w / 2, y: n.y - b.h / 2, width: b.w, height: b.h, rx: 10, class: 'ap-ripple' }, this.bubbleLayer);
    rp.style.stroke = st.edge_color || DEF_EDGE;
    setTimeout(() => rp.remove(), 1100);
    // IAM・KMS・監視など「機能として足す」サービスが届いたときは、届いた先ではなく足した機能の働きを出す
    const src = this.nodeMap.get(st.source);
    const sm = src && st.source !== id ? this._motion(src) : null;
    const bd = st.badge && BADGE[st.badge];
    const verb = bd ? bd[0] : sm && sm[0] && (sm[1] === 'guard' || sm[1] === 'watch') ? `＋ ${sm[0]}` : this._motion(n)[0];
    if (!verb) return;
    // 吹き出し: ノードの上(上端に近いときは下)に「働き」を表示
    const W = Math.ceil(textW(verb, bd ? 14 : 12)) + (bd ? 40 : 30);
    const vb = this.svg.viewBox.baseVal;
    const above = n.y - b.h / 2 - 30 > (vb ? vb.y : 0);
    const y = above ? n.y - b.h / 2 - 26 : n.y + b.h / 2 + 8;
    let x = n.x - W / 2;
    if (vb && vb.width) x = Math.max(vb.x + 2, Math.min(vb.x + vb.width - W - 2, x));
    // 同じノードの古い吹き出しは消してから出す
    this.bubbleLayer.querySelectorAll(`[data-n="${CSS.escape(id)}"]`).forEach((x) => x.remove());
    const bg = el('g', { class: 'ap-bubble c-' + this._meta(n).color + (bd ? ' ap-badge ap-badge-' + bd[1] : ''), 'data-n': id }, this.bubbleLayer);
    setTimeout(() => bg.remove(), 2400);
    el('rect', { x, y, width: W, height: 20, rx: 10 }, bg);
    el('circle', { cx: x + 11, cy: y + 10, r: 3.2 }, bg);
    const t = el('text', { x: x + 19, y: y + 10.5, 'dominant-baseline': 'central' }, bg);
    t.textContent = verb;
  }

  _placePacket(st, f) {
    const segs = this._curSegs || [];
    const total = segs.reduce((s, x) => s + x.len, 0);
    const at = (ff) => {
      let d = total * Math.max(0, Math.min(1, ff));
      let pt = segs.length ? segs[0].p : { x: 0, y: 0 };
      for (const s of segs) {
        if (d <= s.len) { const r = s.len ? d / s.len : 0; return { x: s.p.x + (s.q.x - s.p.x) * r, y: s.p.y + (s.q.y - s.p.y) * r }; }
        d -= s.len;
        pt = s.q;
      }
      return pt;
    };
    const pt = at(f);
    const color = st.packet_color || DEF_PACKET;
    this.pkt.style.display = '';
    this.pkt.setAttribute('transform', `translate(${pt.x.toFixed(1)},${pt.y.toFixed(1)})`);
    this.pktCircle.setAttribute('fill', color);
    this.pktHalo.setAttribute('fill', color);
    // 尾: 少し前の位置に小さな点を並べる
    const show = f > 0.02 && f < 1 && !this.reduce;
    this.trail.style.display = show ? '' : 'none';
    if (show) this.trailDots.forEach((c, k) => {
      const q = at(f - (k + 1) * 0.022);
      c.setAttribute('cx', q.x.toFixed(1));
      c.setAttribute('cy', q.y.toFixed(1));
      c.setAttribute('fill', color);
    });
    const label = st.operation || '';
    if (this.pktLabel.textContent !== label) {
      this.pktLabel.textContent = label;
      const w = Math.ceil(textW(label, 11)) + 16;
      this.pktTagBg.setAttribute('width', w);
      this.pktTagBg.setAttribute('x', -w / 2);
      this.pktTag.style.display = label ? '' : 'none';
    }
    this.pktTagBg.setAttribute('fill', st.edge_color || DEF_EDGE);
  }

  /** 並行ステップのパケットを f(0〜1)の位置へ。失敗する通信は途中で止まる */
  _parStep(f) {
    for (const p of this._par || []) {
      const ff = f * (p.x.expect === 'fail' ? 0.62 : 1);
      const segs = p.segs, total = segs.reduce((a, x) => a + x.len, 0);
      let d = total * ff, pt = segs.length ? segs[0].p : { x: 0, y: 0 };
      for (const sg of segs) { if (d <= sg.len) { const r = sg.len ? d / sg.len : 0; pt = { x: sg.p.x + (sg.q.x - sg.p.x) * r, y: sg.p.y + (sg.q.y - sg.p.y) * r }; break; } d -= sg.len; pt = sg.q; }
      p.g.setAttribute('transform', `translate(${pt.x.toFixed(1)},${pt.y.toFixed(1)})`);
      p.g.style.display = f >= 1 && p.x.expect !== 'fail' ? 'none' : '';
      this._growArrow(ff, p.arrow);
    }
  }
  _clearPar() {
    for (const p of this._par || []) { p.arrow?.remove(); p.g.remove(); }
    this._par = null;
  }

  _hidePacket() {
    if (this.pkt) this.pkt.style.display = 'none';
    if (this.trail) this.trail.style.display = 'none';
  }

  _completeStep() {
    const k = this.idx;
    if (this._curArrow) this._curArrow.remove();
    this._curArrow = null;
    this._clearPar();
    for (const x of this.steps[k].par || [this.steps[k]]) {
      const done = this._drawArrow(x, false);
      if (done && this._absent && (this._absent.has(done.dataset.a) || this._absent.has(done.dataset.b))) done.style.display = 'none';
    }
    this._appendLog(k);
    this.idx++;
    this.t = 0;
    this._hidePacket();
    if (this.idx >= this.steps.length) {
      this.playing = false;
      this.stepOnce = false;
      this._clearActive();
      this.root?.classList.remove('ap-focus');
    } else if (this.stepOnce || this.chkHold.checked) {
      this.playing = false;
      this.stepOnce = false;
      this._previewStep();
    } else {
      this._beginStep();
    }
    this._caption();
    this._ui();
  }

  _loop() {
    if (this.raf) return;
    this.last = performance.now();
    const tick = (now) => {
      this.raf = 0;
      if (!this.playing) return;
      const dt = Math.min(100, now - this.last);
      this.last = now;
      const st = this.steps[this.idx];
      if (!st) { this.pause(); return; }
      this.t += dt;
      const dur = this._dur(st);
      const hold = this._hold(st);
      if (st.par && this._par) {
        const f = this.reduce ? 1 : ease(Math.min(1, this.t / dur));
        if (this.t < dur) this._parStep(f);
        else if (!this._arrived) {
          this._parStep(1);
          // 届いた各宛先で働き・判定を表示(状態とメトリクスの更新は 1 回だけ)
          this._arrive({ ...st.par[0], states: st.states, metrics: st.metrics, badge: st.par[0].expect === 'fail' ? 'fail' : st.badge });
          for (const x of st.par.slice(1)) { this._arrived = false; this._arrive({ ...x, states: [], metrics: [], badge: x.expect === 'fail' ? 'fail' : st.badge }); }
          this._arrived = true;
        }
      } else if (st.source !== st.target) {
        // 意図した失敗(届かない通信)は途中で止まる
        const f = (this.reduce ? 1 : ease(Math.min(1, this.t / dur))) * (st.expect === 'fail' ? 0.62 : 1);
        if (this.t < dur) { this._placePacket(st, f); this._growArrow(f); }
        else if (!this._arrived) { this._growArrow(st.expect === 'fail' ? 0.62 : 1); if (st.expect !== 'fail') this._hidePacket(); this._arrive(st); }
      }
      this._stepBar(Math.min(1, this.t / (dur + hold)));
      if (this.t >= dur + hold) this._completeStep();
      if (this.playing) this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  _stop() { if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; }

  _name(id) { return this.nodeMap.get(id)?.name ?? id; }

  _renderSteps() {
    this.logEl.textContent = '';
    this.steps.forEach((st, k) => {
      const li = h('li', 'ap-seg');
      li.dataset.k = k;
      li.tabIndex = 0;
      li.setAttribute('role', 'button');
      li.style.setProperty('--ap-c', st.edge_color || DEF_EDGE);
      const route = st.par ? [...new Set(st.par.map((x) => x.source))].map((id) => this._name(id)).join(' / ') + ' → ' + st.par.map((x) => this._name(x.target) + (x.expect === 'fail' ? '(失敗)' : '')).join(' / ') : st.source === st.target ? `${this._name(st.source)} 内で処理` : [st.source, ...(st.via || []), st.target].map((id) => this._name(id)).join(' → ');
      li.title = `${k + 1}. ${st.title || ''}(${route})`;
      li.setAttribute('aria-label', li.title);
      li.append(h('i'));
      this.logEl.appendChild(li);
      const it = h('li', 'ap-log-item');
      it.dataset.k = k;
      it.tabIndex = 0;
      it.style.setProperty('--ap-c', st.edge_color || DEF_EDGE);
      const head = h('div', 'ap-st-head');
      head.append(h('span', 'ap-st-no', String(k + 1)), h('b', 'ap-st-title', st.title || ''));
      if (st.operation) head.append(h('span', 'ap-st-op', st.operation));
      it.append(head, h('div', 'ap-st-route', route));
      if (st.description) it.append(h('div', 'ap-st-desc', st.description));
      if (st.why) it.append(h('div', 'ap-st-why', `接続の理由: ${st.why}`));
      if (st.requirements) it.append(h('div', 'ap-st-why', `成立条件: ${st.requirements}`));
      this.listEl.appendChild(it);
    });
    this._markSteps();
  }

  _markSteps() {
    const items = this.logEl.children;
    for (let k = 0; k < items.length; k++) {
      const li = items[k];
      li.classList.toggle('ap-done', k < this.idx);
      li.classList.toggle('ap-cur', k === this.idx);
      if (k !== this.idx) li.style.removeProperty('--ap-p');
    }
    const its = this.listEl ? this.listEl.children : [];
    for (let k = 0; k < its.length; k++) {
      its[k].classList.toggle('ap-done', k < this.idx);
      its[k].classList.toggle('ap-cur', k === this.idx);
    }
    const cur = its[this.idx];
    if (cur && this.listOpen) {
      const box = this.listEl;
      const top = cur.offsetTop - box.offsetTop;
      if (top < box.scrollTop || top + cur.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTo({ top: Math.max(0, top - 8), behavior: this.reduce ? 'auto' : 'smooth' });
    }
  }

  _appendLog() { this._markSteps(); }

  /** 図の下部に重ねる字幕: いまのステップ・経路・説明(説明が無いデータは、届く先のサービスの役割で補う) */
  _caption() {
    const n = this.steps?.length || 0;
    this.cap.classList.toggle('ap-cap-idle', !n || (this.idx === 0 && this.t === 0 && !this.playing));
    this.cap.classList.toggle('ap-cap-done', n > 0 && this.idx >= n);
    this.cap.style.removeProperty('--ac');
    this.cap.removeAttribute('title');
    if (!n && this.arch?.caption) { [this.capHead.textContent, this.capDesc.textContent] = this.arch.caption; this.cap.classList.remove('ap-cap-idle'); return; }
    if (!n && this.arch?.reference) { this.capHead.textContent = '関連図 — 通信は再生しません'; this.capDesc.textContent = '関連データから自動で並べた図です。線は関連があることだけを表し、通信の向きや順序は表しません。ノードを押すと役割を確認できます。'; return; }
    if (!n) { this.capHead.textContent = this.arch?.title || ''; this.capDesc.textContent = 'ステップがありません。'; return; }
    if (this.idx >= n) {
      this.capHead.textContent = `✓ 完了 · 全${n}ステップ`;
      this.capDesc.textContent = '通った経路は図に残っています。↺ でもう一度、右の一覧から任意のステップへ移動できます。';
      return;
    }
    if (this.idx === 0 && this.t === 0 && !this.playing) {
      this.capHead.textContent = `▶ ${n} ステップの流れ`;
      this.capDesc.textContent = '再生すると、リクエストが各サービスを順に通り、届いた先のサービスが何をするかを表示します。';
      return;
    }
    const st = this.steps[this.idx];
    this.cap.style.setProperty('--ac', st.edge_color || DEF_EDGE);
    this.capHead.textContent = '';
    this.capHead.append(h('span', 'ap-cap-step', `${this.idx + 1}/${n}`), h('b', 'ap-cap-title', st.title || ''));
    if (st.operation) this.capHead.append(h('span', 'ap-cap-op', st.operation));
    // 同期 / 非同期、制御プレーン / データプレーン、並行の区別を文字でも示す(色だけに頼らない)
    if (st.par) this.capHead.append(h('span', 'ap-cap-chip par', `並行 ×${st.par.length}`));
    if (st.mode) this.capHead.append(h('span', 'ap-cap-chip ' + st.mode, st.mode === 'sync' ? '同期(応答を待つ)' : '非同期(待たない)'));
    if (st.plane) this.capHead.append(h('span', 'ap-cap-chip ' + st.plane, st.plane === 'control' ? '制御プレーン' : 'データプレーン'));
    const tgt = this.nodeMap.get(st.target);
    const route = st.par ? [...new Set(st.par.map((x) => x.source))].map((id) => this._name(id)).join(' / ') + ' → ' + st.par.map((x) => this._name(x.target) + (x.expect === 'fail' ? '(失敗)' : '')).join(' / ') : st.source === st.target ? `${this._name(st.source)} 内で処理` : [st.source, ...(st.via || []), st.target].map((id) => this._name(id)).join(' → ');
    this.capDesc.textContent = '';
    this.capDesc.append(h('span', 'ap-cap-route', route));
    const desc = st.description || (tgt?.description ? `${tgt.name}：${tgt.description}` : '');
    if (desc) this.capDesc.append(h('span', 'ap-cap-text', desc));
    this.cap.title = desc ? `${route} — ${desc}` : route;
  }

  _syncSpeed() { if (this.speedSel) this.speedSel.value = String(this.speed); }

  _ui() {
    const n = this.steps?.length || 0;
    this.btnPlay.textContent = this.playing ? '⏸ 一時停止' : (this.idx > 0 && this.idx < n ? '▶ 再開' : '▶ 通信開始');
    this.statusEl.textContent = this.playing ? 'PLAYING' : this.idx >= n && n ? 'COMPLETE' : 'PAUSED';
    this.statusEl.dataset.s = this.statusEl.textContent.toLowerCase();
    this.btnPlay.setAttribute('aria-pressed', this.playing);
    this.btnStep.disabled = this.idx >= n;
    this.progress.textContent = `${Math.min(this.idx, n)} / ${n}`;
    this._markSteps();
    this.host.classList.toggle('ap-playing', this.playing);
  }
}

export default ArchPlayer;
