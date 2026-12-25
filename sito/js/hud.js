/* ==========================================================================
   GILGAMESH.MOV · HUD
   - pannelli ridimensionabili e richiudibili trascinandone il bordo
     (generatori, parametri, timeline)
   - sezioni dei pannelli richiudibili cliccando l'intestazione
   - widget flottanti sopra la viewport: Info, Parametri live, Palette,
     Movimento, Loop. Trascinabili, minimizzabili, chiudibili.
   - colore d'accento, modalità meditazione (classe CSS .zen); tutto salvato in localStorage.
   ========================================================================== */
(() => {
  'use strict';

  const app = MJ.app, ui = MJ.ui;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = $('#app');
  const layer = $('#hudLayer');
  const KEY = 'metajpg.hud.v1';
  const pad = (n, k) => String(n).padStart(k, '0');

  const DEFAULTS = () => ({
    panels: { left: true, right: true, tl: true, mode: true },
    size: { left: 270, right: 360, tl: 118 },
    all: true,
    zen: false,
    accent: 'chartreuse',
    collapsed: {},
    widgets: {
      info: { on: true, min: false, ax: 'l', ay: 't', x: 12, y: 12 },
      params: { on: true, min: false, ax: 'r', ay: 't', x: 12, y: 12 },
      motion: { on: true, min: false, ax: 'l', ay: 'b', x: 12, y: 12 },
      loop: { on: true, min: false, ax: 'r', ay: 'b', x: 12, y: 12 },
      palette: { on: false, min: false, ax: 'l', ay: 't', x: 12, y: 230 },
    },
  });

  // l'altezza della timeline prima era salvata da app.js: la si eredita una volta
  function oldTlHeight() {
    try {
      const h = JSON.parse(localStorage.getItem('metamov.layout.v1') || '{}').tlH;
      return Number.isFinite(h) ? { tl: h } : {};
    } catch { return {}; }
  }
  let S = load();
  function load() {
    const d = DEFAULTS();
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!s) return { ...d, size: { ...d.size, ...oldTlHeight() } };
      return {
        ...d, ...s,
        panels: { ...d.panels, ...s.panels },
        size: { ...d.size, ...(s.size || oldTlHeight()) },
        widgets: Object.fromEntries(Object.keys(d.widgets).map((k) => [k, { ...d.widgets[k], ...(s.widgets || {})[k] }])),
        collapsed: s.collapsed || {},
      };
    } catch { return d; }
  }
  let saveT = 0;
  const save = () => { clearTimeout(saveT); saveT = setTimeout(() => localStorage.setItem(KEY, JSON.stringify(S)), 150); };

  /* ============================================================ colori */
  const COLORS = { chartreuse: '#CBC404', orange: '#CC3904', violet: '#5404CC', teal: '#04CCA3', olive: '#77742A', brown: '#4D3128' };
  const LIGHT_INK = new Set(['violet', 'brown']);
  const inkFor = (name) => (LIGHT_INK.has(name) ? '#ffffff' : '#0c0806');

  function applyAccent() {
    const a = COLORS[S.accent] ? S.accent : 'chartreuse';
    root.style.setProperty('--accent', COLORS[a]);
    root.style.setProperty('--accent-ink', inkFor(a));
    // anche gli overlay (hub, dialog) stanno fuori da #app
    document.documentElement.style.setProperty('--accent', COLORS[a]);
    document.documentElement.style.setProperty('--accent-ink', inkFor(a));
    $$('[data-accent]').forEach((i) => { i.classList.toggle('on', i.dataset.accent === a); i.setAttribute('aria-pressed', i.dataset.accent === a); });
  }

  // intestazioni a blocchi di colore pieno, presi dal quadratino .sq
  function paintHeaders() {
    for (const h of $$('.panel-h, .sec-h')) {
      const sq = $('.sq', h);
      const v = sq && sq.style.getPropertyValue('--c').trim();
      const m = v && v.match(/--(\w+)/);
      if (!m || !COLORS[m[1]]) continue;
      h.style.setProperty('--hc', COLORS[m[1]]);
      h.style.setProperty('--hct', inkFor(m[1]));
    }
  }

  /* =========================================================== pannelli */
  const PANEL_CLASS = { left: 'no-left', right: 'no-right', tl: 'no-tl', mode: 'no-mode' };
  function applyPanels() {
    for (const k in PANEL_CLASS) root.classList.toggle(PANEL_CLASS[k], !S.panels[k]);
    applySizes();
    root.classList.toggle('zen', !!S.zen);
    layer.classList.toggle('off', !S.all);
    $$('[data-hud-panel]').forEach((b) => b.classList.toggle('on', !!S.panels[b.dataset.hudPanel]));
    $$('[data-hud-all]').forEach((b) => b.classList.toggle('on', !!S.all));
    $$('[data-hud-zen]').forEach((b) => b.classList.toggle('on', !!S.zen));
    $$('[data-hud-w]').forEach((b) => b.classList.toggle('on', !!S.widgets[b.dataset.hudW].on));
    renderDock();
    requestAnimationFrame(() => { ui.fitAll(); ui.tlDraw(); placeAll(); });
  }
  function togglePanel(k) { S.panels[k] = !S.panels[k]; if (S.zen) S.zen = false; applyPanels(); save(); }

  /* Bordi trascinabili: ridimensionano il pannello accanto. Sotto metà della
     misura minima il pannello si chiude del tutto e resta solo il bordo, da cui
     lo si ritira fuori (trascinando, o con un clic). */
  const SPLIT = {
    left: { v: '--lw', min: 230, axis: 'clientX', dir: 1, grow: 'ArrowRight', shrink: 'ArrowLeft' },
    right: { v: '--rw', min: 300, axis: 'clientX', dir: -1, grow: 'ArrowLeft', shrink: 'ArrowRight' },
    tl: { v: '--tl-h', min: 84, axis: 'clientY', dir: -1, grow: 'ArrowUp', shrink: 'ArrowDown' },
  };
  const CENTER_MIN = 340; // larghezza che resta sempre alla viewport, bordi compresi
  function maxSize(k) {
    if (k === 'tl') return Math.max(SPLIT.tl.min, Math.round(innerHeight * 0.6));
    const o = k === 'left' ? 'right' : 'left';
    const other = S.panels[o] ? Math.max(SPLIT[o].min, Math.min(S.size[o], innerWidth - CENTER_MIN - SPLIT[k].min)) : 0;
    return Math.max(SPLIT[k].min, innerWidth - CENTER_MIN - other);
  }
  const clampSize = (k, n) => Math.round(Math.max(SPLIT[k].min, Math.min(maxSize(k), n)));
  // la misura salvata non cambia se la finestra si stringe: torna quando si riallarga
  function applySizes() {
    for (const k in SPLIT) {
      const n = clampSize(k, S.size[k]);
      root.style.setProperty(SPLIT[k].v, n + 'px');
      const h = $(`[data-split="${k}"]`);
      h.setAttribute('aria-valuemin', 0);
      h.setAttribute('aria-valuemax', maxSize(k));
      h.setAttribute('aria-valuenow', S.panels[k] ? n : 0);
    }
  }
  function setPanel(k, open) { if (S.panels[k] !== open) { S.panels[k] = open; applyPanels(); } }
  function initSplit(h) {
    const k = h.dataset.split, P = SPLIT[k];
    let d = null, reopened = -Infinity;
    h.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      h.setPointerCapture(e.pointerId);
      d = { at: e[P.axis], from: S.panels[k] ? clampSize(k, S.size[k]) : 0, saved: S.size[k], moved: false };
      h.classList.add('drag');
    });
    h.addEventListener('pointermove', (e) => {
      if (!d) return;
      const by = (e[P.axis] - d.at) * P.dir;
      if (!d.moved && Math.abs(by) < 3) return;
      d.moved = true;
      const n = d.from + by;
      const open = n >= P.min / 2;
      // chiudendo si conserva la misura di prima, per ritrovarla alla riapertura
      S.size[k] = open ? clampSize(k, n) : d.saved;
      setPanel(k, open);
      applySizes();
    });
    const end = (e) => {
      if (!d) return;
      if (!d.moved && !S.panels[k] && e.type === 'pointerup') { setPanel(k, true); reopened = e.timeStamp; }
      d = null;
      h.classList.remove('drag');
      save();
    };
    h.addEventListener('pointerup', end);
    h.addEventListener('pointercancel', end);
    h.addEventListener('dblclick', (e) => {
      if (e.timeStamp - reopened < 600) return; // il primo dei due clic ha appena riaperto il pannello
      S.size[k] = DEFAULTS().size[k];
      applySizes(); save();
    });
    h.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Enter') setPanel(k, !S.panels[k]);
      else if (e.key === P.grow || e.key === P.shrink) {
        const n = clampSize(k, S.size[k]);
        if (!S.panels[k]) { if (e.key === P.grow) setPanel(k, true); }
        else if (e.key === P.shrink && n <= P.min) setPanel(k, false);
        else S.size[k] = clampSize(k, n + (e.key === P.grow ? 20 : -20));
        applySizes();
      } else return;
      e.preventDefault(); e.stopPropagation(); // le frecce altrove spostano il frame
      save();
    });
  }
  $$('[data-split]').forEach(initSplit);
  addEventListener('resize', applySizes);

  function toggleZen() {
    S.zen = !S.zen; applyPanels(); save();
    // all'ingresso un cartello ben visibile spiega come uscire, poi sfuma
    if (S.zen) { zx.classList.remove('intro'); void zx.offsetWidth; zx.classList.add('intro'); }
  }
  function toggleAll() { S.all = !S.all; applyPanels(); save(); }

  // dock: ogni widget chiuso (e la barra modalità) lascia una linguetta per riaprirlo
  const dock = $('#hudDock');
  function renderDock() {
    if (!dock) return;
    dock.innerHTML = '';
    const add = (label, color, fn, title) => {
      const b = document.createElement('button');
      b.textContent = '+ ' + label;
      b.title = title;
      b.style.setProperty('--dc', COLORS[color]);
      b.style.setProperty('--dct', inkFor(color));
      b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
      dock.append(b);
    };
    // col HUD spento le linguette non servono: lo riaccende il pulsante HUD qui accanto
    if (S.all) for (const id in WIDGETS) if (!S.widgets[id].on) add(WIDGETS[id].title.split(' ')[0], WIDGETS[id].color, () => setWidget(id, true), 'Riapri widget ' + WIDGETS[id].title);
  }

  // sezioni richiudibili
  const secKey = (h) => (h.closest('.panel')?.id || '') + ':' + (h.dataset.key || h.textContent.trim());
  function initSections() {
    for (const h of $$('.panel-h, .sec-h')) {
      if (h.id === 'genName' || $('#genName', h)) h.dataset.key = 'generatore';
      const k = secKey(h);
      // il titolo diventa un pulsante: si raggiunge con Tab, il clic risale all'intestazione
      const b = document.createElement('button');
      b.className = 'sec-tg';
      const t = $('#genName', h) || [...h.childNodes].find((n) => n.nodeType === 3 && n.nodeValue.trim());
      t.before(b); b.append(t);
      setCollapsed(h, !!S.collapsed[k]);
      h.addEventListener('click', (e) => {
        if (e.target.closest('button:not(.sec-tg)')) return; // il pulsante ? non richiude la sezione
        const now = !isCollapsed(h);
        setCollapsed(h, now);
        S.collapsed[k] = now;
        save();
      });
    }
  }
  const isCollapsed = (h) => (h.classList.contains('sec-h') ? h.parentElement.classList.contains('collapsed') : h.classList.contains('collapsed'));
  function setCollapsed(h, on) {
    if (h.classList.contains('sec-h')) h.parentElement.classList.toggle('collapsed', on);
    else h.classList.toggle('collapsed', on);
    $('.sec-tg', h)?.setAttribute('aria-expanded', !on);
  }

  /* ============================================================ widget */
  const WIDGETS = {
    info: { title: 'INFO', color: 'chartreuse', build: buildInfo },
    params: { title: 'PARAMETRI LIVE', color: 'teal', build: buildParams },
    motion: { title: 'MOVIMENTO', color: 'violet', build: buildMotion },
    loop: { title: 'LOOP', color: 'orange', build: buildLoop },
    palette: { title: 'PALETTE', color: 'olive', build: buildPalette },
  };
  const live = {}; // id → { el, update }

  function makeWidget(id) {
    const W = WIDGETS[id];
    const el = document.createElement('div');
    el.className = 'hudw';
    el.dataset.w = id;
    el.style.setProperty('--wc', COLORS[W.color]);
    el.style.setProperty('--wct', inkFor(W.color));
    el.innerHTML = `<div class="hudw-h"><span class="t">${W.title}</span><button class="mn" title="Riduci">–</button><button class="cl" title="Chiudi">×</button></div><div class="hudw-b"></div>`;
    const body = $('.hudw-b', el);
    const update = W.build(body);
    $('.mn', el).addEventListener('click', (e) => {
      e.stopPropagation();
      S.widgets[id].min = !S.widgets[id].min;
      el.classList.toggle('min', S.widgets[id].min);
      $('.mn', el).textContent = S.widgets[id].min ? '+' : '–';
      place(id); save();
    });
    $('.cl', el).addEventListener('click', (e) => { e.stopPropagation(); setWidget(id, false); });
    drag(el, id);
    el.classList.toggle('min', !!S.widgets[id].min);
    $('.mn', el).textContent = S.widgets[id].min ? '+' : '–';
    layer.append(el);
    live[id] = { el, update };
    place(id);
    update(true);
  }
  function setWidget(id, on) {
    S.widgets[id].on = on;
    if (on && !live[id]) makeWidget(id);
    if (!on && live[id]) { live[id].el.remove(); delete live[id]; }
    if (on && !S.all) S.all = true;
    applyPanels(); save();
  }

  // posizione ancorata all'angolo più vicino: resiste ai resize della viewport
  function place(id) {
    const w = live[id]; if (!w) return;
    const s = S.widgets[id];
    const L = layer.getBoundingClientRect();
    const ew = w.el.offsetWidth, eh = w.el.offsetHeight;
    let x = s.ax === 'r' ? L.width - ew - s.x : s.x;
    let y = s.ay === 'b' ? L.height - eh - s.y : s.y;
    x = Math.max(0, Math.min(x, L.width - ew));
    y = Math.max(0, Math.min(y, L.height - eh));
    w.el.style.left = x + 'px';
    w.el.style.top = y + 'px';
  }
  const placeAll = () => Object.keys(live).forEach(place);
  new ResizeObserver(placeAll).observe(layer);

  function drag(el, id) {
    const h = $('.hudw-h', el);
    h.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      e.preventDefault();
      h.setPointerCapture(e.pointerId);
      const L = layer.getBoundingClientRect();
      const ox = e.clientX - el.offsetLeft, oy = e.clientY - el.offsetTop;
      el.classList.add('dragging');
      layer.append(el); // in primo piano
      const move = (ev) => {
        const x = Math.max(0, Math.min(ev.clientX - ox, L.width - el.offsetWidth));
        const y = Math.max(0, Math.min(ev.clientY - oy, L.height - el.offsetHeight));
        el.style.left = x + 'px'; el.style.top = y + 'px';
      };
      const up = () => {
        h.removeEventListener('pointermove', move);
        h.removeEventListener('pointerup', up);
        el.classList.remove('dragging');
        const x = el.offsetLeft, y = el.offsetTop, ew = el.offsetWidth, eh = el.offsetHeight;
        const s = S.widgets[id];
        s.ax = x + ew / 2 > L.width / 2 ? 'r' : 'l';
        s.ay = y + eh / 2 > L.height / 2 ? 'b' : 't';
        s.x = s.ax === 'r' ? L.width - ew - x : x;
        s.y = s.ay === 'b' ? L.height - eh - y : y;
        save();
      };
      h.addEventListener('pointermove', move);
      h.addEventListener('pointerup', up);
    });
  }

  /* ---------------------------------------------------------- INFO */
  function buildInfo(body) {
    body.innerHTML = `
      <div class="hw-big" data-f>0000<small>/0150</small></div>
      <div class="hw-name" data-n>—</div>
      <div class="hw-kv">
        <span>categoria</span><b><span class="hw-cat" data-c>—</span></b>
        <span>seed</span><b data-s>—</b>
        <span>formato</span><b data-r>—</b>
        <span>loop</span><b data-l>—</b>
        <span>fps</span><b data-p>—</b>
      </div>`;
    const q = (a) => $(`[data-${a}]`, body);
    const F = q('f'), N = q('n'), C = q('c'), Sd = q('s'), R = q('r'), Lp = q('l'), P = q('p');
    let gid = null;
    return () => {
      const sf = ui.shownFrame();
      const tf = app.loop ? sf % app.dur : sf;
      F.innerHTML = `${pad(tf, 4)}<small>/${pad(app.dur, 4)}</small>`;
      if (app.gen && app.gen.id !== gid) {
        gid = app.gen.id;
        N.textContent = app.gen.name;
        C.textContent = app.gen.category;
        const cv = ui.CAT_COLOR[app.gen.category] || 'var(--olive)';
        C.style.setProperty('--cc', cv);
        // testo bianco sui colori scuri/medi, inchiostro su quelli chiari
        C.style.setProperty('--cct', /violet|brown|orange|olive/.test(cv) ? '#ffffff' : '#0c0806');
      }
      Sd.textContent = app.seed;
      R.textContent = `${app.w}×${app.h}`;
      const method = app.loopMethod === 'auto' ? (app.gen?.loop || 'native') : app.loopMethod;
      Lp.textContent = app.params && app.params.pingpong && app.gen.params.some((d) => d.key === 'pingpong') ? 'andata/ritorno'
        : app.loop ? (method === 'crossfade' ? 'dissolvenza' : 'nativo') : 'off';
      P.textContent = `${Math.round(app.fpsMeasured || 0)}/${app.fps}`;
    };
  }

  /* -------------------------------------------------------- PARAMS */
  function buildParams(body) {
    const box = document.createElement('div');
    box.className = 'hw-params';
    body.append(box);
    let sig = '', rows = [];
    const MAX = 8;
    return () => {
      const g = app.gen, env = app.main && app.main.env;
      if (!g || !env) return;
      const defs = g.params.filter((d) => d.type === 'range');
      const autoOf = (d) => {
        const t = app.tracks['g.' + d.key];
        if (!t) return '';
        return t.keys.length ? 'k' : (t.lfo && t.lfo.on ? 'f' : '');
      };
      const list = defs.map((d) => ({ d, a: autoOf(d) }))
        .sort((x, y) => (!!y.a - !!x.a))
        .slice(0, MAX);
      const s = g.id + '|' + list.map((r) => r.d.key + r.a).join(',');
      if (s !== sig) {
        sig = s;
        box.innerHTML = '';
        rows = list.map(({ d, a }) => {
          const r = document.createElement('div');
          r.className = 'hw-p' + (a ? ' ' + a : '');
          r.innerHTML = `<span class="l">${a === 'k' ? '◆ ' : a === 'f' ? '∿ ' : ''}${d.label}</span><span class="v"></span><span class="b"><i></i></span>`;
          r.title = 'Trascina per cambiare · doppio clic: valore iniziale';
          box.append(r);
          scrub(r, d);
          return { d, v: $('.v', r), i: $('.b i', r) };
        });
        if (!rows.length) box.innerHTML = '<div class="hw-empty">nessun parametro continuo</div>';
        requestAnimationFrame(() => place('params'));
      }
      for (const r of rows) {
        const v = env.p[r.d.key];
        if (typeof v !== 'number') continue;
        const pct = Math.max(0, Math.min(1, (v - r.d.min) / (r.d.max - r.d.min || 1)));
        r.i.style.width = (pct * 100).toFixed(1) + '%';
        const dec = r.d.step >= 1 ? 0 : r.d.step >= 0.1 ? 1 : r.d.step >= 0.01 ? 2 : 3;
        r.v.textContent = v.toFixed(dec);
      }
    };
  }

  // trascinando una riga si cambia il parametro: utile soprattutto in meditazione, dove il pannello è nascosto
  function scrub(r, d) {
    const bar = $('.b', r);
    const send = (v, type) => {
      const sl = ui.paramSlider && ui.paramSlider(d.key);
      if (!sl) return;
      if (v != null) sl.value = v;
      sl.dispatchEvent(new Event(type, { bubbles: true }));
    };
    const valueAt = (x) => {
      const R = bar.getBoundingClientRect();
      const t = Math.max(0, Math.min(1, (x - R.left) / (R.width || 1)));
      const v = d.min + t * (d.max - d.min);
      return Math.round(v / d.step) * d.step;
    };
    r.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      r.setPointerCapture(e.pointerId);
      r.classList.add('scrub');
      send(valueAt(e.clientX), 'input');
      const move = (ev) => send(valueAt(ev.clientX), 'input');
      const up = () => {
        r.removeEventListener('pointermove', move);
        r.removeEventListener('pointerup', up);
        r.removeEventListener('pointercancel', up);
        r.classList.remove('scrub');
        send(null, 'change');
      };
      r.addEventListener('pointermove', move);
      r.addEventListener('pointerup', up);
      r.addEventListener('pointercancel', up);
    });
    r.addEventListener('dblclick', (e) => { e.stopPropagation(); send(null, 'dblclick'); });
  }

  /* ------------------------------------------------------- PALETTE */
  function buildPalette(body) {
    body.innerHTML = '<div class="hw-pal"></div><div class="hw-palname"></div>';
    const grid = $('.hw-pal', body), nm = $('.hw-palname', body);
    const sw = Array.from({ length: 16 }, () => { const i = document.createElement('i'); grid.append(i); return i; });
    let lastLut = null;
    return () => {
      const lut = app.main && app.main.env && app.main.env.lut;
      if (!lut || lut === lastLut) return;
      lastLut = lut;
      sw.forEach((i, k) => { i.style.background = lut.css[Math.round((k * 255) / 15)]; });
      const p = MJ.palettes.find((x) => x.id === app.paletteId);
      nm.textContent = (p ? p.name : app.paletteId) + (app.invert ? ' · invertita' : '');
    };
  }

  /* ---------------------------------------------------- MOVIMENTO
     Quanto cambia l'immagine da un frame all'altro, lungo tutto il loop.
       - grafico: una barra per frame del loop (altezza = movimento), il
         cursore è il frame corrente; clic sul grafico = salta a quel frame
       - avviso FERMO: la simulazione si è spenta (niente si muove)
       - avviso RUMORE: l'immagine cambia quasi tutta a ogni frame (sfarfallio)
       - giunzione: confronta l'ultimo frame del loop col primo; se il salto è
         molto più grande del movimento medio, il loop "scatta" quando riparte */
  function buildMotion(body) {
    const GW = 176, GH = 52, S = 160;
    body.innerHTML = `
      <canvas class="hw-motion" width="${GW}" height="${GH}" title="Movimento per frame del loop · clic = vai al frame"></canvas>
      <div class="hw-mrow"><span>movimento</span><b data-m>—</b></div>
      <div class="hw-mrow"><span>giunzione loop</span><b data-j>—</b></div>
      <div class="hw-alert" data-a></div>`;
    const cv = $('canvas', body), c = cv.getContext('2d');
    const M = $('[data-m]', body), J = $('[data-j]', body), AL = $('[data-a]', body);
    const sm = document.createElement('canvas');
    sm.width = sm.height = S;
    const sc = sm.getContext('2d', { willReadFrequently: true });
    let prev = null, prevF = -1, act = new Float32Array(0), first = null, seam = null;
    let sig = '', recent = [];
    const reset = () => { act = new Float32Array(app.dur); prev = null; first = null; seam = null; recent = []; };

    cv.addEventListener('click', (e) => {
      const r = cv.getBoundingClientRect();
      const f = Math.floor(((e.clientX - r.left) / r.width) * app.dur);
      ui.seek?.(Math.max(0, Math.min(app.dur - 1, f)));
    });

    const sample = () => {
      sc.drawImage(app.main.display, 0, 0, S, S);
      return sc.getImageData(0, 0, S, S).data.slice();
    };
    const diff = (a, b) => {
      // quota di pixel cambiati: anche un bordo sottile che cresce (Tiamat) conta
      let n = 0;
      for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) n++;
      return n / (a.length / 4); // 0..1
    };

    return () => {
      const m = app.main;
      if (!m || !m.display || !m.display.width) return;
      const s = `${app.gen?.id}|${app.dur}|${app.seed}|${app.w}x${app.h}`;
      if (s !== sig || act.length !== app.dur) { sig = s; reset(); }
      const sf = ui.shownFrame();
      const tf = app.loop ? ((sf % app.dur) + app.dur) % app.dur : Math.min(sf, app.dur - 1);
      if (sf !== prevF) {
        const cur = sample();
        if (prev && sf === prevF + 1) {
          const v = diff(cur, prev);
          act[tf] = act[tf] ? act[tf] * 0.5 + v * 0.5 : v;
          recent.push(v); if (recent.length > 45) recent.shift();
        } else if (prev && sf < prevF) {
          recent = []; // salto all'indietro / riavvio: la media ricomincia
        }
        // il frame 0 del primo giro è l'avvio a freddo: il loop riparte dal frame 0
        // dei giri successivi, quindi la giunzione si misura da lì
        if (tf === 0 && sf >= app.dur) first = cur;
        if (app.loop && tf === app.dur - 1 && first) seam = diff(cur, first);
        prev = cur; prevF = sf;
      }

      // grafico
      c.fillStyle = '#000'; c.fillRect(0, 0, GW, GH);
      let mx = 0.02;
      for (let i = 0; i < act.length; i++) if (act[i] > mx) mx = act[i];
      const bw = GW / app.dur;
      c.fillStyle = '#77742A';
      for (let i = 0; i < act.length; i++) {
        if (!act[i]) continue;
        const hgt = Math.max(1, Math.round((act[i] / mx) * (GH - 4)));
        c.fillRect(Math.floor(i * bw), GH - hgt, Math.max(1, Math.ceil(bw)), hgt);
      }
      c.fillStyle = '#CBC404';
      c.fillRect(Math.floor(tf * bw), 0, Math.max(1, Math.ceil(bw)), GH);

      // letture
      const avg = recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : 0;
      M.textContent = recent.length > 2 ? (avg * 100).toFixed(avg < 0.01 ? 2 : 1) + '%' : '—';
      let mean = 0, n = 0;
      for (let i = 0; i < act.length; i++) if (act[i]) { mean += act[i]; n++; }
      mean = n ? mean / n : 0;
      if (!app.loop) J.textContent = 'loop spento';
      else if (seam == null) J.textContent = 'in attesa…';
      else {
        const ratio = seam / Math.max(1e-4, mean);
        J.textContent = ratio < 2.5 ? 'pulita' : `scatto ×${ratio.toFixed(1)}`;
        J.classList.toggle('bad', ratio >= 2.5);
      }
      let alert = '';
      if (recent.length >= 45 && recent.every((v) => v === 0)) alert = 'FERMO · niente si muove: prova R (riavvia) o Randomizza';
      else if (recent.length >= 20 && avg > 0.85) alert = 'RUMORE · cambia quasi tutto a ogni frame';
      else if (app.loop && seam != null && seam / Math.max(1e-4, mean) >= 2.5) alert = 'Il loop scatta: prova Metodo → dissolvenza';
      AL.textContent = alert;
      AL.classList.toggle('on', !!alert);
    };
  }

  /* ---------------------------------------------------------- LOOP */
  function buildLoop(body) {
    const N = 24;
    body.innerHTML = '<div class="hw-loop"></div><div class="hw-loopt"><span data-a>—</span><b data-b>0%</b></div>';
    const g = $('.hw-loop', body);
    const seg = Array.from({ length: N }, () => { const i = document.createElement('i'); g.append(i); return i; });
    const A = $('[data-a]', body), Bv = $('[data-b]', body);
    let lastCur = -1, keySig = '';
    return () => {
      const sf = ui.shownFrame();
      const tf = app.loop ? sf % app.dur : Math.min(sf, app.dur - 1);
      const cur = Math.min(N - 1, Math.floor((tf / app.dur) * N));
      // segmenti con keyframe
      const ks = [];
      for (const p in app.tracks) for (const k of app.tracks[p].keys) ks.push(Math.min(N - 1, Math.floor((k.f / app.dur) * N)));
      const s = ks.join(',') + '|' + app.dur;
      if (cur !== lastCur || s !== keySig) {
        lastCur = cur; keySig = s;
        const set = new Set(ks);
        seg.forEach((i, k) => {
          i.className = (k < cur ? 'done' : k === cur ? 'cur' : '') + (set.has(k) ? ' key' : '');
        });
      }
      A.textContent = app.baked ? 'BAKED' : app.loop ? `${app.dur}f · ${(app.dur / app.fps).toFixed(1)}s` : 'lineare';
      Bv.textContent = Math.round((tf / app.dur) * 100) + '%';
    };
  }

  /* =========================================================== loop UI */
  function frame() {
    if (S.all) for (const id in live) live[id].update(false);
    requestAnimationFrame(frame);
  }

  /* ===================================================== menu / input */
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-hud-panel],[data-hud-w],[data-hud-all],[data-hud-zen],[data-hud-reset],[data-accent]');
    if (!t) return;
    if (t.dataset.accent) { S.accent = t.dataset.accent; applyAccent(); save(); return; }
    ui.closeMenus();
    if (t.dataset.hudPanel) togglePanel(t.dataset.hudPanel);
    else if (t.dataset.hudW) setWidget(t.dataset.hudW, !S.widgets[t.dataset.hudW].on);
    else if ('hudAll' in t.dataset) toggleAll();
    else if ('hudZen' in t.dataset) toggleZen();
    else if ('hudReset' in t.dataset) resetLayout();
  });
  function resetLayout() {
    const keepAccent = S.accent;
    S = DEFAULTS();
    S.accent = keepAccent;
    for (const id in live) { live[id].el.remove(); delete live[id]; }
    for (const id in S.widgets) if (S.widgets[id].on) makeWidget(id);
    for (const h of $$('.panel-h, .sec-h')) setCollapsed(h, false);
    applyPanels(); applyAccent(); save();
  }

  document.addEventListener('keydown', (e) => {
    if (e.target.matches?.('input:not([type=checkbox]), select, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.defaultPrevented || ui.modalOpen()) return; // Esc ha appena chiuso una finestra, o ce n'è una aperta
    if (e.key === 'Escape' && S.zen) { toggleZen(); return; }
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const map = { '[': () => togglePanel('left'), ']': () => togglePanel('right'), t: () => togglePanel('tl'), i: toggleAll, z: toggleZen };
    if (map[k]) { e.preventDefault(); map[k](); }
  });

  /* ============================================================ boot */
  const zx = document.createElement('button');
  zx.className = 'zen-exit';
  zx.textContent = 'Esci dalla meditazione · Esc';
  zx.addEventListener('click', () => toggleZen());
  layer.append(zx);
  paintHeaders();
  initSections();
  applyAccent();
  for (const id in S.widgets) if (S.widgets[id].on) makeWidget(id);
  applyPanels();
  requestAnimationFrame(frame);
  MJ.hud = { state: () => S, reset: resetLayout };
})();
