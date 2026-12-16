/* ==========================================================================
   GILGAMESH · progetto
   Lo "stato del progetto" è un oggetto JSON con tutto ciò che serve a
   ricreare un'animazione: generatore, seed, parametri, keyframe/LFO,
   catena effetti, palette (anche personale), formato, durata e loop.
   Su questo poggiano:
     - Salva / Apri progetto (file .gilgamesh)
     - Link condivisibile (stato compresso nell'indirizzo, dopo #p=)
     - Annulla / Ripeti (istantanee dello stato)
   Nessun server, nessun account: tutto resta nel browser o nel file.
   ========================================================================== */
(() => {
  'use strict';
  const A = MJ.api;
  const app = A.app;
  const $ = A.$;
  const FORMAT = 'gilgamesh';
  const VERSION = 1;

  /* ------------------------------------------------------------- stato */
  function getState() {
    const pal = MJ.palettes.find((p) => p.id === app.paletteId);
    return {
      format: FORMAT, v: VERSION,
      gen: app.gen.id,
      seed: app.seed,
      params: { ...app.params },
      locks: [...app.locks],
      size: [app.w, app.h], fps: app.fps,
      dur: app.dur, loop: app.loop, loopMethod: app.loopMethod, xfade: app.xfade, preroll: app.preroll,
      palette: app.paletteId, invert: app.invert, bg: app.bg,
      // una palette personale viaggia col progetto, così si apre anche su un altro browser
      customPalette: pal && pal.custom ? { id: pal.id, name: pal.name, stops: pal.stops } : null,
      tracks: JSON.parse(JSON.stringify(app.tracks)),
      fx: app.fx.map((f) => ({ uid: f.uid, id: f.id, on: f.on, params: { ...f.params } })),
      out: { ...app.out },
      shape: MJ.shape ? MJ.shape.get() : null,
    };
  }

  /** applica uno stato; opts.light = stesso generatore, non ricaricare tutto (annulla/ripeti) */
  function applyState(s, opts = {}) {
    if (!s || s.format !== FORMAT) throw new Error('non è un progetto Gilgamesh');
    if (!MJ.generators.some((g) => g.id === s.gen)) throw new Error(`generatore sconosciuto: ${s.gen}`);
    const sameGen = app.gen && app.gen.id === s.gen;
    if (!(opts.light && sameGen)) A.loadGen(s.gen);

    // palette
    if (s.customPalette && !MJ.palettes.some((p) => p.id === s.customPalette.id)) {
      MJ.userPalettes.put(s.customPalette);
      A.buildPaletteUI();
    }
    if (MJ.palettes.some((p) => p.id === s.palette)) A.selectPalette(s.palette);
    app.invert = !!s.invert;
    $('#invert').checked = app.invert;
    A.setBg(s.bg || 'auto', true);

    // tempo e loop
    app.seed = s.seed | 0; $('#seed').value = app.seed;
    app.fps = s.fps || 30; $('#fps').value = app.fps;
    app.dur = s.dur || 150; $('#dur').value = app.dur;
    app.loopMethod = s.loopMethod || 'auto'; $('#loopMethod').value = app.loopMethod;
    app.xfade = s.xfade || 24; $('#xfade').value = app.xfade;
    app.preroll = s.preroll ?? null; $('#preroll').value = app.preroll ?? '';
    app.loop = s.loop !== false; $('#loopChk').checked = app.loop; $('#btnLoop').classList.toggle('on', app.loop);
    if (s.out) Object.assign(app.out, s.out);
    if (s.shape && MJ.shape && JSON.stringify(s.shape) !== JSON.stringify(MJ.shape.get())) MJ.shape.set(s.shape, true);

    // parametri, lucchetti, effetti, automazioni
    const g = app.gen;
    app.params = { ...A.defaultsOf(g.params) };
    for (const d of g.params) if (d.key in (s.params || {})) app.params[d.key] = s.params[d.key];
    app.locks = new Set((s.locks || []).filter((k) => k in app.params));
    app.fx = (s.fx || []).filter((f) => MJ.effect(f.id)).map((f) => ({
      uid: f.uid, id: f.id, on: f.on !== false, open: false,
      params: { ...A.defaultsOf(MJ.effect(f.id).params), ...f.params },
    }));
    A.setFxUid(Math.max(0, ...app.fx.map((f) => +String(f.uid).replace(/\D/g, '') || 0)));
    app.tracks = JSON.parse(JSON.stringify(s.tracks || {}));
    A.buildParamsUI();
    A.buildFxUI();

    // formato (setSize fa anche resetAll)
    const [w, h] = s.size || [app.w, app.h];
    A.updateDur();
    if (w !== app.w || h !== app.h) A.setSize(w, h);
    else A.resetAll(true);
    A.updateKeyInsp();
    A.tlDraw();
  }

  /* ------------------------------------------------- compressione link */
  const b64u = {
    enc: (bytes) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
    dec: (str) => { const s = atob(str.replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, (c) => c.charCodeAt(0)); },
  };
  async function pack(obj) {
    const raw = new TextEncoder().encode(JSON.stringify(obj));
    if (typeof CompressionStream !== 'function') return 'j' + b64u.enc(raw);
    const buf = await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
    return 'z' + b64u.enc(new Uint8Array(buf));
  }
  async function unpack(str) {
    const kind = str[0], bytes = b64u.dec(str.slice(1));
    let raw = bytes;
    if (kind === 'z') raw = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    return JSON.parse(new TextDecoder().decode(raw));
  }

  /* ----------------------------------------------------- salva / apri */
  function saveProject() {
    const s = getState();
    const blob = new Blob([JSON.stringify(s, null, 1)], { type: 'application/json' });
    A.download(blob, `${A.baseName()}.gilgamesh`);
    A.status('Progetto salvato.');
  }
  async function openProjectFile(file) {
    try {
      const s = JSON.parse(await file.text());
      A.closeHub();
      applyState(s);
      history.reset();
      A.status(`Progetto aperto: ${file.name}`);
    } catch (err) {
      A.status('Impossibile aprire il progetto: ' + err.message, 'busy');
    }
  }
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = '.gilgamesh,.json,application/json';
  picker.addEventListener('change', () => { if (picker.files[0]) openProjectFile(picker.files[0]); picker.value = ''; });
  const openProject = () => picker.click();
  // trascina un file .gilgamesh sulla finestra per aprirlo
  window.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.items || [])].some((i) => i.kind === 'file')) e.preventDefault(); });
  window.addEventListener('drop', (e) => {
    const f = [...(e.dataTransfer?.files || [])].find((x) => /\.(gilgamesh|json)$/i.test(x.name));
    if (!f) return;
    e.preventDefault();
    openProjectFile(f);
  });

  /* ------------------------------------------------- link condivisibile */
  async function shareLink() {
    const code = await pack(getState());
    const url = `${location.origin}${location.pathname}#p=${code}`;
    let copied = false;
    try { await navigator.clipboard.writeText(url); copied = true; } catch (e) { /* clipboard non disponibile */ }
    A.openDialog('Link condivisibile', `
      <div>${copied ? 'Link copiato negli appunti.' : 'Copia questo link:'} Chi lo apre vede la stessa animazione: generatore, seed, parametri, keyframe, effetti e palette.</div>
      <input class="num share-url" readonly value="${url}">
      <div class="note">Il progetto è tutto dentro l'indirizzo (${url.length} caratteri): nessun server, nessun account.</div>`);
    const inp = $('.share-url');
    inp.addEventListener('focus', () => inp.select());
    inp.focus();
    A.status(copied ? 'Link copiato negli appunti.' : 'Link pronto.');
  }
  async function loadFromHash() {
    const m = location.hash.match(/^#p=([\w-]+)/);
    if (!m) return false;
    try {
      const s = await unpack(m[1]);
      A.closeHub();
      applyState(s);
      history.reset();
      // l'indirizzo torna pulito: ricaricando non si perdono le modifiche fatte dopo
      window.history.replaceState(null, '', location.pathname + location.search);
      A.status('Progetto caricato dal link.');
    } catch (err) {
      A.status('Link non valido: ' + err.message, 'busy');
    }
    return true;
  }
  window.addEventListener('hashchange', loadFromHash);

  /* ------------------------------------------------- annulla / ripeti
     Ogni ~0,4 s si confronta lo stato con l'ultima istantanea: se è
     cambiato e resta stabile, diventa un nuovo passo della cronologia. */
  const history = {
    stack: [], i: -1, pending: null, lock: false,
    key: () => JSON.stringify(getState()),
    reset() { this.stack = [this.key()]; this.i = 0; this.pending = null; syncUndoUI(); },
    poll() {
      if (this.lock || app.busy || !app.gen) return;
      const k = this.key();
      if (k === this.stack[this.i]) { this.pending = null; return; }
      // aspetta che il valore smetta di cambiare (trascinamento di uno slider)
      if (this.pending !== k) { this.pending = k; return; }
      this.stack.length = this.i + 1;
      this.stack.push(k);
      if (this.stack.length > 120) this.stack.shift();
      this.i = this.stack.length - 1;
      this.pending = null;
      syncUndoUI();
    },
    go(d) {
      this.poll();
      const j = this.i + d;
      if (j < 0 || j >= this.stack.length || app.busy) return;
      this.i = j;
      this.lock = true;
      try { applyState(JSON.parse(this.stack[j]), { light: true }); } finally { this.lock = false; }
      A.status(d < 0 ? 'Annullato.' : 'Ripristinato.');
      syncUndoUI();
    },
  };
  function syncUndoUI() {
    document.querySelectorAll('[data-act="undo"]').forEach((b) => b.classList.toggle('dis', history.i <= 0));
    document.querySelectorAll('[data-act="redo"]').forEach((b) => b.classList.toggle('dis', history.i >= history.stack.length - 1));
  }
  setInterval(() => history.poll(), 400);

  /* ------------------------------------------------ comandi e scorciatoie */
  Object.assign(A.actions, {
    undo: () => history.go(-1),
    redo: () => history.go(1),
    saveProject,
    openProject,
    shareLink,
  });
  document.addEventListener('keydown', (e) => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    const inField = e.target.matches?.('input, textarea');
    if (k === 'z' && !inField) { e.preventDefault(); history.go(e.shiftKey ? 1 : -1); }
    else if (k === 'y' && !inField) { e.preventDefault(); history.go(1); }
    else if (k === 's') { e.preventDefault(); saveProject(); }
    else if (k === 'o') { e.preventDefault(); openProject(); }
  });

  MJ.project = { getState, applyState, pack, unpack, history };

  // avvio: progetto dal link (se c'è), poi prima istantanea
  loadFromHash().finally(() => history.reset());
})();
