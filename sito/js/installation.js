/* ==========================================================================
   GILGAMESH · modalità installazione (screensaver)
   Schermo intero, solo immagine; ogni N secondi l'animazione cambia da sola:
   generatore, palette, seed e parametri (con la stessa ricerca "sicura" del
   dado). Tra un'opera e l'altra una dissolvenza al nero, e una piccola
   didascalia come in una mostra.
   Esc (o uscire dallo schermo intero) termina e ripristina il progetto.
   Avvio automatico per chioschi e proiezioni: index.html?installazione=60
   ========================================================================== */
(() => {
  'use strict';
  const A = MJ.api;
  const app = A.app;
  const $ = A.$;
  const KEY = 'gilgamesh.install';
  const FADE = 1200;

  const opts = Object.assign({ every: 60, gen: true, pal: true, params: true, caption: true }, (() => {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
  })());
  const saveOpts = () => { try { localStorage.setItem(KEY, JSON.stringify(opts)); } catch { /* niente */ } };

  // velo nero per le dissolvenze e didascalia
  const veil = A.el('div', 'inst-veil');
  const cap = A.el('div', 'inst-cap');
  cap.dataset.noi18n = '';
  document.body.append(veil, cap);

  let run = null; // { saved, timer, wake, hideCursor, count }

  const zenOn = () => !!(MJ.hud && MJ.hud.state().zen);
  const clickZen = () => document.querySelector('.mi[data-hud-zen]')?.click();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];

  function caption() {
    if (!opts.caption) { cap.classList.remove('on'); return; }
    const pal = MJ.palettes.find((p) => p.id === app.paletteId);
    const b = document.createElement('b'), s = document.createElement('span');
    b.textContent = app.gen.name;
    s.textContent = `${app.gen.category} · ${pal ? pal.name : ''} · seed ${app.seed}`;
    cap.replaceChildren(b, s);
    cap.classList.remove('on'); void cap.offsetWidth; cap.classList.add('on');
  }

  async function nextPiece(first) {
    if (!run) return;
    const my = run;
    if (!first) { veil.classList.add('on'); await sleep(FADE); }
    if (run !== my) return;
    if (opts.gen) {
      const others = MJ.generators.filter((g) => g.id !== app.gen.id);
      A.loadGen(pick(others.length ? others : MJ.generators).id);
    }
    if (opts.pal) {
      const ids = MJ.palettes.map((p) => p.id).filter((id) => id !== app.paletteId);
      if (ids.length) A.selectPalette(pick(ids));
    }
    app.seed = (Math.random() * 1e6) | 0;
    $('#seed').value = app.seed;
    if (opts.params) await A.actions.randomize();
    else A.resetAll(true);
    if (run !== my) return;
    A.setPlaying(true);
    run.count++;
    caption();
    veil.classList.remove('on');
    my.timer = setTimeout(() => nextPiece(false), Math.max(10, opts.every) * 1000);
  }

  async function start() {
    if (run || app.busy) return;
    A.closeDialog();
    A.closeHub();
    A.dropBake();
    run = { saved: MJ.project.getState(), timer: 0, wake: null, count: 0, cursorT: 0 };
    MJ.project.history.lock = true;
    // senza loop: la simulazione evolve liberamente fino al cambio successivo
    app.loop = false;
    $('#loopChk').checked = false;
    $('#btnLoop').classList.remove('on');
    if (!zenOn()) clickZen();
    document.documentElement.classList.add('installing');
    try { await document.documentElement.requestFullscreen?.(); } catch { /* serve un gesto dell'utente */ }
    try { run.wake = await navigator.wakeLock?.request('screen'); } catch { /* non supportato */ }
    A.status('Installazione avviata · Esc per uscire');
    veil.classList.add('on');
    await sleep(300);
    nextPiece(true);
  }

  function stop() {
    if (!run) return;
    const r = run;
    run = null;
    clearTimeout(r.timer);
    clearTimeout(r.cursorT);
    try { r.wake?.release(); } catch { /* già rilasciato */ }
    veil.classList.remove('on');
    cap.classList.remove('on');
    document.documentElement.classList.remove('installing', 'inst-idle');
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    if (zenOn()) clickZen();
    try { MJ.project.applyState(r.saved); } catch (e) { console.error(e); }
    MJ.project.history.lock = false;
    MJ.project.history.reset();
    A.status(`Installazione terminata (${r.count} opere mostrate). Progetto ripristinato.`);
  }

  // Esc ferma l'installazione prima che la modalità meditazione lo intercetti
  window.addEventListener('keydown', (e) => {
    if (!run) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); stop(); return; }
    // durante l'installazione le altre scorciatoie sono disattivate
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.key === 'ArrowRight' || e.key === ' ') { clearTimeout(run.timer); nextPiece(false); }
  }, true);
  document.addEventListener('fullscreenchange', () => { if (run && !document.fullscreenElement && run.count > 0) stop(); });
  // il cursore sparisce quando il mouse è fermo
  window.addEventListener('mousemove', () => {
    if (!run) return;
    document.documentElement.classList.remove('inst-idle');
    clearTimeout(run.cursorT);
    run.cursorT = setTimeout(() => document.documentElement.classList.add('inst-idle'), 2500);
  });
  // se la meditazione viene chiusa in altro modo (pulsante), l'installazione finisce
  new MutationObserver(() => { if (run && run.count > 0 && !zenOn()) stop(); })
    .observe($('#app'), { attributes: true, attributeFilter: ['class'] });

  function openDialog() {
    const ev = [[20, '20 s'], [30, '30 s'], [60, '1 min'], [120, '2 min'], [300, '5 min'], [600, '10 min']];
    const chk = (k, label) => `<label class="chk"><input type="checkbox" data-o="${k}"${opts[k] ? ' checked' : ''}><span></span>${label}</label>`;
    A.openDialog('Modalità installazione', `
      <div>Schermo intero, solo immagine: l'animazione cambia da sola a intervalli regolari, con una dissolvenza. Pensata per proiezioni, vetrine, mostre o come salvaschermo.</div>
      <div class="frow"><span>Cambia ogni</span><select class="sel" id="instEvery">${ev.map(([v, l]) => `<option value="${v}"${v === opts.every ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="inst-opts">
        ${chk('gen', 'Cambia generatore')}
        ${chk('pal', 'Cambia palette')}
        ${chk('params', 'Parametri casuali (ricerca sicura)')}
        ${chk('caption', 'Didascalia con nome e palette')}
      </div>
      <div class="note">Esc per uscire: il progetto attuale viene ripristinato. → o Spazio passano subito all'opera successiva. Gli effetti attivi restano applicati.</div>
      <div class="note">Per un chiosco o un proiettore aggiungi all'indirizzo ?installazione=60 (secondi): parte da sola.</div>`,
      [
        { label: 'Annulla', act: A.closeDialog },
        { label: 'Avvia', primary: true, act: () => {
          opts.every = +$('#instEvery').value;
          document.querySelectorAll('.inst-opts [data-o]').forEach((c) => (opts[c.dataset.o] = c.checked));
          saveOpts();
          start();
        } },
      ]);
  }

  A.actions.installation = openDialog;
  document.getElementById('mobileGo')?.addEventListener('click', () => document.getElementById('mobileNote').classList.add('off'));
  MJ.installation = { start, stop, running: () => !!run };

  // avvio automatico da indirizzo
  const q = new URLSearchParams(location.search);
  if (q.has('installazione') || q.has('installation')) {
    const v = +(q.get('installazione') || q.get('installation'));
    if (v >= 10) opts.every = v;
    setTimeout(start, 600);
  }
})();
