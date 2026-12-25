/* ==========================================================================
   GILGAMESH · Teatro
   - Scaletta: una coda di generatori (ognuno con parametri, palette, seed,
     effetti e keyframe, cioè lo stato completo del progetto), ciascuno con
     una durata e una transizione d'ingresso.
   - Finestra di proiezione: una seconda finestra che mostra solo il video
     (effetti e transizioni compresi), da portare sul proiettore o su un altro
     schermo. Nella finestra principale si continua a gestire tutto dall'HUD.
   La transizione parte dall'ultimo fotogramma dell'opera che esce e scopre
   quella che entra, già in movimento.
   ========================================================================== */
(() => {
  'use strict';
  const A = MJ.api;
  const app = A.app;
  const $ = A.$;
  const KEY = 'gilgamesh.teatro';

  const TRANS = [
    ['dissolvenza', 'Dissolvenza'],
    ['nero', 'Passa per il nero'],
    ['tendina', 'Tendina'],
    ['iride', 'Iride'],
    ['pixel', 'Pixel'],
    ['taglio', 'Taglio netto'],
  ];

  const T = {
    queue: [],
    cur: -1,          // voce in scena
    playing: false,
    t0: 0,            // inizio della voce attuale (ms)
    paused: 0,        // tempo già trascorso quando lo spettacolo è in pausa
    trans: null,      // { from: canvas, type, ms, t0, order? }
    win: null,        // finestra di proiezione
    fit: 'contain',
    loop: true,
    hold: false,
    tick: 0,
  };

  /* --------------------------------------------------------- memoria */
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ queue: T.queue, fit: T.fit, loop: T.loop, hold: T.hold }));
    } catch (e) {
      A.status('Scaletta troppo grande per la memoria del browser: usa "Salva…" per tenerla in un file.', 'busy');
    }
  }
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s) Object.assign(T, { queue: s.queue || [], fit: s.fit || 'contain', loop: s.loop !== false, hold: !!s.hold });
  } catch (e) { /* niente di salvato */ }

  /* ------------------------------------------------- uscita composta */
  const out = document.createElement('canvas');
  out.width = 16; out.height = 16;
  const oc = out.getContext('2d');

  // disegna img coprendo tutta l'uscita (le opere possono avere proporzioni diverse)
  function drawCover(ctx, img, W, H) {
    const iw = img.width, ih = img.height;
    if (!iw || !ih) return;
    const s = Math.max(W / iw, H / ih);
    const w = iw * s, h = ih * s;
    ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
  }

  function compose(now) {
    const src = app.main.display;
    if (!src.width) return;
    if (out.width !== src.width || out.height !== src.height) { out.width = src.width; out.height = src.height; }
    const W = out.width, H = out.height;
    oc.setTransform(1, 0, 0, 1, 0, 0);
    oc.globalAlpha = 1;
    oc.globalCompositeOperation = 'source-over';
    const tr = T.trans;
    const k = tr ? Math.min(1, (now - tr.t0) / tr.ms) : 1;
    if (!tr || k >= 1) {
      T.trans = null;
      oc.drawImage(src, 0, 0);
      return;
    }
    const e = k * k * (3 - 2 * k); // smoothstep
    const from = tr.from;
    switch (tr.type) {
      case 'nero':
        if (k < 0.5) drawCover(oc, from, W, H); else oc.drawImage(src, 0, 0);
        oc.fillStyle = '#000';
        oc.globalAlpha = k < 0.5 ? k * 2 : (1 - k) * 2;
        oc.fillRect(0, 0, W, H);
        break;
      case 'tendina':
        drawCover(oc, from, W, H);
        oc.save(); oc.beginPath(); oc.rect(0, 0, W * e, H); oc.clip();
        oc.drawImage(src, 0, 0); oc.restore();
        oc.fillStyle = '#fff'; oc.globalAlpha = 0.6 * (1 - Math.abs(2 * k - 1));
        oc.fillRect(W * e - 1, 0, 2, H);
        break;
      case 'iride':
        drawCover(oc, from, W, H);
        oc.save(); oc.beginPath(); oc.arc(W / 2, H / 2, e * Math.hypot(W, H) / 2, 0, Math.PI * 2); oc.clip();
        oc.drawImage(src, 0, 0); oc.restore();
        break;
      case 'pixel': {
        drawCover(oc, from, W, H);
        const { order, cols, rows } = tr;
        const cw = W / cols, ch = H / rows, n = Math.floor(e * order.length);
        for (let i = 0; i < n; i++) {
          const c = order[i] % cols, r = (order[i] / cols) | 0;
          const x = Math.floor(c * cw), y = Math.floor(r * ch);
          const w = Math.ceil(cw), h = Math.ceil(ch);
          oc.drawImage(src, x, y, w, h, x, y, w, h);
        }
        break;
      }
      case 'taglio':
        oc.drawImage(src, 0, 0);
        break;
      default: // dissolvenza
        drawCover(oc, from, W, H);
        oc.globalAlpha = e;
        oc.drawImage(src, 0, 0);
    }
    oc.globalAlpha = 1;
  }

  /* ------------------------------------------------ finestra proiezione */
  const PAGE = `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Gilgamesh · proiezione</title>
<style>
html,body{margin:0;height:100%;background:#000;overflow:hidden}
body.idle{cursor:none}
canvas{position:fixed;inset:0;width:100%;height:100%;object-fit:contain;display:block}
body.cover canvas{object-fit:cover}
.hint{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);padding:6px 12px;background:#5404cc;color:#cbc404;
font:14px/1.3 ui-monospace,monospace;transition:opacity .6s;pointer-events:none}
body.idle .hint{opacity:0}
</style></head><body><canvas></canvas><div class="hint">Doppio clic o F: schermo intero · Esc per uscire</div></body></html>`;

  function setupWin(w) {
    w.document.open();
    w.document.write(PAGE);
    w.document.close();
    const d = w.document;
    const fs = () => (d.fullscreenElement ? d.exitFullscreen() : d.documentElement.requestFullscreen().catch(() => {}));
    d.addEventListener('dblclick', fs);
    d.addEventListener('keydown', (e) => { if (e.key === 'f' || e.key === 'F') fs(); });
    let t = 0;
    const wake = () => { d.body.classList.remove('idle'); clearTimeout(t); t = w.setTimeout(() => d.body.classList.add('idle'), 2500); };
    d.addEventListener('mousemove', wake);
    wake();
    T.win = w;
    T.wcv = d.querySelector('canvas');
    T.wctx = T.wcv.getContext('2d');
    applyFit();
    w.addEventListener('pagehide', () => { if (T.win === w) { T.win = null; uiWin(); } });
    uiWin();
  }

  function openWin(features) {
    if (T.win && !T.win.closed) { T.win.focus(); return T.win; }
    const w = window.open('', 'gilgamesh-proiezione', features || 'popup,width=1280,height=720');
    if (!w) { A.status('Il browser ha bloccato la finestra: consenti i popup per questo sito.', 'busy'); return null; }
    setupWin(w);
    A.status('Finestra proiezione aperta: portala sul proiettore e fai doppio clic per lo schermo intero.');
    return w;
  }

  // apre la finestra già sull'altro schermo (Chrome/Edge: chiede il permesso "gestione finestre")
  async function openOnOtherScreen() {
    try {
      if (!('getScreenDetails' in window)) throw new Error('non supportato');
      const det = await window.getScreenDetails();
      const other = det.screens.find((s) => s !== det.currentScreen) || det.currentScreen;
      if (T.win && !T.win.closed) T.win.close();
      const w = openWin(`popup,left=${other.availLeft},top=${other.availTop},width=${other.availWidth},height=${other.availHeight}`);
      if (w && other === det.currentScreen) A.status('Non trovo un secondo schermo: la finestra si è aperta su questo.', 'busy');
    } catch (e) {
      if (openWin()) A.status('Apertura automatica sull\'altro schermo non disponibile: trascina la finestra sul proiettore.', 'busy');
    }
  }

  function closeWin() { if (T.win && !T.win.closed) T.win.close(); T.win = null; uiWin(); }

  function applyFit() {
    if (T.win && !T.win.closed) T.win.document.body.classList.toggle('cover', T.fit === 'cover');
  }

  function pushWin() {
    if (!T.win) return;
    if (T.win.closed) { T.win = null; uiWin(); return; }
    const c = T.wcv;
    if (c.width !== out.width || c.height !== out.height) { c.width = out.width; c.height = out.height; }
    T.wctx.drawImage(out, 0, 0);
  }

  /* ------------------------------------------------------- anteprima */
  const prev = $('#thPrev');
  const pc = prev.getContext('2d');
  function drawPrev() {
    const W = prev.width, H = prev.height;
    pc.fillStyle = '#000';
    pc.fillRect(0, 0, W, H);
    const s = Math.min(W / out.width, H / out.height);
    const w = out.width * s, h = out.height * s;
    pc.drawImage(out, (W - w) / 2, (H - h) / 2, w, h);
  }
  const panelOpen = () => !$('.tabbody[data-tab="teatro"]').classList.contains('hidden');

  /* ----------------------------------------------------------- scena */
  function thumbOf(c) {
    const t = document.createElement('canvas');
    const s = 96 / Math.max(c.width, c.height);
    t.width = Math.max(1, Math.round(c.width * s)); t.height = Math.max(1, Math.round(c.height * s));
    t.getContext('2d').drawImage(c, 0, 0, t.width, t.height);
    return t.toDataURL('image/jpeg', 0.7);
  }
  const palName = () => (MJ.palettes.find((p) => p.id === app.paletteId) || {}).name || '';

  function snapshot() {
    return {
      state: MJ.project.getState(),
      name: app.gen.name,
      info: `${palName()} · seed ${app.seed}`,
      thumb: thumbOf(app.main.display),
      dur: 30,
      trans: 'dissolvenza',
      tdur: 2,
    };
  }

  function freeze() {
    const c = document.createElement('canvas');
    c.width = out.width; c.height = out.height;
    c.getContext('2d').drawImage(out, 0, 0);
    return c;
  }

  /** porta in scena la voce i, con la sua transizione d'ingresso */
  function show(i, withTrans = true) {
    const it = T.queue[i];
    if (!it) return;
    const from = withTrans && out.width > 16 ? freeze() : null;
    MJ.project.history.lock = true;
    let ok = true;
    try {
      MJ.project.applyState(it.state);
    } catch (e) {
      ok = false;
      console.error(e);
      A.status(`Voce ${i + 1} non caricabile: ${e.message}`, 'busy');
    }
    T.cur = i;
    T.t0 = performance.now();
    T.paused = 0;
    if (from && it.trans !== 'taglio' && it.tdur > 0) {
      const tr = { from, type: it.trans, ms: it.tdur * 1000, t0: performance.now() };
      if (it.trans === 'pixel') {
        tr.cols = 24; tr.rows = Math.max(1, Math.round(24 * out.height / out.width));
        const n = tr.cols * tr.rows;
        tr.order = Array.from({ length: n }, (_, k) => k);
        for (let k = n - 1; k > 0; k--) { const j = (Math.random() * (k + 1)) | 0; [tr.order[k], tr.order[j]] = [tr.order[j], tr.order[k]]; }
      }
      T.trans = tr;
    } else T.trans = null;
    A.setPlaying(true, true);
    renderList();
    uiNow();
    return ok;
  }

  function next(dir = 1) {
    if (!T.queue.length) return;
    let i = T.cur + dir;
    if (i >= T.queue.length) { if (!T.loop) { stop(); A.status('Spettacolo finito.'); return; } i = 0; }
    if (i < 0) i = T.queue.length - 1;
    show(i);
  }

  function start(i) {
    if (!T.queue.length) { A.status('La scaletta è vuota: aggiungi almeno un generatore.', 'busy'); return; }
    if (app.busy) return;
    A.dropBake();
    T.playing = true;
    const ok = show(i == null ? Math.max(0, T.cur >= 0 && T.cur < T.queue.length ? T.cur : 0) : i);
    $('#thPlay').textContent = '■ Ferma';
    if (ok) A.status('Spettacolo avviato. Il generatore in scena si può modificare dall\'HUD.');
  }

  function stop() {
    T.playing = false;
    MJ.project.history.lock = false;
    MJ.project.history.reset();
    $('#thPlay').textContent = '▶ Avvia';
    uiNow();
    renderList();
  }

  /* ------------------------------------------------------------ ciclo */
  function loop(now) {
    requestAnimationFrame(loop);
    const visible = panelOpen();
    if (!T.win && !visible && !T.playing && !T.trans) return;
    compose(now);
    pushWin();
    if (visible) drawPrev();
    if (T.playing && T.cur >= 0) {
      const it = T.queue[T.cur];
      if (!it) { stop(); return; }
      const el = app.playing ? now - T.t0 : T.paused;
      if (!app.playing && !T.paused) T.paused = now - T.t0;
      if (app.playing && T.paused) { T.t0 = now - T.paused; T.paused = 0; }
      const k = Math.min(1, el / (it.dur * 1000));
      $('#thBar').style.width = (T.hold ? 0 : k * 100) + '%';
      if (visible && (++T.tick % 6) === 0) uiNow(el);
      if (!T.hold && app.playing && k >= 1) next(1);
    }
  }
  requestAnimationFrame(loop);

  /* ------------------------------------------------------------- UI */
  const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  function uiNow(el) {
    const box = $('#thNow');
    if (!T.playing || T.cur < 0) { box.textContent = T.queue.length ? `Fermo · ${T.queue.length} in scaletta` : 'Fermo'; $('#thBar').style.width = '0%'; return; }
    const it = T.queue[T.cur];
    const t = (el != null ? el : performance.now() - T.t0) / 1000;
    box.textContent = `${T.cur + 1}/${T.queue.length} · ${it.name} · ${fmt(t)}${T.hold ? '' : ' / ' + fmt(it.dur)}`;
  }
  function uiWin() {
    const open = !!(T.win && !T.win.closed);
    $('#thWin').textContent = open ? 'Chiudi finestra proiezione' : 'Apri finestra proiezione';
    $('#thWin').classList.toggle('on', open);
  }

  function renderList() {
    const box = $('#thList');
    box.replaceChildren();
    if (!T.queue.length) {
      box.append(A.el('div', 'hint', 'Scaletta vuota. Prepara un generatore come ti piace (parametri, palette, effetti) e premi "+ Aggiungi l\'attuale". Ripeti per ogni opera.'));
      return;
    }
    T.queue.forEach((it, i) => {
      const row = A.el('div', 'th-item' + (i === T.cur && T.playing ? ' on' : ''));
      const img = A.el('img', 'th-thumb');
      img.src = it.thumb; img.alt = '';
      const go = A.el('button', 'th-go');
      go.title = 'Porta in scena';
      go.append(img);
      go.addEventListener('click', () => (T.playing ? show(i) : start(i)));
      const main = A.el('div', 'th-main');
      const name = A.el('div', 'th-name');
      name.dataset.noi18n = '';
      name.textContent = `${i + 1}. ${it.name}`;
      const info = A.el('div', 'th-info');
      info.dataset.noi18n = '';
      info.textContent = it.info;
      const ctl = A.el('div', 'th-row');
      const dur = A.el('input', 'num');
      Object.assign(dur, { type: 'number', min: 2, max: 3600, step: 1, value: it.dur, title: 'Durata in scena (secondi)' });
      dur.addEventListener('change', () => { it.dur = Math.max(2, Math.min(3600, +dur.value || 30)); dur.value = it.dur; save(); });
      const tr = A.el('select', 'sel');
      tr.title = 'Transizione d\'ingresso';
      tr.innerHTML = TRANS.map(([v, l]) => `<option value="${v}"${v === it.trans ? ' selected' : ''}>${l}</option>`).join('');
      tr.addEventListener('change', () => { it.trans = tr.value; save(); });
      const td = A.el('input', 'num');
      Object.assign(td, { type: 'number', min: 0, max: 20, step: 0.5, value: it.tdur, title: 'Durata della transizione (secondi)' });
      td.addEventListener('change', () => { it.tdur = Math.max(0, Math.min(20, +td.value || 0)); td.value = it.tdur; save(); });
      ctl.append(dur, A.el('span', 'th-u', 's'), tr, td, A.el('span', 'th-u', 's'));
      main.append(name, info, ctl);
      const btns = A.el('div', 'th-btns');
      const b = (txt, title, fn) => { const x = A.el('button', 'ab', txt); x.title = title; x.addEventListener('click', fn); btns.append(x); };
      b('↑', 'Sposta su', () => { if (i > 0) { T.queue.splice(i - 1, 0, T.queue.splice(i, 1)[0]); if (T.cur === i) T.cur--; else if (T.cur === i - 1) T.cur++; save(); renderList(); } });
      b('↓', 'Sposta giù', () => { if (i < T.queue.length - 1) { T.queue.splice(i + 1, 0, T.queue.splice(i, 1)[0]); if (T.cur === i) T.cur++; else if (T.cur === i + 1) T.cur--; save(); renderList(); } });
      b('↻', 'Sostituisci con il generatore attuale (com\'è ora nell\'editor)', () => {
        const s = snapshot();
        Object.assign(it, { state: s.state, name: s.name, info: s.info, thumb: s.thumb });
        save(); renderList(); A.status(`Voce ${i + 1} aggiornata.`);
      });
      b('×', 'Togli dalla scaletta', () => {
        T.queue.splice(i, 1);
        if (T.cur === i) T.cur = -1; else if (T.cur > i) T.cur--;
        if (!T.queue.length && T.playing) stop();
        save(); renderList(); uiNow();
      });
      row.append(go, main, btns);
      box.append(row);
    });
  }

  $('#thAdd').addEventListener('click', () => {
    if (!app.gen || !app.main.display.width) return;
    T.queue.push(snapshot());
    save(); renderList(); uiNow();
    A.status(`Aggiunto alla scaletta: ${app.gen.name} (${T.queue.length})`);
  });
  $('#thPlay').addEventListener('click', () => (T.playing ? stop() : start()));
  $('#thNext').addEventListener('click', () => (T.playing ? next(1) : start(Math.min(T.queue.length - 1, T.cur + 1))));
  $('#thPrevItem').addEventListener('click', () => (T.playing ? next(-1) : start(Math.max(0, T.cur - 1))));
  $('#thWin').addEventListener('click', () => (T.win && !T.win.closed ? closeWin() : openWin()));
  $('#thWin2').addEventListener('click', openOnOtherScreen);
  const fitSel = $('#thFit');
  fitSel.value = T.fit;
  fitSel.addEventListener('change', () => { T.fit = fitSel.value; applyFit(); save(); });
  const loopChk = $('#thLoop'), holdChk = $('#thHold');
  loopChk.checked = T.loop; holdChk.checked = T.hold;
  loopChk.addEventListener('change', () => { T.loop = loopChk.checked; save(); });
  holdChk.addEventListener('change', () => { T.hold = holdChk.checked; save(); });

  // scaletta su file, per portarla su un altro computer
  $('#thSave').addEventListener('click', () => {
    if (!T.queue.length) { A.status('La scaletta è vuota.', 'busy'); return; }
    const blob = new Blob([JSON.stringify({ format: 'gilgamesh-teatro', v: 1, queue: T.queue }, null, 1)], { type: 'application/json' });
    A.download(blob, 'scaletta.gilgamesh-teatro.json');
  });
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = '.json,application/json';
  picker.addEventListener('change', async () => {
    const f = picker.files[0];
    picker.value = '';
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (d.format !== 'gilgamesh-teatro' || !Array.isArray(d.queue)) throw new Error('non è una scaletta di Gilgamesh');
      if (T.playing) stop();
      T.queue = d.queue; T.cur = -1;
      save(); renderList(); uiNow();
      A.status(`Scaletta caricata: ${T.queue.length} voci.`);
    } catch (e) { A.status('Scaletta non leggibile: ' + e.message, 'busy'); }
  });
  $('#thOpen').addEventListener('click', () => picker.click());

  window.addEventListener('beforeunload', () => { if (T.win && !T.win.closed) T.win.close(); });

  A.actions.theater = () => { MJ.ui.setTab('teatro'); };
  A.actions.projection = () => (T.win && !T.win.closed ? closeWin() : openWin());
  MJ.theater = { T, start, stop, next, show, openWin, closeWin, out };

  renderList();
  uiNow();
  uiWin();
})();
