/* ==========================================================================
   GILGAMESH.MOV · app
   - View: una viewport (main o variante) = simulazione + catena post FX
   - Automazione: keyframe + LFO su ogni parametro numerico (gen e fx)
   - Timeline: righello, playhead, lane con curve e keyframe trascinabili
   - Loop perfetti: nativo (generatori ciclici) o dissolvenza incrociata
   - Export: PNG, sequenze (cartella/zip), video live
   Tutto è deterministico: seed + parametri + automazioni + frame.
   ========================================================================== */
(() => {
  'use strict';

  /* ================================================================ utils */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const el = (tag, cls, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  };
  const pad = (n, l) => String(Math.max(0, n | 0)).padStart(l, '0');
  const decimals = (step) => (String(step).split('.')[1] || '').length;
  const clampDef = (d, v) => {
    v = Math.min(d.max, Math.max(d.min, +v));
    return d.step >= 1 ? Math.round(v) : v;
  };
  const defaultsOf = (defs) => Object.fromEntries(defs.map((p) => [p.key, p.value]));
  const nextTick = () => new Promise((r) => setTimeout(r, 0));
  /* Le anteprime dell'hub sono GIF pre-renderizzate (tools/hub-thumbs.mjs).
     Il rendering dal vivo (makeThumbs) resta solo come ripiego per i generatori senza GIF. */
  const THUMB_V = 2; // aumentalo quando rigeneri le anteprime
  const thumbQueue = new Set();
  /* le GIF (~30-380 KB l'una) si scaricano solo dopo il load della pagina e solo
     per le schede visibili nella griglia dell'hub: loading="lazy" non basta,
     perché la griglia è abbastanza corta da rientrare tutta nella sua soglia */
  const pageLoaded = new Promise((r) => (document.readyState === 'complete' ? r() : addEventListener('load', r, { once: true })));
  const thumbObserver = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      thumbObserver.unobserve(e.target);
      pageLoaded.then(() => { e.target.src = e.target.dataset.src; });
    }
  }, { root: document.querySelector('#hubGrid'), rootMargin: '150px 0px' });
  let thumbRunning = false;
  const download = (blob, name) => {
    const a = el('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };

  /* ================================================================ state */
  const app = {
    gen: null,
    params: {},
    seed: 1337,
    w: 1080, h: 1080,
    fps: 30,
    playing: true,
    paletteId: 'metajpg',
    invert: false,
    bg: 'auto', // sfondo: 'auto' = primo colore della palette, oppure '#rrggbb'

    dur: 150,
    loop: true,
    loopMethod: 'auto',
    xfade: 24,
    preroll: null,

    tracks: {},       // path → { keys:[{f,v,ease}], lfo }
    locks: new Set(), // chiavi dei parametri che Randomizza non tocca
    fx: [],           // [{ uid, id, on, open, params }]
    selKey: null,     // { path, k }
    selPath: null,

    view: 'single',
    varMode: 'seed',
    varAmt: 0.25,
    main: null,
    variants: [],

    busy: false,
    cancel: false,

    fxQuality: 'auto', // 'auto' | 1 | 0.75 | 0.5 | 0.33 — scala della catena effetti in anteprima
    out: { fmt: 'mp4', q: 'alta', scale: 1, alpha: false, reps: 1 }, // file di output (sezione Render)
    fxQ: 1,            // scala effettiva in uso
    fxMs: 0,           // tempo medio della catena (ms)
    exporting: false,  // durante export/bake la catena gira sempre al 100%
    baked: null,
    rec: null,
  };
  MJ.app = app; // accesso da console per debug
  const currentLUT = () => MJ.lut(app.paletteId, app.invert, app.bg === 'auto' ? null : app.bg);
  const baseName = () => `gilgamesh_${app.gen.id}_s${app.seed}`;

  const CAT_COLOR = {
    'Caos': 'var(--violet)',
    'Simulazione': 'var(--teal)',
    'Automi Cellulari': 'var(--orange)',
    'Particelle': 'var(--chartreuse)',
    'Pattern Matematici': 'var(--text)',
    'Ornamenti': 'var(--olive)',
  };

  /* ================================================================ icons */
  const ICONS = {
    play: '<polygon points="3,1 12,7 3,13" fill="currentColor"/>',
    pause: '<rect x="3" y="2" width="3" height="10" fill="currentColor"/><rect x="8" y="2" width="3" height="10" fill="currentColor"/>',
    step: '<polygon points="2,2 8,7 2,12" fill="currentColor"/><rect x="9" y="2" width="3" height="10" fill="currentColor"/>',
    home: '<rect x="2" y="2" width="2" height="10" fill="currentColor"/><polygon points="12,2 5,7 12,12" fill="currentColor"/>',
    restart: '<path d="M11 7a4 4 0 1 1-1.4-3" stroke="currentColor" stroke-width="2" fill="none" shape-rendering="auto"/><polygon points="8,1 13,1 13,6" fill="currentColor"/>',
    loop: '<path d="M3 5h7v-2l3 3.5-3 3.5v-2H4v2H2V5z" fill="currentColor"/><rect x="2" y="10" width="2" height="2" fill="currentColor"/><rect x="2" y="11" width="9" height="1" fill="currentColor"/><rect x="10" y="8" width="1" height="4" fill="currentColor"/>',
    dice: '<rect x="1.5" y="1.5" width="11" height="11" stroke="currentColor" fill="none"/><rect x="3" y="3" width="2" height="2" fill="currentColor"/><rect x="6" y="6" width="2" height="2" fill="currentColor"/><rect x="9" y="9" width="2" height="2" fill="currentColor"/>',
    // seme: chicco con la linea di separazione e un piccolo germoglio
    seed: '<path d="M7 4.6c2.5 1.4 4 3.4 4 5.4 0 2-1.8 3.4-4 3.4S3 12 3 10c0-2 1.5-4 4-5.4z" stroke="currentColor" fill="none"/><path d="M7 7.6v4" stroke="currentColor"/><path d="M7 4.6V2.8M7 3c.8-1.3 2.2-1.8 3.6-1.5-.3 1.3-1.6 2-3 1.8M7 3c-.6-1-1.7-1.4-2.8-1.1.3 1 1.3 1.5 2.3 1.4" stroke="currentColor" fill="none"/>',
    sliders: '<rect x="1" y="3" width="12" height="1" fill="currentColor"/><rect x="1" y="7" width="12" height="1" fill="currentColor"/><rect x="1" y="11" width="12" height="1" fill="currentColor"/><rect x="3" y="1" width="2" height="5" fill="currentColor"/><rect x="9" y="5" width="2" height="5" fill="currentColor"/><rect x="5" y="9" width="2" height="5" fill="currentColor"/>',
    camera: '<rect x="1" y="4" width="12" height="8" fill="currentColor"/><rect x="4" y="2" width="5" height="2" fill="currentColor"/><rect x="5" y="6" width="4" height="4" fill="#241a15"/>',
    film: '<rect x="1.5" y="1.5" width="11" height="11" stroke="currentColor" fill="none"/><rect x="4" y="4" width="6" height="6" fill="currentColor"/><rect x="2" y="3" width="1" height="1" fill="currentColor"/><rect x="2" y="6" width="1" height="1" fill="currentColor"/><rect x="2" y="9" width="1" height="1" fill="currentColor"/><rect x="11" y="3" width="1" height="1" fill="currentColor"/><rect x="11" y="6" width="1" height="1" fill="currentColor"/><rect x="11" y="9" width="1" height="1" fill="currentColor"/>',
    rec: '<circle cx="7" cy="7" r="5" fill="#CC3904" shape-rendering="auto"/>',
    zoomin: '<circle cx="5.5" cy="5.5" r="4" stroke="currentColor" stroke-width="1.5" fill="none" shape-rendering="auto"/><path d="M8.5 8.5L13 13" stroke="currentColor" stroke-width="2" shape-rendering="auto"/><path d="M3.5 5.5h4M5.5 3.5v4" stroke="currentColor"/>',
    zoomout: '<circle cx="5.5" cy="5.5" r="4" stroke="currentColor" stroke-width="1.5" fill="none" shape-rendering="auto"/><path d="M8.5 8.5L13 13" stroke="currentColor" stroke-width="2" shape-rendering="auto"/><path d="M3.5 5.5h4" stroke="currentColor"/>',
    undo: '<path d="M5 4H9a3.5 3.5 0 0 1 0 7H4" stroke="currentColor" stroke-width="1.6" fill="none"/><polygon points="1,4 5,1 5,7" fill="currentColor"/>',
    redo: '<path d="M9 4H5a3.5 3.5 0 0 0 0 7h5" stroke="currentColor" stroke-width="1.6" fill="none"/><polygon points="13,4 9,1 9,7" fill="currentColor"/>',
    vsingle: '<rect x="1.5" y="1.5" width="11" height="11" stroke="currentColor" fill="none"/>',
    vfocus: '<rect x="1.5" y="1.5" width="7" height="11" stroke="currentColor" fill="none"/><rect x="10" y="1" width="3" height="3" fill="currentColor"/><rect x="10" y="5.5" width="3" height="3" fill="currentColor"/><rect x="10" y="10" width="3" height="3" fill="currentColor"/>',
    vquad: '<rect x="1.5" y="1.5" width="4.5" height="4.5" stroke="currentColor" fill="none"/><rect x="8" y="1.5" width="4.5" height="4.5" stroke="currentColor" fill="none"/><rect x="1.5" y="8" width="4.5" height="4.5" stroke="currentColor" fill="none"/><rect x="8" y="8" width="4.5" height="4.5" stroke="currentColor" fill="none"/>',
  };
  const icon = (name) => `<svg viewBox="0 0 14 14">${ICONS[name] || ''}</svg>`;
  const ICON_KF = '<svg viewBox="0 0 10 10"><path d="M5 0.5L9.5 5L5 9.5L0.5 5Z" fill="currentColor"/></svg>';
  const ICON_LOCK = '<svg viewBox="0 0 10 10"><rect x="1.5" y="4.5" width="7" height="5" fill="currentColor"/><path d="M3 4.5V3a2 2 0 0 1 4 0v1.5" stroke="currentColor" stroke-width="1.3" fill="none"/></svg>';
  const ICON_UNLOCK = '<svg viewBox="0 0 10 10"><rect x="1.5" y="4.5" width="7" height="5" stroke="currentColor" fill="none"/><path d="M3 4.5V3a2 2 0 0 1 3.9-.6" stroke="currentColor" stroke-width="1.3" fill="none"/></svg>';
  const ICON_LFO = '<svg viewBox="0 0 10 10"><path d="M0 5C1.5 0 3.5 0 5 5S8.5 10 10 5" stroke="currentColor" stroke-width="1.6" fill="none"/></svg>';
  $$('[data-icon]').forEach((b) => (b.innerHTML = icon(b.dataset.icon)));

  /* ================================================================= View */
  class View {
    constructor(kind, canvas) {
      this.kind = kind;
      this.display = canvas;
      this.dctx = canvas.getContext('2d');
      this.work = document.createElement('canvas');
      this.wctx = this.work.getContext('2d');
      // buffer della catena effetti: sempre su CPU (willReadFrequently). Molti effetti
      // leggono i pixel: con canvas misti GPU/CPU ogni copia forza una sincronizzazione lenta
      this.bufA = document.createElement('canvas');
      this.bufB = document.createElement('canvas');
      this.bufA.getContext('2d', { willReadFrequently: true });
      this.bufB.getContext('2d', { willReadFrequently: true });
      this.fxState = {};
      this.frame = 0;
      this.params = null;
      this.seed = 1;
      this.px = 1;
      this.w = this.h = 0;
      this.genId = null;
    }
    get base() {
      if (this.kind === 'main') return app.params;
      if (app.varMode === 'mutate' && this.params) return this.params;
      // generatori deterministici (seeded: false) ignorano il seed: la variante
      // ricava dal proprio seed una piccola variazione dei parametri, così non
      // resta identica all'originale e segue comunque le modifiche del principale
      if (app.gen.seeded === false) return mutate(app.params, MJ.rng(this.seed), Math.max(app.varAmt, 0.2));
      return app.params;
    }
    reset(render = true) {
      const g = app.gen;
      if (this.kind === 'main') this.seed = app.seed;
      const sc = this.kind === 'main' ? 1 : +$('#varRes').value;
      const w = Math.max(16, Math.round(app.w * sc));
      const h = Math.max(16, Math.round(app.h * sc));
      this.w = w; this.h = h; this.px = w / app.w;
      for (const c of [this.display, this.work, this.bufA, this.bufB]) {
        if (c.width !== w) c.width = w;
        if (c.height !== h) c.height = h;
      }
      const c = this.wctx;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = 1;
      c.globalCompositeOperation = 'source-over';
      c.imageSmoothingEnabled = true;
      c.fillStyle = currentLUT().css[0];
      c.fillRect(0, 0, w, h);
      this.fxState = {};
      this.frame = 0;
      this.pp = [];   // andata e ritorno: frame già calcolati, per ripercorrerli all'indietro
      this.ppO = 0;   // prossimo frame di uscita (0…L-1)
      this.genId = g.id;
      this.env = {
        ctx: c, w, h,
        p: evalParams(this.base, 'g.', g.params, 0),
        rng: MJ.rng(this.seed),
        noise: MJ.makeNoise(MJ.rng(this.seed * 7 + 13)),
        lut: currentLUT(),
        frame: 0, time: 0, fps: app.fps,
        px: this.px, loop: app.loop, L: app.dur, phase: 0,
      };
      this.state = g.setup(this.env);
      if (render) this.render();
    }
    render() {
      const e = this.env, f = this.frame;
      e.frame = f;
      e.fps = app.fps;
      e.time = f / app.fps;
      e.loop = app.loop;
      e.L = app.dur;
      e.phase = (((f % app.dur) + app.dur) % app.dur) / app.dur;
      e.lut = currentLUT();
      e.p = evalParams(this.base, 'g.', app.gen.params, f);
      app.gen.draw(e, this.state);
      runChain(this, f, false);
      this.frame++;
    }
  }

  /* ========================================================== automazione */
  function evalParams(base, prefix, defs, f) {
    const out = { ...base };
    for (const d of defs) {
      if (d.type !== 'range') continue;
      const tr = app.tracks[prefix + d.key];
      if (tr) out[d.key] = MJ.Auto.eval(tr, base[d.key], d, f, app.dur, app.loop);
    }
    return out;
  }

  function resolvePath(path) {
    if (path.startsWith('g.')) {
      const key = path.slice(2);
      const def = app.gen.params.find((d) => d.key === key);
      return def && { def, base: app.params, label: def.label, kind: 'gen' };
    }
    const [, uid, key] = path.split('.');
    const fx = app.fx.find((f) => f.uid === uid);
    if (!fx) return null;
    const E = MJ.effect(fx.id);
    const def = E.params.find((d) => d.key === key);
    return def && { def, base: fx.params, label: `${E.name} › ${def.label}`, kind: 'fx' };
  }

  const hasKeys = (p) => !!(app.tracks[p] && app.tracks[p].keys.length);
  const lfoOn = (p) => !!(app.tracks[p] && app.tracks[p].lfo && app.tracks[p].lfo.on);
  const track = (p) => app.tracks[p] || (app.tracks[p] = { keys: [], lfo: null });
  function cleanTrack(p) {
    const t = app.tracks[p];
    if (t && !t.keys.length && !(t.lfo && t.lfo.on)) delete app.tracks[p];
  }
  /* ------------------------------------------------- andata e ritorno */
  // uscita o (0…L-1) → frame di simulazione: 0,1,…,H-1 poi H-2,…,1 (H = L/2+1)
  const ppOn = () => !!(app.gen && app.params && app.params.pingpong && app.gen.params.some((d) => d.key === 'pingpong'));
  const ppHalf = () => Math.floor(app.dur / 2) + 1;
  function ppMap(o) {
    const L = app.dur;
    o = ((o % L) + L) % L;
    return o < ppHalf() ? o : L - o;
  }
  /** mostra il prossimo frame di uscita: lo calcola (andata) o lo riprende dalla cache (ritorno) */
  function ppStep(v) {
    const s = ppMap(v.ppO);
    // simulazione già avanti senza frame salvati (andata e ritorno appena attivato): riparte da zero
    if (s < v.frame && !v.pp[s]) { v.reset(false); v.ppO = 0; return ppStep(v); }
    if (s >= v.frame) {
      while (v.frame <= s) {
        v.render();
        const c = v.pp[v.frame - 1] || document.createElement('canvas');
        c.width = v.w; c.height = v.h;
        c.getContext('2d').drawImage(v.display, 0, 0);
        v.pp[v.frame - 1] = c;
      }
    } else if (v.pp[s]) {
      v.dctx.drawImage(v.pp[s], 0, 0);
    }
    v.ppO = (v.ppO + 1) % app.dur;
  }

  function shownFrame() {
    if (app.baked) return app.baked.i;
    if (ppOn()) return (app.main.ppO - 1 + app.dur) % app.dur;
    return Math.max(0, app.main.frame - 1);
  }
  function autoFrame() {
    const f = shownFrame();
    return app.loop ? f % app.dur : Math.min(f, app.dur - 1);
  }
  function setKey(path, f, v) {
    const t = track(path);
    const k = t.keys.find((k) => k.f === f);
    if (k) k.v = v;
    else {
      t.keys.push({ f, v, ease: 'smooth' });
      t.keys.sort((a, b) => a.f - b.f);
    }
  }

  function toggleKey(path, all) {
    const r = resolvePath(path);
    if (!r) return;
    const f = autoFrame();
    const tr = app.tracks[path];
    const cur = MJ.Auto.keysValue(tr, r.base[r.def.key], f, app.dur, app.loop);
    if (all) {
      if (tr) { r.base[r.def.key] = cur; tr.keys = []; cleanTrack(path); }
      status('Keyframe rimossi');
    } else if (!tr || !tr.keys.length) {
      track(path).keys.push({ f, v: r.base[r.def.key], ease: 'smooth' });
      status(`Keyframe creato: ${r.label} @ ${f}`);
    } else {
      const i = tr.keys.findIndex((k) => k.f === f);
      if (i >= 0) {
        tr.keys.splice(i, 1);
        if (!tr.keys.length) r.base[r.def.key] = cur;
        cleanTrack(path);
        status(`Keyframe rimosso @ ${f}`);
      } else {
        setKey(path, f, cur);
        status(`Keyframe aggiunto: ${r.label} @ ${f}`);
      }
    }
    if (app.selKey && app.selKey.path === path) selectKey(null);
    afterAutoChange(path);
  }

  function toggleLfo(path) {
    const t = track(path);
    if (!t.lfo) t.lfo = { on: true, shape: 'sine', cycles: 1, depth: 0.3, phase: 0 };
    else t.lfo.on = !t.lfo.on;
    cleanTrack(path);
    afterAutoChange(path);
  }

  function afterAutoChange(path) {
    refreshRowState(path);
    syncRows();
    updateModeKV();
    tlDraw();
    const r = resolvePath(path);
    markDirty(r && r.kind === 'fx' ? 'fx' : 'gen');
  }

  /* ========================================================= post FX chain */
  function loopFrame(f) { return app.loop ? f % app.dur : f; }

  /* La catena effetti in anteprima può girare a risoluzione ridotta (q < 1):
     il generatore resta a piena risoluzione, solo gli effetti lavorano su
     buffer più piccoli e il risultato viene riscalato. Cambiare q non
     riavvia la simulazione. Export, bake e snapshot usano sempre q = 1. */
  function chainScale(v, forceFull) {
    if (forceFull || app.exporting || v.kind !== 'main') return 1;
    return app.fxQ;
  }
  function runChain(v, f, still, forceFull = false) {
    const active = app.fx.filter((x) => x.on);
    const out = v.dctx;
    if (!active.length) {
      out.globalCompositeOperation = 'copy';
      out.drawImage(v.work, 0, 0);
      out.globalCompositeOperation = 'source-over';
      return;
    }
    const t0 = performance.now();
    const q = chainScale(v, forceFull);
    const w = Math.max(16, Math.round(v.w * q)), h = Math.max(16, Math.round(v.h * q));
    // stato effetti separato per scala: cambiare qualità non sporca le scie del 100%
    const qKey = q === 1 ? 'full' : 'q' + q;
    if (v.fxQKey !== qKey) { v.fxStates = v.fxStates || {}; v.fxStates[v.fxQKey || 'full'] = v.fxState; v.fxState = v.fxStates[qKey] || {}; v.fxQKey = qKey; }
    for (const c of [v.bufA, v.bufB]) { if (c.width !== w) c.width = w; if (c.height !== h) c.height = h; }
    let src = v.work;
    if (q !== 1) {
      const c0 = v.bufB.getContext('2d');
      c0.setTransform(1, 0, 0, 1, 0, 0);
      c0.globalAlpha = 1;
      c0.globalCompositeOperation = 'copy';
      c0.imageSmoothingEnabled = false; // campionamento netto: niente colori intermedi
      c0.drawImage(v.work, 0, 0, w, h);
      c0.globalCompositeOperation = 'source-over';
      src = v.bufB;
    }
    let k = 0;
    for (const fx of active) {
      const E = MJ.effect(fx.id);
      const dst = src === v.bufA ? v.bufB : v.bufA;
      const c = dst.getContext('2d');
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = 1;
      c.globalCompositeOperation = 'source-over';
      c.imageSmoothingEnabled = true;
      c.fillStyle = '#000';
      c.fillRect(0, 0, w, h);
      const st = v.fxState[fx.uid] || (v.fxState[fx.uid] = {});
      E.apply({
        src, dst, ctx: c, w, h, st, still,
        p: evalParams(fx.params, `fx.${fx.uid}.`, E.params, f),
        frame: f, lf: loopFrame(f), L: app.dur,
        lut: currentLUT(),
        seed: (v.seed * 131 + k * 7) | 0,
        px: v.px * q,
      });
      src = dst;
      k++;
    }
    out.globalCompositeOperation = 'copy';
    out.imageSmoothingEnabled = false;
    out.drawImage(src, 0, 0, v.w, v.h);
    out.imageSmoothingEnabled = true;
    out.globalCompositeOperation = 'source-over';
    if (v.kind === 'main' && !forceFull && !app.exporting) {
      const ms = performance.now() - t0;
      app.fxMs = app.fxMs ? app.fxMs * 0.85 + ms * 0.15 : ms;
    }
  }

  // qualità automatica: scende se la catena mangia troppo del tempo di un frame, risale quando c'è margine
  const FXQ_STEPS = [1, 0.75, 0.5, 0.33];
  let fxqT = 0;
  function autoFxQuality(now) {
    if (app.fxQuality !== 'auto') { app.fxQ = +app.fxQuality; return; }
    if (!app.fx.some((f) => f.on)) { app.fxQ = 1; app.fxMs = 0; return; }
    if (now - fxqT < 900 || !app.playing) return;
    const budget = 1000 / app.fps;
    let i = FXQ_STEPS.indexOf(app.fxQ); if (i < 0) i = 0;
    if (app.fxMs > budget * 0.55 && i < FXQ_STEPS.length - 1) i++;
    else if (i > 0) {
      const r = FXQ_STEPS[i - 1] / FXQ_STEPS[i];
      if (app.fxMs * r * r < budget * 0.3) i--;
    }
    if (FXQ_STEPS[i] !== app.fxQ) { app.fxQ = FXQ_STEPS[i]; app.fxMs *= 1; fxqT = now; updateFxQReadout(); }
    else fxqT = now;
  }
  function updateFxQReadout() {
    const t = `FX ${Math.round(app.fxQ * 100)}%${app.fxQuality === 'auto' ? ' auto' : ''}`;
    const e = $('#stFxQ'); if (e) { e.textContent = t; e.classList.toggle('low', app.fxQ < 1); }
  }

  /* ========================================================= param rows UI */
  const rows = {};
  /** voce scelta: classe per l'aspetto, aria-pressed per gli screen reader */
  const mark = (node, on) => { node.classList.toggle('on', on); node.setAttribute('aria-pressed', on); };

  function buildRow(def, path, base, onChange) {
    const row = el('div', 'prow');
    const head = el('div', 'phead');
    const api = { def, path, base, el: row };
    const auto = def.type === 'range' && !def.reset;
    row.append(head);

    if (auto) {
      const kf = el('button', 'ab kf', ICON_KF);
      kf.title = 'Keyframe al frame corrente · Shift+clic rimuove tutti i keyframe';
      kf.addEventListener('click', (e) => toggleKey(path, e.shiftKey));
      head.append(kf);
      api.kf = kf;
    }
    head.append(el('label', '', def.label));

    if (def.type === 'range') {
      if (auto) {
        const lf = el('button', 'ab lf', ICON_LFO);
        lf.title = 'LFO (oscillatore loopabile)';
        lf.addEventListener('click', () => toggleLfo(path));
        head.append(lf);
        api.lf = lf;
      }
      const num = el('input', 'num');
      num.type = 'number'; num.min = def.min; num.max = def.max; num.step = def.step;
      const sl = el('input', 'slider');
      sl.type = 'range'; sl.min = def.min; sl.max = def.max; sl.step = def.step;
      const dec = decimals(def.step);
      api.show = (v, from) => {
        if (from !== 'sl') sl.value = v;
        if (from !== 'num') num.value = (+v).toFixed(dec);
        sl.style.setProperty('--pct', ((v - def.min) / (def.max - def.min)) * 100 + '%');
      };
      api.set = (v, from) => {
        v = clampDef(def, v);
        base[def.key] = v;
        api.show(v, from);
      };
      const apply = (v, from) => {
        if (isNaN(+v)) return;
        v = clampDef(def, v);
        if (hasKeys(path)) {
          setKey(path, autoFrame(), v);
          api.show(v, from);
          tlDraw();
          updateKeyInsp();
        } else api.set(v, from);
        onChange(def, 'input');
      };
      sl.addEventListener('input', () => apply(sl.value, 'sl'));
      sl.addEventListener('change', () => onChange(def, 'commit'));
      num.addEventListener('change', () => { apply(num.value, 'num'); onChange(def, 'commit'); });
      sl.addEventListener('dblclick', () => { apply(def.value); onChange(def, 'commit'); });
      api.show(base[def.key]);
      head.append(num);
      const wrap = el('div', 'slwrap');
      wrap.append(sl);
      if (auto) {
        const mk = el('i', 'marker hidden');
        wrap.append(mk);
        api.marker = mk;
      }
      row.append(wrap);
      api.sl = sl; api.num = num;
    } else if (def.type === 'select') {
      const sel = el('select', 'sel');
      for (const o of def.options) sel.append(new Option(o, o));
      api.set = (v) => { base[def.key] = v; sel.value = v; };
      sel.addEventListener('change', () => { api.set(sel.value); onChange(def, 'commit'); });
      api.set(base[def.key]);
      row.append(sel);
    } else if (def.type === 'bool') {
      const lab = el('label', 'chk');
      const cb = el('input'); cb.type = 'checkbox'; cb.setAttribute('aria-label', def.label);
      lab.append(cb, el('span'), document.createTextNode('attivo'));
      api.set = (v) => { base[def.key] = !!v; cb.checked = !!v; };
      cb.addEventListener('change', () => { api.set(cb.checked); onChange(def, 'commit'); });
      api.set(base[def.key]);
      row.append(lab);
    }
    rows[path] = api;
    if (auto) refreshRowState(path);
    return row;
  }

  function refreshRowState(path) {
    const r = rows[path];
    if (!r || !r.kf) return;
    const tr = app.tracks[path];
    const keyed = hasKeys(path), lfo = lfoOn(path);
    r.el.classList.toggle('keyed', keyed);
    r.el.classList.toggle('lfoed', lfo && !keyed);
    r.kf.classList.toggle('on', keyed);
    r.lf.classList.toggle('on', lfo);
    r.marker.classList.toggle('hidden', !lfo);
    if (!keyed) { r.kf.classList.remove('here'); r.show(r.base[r.def.key]); }

    if (lfo && !r.panel) {
      const l = tr.lfo;
      const pnl = el('div', 'lfopanel');
      const shape = el('select', 'sel');
      MJ.Auto.SHAPES.forEach((s) => shape.append(new Option(s, s)));
      shape.value = l.shape;
      const mk = (val, step, min, max) => {
        const n = el('input', 'num');
        n.type = 'number'; n.step = step; n.min = min; n.max = max; n.value = val;
        return n;
      };
      const cyc = mk(l.cycles, 1, 1, 64);
      const dep = mk(l.depth, 0.01, 0, 2);
      const ph = mk(l.phase, 0.01, 0, 1);
      const upd = () => {
        l.shape = shape.value;
        l.cycles = Math.max(1, Math.round(+cyc.value || 1));
        l.depth = Math.max(0, +dep.value || 0);
        l.phase = +ph.value || 0;
        cyc.value = l.cycles;
        syncRows(); tlDraw();
        markDirty(path.startsWith('fx.') ? 'fx' : 'gen');
      };
      [shape, cyc, dep, ph].forEach((x) => x.addEventListener('change', upd));
      pnl.append(el('span', '', 'Forma'), shape, el('span', '', 'Cicli / loop'), cyc,
        el('span', '', 'Profondità'), dep, el('span', '', 'Fase'), ph);
      r.el.append(pnl);
      r.panel = pnl;
    } else if (!lfo && r.panel) {
      r.panel.remove();
      r.panel = null;
    }
  }

  function syncRows() {
    const f = shownFrame();
    const af = autoFrame();
    for (const path in app.tracks) {
      const r = rows[path];
      if (!r || !r.sl) continue;
      const tr = app.tracks[path];
      const base = r.base[r.def.key];
      if (tr.keys.length) {
        const kv = MJ.Auto.keysValue(tr, base, f, app.dur, app.loop);
        if (document.activeElement !== r.sl && document.activeElement !== r.num) r.show(clampDef(r.def, kv));
        if (r.kf) r.kf.classList.toggle('here', tr.keys.some((k) => k.f === af));
      }
      if (tr.lfo && tr.lfo.on) {
        const v = MJ.Auto.eval(tr, base, r.def, f, app.dur, app.loop);
        r.marker.style.left = ((v - r.def.min) / (r.def.max - r.def.min)) * 100 + '%';
      }
    }
  }

  function revealRow(path) {
    const r = rows[path];
    if (!r) return;
    setTab(path.startsWith('fx.') ? 'fx' : 'gen');
    const card = r.el.closest('.fxcard');
    if (card && card.classList.contains('collapsed')) card.classList.remove('collapsed');
    r.el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    r.el.classList.remove('flash');
    void r.el.offsetWidth;
    r.el.classList.add('flash');
  }

  /* ======================================================= generatore UI */
  /* andata e ritorno: durata = 2 × punto di ritorno (la timeline resta coerente) */
  function ppSyncDur() {
    if (!ppOn()) return false;
    const d = Math.max(4, 2 * Math.round(app.params.ppTurn || app.dur / 2));
    if (d === app.dur) return false;
    app.dur = d;
    $('#dur').value = d;
    updateDur();
    return true;
  }
  function ppRowState() {
    const r = rows['g.ppTurn'];
    if (r) r.el.classList.toggle('dim', !app.params.pingpong);
  }
  function onGenChange(def, kind) {
    if (def.key === 'pingpong' || def.key === 'ppTurn') {
      ppRowState();
      if (ppSyncDur()) { if (kind === 'commit' || def.type === 'bool') resetAll(true); else markDirty('gen'); return; }
    }
    if (def.reset) { if (kind === 'commit') resetAll(true); return; }
    markDirty('gen');
  }

  let lockSyncs = [];
  function syncLocks() { lockSyncs.forEach((f) => f()); }
  function buildParamsUI() {
    const box = $('#params');
    box.innerHTML = '';
    lockSyncs = [];
    for (const k in rows) if (k.startsWith('g.')) delete rows[k];
    // stesse categorie, nello stesso ordine, per tutti i generatori (js/params-guide.js)
    for (const grp of MJ.paramLayout(app.gen)) {
      const h = el('div', 'pgroup');
      h.append(el('span', 'pg-name', grp.cat));
      h.title = grp.help;
      // lucchetto di gruppo: blocca/sblocca tutti i parametri della categoria
      const gl = el('button', 'ab lk grp');
      gl.title = 'Blocca o sblocca il gruppo per Randomizza';
      const keys = grp.defs.map((d) => d.key);
      const syncG = () => {
        const all = keys.every((k) => app.locks.has(k));
        gl.innerHTML = all ? ICON_LOCK : ICON_UNLOCK;
        gl.classList.toggle('on', all);
        gl.classList.toggle('some', !all && keys.some((k) => app.locks.has(k)));
      };
      gl.addEventListener('click', () => {
        const all = keys.every((k) => app.locks.has(k));
        keys.forEach((k) => (all ? app.locks.delete(k) : app.locks.add(k)));
        syncLocks();
      });
      h.append(gl);
      lockSyncs.push(syncG);
      box.append(h);
      for (const def of grp.defs) {
        const row = buildRow(def, 'g.' + def.key, app.params, onGenChange);
        const lk = el('button', 'ab lk');
        lk.title = 'Blocca per Randomizza: il dado non cambia questo parametro';
        const syncR = () => { const on = app.locks.has(def.key); lk.innerHTML = on ? ICON_LOCK : ICON_UNLOCK; lk.classList.toggle('on', on); row.classList.toggle('locked', on); };
        lk.addEventListener('click', () => { app.locks.has(def.key) ? app.locks.delete(def.key) : app.locks.add(def.key); syncLocks(); });
        row.firstChild.prepend(lk);
        lockSyncs.push(syncR);
        const help = MJ.paramHelp(app.gen, def);
        if (help) {
          row.firstChild.after(el('div', 'phelp', help));
          const lab = row.querySelector('.phead label');
          if (lab) lab.title = help;
        }
        box.append(row);
      }
    }
    syncLocks();
    ppRowState();
  }
  // descrizioni dei parametri: visibili di default, si nascondono col pulsante "?"
  {
    const KEY = 'gilgamesh.paramHelp';
    let on = true;
    try { on = localStorage.getItem(KEY) !== '0'; } catch (e) { /* storage bloccato */ }
    const apply = () => { $('#params').classList.toggle('show-help', on); $('#helpTg').classList.toggle('on', on); };
    $('#helpTg').addEventListener('click', () => {
      on = !on;
      apply();
      try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) { /* storage bloccato */ }
    });
    apply();
  }

  function applyValues(obj) {
    for (const k in obj) {
      const r = rows['g.' + k];
      if (r) r.set(obj[k]);
      else app.params[k] = obj[k];
    }
  }

  function buildPresetUI() {
    const sel = $('#preset');
    sel.innerHTML = '';
    const presets = app.gen.presets || {};
    sel.append(new Option(Object.keys(presets).length ? 'Preset…' : 'Nessun preset', ''));
    for (const name in presets) sel.append(new Option(name, name));
  }
  $('#preset').addEventListener('change', (e) => {
    const pr = (app.gen.presets || {})[e.target.value];
    if (!pr) return;
    applyValues({ ...defaultsOf(app.gen.params), ...pr });
    resetAll(true);
    status(`Preset: ${e.target.value}`);
  });

  /* ================================================= randomizzazione sicura
     Il vecchio Randomizza pescava ogni parametro uniforme su tutto il range:
     combinazioni estreme facevano "impazzire" i generatori (schermo pieno,
     rumore, pattern spariti). Ora:
       1. si parte da un preset (o dai default), cioè da un punto che funziona;
       2. si spostano solo alcuni parametri, di una quantità moderata (gaussiana);
       3. ogni candidato viene renderizzato in piccolo fuori schermo e confrontato
          col generatore ai default: se è vuoto/piatto o rumore, si riprova. */
  const PROBE = 200;
  const probeCanvas = document.createElement('canvas');
  probeCanvas.width = probeCanvas.height = PROBE;
  const probeCtx = probeCanvas.getContext('2d', { willReadFrequently: true });

  function imageStats(d) {
    const N = d.length >> 2, hist = new Uint32Array(4096), key = new Uint16Array(N);
    for (let i = 0, j = 0; j < N; i += 4, j++) {
      const k = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4);
      key[j] = k; hist[k]++;
    }
    let max = 0, ncol = 0;
    for (let k = 0; k < 4096; k++) { if (hist[k] > max) max = hist[k]; if (hist[k] > N * 0.004) ncol++; }
    let edges = 0;
    for (let y = 0; y < PROBE - 1; y++) {
      for (let x = 0; x < PROBE - 1; x++) {
        const j = y * PROBE + x;
        if (key[j] !== key[j + 1] || key[j] !== key[j + PROBE]) edges++;
      }
    }
    return { dom: max / N, ncol, edge: edges / ((PROBE - 1) * (PROBE - 1)) };
  }

  /** rende il generatore in piccolo per qualche frame e misura l'immagine */
  function probeGen(g, params, seed) {
    const c = probeCtx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.filter = 'none';
    c.fillStyle = '#000'; c.fillRect(0, 0, PROBE, PROBE);
    const env = {
      ctx: c, w: PROBE, h: PROBE, p: { ...params },
      rng: MJ.rng(seed), noise: MJ.makeNoise(MJ.rng(seed * 7 + 13)), lut: currentLUT(),
      frame: 0, time: 0, fps: app.fps, px: PROBE / 1080, loop: app.loop, L: app.dur, phase: 0,
    };
    try {
      const st = g.setup(env);
      const n = Math.min(90, Math.max(30, g.thumbFrames || 40));
      const t0 = performance.now();
      for (let i = 0; i < n; i++) {
        env.frame = i; env.time = i / app.fps; env.phase = (i % app.dur) / app.dur;
        g.draw(env, st);
        if (performance.now() - t0 > 220) break; // generatori lenti: basta un assaggio
      }
      return imageStats(c.getImageData(0, 0, PROBE, PROBE).data);
    } catch (err) {
      return null;
    }
  }

  /** quanto un candidato si allontana dal "carattere" del generatore (0 = sano) */
  function badness(m, ref) {
    if (!m) return 99;
    let b = 0;
    const domMax = Math.max(0.95, ref.dom + 0.03);
    if (m.dom > domMax) b += (m.dom - domMax) * 40 + 1;           // vuoto / tinta unica
    const edgeMax = Math.max(0.3, ref.edge * 2.2);
    if (m.edge > edgeMax) b += (m.edge - edgeMax) * 8 + 1;        // rumore di colore
    const edgeMin = ref.edge * 0.3;
    if (m.edge < edgeMin) b += (edgeMin - m.edge) / Math.max(0.01, edgeMin) + 0.5; // forme giganti / nessuna struttura
    if (m.ncol < 2) b += 1;
    return b;
  }

  const refCache = new Map();
  function refStats(g) {
    const k = g.id + '|' + app.paletteId + '|' + app.invert + '|' + app.bg;
    if (!refCache.has(k)) refCache.set(k, probeGen(g, defaultsOf(g.params), 1337) || { dom: 0.5, ncol: 4, edge: 0.1 });
    return refCache.get(k);
  }

  const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) / 0.577; // ≈ N(0,1)

  function proposeParams(g, strength) {
    if (g.randomize) return { ...app.params, ...g.randomize(app.params) };
    const presets = Object.values(g.presets || {});
    const base = { ...defaultsOf(g.params) };
    if (presets.length && Math.random() < 0.7) Object.assign(base, presets[(Math.random() * presets.length) | 0]);
    const out = { ...base };
    for (const d of g.params) {
      if (d.rand === false) continue;
      if (d.type === 'range') {
        // i parametri strutturali (reset: griglia, numero agenti…) cambiano più di rado
        if (Math.random() > (d.reset ? 0.25 : 0.6)) continue;
        const lo = d.rmin ?? d.min, hi = d.rmax ?? d.max;
        let v = base[d.key] + gauss() * strength * (hi - lo);
        v = Math.min(hi, Math.max(lo, v));
        out[d.key] = clampDef(d, Math.round(v / d.step) * d.step);
      } else if (d.type === 'select') {
        if (Math.random() < 0.2) out[d.key] = d.options[(Math.random() * d.options.length) | 0];
      }
    }
    return out;
  }

  let randToken = 0;
  /** i parametri bloccati restano al valore attuale */
  const keepLocked = (o) => { for (const k of app.locks) if (k in app.params) o[k] = app.params[k]; return o; };
  async function randomizeParams() {
    const g = app.gen, tok = ++randToken;
    if (g.params.every((d) => app.locks.has(d.key))) { status('Tutti i parametri sono bloccati: sblocca qualcosa per randomizzare.', 'busy'); return; }
    status('Cerco parametri…');
    await nextTick();
    const ref = refStats(g);
    let best = null, bestB = Infinity;
    for (let tries = 0; tries < 10; tries++) {
      // dopo qualche tentativo fallito i salti si accorciano
      const cand = keepLocked(proposeParams(g, tries < 4 ? 0.16 : tries < 7 ? 0.1 : 0.05));
      const b = badness(probeGen(g, cand, app.seed), ref);
      if (tok !== randToken || app.gen !== g) return; // nel frattempo è cambiato qualcosa
      if (b < bestB) { best = cand; bestB = b; }
      if (b === 0) break;
      await nextTick();
    }
    if (bestB > 0) {
      // nessun candidato sano: un preset intatto (o i default) è sempre una scelta sicura
      const presets = Object.values(g.presets || {});
      best = keepLocked({ ...defaultsOf(g.params), ...(presets.length ? presets[(Math.random() * presets.length) | 0] : {}) });
    }
    applyValues(best);
    $('#preset').value = '';
    resetAll(true);
    status(app.locks.size ? `Parametri randomizzati (${app.locks.size} bloccati)` : 'Parametri randomizzati');
  }

  function loadGen(id) {
    const g = MJ.generators.find((x) => x.id === id) || MJ.generators[0];
    app.gen = g;
    app.params = defaultsOf(g.params);
    app.locks.clear();
    for (const p in app.tracks) if (p.startsWith('g.')) delete app.tracks[p];
    app.selKey = null;
    buildParamsUI();
    buildPresetUI();
    $$('.gitem').forEach((it) => mark(it, it.dataset.id === g.id));
    $$('#menuGens .mi[data-gen]').forEach((it) => mark(it, it.dataset.gen === g.id));
    $('#genName').textContent = g.name;
    resetAll(true);
    if (app.view !== 'single') remixAll();
    setPlaying(true);
    updateKeyInsp();
    status(`Caricato: ${g.name}`);
  }

  /* ============================================================ post FX UI */
  let fxUid = 0;
  const fxSel = $('#fxAdd');
  fxSel.append(new Option('+ Aggiungi effetto…', ''));
  MJ.effects.forEach((E) => fxSel.append(new Option(E.name, E.id)));
  fxSel.addEventListener('change', () => {
    if (fxSel.value) addFx(fxSel.value);
    fxSel.value = '';
  });

  function addFx(id) {
    const E = MJ.effect(id);
    app.fx.push({ uid: 'f' + ++fxUid, id, on: true, open: true, params: defaultsOf(E.params) });
    buildFxUI();
    fxChanged();
    status(`Effetto aggiunto: ${E.name}`);
  }
  function removeFx(uid) {
    app.fx = app.fx.filter((f) => f.uid !== uid);
    for (const p in app.tracks) if (p.startsWith(`fx.${uid}.`)) delete app.tracks[p];
    for (const v of allViews()) delete v.fxState[uid];
    if (app.selKey && app.selKey.path.startsWith(`fx.${uid}.`)) selectKey(null);
    buildFxUI();
    fxChanged();
  }
  function moveFx(uid, d) {
    const i = app.fx.findIndex((f) => f.uid === uid);
    const j = i + d;
    if (j < 0 || j >= app.fx.length) return;
    [app.fx[i], app.fx[j]] = [app.fx[j], app.fx[i]];
    buildFxUI();
    fxChanged();
  }
  function fxChanged() {
    const n = app.fx.filter((f) => f.on).length;
    $('#fxCount').textContent = app.fx.length ? `·${n}` : '';
    updateModeKV();
    tlDraw();
    markDirty('fx');
  }
  function buildFxUI() {
    const list = $('#fxList');
    list.innerHTML = '';
    for (const k in rows) if (k.startsWith('fx.')) delete rows[k];
    if (!app.fx.length) {
      list.append(el('div', 'fx-empty', 'Nessun effetto nella catena.<br>Aggiungine uno dal menu qui sopra.'));
      return;
    }
    app.fx.forEach((fx, i) => {
      if (i) {
        // freccia tra un effetto e il successivo: la catena va dall'alto verso il basso
        const arrow = el('div', 'fx-arrow', '<svg viewBox="0 0 7 8"><path d="M3 0h1v4h3v1h-1v1h-1v1h-1v1h-1v-1h-1v-1h-1v-1h-1v-1h3z"/></svg>');
        arrow.setAttribute('aria-hidden', 'true');
        list.append(arrow);
      }
      const E = MJ.effect(fx.id);
      const card = el('div', 'fxcard' + (fx.on ? '' : ' off') + (fx.open ? '' : ' collapsed'));
      const head = el('div', 'fx-head');
      const chk = el('label', 'chk');
      const cb = el('input'); cb.type = 'checkbox'; cb.checked = fx.on; cb.setAttribute('aria-label', E.name);
      chk.append(cb, el('span'));
      cb.addEventListener('change', () => { fx.on = cb.checked; card.classList.toggle('off', !fx.on); fxChanged(); });
      const name = el('button', 'fx-name', E.name);
      name.setAttribute('aria-expanded', !!fx.open);
      name.title = 'Mostra / nascondi parametri';
      name.addEventListener('click', () => { fx.open = !fx.open; card.classList.toggle('collapsed', !fx.open); name.setAttribute('aria-expanded', !!fx.open); });
      const up = el('button', 'btn mini', '▲'); up.title = 'Sposta su';
      const dn = el('button', 'btn mini', '▼'); dn.title = 'Sposta giù';
      const rm = el('button', 'btn mini', '×'); rm.title = 'Rimuovi';
      up.addEventListener('click', () => moveFx(fx.uid, -1));
      dn.addEventListener('click', () => moveFx(fx.uid, 1));
      rm.addEventListener('click', () => removeFx(fx.uid));
      head.append(chk, el('span', 'fx-idx', pad(i + 1, 2)), name, up, dn, rm);
      const body = el('div', 'fx-body');
      for (const def of E.params) body.append(buildRow(def, `fx.${fx.uid}.${def.key}`, fx.params, () => markDirty('fx')));
      card.append(head, body);
      list.append(card);
    });
  }

  /* =============================================================== palette */
  function selectPalette(id) {
    queueMicrotask(() => bgUI && bgUI());
    app.paletteId = id;
    markPalette(id);
    refCache.clear();
    markDirty('gen');
  }
  function markPalette(id) {
    $$('.pal').forEach((r) => {
      r.classList.toggle('on', r.dataset.id === id);
      $('.nm', r).setAttribute('aria-pressed', r.dataset.id === id);
    });
  }
  function buildPaletteUI() {
    const box = $('#palettes');
    // la lista viene ricreata: il focus torna sulla stessa palette, o su "+ Nuova" se non c'è più
    const had = box.contains(document.activeElement) && document.activeElement.closest('.pal')?.dataset.id;
    box.innerHTML = '';
    for (const pal of MJ.palettes) {
      const row = el('div', 'pal' + (pal.custom ? ' custom' : ''));
      row.dataset.id = pal.id;
      const bar = el('div', 'bar');
      for (const c of pal.stops) { const sw = el('i'); sw.style.background = c; bar.append(sw); } // tinte piatte, niente gradienti
      const nm = el('button', 'nm', pal.name); // il clic risale alla riga
      if (pal.custom) nm.dataset.noi18n = '';
      row.append(nm, bar);
      if (pal.custom) {
        const ed = el('button', 'pal-ed', '✎');
        ed.title = 'Modifica palette';
        ed.addEventListener('click', (e) => { e.stopPropagation(); openPaletteEditor(pal); });
        row.append(ed);
      }
      row.addEventListener('click', () => selectPalette(pal.id));
      box.append(row);
    }
    markPalette(app.paletteId);
    if (had) ($$('.pal').find((r) => r.dataset.id === had)?.querySelector('.pal-ed') || $('#palNew')).focus({ preventScroll: true });
    if (!MJ.palettes.some((p) => p.id === app.paletteId)) selectPalette(MJ.palettes[0].id);
  }
  $('#palNew').addEventListener('click', () => openPaletteEditor(null));

  /** editor palette personali: da 2 a 8 colori in codice esadecimale */
  function openPaletteEditor(pal) {
    const editing = !!pal;
    let stops = pal ? pal.stops.slice() : ['#120c09', '#5404CC', '#CC3904', '#CBC404'];
    const norm = (v) => {
      v = String(v).trim().replace(/^#?/, '#');
      if (/^#[0-9a-f]{3}$/i.test(v)) v = '#' + [...v.slice(1)].map((c) => c + c).join('');
      return MJ.isHex(v) ? v.toUpperCase() : null;
    };
    openDialog(editing ? 'Modifica palette' : 'Nuova palette', `
      <div class="frow"><span>Nome</span><input class="num pe-name" id="peName" maxlength="24" value="${editing ? pal.name.replace(/"/g, '&quot;') : 'Mia palette'}"></div>
      <div class="pe-prev" id="pePrev"></div>
      <div class="pe-list" id="peList"></div>
      <div class="pe-tools">
        <button class="btn mini" id="peAdd">+ Colore</button>
        <button class="btn mini" id="peRev">Inverti ordine</button>
      </div>
      <div class="frow"><span>Incolla codici</span><input class="num pe-paste" id="pePaste" placeholder="#120C09, #5404CC, #CC3904…"></div>
      <div class="note">Da 2 a 8 colori, dal più scuro (valori bassi) al più chiaro (valori alti). Formato #RRGGBB. Le palette personali restano salvate in questo browser.</div>
      <div class="note pe-err" id="peErr"></div>`,
      [
        ...(editing ? [{ label: 'Elimina', act: () => {
          MJ.userPalettes.remove(pal.id);
          closeDialog();
          buildPaletteUI();
          if (app.paletteId === pal.id) selectPalette(MJ.palettes[0].id);
          status('Palette eliminata.');
        } }] : []),
        { label: 'Annulla', act: closeDialog },
        { label: 'Salva', primary: true, act: () => {
          const vals = stops.map(norm);
          if (vals.some((v) => !v)) { $('#peErr').textContent = 'Ci sono codici non validi: usa il formato #RRGGBB.'; return; }
          const name = $('#peName').value.trim() || 'Palette';
          const id = MJ.userPalettes.put({ id: editing ? pal.id : null, name, stops: vals });
          closeDialog();
          buildPaletteUI();
          selectPalette(id);
          status(`Palette "${name}" salvata.`);
        } },
      ]);
    $('#dlgFoot .btn')?.classList.toggle('danger', editing);
    const list = $('#peList');
    function preview() {
      const ok = stops.map(norm);
      const prev = $('#pePrev');
      prev.innerHTML = '';
      const flat = el('div', 'pe-flat');
      for (const c of ok) { const i = el('i'); i.style.background = c || 'transparent'; if (!c) i.classList.add('bad'); flat.append(i); }
      const grad = el('div', 'pe-grad');
      const good = ok.filter(Boolean);
      if (good.length >= 2) grad.style.background = `linear-gradient(90deg, ${good.join(',')})`;
      prev.append(flat, grad);
      $('#peErr').textContent = ok.some((v) => !v) ? 'Ci sono codici non validi: usa il formato #RRGGBB.' : '';
      $('#peAdd').disabled = stops.length >= 8;
    }
    function render() {
      list.innerHTML = '';
      stops.forEach((c, i) => {
        const row = el('div', 'pe-row');
        const pick = el('input');
        pick.type = 'color';
        pick.value = norm(c) || '#000000';
        const hex = el('input', 'num pe-hex');
        hex.value = c;
        hex.maxLength = 7;
        hex.spellcheck = false;
        const del = el('button', 'btn mini', '×');
        del.title = 'Rimuovi colore';
        del.disabled = stops.length <= 2;
        pick.addEventListener('input', () => { stops[i] = pick.value.toUpperCase(); hex.value = stops[i]; preview(); });
        hex.addEventListener('input', () => {
          stops[i] = hex.value;
          const n = norm(hex.value);
          hex.classList.toggle('bad', !n);
          if (n) pick.value = n;
          preview();
        });
        del.addEventListener('click', () => { stops.splice(i, 1); render(); });
        row.append(el('span', 'pe-n', String(i + 1)), pick, hex, del);
        list.append(row);
      });
      preview();
    }
    $('#peAdd').addEventListener('click', () => {
      if (stops.length >= 8) return;
      stops.push(norm(stops[stops.length - 1]) || '#FFFFFF');
      render();
    });
    $('#peRev').addEventListener('click', () => { stops.reverse(); render(); });
    $('#pePaste').addEventListener('input', (e) => {
      const found = (e.target.value.match(/#?\b[0-9a-f]{6}\b/gi) || []).map(norm).filter(Boolean);
      if (found.length >= 2) { stops = found.slice(0, 8); render(); }
    });
    render();
    $('#peName').focus();
  }
  $('#invert').addEventListener('change', (e) => { app.invert = e.target.checked; bgUI(); markDirty('gen'); });

  /* ---------------------------------------------------- colore di sfondo */
  // le palette partono quasi tutte dal nero: qui lo sfondo si sceglie a parte
  const BG_PRESETS = [
    ['#000000', 'Nero'], ['#101418', 'Grafite'], ['#0b1640', 'Notte blu'], ['#1e0b33', 'Inchiostro viola'],
    ['#2a0d0d', 'Sangue di bue'], ['#0d2a1c', 'Verde bottiglia'], ['#3a2a1a', 'Terra d’ombra'], ['#5404cc', 'Violetto'],
    ['#cbc404', 'Chartreuse'], ['#d9cbb0', 'Argilla'], ['#f1e9d6', 'Carta'], ['#ffffff', 'Bianco'],
  ];
  const bgRow = $('#bgRow');
  function bgUI() {
    const cur = app.bg;
    bgRow.querySelectorAll('[data-bg]').forEach((b) => b.classList.toggle('on', b.dataset.bg === cur));
    const custom = cur !== 'auto' && !BG_PRESETS.some(([h]) => h === cur);
    $('#bgCustom').classList.toggle('on', custom);
    if (cur !== 'auto') $('#bgPick').value = cur;
    $('#bgAuto').style.setProperty('--c', MJ.lut(app.paletteId, app.invert).css[0]);
  }
  function setBg(v, quiet) {
    v = v === 'auto' || !/^#[0-9a-f]{6}$/i.test(v || '') ? 'auto' : v.toLowerCase();
    app.bg = v;
    bgUI();
    if (!quiet) { resetAll(true); status(v === 'auto' ? 'Sfondo dalla palette' : `Sfondo ${v}`); }
  }
  (() => {
    const mk = (hex, name) => {
      const b = el('button', 'bg-sw');
      b.dataset.bg = hex; b.title = name; b.style.setProperty('--c', hex);
      b.addEventListener('click', () => setBg(hex));
      return b;
    };
    const auto = el('button', 'bg-sw bg-auto', 'A');
    auto.id = 'bgAuto'; auto.dataset.bg = 'auto'; auto.title = 'Automatico: lo sfondo della palette';
    auto.addEventListener('click', () => setBg('auto'));
    const swatches = el('div', 'bg-sws');
    swatches.append(auto, ...BG_PRESETS.map(([h, n]) => mk(h, n)));
    $('#bgCustom').addEventListener('click', () => $('#bgPick').click());
    $('#bgPick').addEventListener('input', (e) => setBg(e.target.value));
    $('#bgDice').addEventListener('click', () => {
      // variazione: colore casuale, a volte scuro, a volte chiaro, a volte saturo
      const h = Math.random() * 360, r = Math.random();
      const [s, l] = r < 0.45 ? [20 + Math.random() * 60, 4 + Math.random() * 12]
        : r < 0.75 ? [10 + Math.random() * 30, 82 + Math.random() * 14] : [55 + Math.random() * 40, 30 + Math.random() * 30];
      const k = (n) => (n + h / 30) % 12, a = (s / 100) * Math.min(l / 100, 1 - l / 100);
      const f = (n) => Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
      setBg('#' + [f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, '0')).join(''));
    });
    bgRow.prepend(swatches);
    bgUI();
  })();

  /* ======================================================= output / render */
  function setSize(w, h) {
    app.w = Math.max(16, Math.min(8192, w | 0));
    app.h = Math.max(16, Math.min(8192, h | 0));
    resetAll(true);
  }
  $('#fps').addEventListener('change', (e) => {
    app.fps = Math.max(1, Math.min(120, +e.target.value || 30));
    e.target.value = app.fps;
    updateDur();
  });
  $('#seed').addEventListener('change', (e) => {
    app.seed = (+e.target.value | 0) >>> 0;
    e.target.value = app.seed;
    resetAll(true);
  });

  // varianti
  $('#varMode').addEventListener('change', (e) => { app.varMode = e.target.value; remixAll(); });
  const varAmt = $('#varAmt'), varAmtNum = $('#varAmtNum');
  const setVarAmt = (v) => {
    app.varAmt = Math.min(1, Math.max(0, +v || 0));
    varAmt.value = app.varAmt;
    varAmtNum.value = app.varAmt.toFixed(2);
    varAmt.style.setProperty('--pct', app.varAmt * 100 + '%');
  };
  varAmt.addEventListener('input', () => setVarAmt(varAmt.value));
  varAmt.addEventListener('change', () => app.varMode === 'mutate' && remixAll());
  varAmtNum.addEventListener('change', () => { setVarAmt(varAmtNum.value); if (app.varMode === 'mutate') remixAll(); });
  setVarAmt(app.varAmt);
  $('#varRes').addEventListener('change', () => app.variants.forEach((v) => v.reset(true)) || fitAll());

  function loopPlan() {
    const L = app.dur;
    if (ppOn()) return { L, method: 'pingpong', X: 0, pre: 0 };
    const method = !app.loop ? 'none' : app.loopMethod === 'auto' ? app.gen.loop || 'crossfade' : app.loopMethod;
    const X = method === 'crossfade' ? Math.max(1, Math.min(app.xfade | 0, Math.floor(L / 2))) : 0;
    let pre = app.preroll;
    if (pre == null) pre = method === 'native' ? L : 0;
    if (method === 'native') pre = Math.ceil(pre / L) * L;
    return { L, method, X, pre };
  }

  function updateRenderInfo() {
    if (!app.gen) return;
    const p = loopPlan();
    const names = { none: 'nessuno (lineare)', native: 'nativo', crossfade: 'dissolvenza', pingpong: 'andata e ritorno' };
    const memMB = p.X ? Math.round((p.X * app.w * app.h * 4) / 1048576) : 0;
    const rowsHtml = [
      ['Risoluzione', `${app.w}×${app.h}`],
      ['Frame output', p.L],
      ['Durata', (p.L / app.fps).toFixed(2) + ' s'],
      ['Loop del generatore', app.gen.loop === 'native' ? 'nativo' : 'dissolvenza'],
      ['Metodo usato', names[p.method]],
      ['Pre-roll', p.pre + ' f'],
      ['Sovrapposizione', p.X ? p.X + ' f' : '—'],
      ['Memoria x-fade', memMB ? '~' + memMB + ' MB' : '—'],
      ['Effetti attivi', app.fx.filter((f) => f.on).length],
      ['Parametri animati', Object.keys(app.tracks).length],
    ];
    $('#renderInfo').innerHTML = rowsHtml.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
    updateOutUI();
  }

  /* ============================================================ viewports */
  // zoom: null = adatta allo spazio disponibile, altrimenti pixel a schermo per pixel del file (1 = 100%)
  // panX/panY: spostamento dal centro, in pixel a schermo
  // lock: nel menu proporzioni, larghezza e altezza in pixel cambiano insieme
  const layout = { zoom: null, panX: 0, panY: 0, lock: false };
  try {
    const saved = JSON.parse(localStorage.getItem('metamov.layout.v1') || '{}');
    const z = +saved.zoom;
    layout.lock = saved.lock === true;
    if (z > 0) layout.zoom = Math.max(0.05, Math.min(8, z));
  } catch (e) { /* layout salvato illeggibile: default */ }
  const allViews = () => [app.main, ...app.variants];

  function fitView(v) {
    const vp = v.display.parentElement;
    if (!vp || !vp.clientWidth || !v.w) return;
    const fit = Math.min((vp.clientWidth - 24) / v.w, (vp.clientHeight - 24) / v.h);
    v.fitScale = Math.max(0.01, fit);
    // in meditazione e in installazione si vede sempre l'immagine intera
    const zoomed = v === app.main && layout.zoom && !$('#app').classList.contains('zen');
    v.viewScale = zoomed ? layout.zoom : v.fitScale;
    const cw = Math.max(1, Math.floor(v.w * v.viewScale)), ch = Math.max(1, Math.floor(v.h * v.viewScale));
    v.display.style.width = cw + 'px';
    v.display.style.height = ch + 'px';
    if (v !== app.main) return;
    // ci si sposta solo lungo i lati che escono dalla viewport
    const mx = Math.max(0, (cw + 24 - vp.clientWidth) / 2), my = Math.max(0, (ch + 24 - vp.clientHeight) / 2);
    if (zoomed) {
      layout.panX = Math.max(-mx, Math.min(mx, layout.panX));
      layout.panY = Math.max(-my, Math.min(my, layout.panY));
    }
    v.display.style.translate = zoomed ? `${layout.panX}px ${layout.panY}px` : '';
    v.display.classList.toggle('pan', !!zoomed && (mx > 0 || my > 0));
  }
  function fitAll() {
    fitView(app.main);
    $('#stRes').textContent = `${app.w}×${app.h}`;
    if (app.view !== 'single') app.variants.forEach(fitView);
    syncAspectUI();
    syncZoomUI();
  }
  new ResizeObserver(() => fitAll()).observe($('#views'));

  /* ------------------------------------------- layout ridimensionabile
     - menu "proporzioni" nella toolbar: sceglie il rapporto del riquadro (e
       quindi del file in uscita, a parità di lato corto) tra quelli pronti o
       scritto a mano, oppure le dimensioni esatte in pixel.
     - zoom della viewport principale: pulsanti nella toolbar, tasti + e −,
       ctrl/⌘ + rotella; quando l'immagine esce dal riquadro si trascina.
     I bordi trascinabili di pannelli e timeline stanno in hud.js. */
  const LAYOUT_KEY = 'metamov.layout.v1';
  function saveLayout() { try { localStorage.setItem(LAYOUT_KEY, JSON.stringify({ zoom: layout.zoom, lock: layout.lock })); } catch (e) { /* storage pieno o bloccato */ } }

  const RATIOS = [
    [1, 1, 'Quadrato'], [4, 5, 'Ritratto social'], [3, 4, 'Ritratto'], [2, 3, 'Foto verticale'], [9, 16, 'Storie · verticale'],
    [16, 9, 'Video · orizzontale'], [3, 2, 'Foto'], [4, 3, 'Classico'], [2, 1, 'Panoramico'], [21, 9, 'Cinema'],
  ];
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const ratioOf = (w, h) => RATIOS.find(([a, b]) => Math.abs(w / h - a / b) < 0.006);
  function sizeFor(a, b, short = Math.min(app.w, app.h)) {
    let w, h;
    if (a >= b) { h = short; w = Math.round((short * a) / b); } else { w = short; h = Math.round((short * b) / a); }
    const k = Math.min(1, 8192 / Math.max(w, h));
    w = Math.round(w * k); h = Math.round(h * k);
    return [w - (w % 2), h - (h % 2)];
  }
  function icoStyle(node, a, b, max) {
    const k = max / Math.max(a, b);
    node.style.width = Math.max(3, Math.round(a * k)) + 'px';
    node.style.height = Math.max(3, Math.round(b * k)) + 'px';
  }
  // ultimo rapporto scelto, con il lato corto da cui è partito: uno molto allungato può
  // ridurlo (limite di 8192 px) e senza questo il rapporto successivo resterebbe piccolo
  let ratioFrom = null;
  // rapporto tenuto dal lucchetto dei pixel; il lato calcolato è pari, come per le proporzioni
  let lockRatio = 1;
  const even = (n) => Math.max(16, 2 * Math.round(n / 2));
  const lockedH = (w) => even(w / lockRatio);
  const lockedW = (h) => even(h * lockRatio);
  function syncAspectUI() {
    const r = ratioOf(app.w, app.h);
    const g = gcd(app.w, app.h);
    // un rapporto scritto a mano resta com'è stato scritto (2.39:1, non 43:18)
    const typed = !r && ratioFrom && ratioFrom.w === app.w && ratioFrom.h === app.h ? ratioFrom : null;
    const free = typed ? `${typed.a}:${typed.b}` : `${app.w / g}:${app.h / g}`;
    $('#arLbl').textContent = r ? `${r[0]}:${r[1]}` : free.length < 8 ? free : (app.w / app.h).toFixed(2) + ':1';
    icoStyle($('#arIco'), app.w, app.h, 11);
    $$('#arDrop .ar-it').forEach((it) => mark(it, !!r && it.dataset.r === `${r[0]}:${r[1]}`));
    // i campi seguono il formato attuale, tranne mentre ci si scrive
    if (!$('#arDrop').contains(document.activeElement)) {
      const [a, b] = r || (typed ? [typed.a, typed.b] : free.length < 8 ? [app.w / g, app.h / g] : [+(app.w / app.h).toFixed(2), 1]);
      $('#arRW').value = a; $('#arRH').value = b;
      $('#arPW').value = app.w; $('#arPH').value = app.h;
      // il lucchetto tiene il rapporto esatto se il formato ne è solo l'arrotondamento
      const fits = (q) => even(app.w / q) === app.h || even(app.h * q) === app.w;
      if (!fits(lockRatio)) lockRatio = fits(a / b) ? a / b : app.w / app.h;
    }
  }
  function applyRatio(a, b) {
    const same = ratioFrom && ratioFrom.w === app.w && ratioFrom.h === app.h;
    const short = same ? ratioFrom.short : Math.min(app.w, app.h);
    const [w, h] = sizeFor(a, b, short);
    if (w !== app.w || h !== app.h) setSize(w, h);
    ratioFrom = { w: app.w, h: app.h, a, b, short };
    syncAspectUI();
    status(`Proporzioni ${a}:${b} · ${app.w}×${app.h}`);
  }

  const ZOOMS = [0.05, 0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.5, 2, 3, 4, 6, 8];
  function syncZoomUI() {
    const z = app.main.viewScale || 1;
    $('#zoomLbl').textContent = Math.round(z * 100) + '%';
    $('#zoomLbl').classList.toggle('on', !layout.zoom);
    $('#btnZoomOut').disabled = z <= ZOOMS[0] + 1e-3;
    $('#btnZoomIn').disabled = z >= ZOOMS[ZOOMS.length - 1] - 1e-3;
  }
  // at: punto dello schermo che deve restare fermo (default: centro della viewport)
  function setZoom(z, at) {
    if ($('#app').classList.contains('zen')) return;
    const m = app.main, old = m.viewScale || 1;
    if (!layout.zoom) layout.panX = layout.panY = 0;
    if (z) {
      z = Math.max(ZOOMS[0], Math.min(ZOOMS[ZOOMS.length - 1], z));
      const r = m.display.parentElement.getBoundingClientRect();
      const dx = at ? at.x - r.left - r.width / 2 : 0, dy = at ? at.y - r.top - r.height / 2 : 0;
      layout.panX = dx - ((dx - layout.panX) * z) / old;
      layout.panY = dy - ((dy - layout.panY) * z) / old;
    }
    layout.zoom = z || null;
    fitAll();
    saveLayout();
  }
  function stepZoom(dir) {
    const z = app.main.viewScale || 1;
    const next = dir > 0 ? ZOOMS.find((v) => v > z * 1.02) : ZOOMS.findLast((v) => v < z * 0.98);
    if (next) setZoom(next);
  }
  {
    const cv = $('#cv');
    cv.parentElement.addEventListener('wheel', (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      setZoom((app.main.viewScale || 1) * Math.exp(-Math.max(-60, Math.min(60, px)) * 0.006), { x: e.clientX, y: e.clientY });
    }, { passive: false });
    let d = null;
    cv.addEventListener('pointerdown', (e) => {
      if (e.button || !cv.classList.contains('pan')) return;
      cv.setPointerCapture(e.pointerId);
      d = { x: e.clientX - layout.panX, y: e.clientY - layout.panY };
      cv.classList.add('panning');
    });
    cv.addEventListener('pointermove', (e) => {
      if (!d) return;
      layout.panX = e.clientX - d.x; layout.panY = e.clientY - d.y;
      fitView(app.main);
    });
    const end = () => { d = null; cv.classList.remove('panning'); };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
  }
  {
    const menu = $('#arMenu'), drop = $('#arDrop');
    drop.append(el('div', 'ar-h', 'Proporzioni'));
    const grid = el('div', 'ar-grid');
    for (const [a, b, desc] of RATIOS) {
      const it = el('button', 'ar-it');
      it.dataset.r = `${a}:${b}`;
      const box = el('span', 'ar-box');
      const i = el('i');
      icoStyle(i, a, b, 26);
      box.append(i);
      it.append(box, el('span', '', `${a}:${b}`));
      it.title = desc;
      it.addEventListener('click', () => {
        close();
        applyRatio(a, b);
      });
      grid.append(it);
    }
    drop.append(grid);
    // riga con due campi e OK: Invio in un campo vale come OK
    const pair = (title, sep, ids, attrs, error, apply) => {
      const row = el('form', 'ar-row');
      row.noValidate = true;
      const [a, b] = ids.map((id, i) => {
        const n = el('input', 'num');
        n.id = id; n.type = 'number';
        n.setAttribute('aria-label', i ? 'Altezza' : 'Larghezza');
        Object.assign(n, attrs);
        n.addEventListener('focus', () => n.select());
        return n;
      });
      const ok = el('button', 'btn mini', 'OK');
      row.append(el('span', 'ar-row-t', title), a, el('span', 'ar-x', sep), b, ok);
      row.addEventListener('submit', (e) => {
        e.preventDefault();
        const bad = [a, b].find((n) => !(+n.value >= +n.min && +n.value > 0 && +n.value <= +n.max));
        if (bad) { bad.focus(); status(error, 'busy'); return; }
        const v = [+a.value, +b.value]; // prima di close(), che rimette i valori attuali
        close();
        apply(...v);
      });
      drop.append(row);
      return [a, b, row];
    };
    drop.append(el('div', 'ar-h', 'Personalizzato'));
    pair('Rapporto', ':', ['arRW', 'arRH'], { min: 0, max: 10000, step: 'any' }, 'Rapporto non valido: servono due numeri maggiori di zero.', applyRatio);
    const [pw, ph, pxRow] = pair('Pixel', '×', ['arPW', 'arPH'], { min: 16, max: 8192, step: 1 }, 'Dimensioni non valide: da 16 a 8192 pixel per lato.', (w, h) => {
      if ((w | 0) !== app.w || (h | 0) !== app.h) setSize(w, h);
      status(`Dimensioni ${app.w}×${app.h}`);
    });
    const lk = el('button', 'ar-lock');
    lk.type = 'button';
    lk.title = 'Blocca il rapporto: cambiando un lato, l\'altro si adatta';
    const syncLock = () => {
      lk.innerHTML = layout.lock ? ICON_LOCK : ICON_UNLOCK;
      lk.classList.toggle('on', layout.lock);
      lk.setAttribute('aria-pressed', layout.lock);
    };
    lk.addEventListener('click', () => {
      layout.lock = !layout.lock;
      if (layout.lock && +pw.value > 0 && +ph.value > 0 && (+pw.value !== app.w || +ph.value !== app.h)) lockRatio = pw.value / ph.value;
      syncLock();
      saveLayout();
    });
    $('.ar-x', pxRow).replaceWith(lk);
    pw.addEventListener('input', () => { if (layout.lock && +pw.value > 0) ph.value = lockedH(+pw.value); });
    ph.addEventListener('input', () => { if (layout.lock && +ph.value > 0) pw.value = lockedW(+ph.value); });
    syncLock();
    drop.append(el('div', 'ar-note', 'Proporzioni e pixel cambiano anche il file in uscita. Con un rapporto il lato corto resta uguale.'));
    function close() {
      if (drop.contains(document.activeElement)) $('#arBtn').focus();
      menu.classList.remove('open');
      $('#arBtn').setAttribute('aria-expanded', false);
      syncAspectUI(); // scarta i valori scritti e non confermati
    }
    $('#arBtn').addEventListener('click', () => { if (menu.classList.contains('open')) close(); else { menu.classList.add('open'); $('#arBtn').setAttribute('aria-expanded', true); } });
    $('#arBtn').setAttribute('aria-expanded', false);
    document.addEventListener('mousedown', (e) => { if (menu.classList.contains('open') && !menu.contains(e.target)) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu.classList.contains('open')) close(); });
  }
  function makeVariants() {
    const views = $('#views');
    ['A', 'B', 'C'].forEach((letter, i) => {
      const pane = el('div', 'pane var');
      const h = el('div', 'pane-h');
      const info = el('span', 'pane-info', '');
      const remix = el('button', 'btn mini', 'Remix');
      const adopt = el('button', 'btn mini', 'Adotta');
      h.append(el('span', 'pane-tag', 'VAR ' + letter), info, el('span', 'tflex'), remix, adopt);
      const vp = el('div', 'pane-vp');
      const c = el('canvas');
      c.title = 'Clic: adotta questa variante';
      vp.append(c);
      pane.append(h, vp);
      views.append(pane);
      const v = new View('var', c);
      v.pane = pane;
      v.info = info;
      remix.addEventListener('click', () => remixVariant(v));
      adopt.addEventListener('click', () => adoptVariant(v));
      c.addEventListener('click', () => adoptVariant(v));
      app.variants.push(v);
    });
  }

  function mutate(base, rnd = Math.random, a = app.varAmt) {
    const out = { ...base };
    for (const d of app.gen.params) {
      if (d.rand === false || d.reset) continue;
      if (d.type === 'range') {
        const v = base[d.key] + (rnd() * 2 - 1) * a * (d.max - d.min);
        out[d.key] = clampDef(d, Math.round(v / d.step) * d.step);
      } else if (d.type === 'select' && rnd() < a * 0.5) {
        out[d.key] = d.options[(rnd() * d.options.length) | 0];
      }
    }
    return out;
  }

  function remixVariant(v) {
    // seed sempre diverso da quello del principale e delle altre varianti
    const taken = new Set([app.seed, ...app.variants.filter((o) => o !== v).map((o) => o.seed)]);
    do v.seed = 1 + ((Math.random() * 999999) | 0); while (taken.has(v.seed));
    v.params = app.varMode === 'mutate' ? mutate(app.params) : null;
    v.reset(true);
    v.info.textContent = `seed ${v.seed}${v.params ? ' · mutata' : app.gen.seeded === false ? ' · parametri dal seed' : ''}`;
    fitView(v);
  }
  function remixAll() {
    if (app.view === 'single') return;
    app.variants.forEach(remixVariant);
  }
  function adoptVariant(v) {
    if (app.busy) return;
    const vp = v.base;
    if (vp !== app.params) applyValues(vp);
    app.seed = v.seed;
    $('#seed').value = app.seed;
    resetAll(true);
    remixVariant(v);
    status(`Variante adottata · seed ${app.seed}`);
  }

  function setView(mode) {
    const was = app.view;
    app.view = mode;
    $('#views').dataset.mode = mode;
    $$('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === mode));
    if (mode !== 'single') {
      // attivando le varianti dalla vista singola: seed nuovi, diversi dal principale
      for (const v of app.variants) {
        if (was === 'single' || v.genId !== app.gen.id || !v.w) remixVariant(v);
      }
    }
    requestAnimationFrame(fitAll);
  }

  /* ========================================================== transport */
  function resetAll(render = true) {
    dropBake();
    app.main.reset(render);
    if (app.view !== 'single') {
      for (const v of app.variants) {
        if (v.genId !== app.gen.id) remixVariant(v);
        else v.reset(render);
      }
    }
    fitAll();
    updateTitle();
    syncRows();
    tlDraw();
    updateRenderInfo();
  }

  let dirtyT = 0;
  let ppT = 0;
  function markDirty(kind) {
    dropBake();
    updateRenderInfo();
    // andata e ritorno in riproduzione: i frame già salvati non valgono più,
    // si riparte dal primo così la modifica si vede subito (anche nel ritorno)
    if (app.playing && !app.busy && (ppOn() || (app.main.pp && app.main.pp.length))) {
      clearTimeout(ppT);
      ppT = setTimeout(() => { if (app.playing && ppOn()) for (const v of allViews()) v.reset(false); }, 140);
    }
    if (app.playing || app.busy) return;
    clearTimeout(dirtyT);
    if (kind === 'fx') dirtyT = setTimeout(rechain, 0);
    else dirtyT = setTimeout(() => seek(shownFrame(), true), 140);
  }
  function rechain() {
    for (const v of allViews()) if (v.frame > 0 && (v === app.main || app.view !== 'single')) runChain(v, v.frame - 1, true);
  }

  function advance() {
    if (app.baked) {
      const b = app.baked;
      b.i = (b.i + 1) % b.frames.length;
      drawBaked();
    } else if (ppOn()) {
      ppStep(app.main);
      if (app.view !== 'single' && (app.tickN = (app.tickN || 0) + 1) % 2 === 0) app.variants.forEach(ppStep);
    } else {
      const m = app.main;
      if (!app.loop && m.frame >= app.dur) m.reset(false);
      m.render();
      // le varianti sono anteprime: avanzano a frame alterni per non
      // dimezzare il framerate della viewport principale
      if (app.view !== 'single' && (app.tickN = (app.tickN || 0) + 1) % 2 === 0) {
        for (const v of app.variants) {
          if (!app.loop && v.frame >= app.dur) v.reset(false);
          v.render();
        }
      }
    }
    syncRows();
    tlDraw();
  }

  async function seek(target, force = false) {
    if (app.busy) return;
    target = Math.max(0, Math.round(target));
    if (app.baked) {
      app.baked.i = Math.min(target, app.baked.frames.length - 1);
      drawBaked(); syncRows(); tlDraw();
      return;
    }
    const m = app.main;
    if (ppOn()) {
      const L = app.dur;
      target %= L;
      if (!force && target === shownFrame()) return;
      if (force) m.reset(false);
      const s = ppMap(target);
      if (s < m.frame && m.pp[s]) {
        m.dctx.drawImage(m.pp[s], 0, 0);
      } else {
        app.busy = true;
        let t0 = performance.now(), shown = false;
        m.ppO = m.frame; // in andata uscita e simulazione coincidono
        while (m.frame <= s && !app.cancel) {
          ppStep(m);
          if (performance.now() - t0 > 40) {
            if (!shown) { showProgress(true); shown = true; }
            progress(m.frame / (s + 1), `Ricalcolo frame ${m.frame}/${s}`);
            await nextTick();
            t0 = performance.now();
          }
        }
        app.busy = false; app.cancel = false;
        if (shown) showProgress(false);
      }
      m.ppO = (target + 1) % L;
      syncRows(); tlDraw();
      return;
    }
    const cur = m.frame - 1;
    let abs = target;
    if (app.loop) {
      target %= app.dur;
      abs = Math.floor(Math.max(0, cur) / app.dur) * app.dur + target;
    }
    if (!force && abs === cur) return;
    if (force || abs < cur) {
      // in loop conviene andare avanti al ciclo successivo se costa meno di ripartire
      if (!force && app.loop && abs + app.dur - cur < target + 1) abs += app.dur;
      else { m.reset(false); abs = target; }
    }
    app.busy = true;
    const start = m.frame;
    let t0 = performance.now();
    let shown = false;
    while (m.frame <= abs) {
      if (app.cancel) break;
      m.render();
      if (performance.now() - t0 > 40) {
        if (!shown) { showProgress(true); shown = true; }
        progress((m.frame - start) / (abs - start + 1), `Ricalcolo frame ${m.frame}/${abs}`);
        await nextTick();
        t0 = performance.now();
      }
    }
    app.busy = false;
    app.cancel = false;
    if (shown) showProgress(false);
    syncRows();
    tlDraw();
  }

  function setPlaying(v, quiet) {
    app.playing = v;
    const b = $('#btnPlay');
    b.innerHTML = icon(v ? 'pause' : 'play');
    b.classList.toggle('on', v);
    if (!app.busy && !quiet) status(v ? 'In esecuzione.' : 'In pausa.', v ? '' : 'idle');
  }

  /* ========================================================= progress UI */
  function showProgress(on) {
    $('#tlBar').classList.toggle('hidden', !on);
    $('#btnCancel').classList.toggle('hidden', !on);
    if (!on) { $('#tlFill').style.width = '0'; $('#tlTxt').textContent = ''; }
  }
  function progress(frac, txt) {
    $('#tlFill').style.width = Math.min(100, frac * 100) + '%';
    $('#tlTxt').textContent = txt;
  }
  $('#btnCancel').addEventListener('click', () => (app.cancel = true));

  /* ===================================================== sequenze / loop */
  /**
   * Produce la sequenza finale (esattamente come verrà esportata) e chiama
   * handle(canvas, indice, totale) per ogni frame di output.
   *   nativo:      pre-roll (multipli di L) poi L frame
   *   dissolvenza: L + X frame; gli ultimi X sfumano nei primi X
   */
  async function produceSequence(handle, label) {
    const plan = loopPlan();
    if (plan.method === 'pingpong') return producePingPong(handle, label);
    const { L, X, pre } = plan;
    const m = app.main;
    app.busy = true;
    app.cancel = false;
    app.exporting = true;
    dropBake();
    showProgress(true);
    m.reset(false);
    const total = pre + L + X;
    const store = [];
    const out = document.createElement('canvas');
    out.width = m.w; out.height = m.h;
    const octx = out.getContext('2d');
    const t0 = performance.now();
    try {
      for (let i = 0; i < total; i++) {
        if (app.cancel) break;
        m.render();
        const el_ = (performance.now() - t0) / 1000;
        const eta = (el_ / (i + 1)) * (total - i - 1);
        if (i < pre) {
          if (i % 3 === 0) { progress((i + 1) / total, `${label} · pre-roll ${i + 1}/${pre}`); await nextTick(); }
          continue;
        }
        const j = i - pre;
        if (X && j < X) {
          const c = document.createElement('canvas');
          c.width = m.w; c.height = m.h;
          c.getContext('2d').drawImage(m.display, 0, 0);
          store.push(c);
        } else {
          const o = j - X;
          let src = m.display;
          if (X && j >= L) {
            const wgt = (j - L + 1) / X;
            octx.globalAlpha = 1;
            octx.drawImage(m.display, 0, 0);
            octx.globalAlpha = wgt;
            octx.drawImage(store[j - L], 0, 0);
            octx.globalAlpha = 1;
            src = out;
          }
          await handle(src, o, L);
        }
        progress((i + 1) / total, `${label} ${Math.max(0, j - X + 1)}/${L} · ETA ${eta.toFixed(0)}s`);
        if (i % 2 === 0) await nextTick();
      }
    } finally {
      app.busy = false;
      app.exporting = false;
      showProgress(false);
    }
    const ok = !app.cancel;
    app.cancel = false;
    return ok;
  }

  /** andata e ritorno: calcola H frame, poi li emette 0…H-1 e H-2…1 */
  async function producePingPong(handle, label) {
    const L = app.dur, H = ppHalf();
    const m = app.main;
    app.busy = true; app.cancel = false; app.exporting = true;
    dropBake();
    showProgress(true);
    m.reset(false);
    const store = [];
    const t0 = performance.now();
    try {
      for (let i = 0; i < H; i++) {
        if (app.cancel) break;
        m.render();
        const c = document.createElement('canvas');
        c.width = m.w; c.height = m.h;
        c.getContext('2d').drawImage(m.display, 0, 0);
        store.push(c);
        const eta = ((performance.now() - t0) / 1000 / (i + 1)) * (H - i - 1);
        progress((i + 1) / (H + L), `${label} · andata ${i + 1}/${H} · ETA ${eta.toFixed(0)}s`);
        if (i % 2 === 0) await nextTick();
      }
      for (let o = 0; o < L && !app.cancel; o++) {
        await handle(store[ppMap(o)], o, L);
        progress((H + o + 1) / (H + L), `${label} ${o + 1}/${L}`);
        if (o % 2 === 0) await nextTick();
      }
    } finally {
      app.busy = false; app.exporting = false;
      showProgress(false);
      m.pp = []; m.ppO = 0;
    }
    const ok = !app.cancel;
    app.cancel = false;
    return ok;
  }

  async function bake() {
    if (app.baked) { dropBake(); status('Anteprima loop disattivata.'); return; }
    if (app.busy) return;
    const m = app.main;
    const cw = Math.max(64, Math.round(m.w * m.fitScale * (devicePixelRatio || 1)));
    const sc = Math.min(1, Math.min(720, cw) / m.w);
    const bw = Math.max(16, Math.round(m.w * sc)), bh = Math.max(16, Math.round(m.h * sc));
    const small = document.createElement('canvas');
    small.width = bw; small.height = bh;
    const sctx = small.getContext('2d');
    const frames = [];
    const ok = await produceSequence(async (src) => {
      sctx.drawImage(src, 0, 0, bw, bh);
      frames.push(await createImageBitmap(small));
    }, 'Bake loop');
    if (!ok) { frames.forEach((b) => b.close && b.close()); status('Bake annullato.', 'idle'); return; }
    app.baked = { frames, i: 0 };
    $('#bakedTag').classList.remove('hidden');
    $('#btnBake').classList.add('on');
    drawBaked();
    setPlaying(true);
    status(`Loop pronto: ${frames.length} frame in memoria. Qualsiasi modifica lo annulla.`);
  }
  function drawBaked() {
    const b = app.baked, m = app.main;
    m.dctx.imageSmoothingEnabled = true;
    m.dctx.drawImage(b.frames[b.i], 0, 0, m.w, m.h);
  }
  function dropBake() {
    if (!app.baked) return;
    app.baked.frames.forEach((b) => b.close && b.close());
    app.baked = null;
    $('#bakedTag').classList.add('hidden');
    $('#btnBake').classList.remove('on');
    if (app.main.frame > 0) runChain(app.main, app.main.frame - 1, true);
  }

  /* ================================================================ export */
  function snapshot() {
    const f = shownFrame();
    const m = app.main;
    let src = m.display;
    // con la catena in qualità ridotta, lo snapshot ricalcola gli effetti al 100%
    if (!app.baked && app.fxQ < 1 && app.fx.some((x) => x.on)) {
      runChain(m, f, true, true);
      src = document.createElement('canvas');
      src.width = m.w; src.height = m.h;
      src.getContext('2d').drawImage(m.display, 0, 0);
      runChain(m, f, true);
    }
    src.toBlob((b) => download(b, `${baseName()}_f${pad(f, 5)}.png`), 'image/png');
    status(`Snapshot salvato (frame ${f}, ${app.w}×${app.h})`);
  }

  /* --------------------------------------------- file di output */
  const OUT_NAMES = {
    mp4: 'MP4 · video H.264', webm: 'WebM · video', gif: 'GIF animata', webp: 'WebP animata',
    apng: 'APNG · PNG animato', sprite: 'Sprite sheet PNG', png: 'Sequenza PNG',
  };
  /** il formato può avere lo sfondo trasparente? */
  const canAlpha = (f) => f === 'png' || !!(MJ.encoders[f] && MJ.encoders[f].alpha);
  const wantAlpha = () => app.out.alpha && canAlpha(app.out.fmt);
  function outSize() {
    let w = Math.max(16, Math.round(app.w * app.out.scale)), h = Math.max(16, Math.round(app.h * app.out.scale));
    if (app.out.fmt === 'mp4' || app.out.fmt === 'webm') { w -= w % 2; h -= h % 2; } // video: lati pari
    return { w, h };
  }
  function updateOutUI() {
    const o = app.out;
    $('#outFmt').value = o.fmt;
    $('#outQ').value = o.q;
    $('#outScale').value = String(o.scale);
    $('#outQRow').classList.toggle('hidden', !(o.fmt === 'mp4' || o.fmt === 'webp' || o.fmt === 'webm'));
    $('#outAlphaRow').classList.toggle('hidden', !canAlpha(o.fmt));
    $('#outAlpha').checked = !!o.alpha;
    const { w, h } = outSize();
    const p = loopPlan();
    let warn = '';
    if (o.fmt === 'mp4' && !MJ.encoders.mp4.supported()) warn = ' · MP4 non supportato da questo browser';
    if (o.fmt === 'webp' && !MJ.encoders.webp.supported()) warn = ' · WebP non supportato da questo browser';
    if (o.fmt === 'webm' && !MJ.encoders.webm.supported()) warn = ' · WebM non supportato da questo browser';
    if (o.fmt === 'webm') warn += ' · registrato in tempo reale';
    if (o.fmt === 'gif' && w * h > 800 * 800) warn = ' · GIF grande: prova scala 50%';
    if (o.fmt === 'sprite' && p.L > 64) warn = ` · ${p.L} frame in un'immagine: prova scala 25%`;
    if (wantAlpha()) warn += ' · sfondo trasparente';
    const reps = repsFor(o.fmt);
    $('#outHint').textContent = `${w}×${h} · ${p.L * reps} frame · ${fmtLen((p.L * reps) / app.fps)}${warn}`;
    // durata: ripetizioni solo per i video veri (GIF, WebP e APNG si ripetono da soli)
    const vid = o.fmt === 'mp4' || o.fmt === 'webm';
    document.querySelectorAll('#outDurCalc .dc-rep').forEach((e) => e.classList.toggle('hidden', !vid));
    $('#outReps').value = o.reps || 1;
    const tot = (p.L * reps) / app.fps;
    $('#outTotS').value = +tot.toFixed(tot < 1000 ? 2 : 0);
  }
  const repsFor = (fmt) => (fmt === 'mp4' || fmt === 'webm' ? Math.max(1, app.out.reps | 0 || 1) : 1);
  const fmtLen = (s) => (s >= 60 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${s.toFixed(1)} s`);
  $('#outFmt').addEventListener('change', (e) => {
    app.out.fmt = e.target.value;
    // le GIF a piena risoluzione sono enormi: si parte dal 50%
    if (app.out.fmt === 'gif' && app.out.scale === 1 && app.w * app.h > 800 * 800) app.out.scale = 0.5;
    updateOutUI();
  });
  $('#outQ').addEventListener('change', (e) => { app.out.q = e.target.value; updateOutUI(); });
  $('#outScale').addEventListener('change', (e) => { app.out.scale = +e.target.value; updateOutUI(); });
  $('#outAlpha').addEventListener('change', (e) => { app.out.alpha = e.target.checked; updateOutUI(); });

  function openExportDialog() {
    const canFolder = 'showDirectoryPicker' in window;
    const p = loopPlan();
    const o = app.out;
    const { w, h } = outSize();
    const names = { none: 'Lineare (nessun loop)', native: 'Loop nativo', crossfade: `Loop a dissolvenza (${p.X} f)`, pingpong: 'Andata e ritorno' };
    const fmtSel = Object.entries(OUT_NAMES).map(([k, v]) => `<option value="${k}"${k === o.fmt ? ' selected' : ''}>${v}</option>`).join('');
    const ext = o.fmt === 'png' ? '_00000.png' : o.fmt === 'sprite' ? '_sprite_….png' : '.' + MJ.encoders[o.fmt].ext;
    openDialog('Esporta', `
      <div class="frow"><span>Formato file</span><select class="sel" id="exFmt">${fmtSel}</select></div>
      <div class="frow"><span>Frame</span><span class="big">${p.L}</span></div>
      <div class="frow"><span>Durata</span><span class="big">${(p.L / app.fps).toFixed(2)} s</span></div>
      <div class="frow"><span>Metodo</span><b>${names[p.method]}</b></div>
      <div class="frow"><span>Pre-roll</span><b>${p.pre} frame</b></div>
      ${o.fmt === 'png' ? `<div class="frow"><span>Destinazione</span>
        <select class="sel" id="exDest">
          ${canFolder ? '<option value="folder">Cartella (consigliato)</option>' : ''}
          <option value="zip">Archivio .zip</option>
        </select></div>` : ''}
      <div class="note">
        La sequenza corrisponde a "Anteprima loop": stesso seed, stessi keyframe, stessi effetti.
        Durata, loop e pre-roll si impostano nella barra della timeline; qualità e scala nella scheda Render.
        ${o.fmt === 'png' && !canFolder ? '<br>Il salvataggio in cartella richiede Chrome/Edge: qui verrà creato uno .zip tenuto in memoria.' : ''}
        ${o.fmt === 'webm' ? '<br>Il WebM viene prima calcolato, poi registrato alla velocità reale del video: ci vuole qualche secondo in più.' : ''}
        <br>${w}×${h} · ${app.fps} fps${wantAlpha() ? ' · sfondo trasparente' : ''} · ${baseName()}${ext}
      </div>`,
      [
        { label: 'Annulla', act: closeDialog },
        { label: 'Render', primary: true, act: () => {
          const d = $('#exDest')?.value;
          closeDialog();
          if (app.out.fmt === 'png') exportSequence(d); else exportMedia(app.out.fmt);
        } },
      ]);
    // cambiare formato nel dialog aggiorna anche la scheda Render e riapre il riepilogo
    $('#exFmt').addEventListener('change', (e) => { app.out.fmt = e.target.value; $('#outFmt').value = app.out.fmt; $('#outFmt').dispatchEvent(new Event('change')); openExportDialog(); });
  }

  /** calcola il loop e lo codifica in un unico file; restituisce { blob, name, enc } o null */
  async function renderMedia(fmt, label) {
    const E = MJ.encoders[fmt];
    const { w, h } = outSize();
    const alpha = wantAlpha();
    const key = alpha ? MJ.keyer() : null;
    const enc = await E.create({
      w, h, fps: app.fps, quality: app.out.q, alpha,
      onPlay: (i, n) => progress(i / n, `Registro WebM ${i}/${n}`),
    });
    const reps = repsFor(fmt);
    const add = (src) => enc.add(key ? key(src) : src);
    // più ripetizioni: il loop si calcola una volta, i frame (PNG, senza perdita)
    // vengono tenuti da parte e reinviati al codificatore
    const kept = [];
    const tmp = reps > 1 ? document.createElement('canvas') : null;
    const ok = await produceSequence(async (src) => {
      if (tmp) {
        if (tmp.width !== src.width || tmp.height !== src.height) { tmp.width = src.width; tmp.height = src.height; }
        const tx = tmp.getContext('2d');
        tx.clearRect(0, 0, tmp.width, tmp.height);
        tx.drawImage(src, 0, 0);
        kept.push(await new Promise((r) => tmp.toBlob(r, 'image/png')));
      }
      return add(src);
    }, label || 'Render ' + fmt.toUpperCase());
    if (!ok) return null;
    if (reps > 1) {
      app.busy = true;
      showProgress(true);
      try {
        const n = kept.length * (reps - 1);
        for (let r = 1, k = 0; r < reps; r++) {
          for (const b of kept) {
            if (app.cancel) { app.cancel = false; return null; }
            const bmp = await createImageBitmap(b);
            const tx = tmp.getContext('2d');
            tx.clearRect(0, 0, tmp.width, tmp.height);
            tx.drawImage(bmp, 0, 0);
            bmp.close();
            await add(tmp);
            if (++k % 4 === 0) { progress(k / n, `Ripetizione ${r + 1}/${reps}`); await nextTick(); }
          }
        }
      } finally {
        app.busy = false;
        showProgress(false);
      }
    }
    if (fmt === 'webm') showProgress(true);
    else status('Finalizzo il file…');
    app.busy = true;
    try {
      const blob = await enc.finish();
      return { blob, enc, name: `${baseName()}${enc.suffix || ''}.${E.ext}` };
    } finally {
      app.busy = false;
      if (fmt === 'webm') showProgress(false);
    }
  }

  /** export in un unico file (MP4 / WebM / GIF / WebP / APNG / sprite sheet) */
  async function exportMedia(fmt) {
    const t0 = performance.now();
    try {
      const r = await renderMedia(fmt);
      if (r) {
        download(r.blob, r.name);
        status(`Export completato: ${fmt.toUpperCase()} ${r.enc.w}×${r.enc.h}, ${(r.blob.size / 1048576).toFixed(1)} MB in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
      } else status('Export annullato.', 'idle');
    } catch (err) {
      console.error(err);
      status('Errore export: ' + err.message, 'busy');
    }
    setPlaying(false, true); // quiet: l'esito dell'export resta nella barra
    syncRows(); tlDraw();
  }

  async function exportSequence(dest, into) {
    let dir = null, zip = into ? into.zip : null;
    if (into) { /* zip condiviso */ } else if (dest === 'folder') {
      try { dir = await window.showDirectoryPicker({ mode: 'readwrite' }); }
      catch { status('Export annullato.'); return; }
    } else zip = new MJ.Zip();
    const prefix = baseName();
    const { w, h } = outSize();
    const scaled = w !== app.w || h !== app.h ? document.createElement('canvas') : null;
    if (scaled) { scaled.width = w; scaled.height = h; }
    const key = wantAlpha() ? MJ.keyer() : null;
    const t0 = performance.now();
    let ok = false;
    try {
      ok = await produceSequence(async (src, o) => {
        if (scaled) { const sx = scaled.getContext('2d'); sx.clearRect(0, 0, w, h); sx.drawImage(src, 0, 0, w, h); src = scaled; }
        if (key) src = key(src);
        const blob = await new Promise((r) => src.toBlob(r, 'image/png'));
        const name = `${into ? into.dir : ''}${prefix}_${pad(o, 5)}.png`;
        if (dir) {
          const fh = await dir.getFileHandle(name, { create: true });
          const ws = await fh.createWritable();
          await ws.write(blob);
          await ws.close();
        } else await zip.addBlob(name, blob);
      }, 'Render');
      if (into) return ok;
      if (ok && zip) download(zip.blob(), `${prefix}.zip`);
      status(ok ? `Export completato: ${app.dur} frame in ${((performance.now() - t0) / 1000).toFixed(1)} s` : 'Export annullato.', ok ? '' : 'idle');
    } catch (err) {
      if (into) throw err; // lo segnala exportBatch
      console.error(err);
      status('Errore export: ' + err.message, 'busy');
    }
    setPlaying(false, true); // quiet: l'esito dell'export resta nella barra
    syncRows(); tlDraw();
  }

  /* --------------------------------- export in più proporzioni
     Lo stesso progetto (seed, parametri, keyframe, effetti) calcolato in
     più formati: il lato corto resta quello attuale, cambia solo la forma.
     Tutti i file finiscono in un unico .zip (niente raffica di download). */
  const batchSel = new Set(['1:1', '9:16', '16:9']);
  function openBatchDialog() {
    if (app.busy) return;
    const f = app.out.fmt;
    const items = RATIOS.map(([a, b, desc]) => {
      const [w, h] = sizeFor(a, b);
      const k = 26 / Math.max(a, b);
      return `<button class="bx-it${batchSel.has(`${a}:${b}`) ? ' on' : ''}" aria-pressed="${batchSel.has(`${a}:${b}`)}" data-r="${a}:${b}" title="${desc} · ${w}×${h}">
        <span class="ar-box"><i style="width:${Math.max(3, Math.round(a * k))}px;height:${Math.max(3, Math.round(b * k))}px"></i></span><span>${a}:${b}</span></button>`;
    }).join('');
    openDialog('Esporta in più proporzioni', `
      <div>Scegli le proporzioni: ogni versione viene calcolata da capo con lo stesso seed, parametri, keyframe ed effetti.</div>
      <div class="bx-grid">${items}</div>
      <div class="frow"><span>Formato file</span><b>${OUT_NAMES[f]}</b></div>
      <div class="note">Il lato corto resta ${Math.min(app.w, app.h)} px (scala ${Math.round(app.out.scale * 100)}%). Formato, qualità e sfondo si impostano nella scheda Render.
      <br>Tutti i file vengono raccolti in un unico .zip.</div>`,
      [
        { label: 'Annulla', act: closeDialog },
        { label: 'Render', primary: true, act: () => { closeDialog(); exportBatch(); } },
      ]);
    $$('.bx-it').forEach((it) => it.addEventListener('click', () => {
      const r = it.dataset.r;
      batchSel.has(r) ? batchSel.delete(r) : batchSel.add(r);
      mark(it, batchSel.has(r));
    }));
  }
  async function exportBatch() {
    const list = RATIOS.filter(([a, b]) => batchSel.has(`${a}:${b}`));
    if (!list.length) { status('Nessuna proporzione scelta.', 'busy'); return; }
    const fmt = app.out.fmt;
    const [w0, h0] = [app.w, app.h];
    const zip = new MJ.Zip();
    const hist = MJ.project && MJ.project.history;
    if (hist) hist.lock = true; // i cambi di formato temporanei non vanno nella cronologia
    const t0 = performance.now();
    let done = 0, ok = true;
    try {
      for (const [a, b] of list) {
        const [w, h] = sizeFor(a, b);
        setSize(w, h);
        const tag = `${a}x${b}`;
        const label = `${a}:${b} (${done + 1}/${list.length}) ·`;
        if (fmt === 'png') {
          ok = await exportSequence('zip', { zip, dir: `${tag}/` });
        } else {
          const r = await renderMedia(fmt, label);
          ok = !!r;
          if (r) await zip.addBlob(r.name.replace(/(\.[a-z0-9]+)$/, `_${tag}$1`), r.blob);
        }
        if (!ok) break;
        done++;
      }
      if (ok) {
        const blob = zip.blob();
        download(blob, `${baseName()}_formati.zip`);
        status(`Export completato: ${done} proporzioni, ${(blob.size / 1048576).toFixed(1)} MB in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
      } else status('Export annullato.', 'idle');
    } catch (err) {
      console.error(err);
      status('Errore export: ' + err.message, 'busy');
    } finally {
      if (app.w !== w0 || app.h !== h0) setSize(w0, h0);
      if (hist) { hist.lock = false; hist.pending = null; }
      setPlaying(false, true);
      syncRows(); tlDraw();
    }
  }

  function toggleRec() {
    if (app.rec) { app.rec.stop(); return; }
    const cv = app.main.display;
    if (!cv.captureStream || !window.MediaRecorder) { status('Registrazione video non supportata da questo browser.', 'busy'); return; }
    const types = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
    const mime = types.find((t) => MediaRecorder.isTypeSupported(t));
    if (!mime) { status('Nessun codec video disponibile.', 'busy'); return; }
    const rec = new MediaRecorder(cv.captureStream(app.fps), { mimeType: mime, videoBitsPerSecond: 24e6 });
    const chunks = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      download(new Blob(chunks, { type: mime.split(';')[0] }), `${baseName()}.${mime.includes('mp4') ? 'mp4' : 'webm'}`);
      app.rec = null;
      $('#btnRec').classList.remove('rec-on');
      status('Video salvato.');
    };
    rec.start(250);
    app.rec = rec;
    $('#btnRec').classList.add('rec-on');
    setPlaying(true);
    status('● Registrazione in tempo reale… (V per fermare)');
  }

  /* ============================================================== timeline */
  const TL = { cv: $('#tlCv'), body: $('#tlBody'), labelW: 190, rulerH: 24, laneH: 22, drag: null, ghost: null };
  const tlX0 = () => TL.labelW + 12;
  const tlX1 = (W) => W - 16;
  const f2x = (f, W) => tlX0() + (f / app.dur) * (tlX1(W) - tlX0());
  const x2f = (x, W) => ((x - tlX0()) / (tlX1(W) - tlX0())) * app.dur;
  const clampF = (f) => Math.max(0, Math.min(app.dur - 1, Math.round(f)));
  const tlLanes = () => Object.keys(app.tracks).map((path) => ({ path, r: resolvePath(path) })).filter((l) => l.r);

  function ellipsize(c, text, max) {
    if (c.measureText(text).width <= max) return text;
    while (text.length > 1 && c.measureText(text + '…').width > max) text = text.slice(0, -1);
    return text + '…';
  }
  function diamond(c, x, y, r, fill, stroke) {
    c.beginPath();
    c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y);
    c.closePath();
    c.fillStyle = fill; c.fill();
    c.strokeStyle = stroke; c.lineWidth = 1; c.stroke();
  }

  let tlQueued = false;
  function tlDraw() {
    if (tlQueued) return;
    tlQueued = true;
    requestAnimationFrame(() => { tlQueued = false; tlPaint(); });
  }
  function tlPaint() {
    if (!app.main || !app.gen) return;
    const lanes = tlLanes();
    const W = TL.body.clientWidth;
    if (!W) return;
    const H = Math.max(TL.body.clientHeight, TL.rulerH + lanes.length * TL.laneH + 6);
    const dpr = devicePixelRatio || 1;
    const cv = TL.cv;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      cv.style.height = H + 'px';
    }
    const c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    // colonna dei nomi: larga quanto il nome più lungo; senza lane non c'è,
    // così il tempo usa tutta la larghezza
    c.font = '12px "Geist Pixel"';
    TL.labelW = lanes.length
      ? Math.round(Math.min(220, Math.max(110, ...lanes.map((ln) => {
        const tr = app.tracks[ln.path];
        return c.measureText(MJ.t(ln.r.label)).width + (tr.lfo && tr.lfo.on ? 62 : 34);
      }))))
      : 0;
    c.fillStyle = '#0c0806'; c.fillRect(0, 0, W, H);
    if (TL.labelW) { c.fillStyle = '#1d1511'; c.fillRect(0, 0, TL.labelW, H); }

    const x0 = tlX0(), x1 = tlX1(W);
    const ppf = (x1 - x0) / app.dur;
    const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200, 3000];
    const st = steps.find((s) => s * ppf >= 46) || steps[steps.length - 1];
    const minor = st >= 10 ? st / 5 : st;

    // griglia verticale nelle lane
    for (let f = 0; f <= app.dur; f += st) {
      const x = Math.round(f2x(f, W)) + 0.5;
      c.fillStyle = 'rgba(119,116,42,.12)';
      c.fillRect(x - 0.5, TL.rulerH, 1, H);
    }
    // righello
    c.fillStyle = '#241a15'; c.fillRect(0, 0, W, TL.rulerH);
    c.fillStyle = '#080504'; c.fillRect(0, TL.rulerH - 1, W, 1);
    c.textBaseline = 'middle';
    c.font = '13px "Geist Pixel"';
    for (let f = 0; f <= app.dur; f += minor) {
      const x = Math.round(f2x(f, W)) + 0.5;
      const major = f % st === 0;
      c.fillStyle = major ? '#77742A' : '#4a382e';
      c.fillRect(x - 0.5, major ? 13 : 18, 1, TL.rulerH - (major ? 13 : 18));
      if (major) {
        c.fillStyle = '#b0a083';
        // l'ultima tacca non deve uscire dal bordo: il numero va a sinistra
        const tw = c.measureText(String(f)).width;
        c.fillText(String(f), x + 3 + tw > W - 2 ? x - 3 - tw : x + 3, 10);
      }
    }
    // barra loop
    c.fillStyle = app.loop ? '#CBC404' : '#6d5e4b';
    c.fillRect(x0, 1, x1 - x0, 2);
    c.fillRect(x0, 1, 2, 7);
    c.fillRect(x1 - 2, 1, 2, 7);
    c.font = '11px "Geist Pixel"';
    c.fillStyle = '#b0a083';
    if (TL.labelW) {
      c.fillText(MJ.t(app.loop ? `Loop · ${app.dur} f` : `Lineare · ${app.dur} f`).toUpperCase(), 10, TL.rulerH / 2);
      c.fillStyle = '#080504'; c.fillRect(TL.labelW, 0, 1, H);
    }

    // lane
    lanes.forEach((ln, i) => {
      const y = TL.rulerH + i * TL.laneH;
      const tr = app.tracks[ln.path];
      const sel = app.selPath === ln.path;
      c.fillStyle = i % 2 ? 'rgba(36,26,21,.35)' : 'rgba(0,0,0,0)';
      c.fillRect(TL.labelW + 1, y, W, TL.laneH);
      c.fillStyle = sel ? '#3a2b24' : '#1d1511';
      c.fillRect(0, y, TL.labelW, TL.laneH);
      c.fillStyle = '#080504'; c.fillRect(0, y + TL.laneH - 1, W, 1);
      const keyed = tr.keys.length > 0;
      const lfo = tr.lfo && tr.lfo.on;
      diamond(c, 11, y + TL.laneH / 2, 4, keyed ? '#CBC404' : '#2a1f1a', keyed ? '#CBC404' : '#6d5e4b');
      c.font = '12px "Geist Pixel"';
      c.fillStyle = sel ? '#CBC404' : '#ece4c8';
      c.fillText(ellipsize(c, MJ.t(ln.r.label), TL.labelW - (lfo ? 58 : 30)), 22, y + TL.laneH / 2 + 1);
      if (lfo) {
        c.font = '12px "Geist Pixel"';
        c.fillStyle = '#04CCA3';
        c.fillText(`~${tr.lfo.cycles}×`, TL.labelW - 32, y + TL.laneH / 2 + 1);
      }
      // curva del valore
      // curva del valore, normalizzata sull'escursione reale della traccia
      const d = ln.r.def, base = ln.r.base[d.key];
      const vals = [];
      let lo = Infinity, hi = -Infinity;
      for (let x = x0; x <= x1; x += 2) {
        const v = MJ.Auto.eval(tr, base, d, x2f(x, W), app.dur, app.loop);
        vals.push(v);
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      const span = hi - lo || 1;
      c.beginPath();
      vals.forEach((v, j) => {
        const n = hi > lo ? (v - lo) / span : 0.5;
        const yy = y + TL.laneH - 5 - n * (TL.laneH - 10);
        if (j === 0) c.moveTo(x0, yy); else c.lineTo(x0 + j * 2, yy);
      });
      c.strokeStyle = keyed ? 'rgba(203,196,4,.6)' : 'rgba(4,204,163,.7)';
      c.lineWidth = 1;
      c.stroke();
      for (const k of tr.keys) {
        const s = app.selKey && app.selKey.k === k;
        diamond(c, f2x(k.f, W), y + TL.laneH / 2, s ? 6 : 5, s ? '#CBC404' : '#ece4c8', '#080504');
      }
    });
    if (!lanes.length) {
      c.font = '12px "Geist Pixel"';
      c.fillStyle = '#6d5e4b';
      c.fillText(MJ.t('Nessun parametro animato. Clicca ◆ accanto a uno slider per creare un keyframe, oppure ∿ per un LFO.'), TL.labelW + 16, TL.rulerH + 20);
      c.fillText(MJ.t('Clic o trascina sul righello per spostarti nel tempo. Doppio clic su una lane aggiunge un keyframe.'), TL.labelW + 16, TL.rulerH + 38);
    }

    // playhead
    const sf = shownFrame();
    const pf = app.loop ? sf % app.dur : Math.min(sf, app.dur);
    const px = Math.round(f2x(pf, W)) + 0.5;
    c.fillStyle = '#CC3904';
    c.fillRect(px - 0.5, 0, 1, H);
    c.beginPath(); c.moveTo(px - 5, 0); c.lineTo(px + 6, 0); c.lineTo(px + 0.5, 7); c.closePath(); c.fill();

    if (TL.ghost != null) {
      const gx = Math.round(f2x(TL.ghost, W)) + 0.5;
      c.fillStyle = 'rgba(203,196,4,.85)';
      c.fillRect(gx - 0.5, 0, 1, H);
      c.font = '14px "Geist Pixel"';
      c.fillText(String(TL.ghost), gx + 5, TL.rulerH + 10);
    }
  }
  new ResizeObserver(() => tlDraw()).observe(TL.body);
  window.addEventListener('mj-lang', () => tlDraw());

  function tlLocal(e) {
    const r = TL.cv.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, W: r.width };
  }
  function tlHit(x, y, W) {
    const lanes = tlLanes();
    if (y < TL.rulerH) return { zone: 'ruler' };
    const ln = lanes[Math.floor((y - TL.rulerH) / TL.laneH)];
    if (!ln) return { zone: 'empty' };
    if (x < TL.labelW) return { zone: 'label', ln };
    const k = app.tracks[ln.path].keys.find((k) => Math.abs(f2x(k.f, W) - x) <= 6);
    return { zone: k ? 'key' : 'lane', ln, k };
  }

  TL.cv.addEventListener('mousedown', (e) => {
    const { x, y, W } = tlLocal(e);
    const hit = tlHit(x, y, W);
    if (hit.zone === 'label') {
      app.selPath = hit.ln.path;
      revealRow(hit.ln.path);
      tlDraw();
      return;
    }
    if (hit.zone === 'key') {
      selectKey({ path: hit.ln.path, k: hit.k });
      TL.drag = { type: 'key', path: hit.ln.path, k: hit.k, moved: false };
      return;
    }
    if (x < TL.labelW) return;
    if (hit.zone === 'lane') app.selPath = hit.ln.path;
    selectKey(null);
    TL.drag = { type: 'scrub' };
    TL.ghost = clampF(x2f(x, W));
    tlDraw();
  });
  window.addEventListener('mousemove', (e) => {
    if (!TL.drag) return;
    const { x, W } = tlLocal(e);
    if (TL.drag.type === 'scrub') {
      TL.ghost = clampF(x2f(x, W));
    } else {
      const { k, path } = TL.drag;
      const tr = app.tracks[path];
      const nf = clampF(x2f(x, W));
      if (tr && nf !== k.f && !tr.keys.some((o) => o !== k && o.f === nf)) {
        k.f = nf;
        tr.keys.sort((a, b) => a.f - b.f);
        TL.drag.moved = true;
        updateKeyInsp();
        syncRows();
      }
    }
    tlDraw();
  });
  window.addEventListener('mouseup', () => {
    if (!TL.drag) return;
    const d = TL.drag;
    TL.drag = null;
    if (d.type === 'scrub') {
      const g = TL.ghost;
      TL.ghost = null;
      if (g != null) seek(g);
    } else if (d.moved) {
      markDirty(d.path.startsWith('fx.') ? 'fx' : 'gen');
    }
    tlDraw();
  });
  TL.cv.addEventListener('dblclick', (e) => {
    const { x, y, W } = tlLocal(e);
    const hit = tlHit(x, y, W);
    if (hit.zone !== 'lane') return;
    const f = clampF(x2f(x, W));
    const tr = app.tracks[hit.ln.path];
    const v = MJ.Auto.keysValue(tr, hit.ln.r.base[hit.ln.r.def.key], f, app.dur, app.loop);
    if (!tr.keys.length) track(hit.ln.path).keys.push({ f, v: hit.ln.r.base[hit.ln.r.def.key], ease: 'smooth' });
    else setKey(hit.ln.path, f, clampDef(hit.ln.r.def, v));
    selectKey({ path: hit.ln.path, k: app.tracks[hit.ln.path].keys.find((k) => k.f === f) });
    afterAutoChange(hit.ln.path);
  });

  // ispettore keyframe
  const kiEase = $('#kiEase');
  MJ.Auto.EASES.forEach((e) => kiEase.append(new Option(e, e)));
  function selectKey(sel) {
    app.selKey = sel;
    if (sel) app.selPath = sel.path;
    updateKeyInsp();
    tlDraw();
  }
  function updateKeyInsp() {
    const ki = $('#keyInsp');
    const s = app.selKey;
    if (!s || !app.tracks[s.path] || !app.tracks[s.path].keys.includes(s.k)) {
      ki.classList.add('hidden');
      app.selKey = null;
      return;
    }
    const r = resolvePath(s.path);
    ki.classList.remove('hidden');
    $('#kiName').textContent = r.label;
    $('#kiFrame').value = s.k.f;
    $('#kiVal').value = +s.k.v.toFixed(decimals(r.def.step));
    $('#kiVal').step = r.def.step;
    kiEase.value = s.k.ease;
  }
  $('#kiFrame').addEventListener('change', (e) => {
    const s = app.selKey; if (!s) return;
    const tr = app.tracks[s.path];
    const nf = clampF(+e.target.value);
    if (!tr.keys.some((o) => o !== s.k && o.f === nf)) { s.k.f = nf; tr.keys.sort((a, b) => a.f - b.f); }
    afterAutoChange(s.path); updateKeyInsp();
  });
  $('#kiVal').addEventListener('change', (e) => {
    const s = app.selKey; if (!s) return;
    s.k.v = clampDef(resolvePath(s.path).def, +e.target.value);
    afterAutoChange(s.path); updateKeyInsp();
  });
  kiEase.addEventListener('change', () => {
    const s = app.selKey; if (!s) return;
    s.k.ease = kiEase.value;
    afterAutoChange(s.path);
  });
  function deleteSelKey() {
    const s = app.selKey; if (!s) return;
    const tr = app.tracks[s.path];
    const r = resolvePath(s.path);
    if (tr.keys.length === 1) r.base[r.def.key] = s.k.v;
    tr.keys = tr.keys.filter((k) => k !== s.k);
    cleanTrack(s.path);
    selectKey(null);
    afterAutoChange(s.path);
  }
  $('#kiDel').addEventListener('click', deleteSelKey);

  /* ------------------------------------------------ strumenti keyframe */
  const kEaseAll = $('#kEaseAll');
  MJ.Auto.EASES.forEach((e) => kEaseAll.append(new Option(e, e)));
  let keyClip = null;

  // tracce su cui agiscono gli strumenti: la lane selezionata oppure tutte
  function scopePaths(needKeys = true) {
    const all = Object.keys(app.tracks).filter((p) => resolvePath(p) && (!needKeys || app.tracks[p].keys.length));
    if ($('#kScope').value === 'all') return all;
    if (app.selPath && all.includes(app.selPath)) return [app.selPath];
    if (app.selPath && !needKeys && resolvePath(app.selPath)) return [app.selPath];
    return all.length === 1 ? all : [];
  }
  // riordina e toglie i doppioni sullo stesso frame (vince l'ultimo)
  function tidy(tr) {
    const m = new Map();
    for (const k of tr.keys) m.set(k.f, k);
    tr.keys = [...m.values()].sort((a, b) => a.f - b.f);
  }
  const wrapF = (f) => (app.loop ? ((Math.round(f) % app.dur) + app.dur) % app.dur : clampF(f));

  function keyOp(op) {
    if (app.busy) return;
    const f0 = autoFrame();
    if (op === 'prev' || op === 'next') {
      const fs = [...new Set(scopePaths().flatMap((p) => app.tracks[p].keys.map((k) => k.f)))].sort((a, b) => a - b);
      if (!fs.length) return status('Nessun keyframe.', 'busy');
      let t = op === 'next' ? fs.find((f) => f > f0) : [...fs].reverse().find((f) => f < f0);
      if (t == null) t = op === 'next' ? fs[0] : fs[fs.length - 1];
      setPlaying(false); seek(t);
      return;
    }
    const paths = scopePaths(op !== 'add' && op !== 'paste' && op !== 'lfoBake');
    if (op === 'paste') {
      if (!keyClip) return status('Appunti keyframe vuoti.', 'busy');
      const minF = Math.min(...keyClip.flatMap((c) => c.keys.map((k) => k.f)));
      // con una sola traccia copiata si può incollare su un'altra lane selezionata
      const target = keyClip.length === 1 && app.selPath && resolvePath(app.selPath) ? [{ ...keyClip[0], path: app.selPath }] : keyClip;
      for (const c of target) {
        const r = resolvePath(c.path); if (!r) continue;
        for (const k of c.keys) setKey(c.path, wrapF(k.f - minF + f0), clampDef(r.def, k.v));
        const tr = app.tracks[c.path]; tidy(tr);
        tr.keys.forEach((k) => { const src = c.keys.find((q) => wrapF(q.f - minF + f0) === k.f); if (src) k.ease = src.ease; });
        afterAutoChange(c.path);
      }
      return status(`Incollati keyframe @ ${f0}`);
    }
    if (!paths.length) return status('Seleziona una lane nella timeline (o scegli "Tutte le lane").');
    let n = 0;
    for (const p of paths) {
      const tr = track(p), r = resolvePath(p), K = tr.keys;
      switch (op) {
        case 'add': {
          const v = MJ.Auto.keysValue(tr, r.base[r.def.key], f0, app.dur, app.loop);
          if (!K.length) K.push({ f: f0, v: r.base[r.def.key], ease: 'smooth' }); else setKey(p, f0, v);
          break;
        }
        case 'nudgeL': case 'nudgeR': {
          const d = op === 'nudgeL' ? -1 : 1;
          // se c'è un key selezionato su questa traccia si sposta solo quello
          const sel = app.selKey && app.selKey.path === p ? [app.selKey.k] : K;
          sel.forEach((k) => { k.f = wrapF(k.f + d); });
          break;
        }
        case 'half': K.forEach((k) => { k.f = clampF(k.f / 2); }); break;
        case 'double': K.forEach((k) => { k.f = clampF(k.f * 2); }); break;
        case 'reverse': {
          if (K.length < 2) break;
          const a = K[0].f, b = K[K.length - 1].f;
          const vals = K.map((k) => k.v).reverse(), eases = K.map((k) => k.ease).reverse();
          const fs = K.map((k) => a + b - k.f).reverse();
          K.forEach((k, i) => { k.f = fs[i]; k.v = vals[i]; k.ease = eases[(i + 1) % eases.length]; });
          break;
        }
        case 'spread': {
          const m = K.length; if (m < 2) break;
          const span = app.loop ? app.dur : app.dur - 1;
          const start = K[0].f;
          K.forEach((k, i) => { k.f = app.loop ? wrapF(start + (i * span) / m) : clampF((i * span) / (m - 1)); });
          break;
        }
        case 'quant': {
          const q = Math.max(1, +$('#kQuant').value | 0);
          K.forEach((k) => { k.f = wrapF(Math.round(k.f / q) * q); });
          break;
        }
        case 'flipV': {
          let lo = Math.min(...K.map((k) => k.v)), hi = Math.max(...K.map((k) => k.v));
          if (!(hi > lo)) { lo = r.def.min; hi = r.def.max; }
          K.forEach((k) => { k.v = clampDef(r.def, lo + hi - k.v); });
          break;
        }
        case 'lfoBake': {
          if (!tr.lfo || !tr.lfo.on) break;
          const N = Math.max(4, Math.min(48, Math.round(app.dur / 6)));
          const keys = [];
          for (let i = 0; i < N; i++) {
            const f = Math.round((i * app.dur) / N);
            keys.push({ f, v: clampDef(r.def, MJ.Auto.eval(tr, r.base[r.def.key], r.def, f, app.dur, app.loop)), ease: 'smooth' });
          }
          tr.keys = keys; tr.lfo.on = false;
          break;
        }
        case 'copy': break;
        case 'clear': {
          if (!K.length) break;
          r.base[r.def.key] = MJ.Auto.keysValue(tr, r.base[r.def.key], f0, app.dur, app.loop);
          tr.keys = [];
          break;
        }
      }
      if (app.tracks[p]) tidy(app.tracks[p]);
      cleanTrack(p);
      n++;
    }
    if (op === 'copy') {
      keyClip = paths.map((p) => ({ path: p, keys: app.tracks[p].keys.map((k) => ({ ...k })) }));
      return status(`Copiati ${keyClip.reduce((s, c) => s + c.keys.length, 0)} keyframe.`);
    }
    if (app.selKey && !(app.tracks[app.selKey.path] && app.tracks[app.selKey.path].keys.includes(app.selKey.k))) selectKey(null);
    paths.forEach((p) => afterAutoChange(p));
    updateKeyInsp();
    const names = { add: 'Keyframe aggiunto', nudgeL: 'Spostati −1', nudgeR: 'Spostati +1', half: 'Tempo ×½', double: 'Tempo ×2', reverse: 'Invertiti', spread: 'Distribuiti', quant: 'Quantizzati', flipV: 'Valori specchiati', lfoBake: 'LFO convertito in keyframe', clear: 'Keyframe eliminati' };
    status(`${names[op] || op} · ${n} ${n === 1 ? 'traccia' : 'tracce'}`);
  }
  $('#tlTools').addEventListener('click', (e) => {
    const b = e.target.closest('[data-kop]');
    if (b) keyOp(b.dataset.kop);
  });
  kEaseAll.addEventListener('change', () => {
    const v = kEaseAll.value;
    kEaseAll.value = '';
    if (!v) return;
    const paths = scopePaths();
    if (!paths.length) return status('Seleziona una lane nella timeline (o scegli "Tutte le lane").');
    paths.forEach((p) => { app.tracks[p].keys.forEach((k) => { k.ease = v; }); afterAutoChange(p); });
    updateKeyInsp();
    status(`Interpolazione "${v}" su ${paths.length} ${paths.length === 1 ? 'traccia' : 'tracce'}`);
  });

  // controlli loop / durata
  function updateDur() {
    $('#durSec').textContent = (app.dur / app.fps).toFixed(1) + 's';
    // copia nella scheda Render
    if (document.activeElement !== $('#outDurF')) $('#outDurF').value = app.dur;
    if (document.activeElement !== $('#outDurS')) $('#outDurS').value = +(app.dur / app.fps).toFixed(2);
    updateRenderInfo();
  }
  /** imposta la durata del loop (in frame) da qualunque controllo */
  function setDur(f) {
    $('#dur').value = Math.max(2, Math.min(100000, Math.round(f)));
    $('#dur').dispatchEvent(new Event('change'));
  }
  $('#outDurF').addEventListener('change', (e) => setDur(+e.target.value || app.dur));
  $('#outDurS').addEventListener('change', (e) => setDur((+e.target.value || app.dur / app.fps) * app.fps));
  $('#outReps').addEventListener('change', (e) => {
    app.out.reps = Math.max(1, Math.min(500, Math.round(+e.target.value || 1)));
    e.target.value = app.out.reps;
    updateOutUI();
  });
  $('#dur').addEventListener('change', (e) => {
    app.dur = Math.max(2, Math.min(100000, +e.target.value | 0));
    // con andata e ritorno la durata decide il punto di ritorno (metà durata)
    if (ppOn()) {
      const t = Math.max(5, Math.min(900, Math.round(app.dur / 2)));
      app.dur = 2 * t;
      if (rows['g.ppTurn']) rows['g.ppTurn'].set(t); else app.params.ppTurn = t;
    }
    e.target.value = app.dur;
    updateDur();
    resetAll(true);
  });
  $('#loopChk').addEventListener('change', (e) => setLoop(e.target.checked));
  function setLoop(on) {
    app.loop = on;
    $('#loopChk').checked = on;
    $('#btnLoop').classList.toggle('on', on);
    resetAll(true);
    status(on ? 'Loop perfetto attivo.' : 'Modalità lineare.');
  }
  $('#loopMethod').addEventListener('change', (e) => { app.loopMethod = e.target.value; dropBake(); updateRenderInfo(); });
  $('#xfade').addEventListener('change', (e) => {
    app.xfade = Math.max(2, Math.min(300, +e.target.value | 0));
    e.target.value = app.xfade;
    dropBake(); updateRenderInfo();
  });
  $('#preroll').addEventListener('change', (e) => {
    const v = e.target.value.trim();
    app.preroll = v === '' ? null : Math.max(0, +v | 0);
    dropBake(); updateRenderInfo();
  });

  /* ================================================================ status */
  // mode 'busy' = errore: lampeggia su fondo rosso e resta con il bordo rosso
  function status(msg, mode) {
    const e = $('#stMsg');
    e.classList.remove('alert');
    e.textContent = msg;
    if (mode === 'busy') { void e.offsetWidth; e.classList.add('alert'); } // il reflow fa ripartire il lampeggio
  }
  function updateTitle() {
    if (!app.gen) return;
    $('#stGen').textContent = app.gen.name;
  }
  $('#fxQuality').addEventListener('change', (e) => {
    const v = e.target.value;
    app.fxQuality = v === 'auto' ? 'auto' : +v;
    app.fxQ = v === 'auto' ? app.fxQ : +v;
    app.fxMs = 0;
    updateFxQReadout();
    if (!app.playing && app.main.frame > 0 && !app.baked) runChain(app.main, app.main.frame - 1, true);
    status(v === 'auto' ? 'Qualità effetti automatica: scende se gli fps calano.' : `Qualità effetti in anteprima: ${Math.round(+v * 100)}% (export sempre al 100%).`);
  });
  function updateModeKV() {
    $('#mkFx').textContent = app.fx.filter((f) => f.on).length;
    $('#mkAuto').textContent = Object.keys(app.tracks).length;
  }
  function updateReadouts() {
    const sf = shownFrame();
    const tf = app.loop ? sf % app.dur : sf;
    $('#tlFrame').textContent = pad(tf, 4);
    const t = tf / app.fps;
    $('#tlTime').textContent = `${pad(Math.floor(t / 60), 2)}:${pad(Math.floor(t % 60), 2)}.${pad(Math.floor((t % 1) * 100), 2)}`;
  }

  $('#cv').addEventListener('mousemove', (e) => {
    const r = e.target.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * app.w);
    const y = Math.floor(((e.clientY - r.top) / r.height) * app.h);
    $('#vpCursor').textContent = `x ${pad(x, 4)}  y ${pad(y, 4)}`;
  });
  $('#cv').addEventListener('mouseleave', () => ($('#vpCursor').textContent = 'x — y —'));

  /* ================================================================= loop */
  let last = performance.now(), acc = 0, meterN = 0, meterT = performance.now();
  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min(now - last, 250);
    last = now;
    // con l'hub aperto la viewport è coperta: niente simulazione nascosta
    if (app.playing && !app.busy && app.gen && !hubIsOpen()) {
      acc += dt;
      const step = 1000 / app.fps;
      if (acc >= step) {
        acc = Math.min(acc - step, step);
        advance();
        meterN++;
      }
    }
    autoFxQuality(now);
    if (now - meterT > 500) {
      const v = (meterN * 1000) / (now - meterT);
      $('#stFps').textContent = `${v.toFixed(0)}/${app.fps} fps`;
      app.fpsMeasured = v;
      meterN = 0; meterT = now;
    }
    if (!app.busy) updateReadouts();
  }

  /* =================================================================== hub */
  function buildHub() {
    const grid = $('#hubGrid');
    grid.innerHTML = '';
    for (const g of MJ.generators) {
      const card = el('div', 'card');
      const th = el('div', 'thumb');
      const im = el('img');
      im.width = im.height = 200; im.alt = ''; im.decoding = 'async';
      // dimensioni anche inline: un browser con il CSS vecchio in cache la mostrerebbe a 200 px fissi
      im.style.cssText = 'width:100%;height:100%;display:block';
      im.dataset.src = `img/hub/${g.id}.webp?v=${THUMB_V}`;
      thumbObserver.observe(im);
      im.addEventListener('error', () => {
        // nessuna GIF pre-renderizzata (generatore nuovo?): ripiego sul rendering dal vivo
        const c = el('canvas'); c.width = c.height = 200;
        im.replaceWith(c);
        g._hubCanvas = c;
        thumbQueue.add(g); makeThumbs();
      }, { once: true });
      th.append(im);
      const body = el('div', 'body');
      const chip = el('span', 'chip', g.category);
      chip.style.setProperty('--cc', CAT_COLOR[g.category] || 'var(--olive)');
      // il pulsante sta nel titolo e copre tutta la scheda: il clic risale alla scheda
      const h3 = el('h3');
      h3.append(el('button', 'card-go', g.name));
      body.append(chip, h3, el('p', '', g.description));
      card.append(th, body);
      card.addEventListener('click', () => { loadGen(g.id); closeHub(); });
      grid.append(card);
    }
  }

  function buildGenList() {
    const list = $('#genList');
    const menu = $('#menuGens');
    list.innerHTML = '';
    const cats = [...new Set(MJ.generators.map((g) => g.category))];
    let n = 0;
    for (const cat of cats) {
      const h = el('div', 'gcat');
      const sq = el('span', 'sq'); sq.style.setProperty('--c', CAT_COLOR[cat] || 'var(--olive)');
      h.append(sq, document.createTextNode(cat));
      list.append(h);
      for (const g of MJ.generators.filter((x) => x.category === cat)) {
        const it = el('button', 'gitem');
        it.dataset.id = g.id;
        const c = el('img');
        c.width = c.height = 64; c.alt = ''; c.decoding = 'async';
        c.style.width = c.style.height = '32px';
        c.src = `img/hub/${g.id}.png?v=${THUMB_V}`;
        c.addEventListener('error', () => {
          const cv = el('canvas'); cv.width = cv.height = 64;
          c.replaceWith(cv);
          g._listCanvas = cv;
          thumbQueue.add(g); makeThumbs();
        }, { once: true });
        it.append(c, el('span', 'gn', g.name));
        it.addEventListener('click', () => loadGen(g.id));
        list.append(it);
        const mi = el('button', 'mi', `${g.name}<kbd>${++n}</kbd>`);
        mi.dataset.gen = g.id;
        mi.addEventListener('click', () => { closeMenus(); loadGen(g.id); });
        menu.append(mi);
      }
    }
  }

  async function makeThumbs() {
    if (thumbRunning) return;
    thumbRunning = true;
    await nextTick(); // raccoglie gli altri errori di caricamento prima di partire
    for (const g of thumbQueue) {
      thumbQueue.delete(g);
      const S = 200;
      const c = document.createElement('canvas');
      c.width = c.height = S;
      const cx = c.getContext('2d');
      cx.fillStyle = '#000'; cx.fillRect(0, 0, S, S);
      const env = {
        ctx: cx, w: S, h: S, p: defaultsOf(g.params),
        rng: MJ.rng(7), noise: MJ.makeNoise(MJ.rng(62)),
        lut: MJ.lut(g.thumbPalette || app.paletteId),
        frame: 0, time: 0, fps: 30, px: S / 1080, loop: false, L: 150, phase: 0,
      };
      try {
        const st = g.setup(env);
        const n = g.thumbFrames || 40;
        for (let i = 0; i < n; i++) {
          env.frame = i; env.time = i / 30;
          g.draw(env, st);
          if (i % 20 === 19) await nextTick();
        }
      } catch (err) { console.error(g.id, err); }
      g._hubCanvas?.getContext('2d').drawImage(c, 0, 0);
      g._listCanvas?.getContext('2d').drawImage(c, 0, 0, 64, 64);
      await nextTick();
    }
    thumbRunning = false;
  }
  /* fascia animata dell'hub: a ogni visita un generatore (e un seed) diverso */
  const hubBanner = (() => {
    const cv = $('#hubBg');
    const W = cv.width, H = cv.height;
    const ctx = cv.getContext('2d');
    const KEY = 'gilgamesh.hubgen';
    let last = null;
    try { last = localStorage.getItem(KEY); } catch (e) { /* storage bloccato */ }
    const pool = MJ.generators.filter((g) => g.id !== last);
    const g = pool[Math.floor(Math.random() * pool.length)] || MJ.generators[0];
    try { localStorage.setItem(KEY, g.id); } catch (e) { /* storage bloccato */ }
    const seed = 1 + Math.floor(Math.random() * 99999);
    let env = null, st = null, raf = 0, prev = 0, broken = false, cost = 0;
    function init() {
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
      env = {
        ctx, w: W, h: H, p: defaultsOf(g.params),
        rng: MJ.rng(seed), noise: MJ.makeNoise(MJ.rng(seed + 55)),
        lut: MJ.lut(g.thumbPalette || 'metajpg'),
        frame: 0, time: 0, fps: 30, px: Math.min(W, H) / 1080 * 1.6, loop: false, L: 150, phase: 0,
      };
      try { st = g.setup(env); } catch (err) { console.error('hub', g.id, err); broken = true; }
    }
    function tick(t) {
      raf = requestAnimationFrame(tick);
      // ~30 fps; i generatori pesanti rallentano da soli per non appesantire l'hub
      if (broken || t - prev < Math.max(33, cost * 2.5)) return;
      prev = t;
      try {
        const t0 = performance.now();
        g.draw(env, st);
        cost = cost * 0.8 + (performance.now() - t0) * 0.2;
        env.frame++; env.time = env.frame / 30;
      } catch (err) { console.error('hub', g.id, err); broken = true; }
    }
    $('#hubPat').textContent = '◆ ' + g.name;
    $('#hubPat').dataset.noi18n = '';
    $('#hubPat').addEventListener('click', () => { loadGen(g.id); closeHub(); });
    return {
      start() { if (!env) init(); if (!raf) { prev = 0; raf = requestAnimationFrame(tick); } },
      stop() { cancelAnimationFrame(raf); raf = 0; },
    };
  })();
  /* schermo intero dell'intera interfaccia (pulsante in alto a destra) */
  {
    const fs = $('#fsBtn');
    const sync = () => {
      const on = !!document.fullscreenElement;
      fs.classList.toggle('on', on);
      fs.textContent = on ? '▣' : '□';
      fs.title = on ? 'Esci dallo schermo intero' : 'Schermo intero (F11)';
      fs.setAttribute('aria-label', fs.title);
    };
    fs.addEventListener('click', () => {
      if (document.fullscreenElement) document.exitFullscreen?.();
      else document.documentElement.requestFullscreen?.().catch(() => status('Schermo intero non disponibile in questo browser.', 'busy'));
    });
    document.addEventListener('fullscreenchange', sync);
    sync();
  }
  const hubIsOpen = () => $('#hub').classList.contains('open');
  /* Finestre modali (hub e dialog): all'apertura il focus entra nella finestra,
     quello che sta sotto diventa inerte, alla chiusura il focus torna da dove era partito. */
  const opener = {}; // id → elemento che aveva il focus
  // controllo raggiunto da tastiera: solo quello risponde a Spazio, dopo un clic del mouse Spazio resta play / pausa
  // (:focus-visible non basta: il browser lo riattiva appena si preme un tasto)
  let byKey = false, keyFocus = null;
  addEventListener('keydown', () => { byKey = true; }, true);
  addEventListener('pointerdown', () => { byKey = false; }, true);
  addEventListener('focusin', (e) => { keyFocus = byKey ? e.target : null; }, true);
  const isOpen = (id) => $('#' + id).classList.contains('open');
  function syncInert() {
    $('#app').inert = isOpen('hub') || isOpen('dlg');
    $('#hub').inert = isOpen('dlg');
  }
  function openModal(id) {
    if (!isOpen(id)) opener[id] = { node: document.activeElement, byKey: keyFocus === document.activeElement };
    $('#' + id).classList.add('open');
    syncInert();
    $(`#${id} > .win`).focus({ preventScroll: true });
  }
  function closeModal(id) {
    if (!isOpen(id)) return;
    $('#' + id).classList.remove('open');
    syncInert();
    let to = opener[id].node;
    const wasKey = opener[id].byKey;
    opener[id] = null;
    // niente da ritrovare (prima apertura, scorciatoia) o elemento sparito: il pulsante play
    if (!to || to === document.body || !to.getClientRects().length) to = $('#btnPlay');
    to.focus({ preventScroll: true });
    if (!wasKey) keyFocus = null;
  }
  const openHub = () => { openModal('hub'); hubBanner.start(); };
  const closeHub = () => { closeModal('hub'); hubBanner.stop(); };

  /* ================================================================ dialog */
  function openDialog(title, html, buttons = [{ label: 'OK', primary: true, act: closeDialog }], opts = {}) {
    $('#dlg .dlgwin').className = 'win dlgwin' + (opts.cls ? ' ' + opts.cls : '');
    $('#dlgTitle').textContent = title;
    $('#dlgBody').innerHTML = html;
    const foot = $('#dlgFoot');
    foot.innerHTML = '';
    for (const b of buttons) {
      const btn = el('button', 'btn' + (b.primary ? ' primary' : ''), b.label);
      btn.addEventListener('click', b.act);
      foot.append(btn);
    }
    openModal('dlg');
  }
  function closeDialog() { closeModal('dlg'); }

  const SHORTCUTS = [
    ['Spazio', 'Play / pausa'], ['← →', 'Frame precedente / successivo'], ['Home', 'Torna al frame 0'],
    ['R', 'Riavvia simulazione'], ['L', 'Loop on / off'], ['B', 'Anteprima loop (bake)'],
    ['N', 'Nuovo seed'], ['X', 'Randomizza parametri'], ['M', 'Remix varianti'], ['Q', 'Cambia layout viewport'],
    ['S', 'Snapshot PNG'], ['E', 'Esporta sequenza'], ['V', 'Registra video live'],
    ['H', 'Hub generatori'], ['F', 'Adatta viewport'],
    ['+  −', 'Zoom della viewport · anche ctrl/⌘ + rotella, poi trascina per spostarti'], ['1–9', 'Seleziona generatore'],
    ['Canc', 'Elimina keyframe selezionato'], ['◆ / Shift+◆', 'Keyframe / rimuovi tutti'],
    ['Doppio clic', 'Slider → default · Lane → nuovo keyframe'],
    ['[  ]', 'Apri / chiudi pannello generatori / parametri'],
    ['T', 'Apri / chiudi timeline'],
    ['Bordi dei pannelli', 'Trascina per ridimensionare, fino al bordo per chiudere · doppio clic = default'],
    [',  .', 'Keyframe precedente / successivo'],
    ['K', 'Keyframe al playhead (lane selezionata)'],
    ['I', 'Mostra / nascondi widget HUD'],
    ['Z', 'Modalità meditazione (Esc per uscire)'],
    ['Intestazioni', 'Clic per richiudere una sezione'],
  ];

  /* =============================================================== actions */
  const VIEWS = ['single', 'focus', 'quad'];
  const actions = {
    toggle: () => setPlaying(!app.playing),
    step: () => { setPlaying(false); advance(); },
    back: () => {
      setPlaying(false);
      let t = (app.loop ? shownFrame() % app.dur : shownFrame()) - 1;
      if (t < 0) t = app.loop ? app.dur - 1 : 0;
      seek(t);
    },
    home: () => { setPlaying(false); if (app.baked) seek(0); else resetAll(true); },
    restart: () => { resetAll(true); status('Simulazione riavviata.'); },
    reseed: () => {
      app.seed = (Math.random() * 1e6) | 0;
      $('#seed').value = app.seed;
      resetAll(true);
      status(`Nuovo seed: ${app.seed}`);
    },
    randomize: randomizeParams,
    defaults: () => { applyValues(defaultsOf(app.gen.params)); $('#preset').value = ''; resetAll(true); },
    clearAuto: () => {
      for (const p in app.tracks) {
        const r = resolvePath(p);
        if (r && app.tracks[p].keys.length) r.base[r.def.key] = MJ.Auto.keysValue(app.tracks[p], r.base[r.def.key], shownFrame(), app.dur, app.loop);
        delete app.tracks[p];
        refreshRowState(p);
      }
      selectKey(null);
      updateModeKV();
      markDirty('gen');
      status('Automazioni rimosse.');
    },
    png: snapshot,
    exportDlg: openExportDialog,
    exportBatch: openBatchDialog,
    rec: toggleRec,
    bake,
    loopToggle: () => setLoop(!app.loop),
    hub: openHub,
    hubClose: closeHub,
    dlgClose: closeDialog,
    fit: () => setZoom(null),
    zoomIn: () => stepZoom(1),
    zoomOut: () => stepZoom(-1),
    viewSingle: () => setView('single'),
    viewFocus: () => setView('focus'),
    viewQuad: () => setView('quad'),
    viewCycle: () => setView(VIEWS[(VIEWS.indexOf(app.view) + 1) % VIEWS.length]),
    remixAll: () => { if (app.view === 'single') setView('focus'); else remixAll(); },
    kPrev: () => keyOp('prev'),
    kNext: () => keyOp('next'),
    kAdd: () => keyOp('add'),
    help: () => openDialog('Scorciatoie da tastiera',
      `<table>${SHORTCUTS.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>`),
    about: () => openDialog('Info su Gilgamesh', `
      <div class="big">Gilgamesh v${MJ.version}</div>
      <div>Toolkit per motion design generativo: algoritmi animati frame per frame in modo deterministico,
      con keyframe, LFO, catena di post-processing, loop perfetti e varianti in parallelo.</div>
      <div class="note">Ispirato a Visions of Chaos · ${MJ.generators.length} generatori · ${MJ.effects.length} effetti.</div>
      <div class="note credit-note">Gilgamesh è un tool di dario e pistola · <a href="https://github.com/PizzaPastaMafia/gilgamesh" target="_blank" rel="noopener">GitHub</a></div>`),
  };

  function run(act) {
    if (app.busy && !['help', 'about', 'dlgClose', 'hubClose'].includes(act)) return;
    actions[act]?.();
  }
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act]');
    if (!t) return;
    closeMenus();
    run(t.dataset.act);
  });

  // tab pannello destro
  function setTab(name) {
    $$('.tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === name));
    $$('.tabbody').forEach((b) => b.classList.toggle('hidden', b.dataset.tab !== name));
    if (name === 'out') updateRenderInfo();
  }
  $$('.tab').forEach((t) => t.addEventListener('click', () => setTab(t.dataset.tab)));

  /* ================================================================= menus */
  const menus = $$('.menu');
  const subs = $$('.msub');
  const setMenu = (m, on) => { m.classList.toggle('open', on); m.firstElementChild.setAttribute('aria-expanded', on); };
  const closeMenus = () => {
    // la voce scelta sta per sparire: il focus passa al titolo del suo menu
    const f = document.activeElement;
    if (f && f.matches('.mdrop button')) $('.mtitle', f.closest('.menu')).focus();
    [...menus, ...subs].forEach((m) => setMenu(m, false));
  };
  // sottomenu: si apre al passaggio del mouse, o con un clic / tocco sulla voce
  subs.forEach((s) => {
    const open = () => {
      setMenu(s, true);
      // non oltre il bordo inferiore della finestra: il resto scorre
      const d = $('.msub-drop', s);
      d.style.maxHeight = `${Math.max(120, innerHeight - d.getBoundingClientRect().top - 8)}px`;
    };
    s.addEventListener('mouseenter', open);
    s.addEventListener('mouseleave', () => setMenu(s, false));
    s.firstElementChild.addEventListener('click', open);
  });
  menus.forEach((m) => {
    $('.mtitle', m).addEventListener('click', (e) => {
      e.stopPropagation();
      const was = m.classList.contains('open');
      closeMenus();
      if (!was) setMenu(m, true);
    });
    m.addEventListener('mouseenter', () => {
      if (menus.some((x) => x.classList.contains('open'))) { closeMenus(); setMenu(m, true); }
    });
    // uscendo con Tab il menu si chiude
    m.addEventListener('focusout', (e) => { if (e.relatedTarget && !m.contains(e.relatedTarget)) { setMenu(m, false); $$('.msub', m).forEach((x) => setMenu(x, false)); } });
  });
  // frecce nei menu: su e giù tra le voci, destra e sinistra tra i menu, Esc chiude
  $('#menubar').addEventListener('keydown', (e) => {
    const cur = e.target.closest('button'), m = e.target.closest('.menu');
    if (!cur || !m || e.metaKey || e.ctrlKey || e.altKey) return;
    const sub = cur.closest('.msub-drop'), onTitle = cur.matches('.mtitle');
    const items = (box) => [...box.querySelectorAll('button')].filter((b) => b.getClientRects().length && !b.classList.contains('dis') && (sub || !b.closest('.msub-drop')));
    const go = (dir) => {
      const n = menus[(menus.indexOf(m) + dir + menus.length) % menus.length], was = m.classList.contains('open');
      closeMenus();
      if (was) setMenu(n, true);
      $('.mtitle', n).focus();
    };
    const k = e.key;
    if (k === 'ArrowDown' || k === 'ArrowUp' || ((k === 'Home' || k === 'End') && !onTitle)) {
      if (onTitle) { closeMenus(); setMenu(m, true); }
      const list = items(sub || $('.mdrop', m)), i = list.indexOf(cur);
      const n = k === 'Home' ? 0 : k === 'End' ? list.length - 1 : k === 'ArrowDown' ? (i + 1) % list.length : (i < 0 ? list.length : i) - 1;
      list.at(n)?.focus();
    } else if (k === 'ArrowRight' && cur.parentElement.matches('.msub')) {
      cur.click();
      $('.msub-drop button', cur.parentElement)?.focus();
    } else if (sub && (k === 'ArrowLeft' || k === 'Escape')) {
      sub.previousElementSibling.focus();
      setMenu(sub.parentElement, false);
    } else if (k === 'ArrowRight') go(1);
    else if (k === 'ArrowLeft') go(-1);
    else if (k === 'Escape' && m.classList.contains('open')) closeMenus();
    else return;
    e.preventDefault(); e.stopPropagation();
  });
  document.addEventListener('mousedown', (e) => { if (!e.target.closest('.menu')) closeMenus(); });

  /* ============================================================== keyboard */
  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    // Esc chiude solo la finestra in primo piano, anche da dentro un campo
    if (e.key === 'Escape' && (isOpen('dlg') || isOpen('hub'))) { e.preventDefault(); if (isOpen('dlg')) closeDialog(); else closeHub(); return; }
    if (e.target.matches?.('input:not([type=checkbox]), select, textarea')) return;
    if (e.key === 'Escape') { closeMenus(); selectKey(null); return; }
    // con una finestra aperta l'editor sotto non risponde; nell'hub restano 1–9 e ?
    if (isOpen('dlg') || (isOpen('hub') && !/^[1-9?]$/.test(e.key))) return;
    if (e.key === ' ' && e.target === keyFocus && e.target.matches('button, input[type=checkbox]')) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && app.selKey) { e.preventDefault(); deleteSelKey(); return; }
    const map = {
      ' ': 'toggle', ArrowRight: 'step', ArrowLeft: 'back', Home: 'home',
      r: 'restart', n: 'reseed', x: 'randomize', s: 'png', e: 'exportDlg', v: 'rec',
      h: 'hub', f: 'fit', '+': 'zoomIn', '=': 'zoomIn', '-': 'zoomOut', '?': 'help', l: 'loopToggle', b: 'bake', q: 'viewCycle', m: 'remixAll',
      ',': 'kPrev', '.': 'kNext', k: 'kAdd', p: 'projection',
    };
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (map[k]) { e.preventDefault(); run(map[k]); return; }
    if (/^[1-9]$/.test(k) && !app.busy) {
      const g = MJ.generators[+k - 1];
      if (g) { loadGen(g.id); closeHub(); }
    }
  });
  window.addEventListener('beforeunload', (e) => { if (app.busy) e.preventDefault(); });

  /* ================================================================== boot */
  app.main = new View('main', $('#cv'));
  makeVariants();
  buildGenList();
  buildHub();
  buildPaletteUI();
  buildFxUI();
  $('#btnLoop').classList.toggle('on', app.loop);
  updateDur();
  loadGen(MJ.generators[0].id);
  setView('single');
  openHub();
  /* ------------------------------------------------ spaziatura ottica
     Il font dei titoli è a larghezza fissa: lettere strette come I e L
     restano in mezzo a uno spazio vuoto più grande delle altre. Qui ogni
     lettera viene avvicinata alla precedente in modo che lo spazio tra le
     parti disegnate sia uguale per tutte (quello tra due H). */
  function opticalSpacing(node) {
    const txt = node.textContent.trim().toUpperCase();
    if (!txt) return;
    const cs = getComputedStyle(node);
    const c = document.createElement('canvas').getContext('2d');
    c.font = `${cs.fontWeight} 100px ${cs.fontFamily}`;
    const ms = [...txt].map((ch) => c.measureText(ch));
    const hm = c.measureText('H');
    const ref = hm.width - hm.actualBoundingBoxRight - hm.actualBoundingBoxLeft;
    node.textContent = '';
    node.dataset.noi18n = '';
    node.setAttribute('aria-label', txt);
    ms.forEach((m, i) => {
      const sp = document.createElement('span');
      sp.textContent = txt[i];
      sp.setAttribute('aria-hidden', 'true');
      if (i && txt[i] !== ' ' && txt[i - 1] !== ' ') {
        const pm = ms[i - 1];
        const gap = pm.width - pm.actualBoundingBoxRight - m.actualBoundingBoxLeft;
        if (Math.abs(ref - gap) > 0.5) sp.style.marginLeft = ((ref - gap) / 100).toFixed(3) + 'em';
      }
      node.append(sp);
    });
  }
  {
    const fam = getComputedStyle($('.hub-logo')).fontFamily;
    const ready = document.fonts ? document.fonts.load(`500 72px ${fam}`).catch(() => {}).then(() => document.fonts.ready) : Promise.resolve();
    ready.then(() => $$('.hub-logo, .tb-name').forEach(opticalSpacing));
  }

  // cursore di un parametro del generatore nel pannello: i widget lo pilotano con eventi input/change,
  // così passano dalla stessa logica (keyframe, annulla, link condiviso) anche col pannello nascosto
  const paramSlider = (key) => (rows['g.' + key] && rows['g.' + key].sl) || null;
  MJ.ui = { closeMenus, modalOpen: () => isOpen('dlg') || isOpen('hub'), CAT_COLOR, fitAll, tlDraw, shownFrame, run, lfoOn, setTab, seek, paramSlider };
  // funzioni interne usate da js/project.js (progetto, link, annulla, export extra…)
  MJ.api = {
    app, $, $$, el, status, download, baseName, loadGen, applyValues, setSize, resetAll, markDirty, dropBake,
    buildParamsUI, buildFxUI, buildPaletteUI, selectPalette, setLoop, updateDur, updateRenderInfo, setPlaying,
    syncRows, tlDraw, updateKeyInsp, refreshRowState, openDialog, closeDialog, produceSequence, outSize,
    loopPlan, closeHub, openHub, actions, defaultsOf, currentLUT, nextTick, addFx, fxChanged, setBg,
    setFxUid: (n) => { fxUid = Math.max(fxUid, n); },
  };
  requestAnimationFrame(tick);
  (document.fonts?.ready || Promise.resolve()).then(() => { fitAll(); tlDraw(); });
})();
