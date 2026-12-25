/* ==========================================================================
   GILGAMESH · finestra "Testo / Logo"
   La forma è fatta di livelli (scritte e immagini) sovrapposti. Nella
   finestra:
     - anteprima grande con l'animazione vista attraverso la forma;
       trascina = sposta il livello, rotella = dimensione, Shift+rotella =
       ruota, frecce = sposta di precisione;
     - elenco dei livelli: aggiungi testo o immagine, duplica, riordina, togli;
     - proprietà del livello scelto: testo, carattere (inclusi, di sistema,
       caricati da file, del computer), peso, corsivo, maiuscolo, spaziatura,
       interlinea, allineamento, contorno; per le immagini da cosa si ricava
       la sagoma e la soglia; per tutti posizione, dimensione, rotazione.
   Poi la forma si usa come maschera (effetto "Testo / Logo", con scala,
   spostamento, rotazione e bordo animabili) o come innesco del generatore.
   Il motore sta in js/shape.js.
   ========================================================================== */
(() => {
  'use strict';
  const A = MJ.api;
  const app = A.app;
  const $ = A.$;
  const S = MJ.shape;
  const INIT = 'testo / logo';

  // un'immagine o un font caricati arrivano dopo la decodifica: ricalcola tutto
  S.onChange = () => A.resetAll(true);

  const initParam = (g) => g.params.find((d) => d.type === 'select' && (d.options || []).includes(INIT));
  const initGens = () => MJ.generators.filter(initParam);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const WEIGHTS = [[100, 'Sottilissimo'], [300, 'Leggero'], [400, 'Normale'], [500, 'Medio'], [700, 'Grassetto'], [900, 'Nero']];
  const FROM = [['auto', 'automatico'], ['alfa', 'trasparenza'], ['scuro', 'parti scure'], ['chiaro', 'parti chiare']];
  const ALIGN = [['left', 'a sinistra'], ['center', 'al centro'], ['right', 'a destra']];
  const fmt = (v, st) => (st >= 1 ? String(Math.round(v)) : (+v).toFixed(st < 0.01 ? 3 : 2));

  function open() {
    const draft = S.get();
    let sel = draft.layers.length - 1;
    const chips = initGens().map((g) => `<button class="sh-gen${g === app.gen ? ' on' : ''}" data-gen="${g.id}" title="${initParam(g).label}: testo / logo">
      <b data-noi18n>${g.name}</b><span>${g.category}</span></button>`).join('');

    A.openDialog('Testo / Logo', `
      <div>Scritte e loghi su più livelli, da usare come maschera (l'animazione si vede solo dentro la forma) o come innesco (la simulazione parte dalla forma e la trasforma).</div>
      <div class="sh-main">
        <div class="sh-left">
          <canvas class="sh-prev" id="shPrev" tabindex="0"></canvas>
          <div class="sh-hint">Trascina = sposta il livello · rotella = dimensione · Shift+rotella = ruota · frecce = sposta</div>
          <div class="sh-lrow">
            <label class="chk"><input type="checkbox" id="shInv"${draft.invert ? ' checked' : ''}><span></span>Inverti (la forma diventa il vuoto)</label>
            <label class="chk"><input type="checkbox" id="shAnim" checked><span></span>Anima l'anteprima</label>
          </div>
        </div>
        <div class="sh-right">
          <div class="sh-layers" id="shLayers"></div>
          <div class="sh-tools">
            <button class="btn" id="shAddT" title="Aggiungi una scritta">+ Testo</button>
            <button class="btn" id="shAddI" title="Aggiungi un'immagine o un logo">+ Immagine</button>
            <span class="sh-sp"></span>
            <button class="ab" id="shUp" title="Porta su">↑</button>
            <button class="ab" id="shDown" title="Porta giù">↓</button>
            <button class="ab" id="shDup" title="Duplica il livello">⧉</button>
            <button class="ab" id="shDel" title="Togli il livello">×</button>
          </div>
          <div class="sh-props" id="shProps"></div>
        </div>
      </div>
      <div class="sh-uses">
        <div class="sh-use"><span class="sh-k">Maschera</span><span>funziona con tutti i generatori. Nell'effetto puoi animare scala, spostamento, rotazione e bordo morbido con keyframe e LFO.</span></div>
        <div class="sh-use"><span class="sh-k">Innesco</span><span>solo con questi generatori (clic per passare a uno di loro):</span></div>
        <div class="sh-gens">${chips}</div>
      </div>
      <div class="note">La forma viene salvata nel progetto e nel link, compresi i font caricati da file (i font del computer invece no: chi apre il progetto altrove deve averli installati).</div>`,
    [
      { label: 'Annulla', act: A.closeDialog },
      { label: 'Usa come innesco', act: () => { commit(); useAsInit(); } },
      { label: 'Usa come maschera', primary: true, act: () => { commit(); useAsMask(); } },
    ], { cls: 'sh-wide' });

    /* ---------------------------------------------------- anteprima */
    const cv = $('#shPrev');
    const k = Math.min(430 / app.w, 330 / app.h);
    const CW = Math.max(60, Math.round(app.w * k)), CH = Math.max(60, Math.round(app.h * k));
    const DPR = 2;
    cv.width = CW * DPR; cv.height = CH * DPR;
    cv.style.width = CW + 'px'; cv.style.height = CH + 'px';
    const mc = document.createElement('canvas'); mc.width = cv.width; mc.height = cv.height;
    const boxes = [];
    let dirty = true;

    function render() {
      const W = cv.width, H = cv.height;
      const x = cv.getContext('2d');
      const L = A.currentLUT();
      const rgb = L.rgb;
      const dark = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`, light = `rgb(${rgb[765]},${rgb[766]},${rgb[767]})`;
      // maschera della bozza (solo quando cambia)
      if (dirty) {
        const mx = mc.getContext('2d');
        mx.clearRect(0, 0, W, H);
        boxes.length = 0;
        draft.layers.forEach((l) => boxes.push(S.drawLayer(mx, l, W, H)));
        if (draft.invert) {
          mx.globalCompositeOperation = 'xor';
          mx.fillStyle = '#fff'; mx.fillRect(0, 0, W, H);
          mx.globalCompositeOperation = 'source-over';
        }
        dirty = false;
      }
      x.fillStyle = dark;
      x.fillRect(0, 0, W, H);
      // dentro la forma: l'animazione attuale (o il colore chiaro della palette)
      const src = app.main && app.main.work && app.main.work.width ? app.main.work : null;
      const c2 = render.c2 || (render.c2 = document.createElement('canvas'));
      if (c2.width !== W || c2.height !== H) { c2.width = W; c2.height = H; }
      const x2 = c2.getContext('2d');
      x2.globalCompositeOperation = 'source-over';
      x2.clearRect(0, 0, W, H);
      x2.drawImage(mc, 0, 0);
      x2.globalCompositeOperation = 'source-in';
      if (src && $('#shAnim').checked) {
        x2.drawImage(src, 0, 0, W, H);
        // velo chiaro: la forma resta leggibile anche quando l'animazione è scura
        x2.globalCompositeOperation = 'source-atop';
        x2.globalAlpha = 0.3;
        x2.fillStyle = light; x2.fillRect(0, 0, W, H);
        x2.globalAlpha = 1;
      } else { x2.fillStyle = light; x2.fillRect(0, 0, W, H); }
      x.drawImage(c2, 0, 0);
      // riquadro del livello scelto
      const b = boxes[sel], l = draft.layers[sel];
      if (b && l) {
        x.save();
        x.translate(b.cx, b.cy);
        x.rotate(((l.rot || 0) * Math.PI) / 180);
        x.strokeStyle = '#c8e62e';
        x.lineWidth = DPR;
        x.setLineDash([5 * DPR, 4 * DPR]);
        x.strokeRect(-b.bw / 2 - 3 * DPR, -b.bh / 2 - 3 * DPR, b.bw + 6 * DPR, b.bh + 6 * DPR);
        x.restore();
      } else if (l && l.kind === 'image' && !l.image) {
        x.fillStyle = light;
        x.font = `${12 * DPR}px ${S.FONTS.pixel}`;
        x.textAlign = 'center';
        x.fillText('nessuna immagine', W / 2, H / 2);
      }
    }
    // l'anteprima segue l'animazione mentre la finestra è aperta
    let raf = 0;
    const loop = () => {
      raf = 0;
      if (!$('#dlg').classList.contains('open') || !document.getElementById('shPrev')) return;
      render();
      raf = requestAnimationFrame(loop);
    };
    const redraw = () => { dirty = true; if (!raf) raf = requestAnimationFrame(loop); };

    /* ---------------------------------------------------- livelli */
    const layerName = (l) => (l.kind === 'image'
      ? (l.image ? 'Immagine' : 'Immagine (vuota)')
      : (l.text || '').trim().split('\n')[0].slice(0, 22) || '(vuoto)');
    function buildLayers() {
      const box = $('#shLayers');
      const had = box.contains(document.activeElement);
      box.innerHTML = draft.layers.map((l, i) => `<button class="sh-layer${i === sel ? ' on' : ''}" aria-pressed="${i === sel}" data-i="${i}">
        <span class="sh-ic">${l.kind === 'image' ? '▣' : 'T'}</span>
        <span class="sh-ln"${l.kind === 'text' ? ' data-noi18n' : ''}>${esc(layerName(l))}</span>
        <span class="sh-lf" data-noi18n>${l.kind === 'text' ? esc(S.fontLabel(l.font)) : ''}</span></button>`).reverse().join('')
        || '<div class="hint">Nessun livello: aggiungi un testo o un\'immagine.</div>';
      box.querySelectorAll('.sh-layer').forEach((r) => r.addEventListener('click', () => select(+r.dataset.i)));
      if (had) box.querySelector('.sh-layer.on')?.focus(); // la lista è stata ricreata
      $('#shUp').disabled = sel >= draft.layers.length - 1;
      $('#shDown').disabled = sel <= 0;
      $('#shDup').disabled = $('#shDel').disabled = sel < 0;
    }
    const refreshName = () => {
      const r = document.querySelector(`.sh-layer[data-i="${sel}"]`), l = draft.layers[sel];
      if (!r || !l) return;
      r.querySelector('.sh-ln').textContent = layerName(l);
      r.querySelector('.sh-lf').textContent = l.kind === 'text' ? S.fontLabel(l.font) : '';
    };
    function select(i) {
      sel = Math.max(-1, Math.min(draft.layers.length - 1, i));
      buildLayers();
      buildProps();
      redraw();
    }

    /* ---------------------------------------------------- proprietà */
    const rng = (key, label, min, max, step, title = '') => {
      const v = draft.layers[sel][key];
      return `<div class="sh-sl"${title ? ` title="${title}"` : ''}><span>${label}</span><input type="range" data-k="${key}" min="${min}" max="${max}" step="${step}" value="${v}"><b data-v="${key}">${fmt(v, step)}</b></div>`;
    };
    function fontOptions(cur) {
      const opt = (key, label) => `<option value="${esc(key)}"${key === cur ? ' selected' : ''}>${esc(label)}</option>`;
      const sys = Object.keys(S.FONTS).filter((f) => !S.BUNDLED.includes(f));
      let h = `<optgroup label="Inclusi (uguali ovunque)">${S.BUNDLED.map((f) => opt(f, f)).join('')}</optgroup>`;
      h += `<optgroup label="Di sistema">${sys.map((f) => opt(f, f)).join('')}</optgroup>`;
      const files = Object.keys(draft.fonts);
      if (files.length) h += `<optgroup label="Caricati da file">${files.map((n) => opt('file:' + n, n)).join('')}</optgroup>`;
      const local = new Set(S.sysFonts || []);
      draft.layers.forEach((l) => { if (l.kind === 'text' && l.font.startsWith('sys:')) local.add(l.font.slice(4)); });
      if (local.size) h += `<optgroup label="Del computer">${[...local].sort((a, b) => a.localeCompare(b)).map((n) => opt('sys:' + n, n)).join('')}</optgroup>`;
      return h;
    }
    function buildProps() {
      const box = $('#shProps');
      const l = draft.layers[sel];
      if (!l) { box.innerHTML = ''; return; }
      const common = `<div class="sec-sub">Posizione</div>
        ${rng('size', 'Dimensione', 0.05, 1.5, 0.01, 'Ingombro rispetto al formato')}
        ${rng('x', 'Orizzontale', 0, 1, 0.005)}
        ${rng('y', 'Verticale', 0, 1, 0.005)}
        ${rng('rot', 'Rotazione (°)', -180, 180, 1)}
        <div class="sh-btns"><button class="btn mini" id="shCenter">Centra</button><button class="btn mini" id="shStraight">Raddrizza</button></div>`;
      if (l.kind === 'text') {
        box.innerHTML = `
          <textarea class="num sh-ta" id="shText" rows="2" spellcheck="false" data-noi18n placeholder="Scrivi qui (Invio = nuova riga)">${esc(l.text)}</textarea>
          <div class="sh-row"><span>Carattere</span><select class="sel sh-font" id="shFont">${fontOptions(l.font)}</select></div>
          <div class="sh-btns">
            <button class="btn mini" id="shFontFile" title="TTF, OTF, WOFF o WOFF2: viene salvato nel progetto">Carica font…</button>
            <button class="btn mini" id="shFontSys" title="Usa un font installato su questo computer">Font del computer…</button>
          </div>
          <div class="sh-row hidden" id="shSysRow"><input class="num sh-sysname" id="shSysName" list="shSysList" placeholder="Nome del font, es. Avenir Next" data-noi18n><datalist id="shSysList"></datalist><button class="btn mini" id="shSysUse">Usa</button></div>
          <div class="sh-row"><span>Peso</span><select class="sel" id="shWeight">${WEIGHTS.map(([v, n]) => `<option value="${v}"${v === +l.weight ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
          <div class="sh-row"><span>Allinea</span><select class="sel" id="shAlign">${ALIGN.map(([v, n]) => `<option value="${v}"${v === l.align ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
          <div class="sh-chks">
            <label class="chk"><input type="checkbox" id="shItal"${l.italic ? ' checked' : ''}><span></span>Corsivo</label>
            <label class="chk"><input type="checkbox" id="shUpper"${l.upper ? ' checked' : ''}><span></span>Maiuscolo</label>
          </div>
          ${rng('track', 'Spaziatura lettere', -0.2, 1, 0.01, 'Spazio tra le lettere (frazione della dimensione del carattere)')}
          ${rng('lead', 'Interlinea', 0.5, 2.5, 0.01, 'Distanza tra le righe')}
          ${rng('outline', 'Contorno', 0, 1, 0.01, '0 = lettere piene; più alto = solo il contorno, sempre più spesso')}
          ${common}`;
      } else {
        box.innerHTML = `
          <div class="sh-btns"><button class="btn" id="shPick">${l.image ? 'Sostituisci immagine…' : 'Carica immagine…'}</button></div>
          <div class="note">PNG con trasparenza, SVG o JPG: conta la sagoma.</div>
          <div class="sh-row"><span>Sagoma da</span><select class="sel" id="shFrom">${FROM.map(([v, n]) => `<option value="${v}"${v === l.from ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
          ${rng('thresh', 'Soglia', 0.05, 0.95, 0.01, 'Per parti scure / chiare: dove passa il confine tra dentro e fuori')}
          ${common}`;
      }
      wireProps(l);
    }

    function changed(name = false) { redraw(); if (name) refreshName(); }
    function wireProps(l) {
      document.querySelectorAll('#shProps [data-k]').forEach((inp) => inp.addEventListener('input', () => {
        l[inp.dataset.k] = +inp.value;
        const b = document.querySelector(`#shProps [data-v="${inp.dataset.k}"]`);
        if (b) b.textContent = fmt(+inp.value, +inp.step);
        changed();
      }));
      // doppio clic su uno slider: torna al valore iniziale
      document.querySelectorAll('#shProps [data-k]').forEach((inp) => inp.addEventListener('dblclick', () => {
        const base = l.kind === 'image' ? S.IMAGE : S.TEXT;
        if (!(inp.dataset.k in base)) return;
        inp.value = base[inp.dataset.k];
        inp.dispatchEvent(new Event('input'));
      }));
      const on = (id, ev, fn) => { const e = $(id); if (e) e.addEventListener(ev, fn); };
      on('#shCenter', 'click', () => { l.x = 0.5; l.y = 0.5; buildProps(); redraw(); });
      on('#shStraight', 'click', () => { l.rot = 0; buildProps(); redraw(); });
      if (l.kind === 'text') {
        on('#shText', 'input', (e) => { l.text = e.target.value; changed(true); });
        on('#shFont', 'change', (e) => { setFont(l, e.target.value); });
        on('#shWeight', 'change', (e) => { l.weight = +e.target.value; ensureFont(l); changed(); });
        on('#shAlign', 'change', (e) => { l.align = e.target.value; changed(); });
        on('#shItal', 'change', (e) => { l.italic = e.target.checked; ensureFont(l); changed(); });
        on('#shUpper', 'change', (e) => { l.upper = e.target.checked; changed(); });
        on('#shFontFile', 'click', () => fontPicker.click());
        on('#shFontSys', 'click', async () => {
          const row = $('#shSysRow');
          row.classList.remove('hidden');
          try {
            const list = await S.loadSystemFonts();
            if (list) {
              $('#shSysList').innerHTML = list.map((n) => `<option value="${esc(n)}">`).join('');
              $('#shFont').innerHTML = fontOptions(l.font);
              A.status(`${list.length} font trovati sul computer: sono nell'elenco "Carattere", sotto "Del computer".`);
            }
          } catch (err) { /* permesso negato: resta il campo col nome */ }
          $('#shSysName').focus();
        });
        const useSys = () => {
          const n = $('#shSysName').value.trim();
          if (!n) return;
          if (document.fonts && !document.fonts.check(`20px "${n}"`) && !(S.sysFonts || []).includes(n)) {
            A.status(`"${n}" non sembra installato su questo computer: verrà usato un carattere di riserva.`, 'busy');
          }
          setFont(l, 'sys:' + n);
          buildProps();
        };
        on('#shSysUse', 'click', useSys);
        on('#shSysName', 'keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); useSys(); } });
      } else {
        on('#shPick', 'click', () => imgPicker.click());
        on('#shFrom', 'change', (e) => { l.from = e.target.value; changed(); });
      }
    }
    function ensureFont(l) {
      if (!document.fonts) return;
      const f = `${l.italic ? 'italic ' : ''}${l.weight} 100px ${S.family(l.font)}`;
      if (!document.fonts.check(f, l.text || 'A')) document.fonts.load(f, l.text || 'A').then(redraw, () => {});
    }
    function setFont(l, key) {
      l.font = key;
      ensureFont(l);
      changed(true);
    }

    /* ---------------------------------------------------- file */
    const imgPicker = document.createElement('input');
    imgPicker.type = 'file';
    imgPicker.accept = 'image/*,.svg';
    imgPicker.addEventListener('change', async () => {
      const f = imgPicker.files[0];
      imgPicker.value = '';
      if (!f) return;
      try {
        const data = await S.loadFile(f);
        await S.decode(data);
        let l = draft.layers[sel];
        if (!l || l.kind !== 'image') { l = S.layerOf({ kind: 'image' }); draft.layers.push(l); sel = draft.layers.length - 1; }
        l.image = data;
        buildLayers(); buildProps(); redraw();
      } catch (err) { A.status('Immagine non valida: ' + err.message, 'busy'); }
    });
    const fontPicker = document.createElement('input');
    fontPicker.type = 'file';
    fontPicker.accept = '.ttf,.otf,.woff,.woff2,font/*';
    fontPicker.addEventListener('change', async () => {
      const f = fontPicker.files[0];
      fontPicker.value = '';
      if (!f) return;
      try {
        const r = await S.loadFontFile(f);
        draft.fonts[r.name] = r.data;
        const l = draft.layers[sel];
        if (l && l.kind === 'text') setFont(l, r.key);
        buildProps();
        A.status(`Font caricato: ${r.name}`);
      } catch (err) { A.status('Font non valido: ' + err.message, 'busy'); }
    });
    // si può trascinare nella finestra un'immagine o un file di font
    const dlgBody = $('#dlgBody');
    dlgBody.ondragover = (e) => { if (document.getElementById('shPrev')) e.preventDefault(); };
    dlgBody.ondrop = (e) => {
      const f = e.dataTransfer && e.dataTransfer.files[0];
      if (!f || !document.getElementById('shPrev')) return;
      e.preventDefault(); e.stopPropagation();
      const dt = new DataTransfer(); dt.items.add(f);
      if (/\.(ttf|otf|woff2?)$/i.test(f.name)) { fontPicker.files = dt.files; fontPicker.dispatchEvent(new Event('change')); }
      else if (f.type.startsWith('image/') || /\.svg$/i.test(f.name)) { imgPicker.files = dt.files; imgPicker.dispatchEvent(new Event('change')); }
    };

    /* ---------------------------------------------------- strumenti livelli */
    $('#shAddT').addEventListener('click', () => {
      const prev = [...draft.layers].reverse().find((x) => x.kind === 'text');
      // nuovo testo: stesso carattere dell'ultimo, più piccolo e sotto il centro
      draft.layers.push(S.layerOf({ kind: 'text', text: 'TESTO', font: prev ? prev.font : 'grottesco', weight: prev ? prev.weight : 700, size: 0.4, y: draft.layers.length ? 0.75 : 0.5 }));
      select(draft.layers.length - 1);
      const ta = $('#shText'); if (ta) { ta.focus(); ta.select(); }
    });
    $('#shAddI').addEventListener('click', () => {
      draft.layers.push(S.layerOf({ kind: 'image', size: draft.layers.length ? 0.4 : 0.8, y: draft.layers.length ? 0.3 : 0.5 }));
      select(draft.layers.length - 1);
      imgPicker.click();
    });
    const swap = (d) => {
      const j = sel + d;
      if (sel < 0 || j < 0 || j >= draft.layers.length) return;
      [draft.layers[sel], draft.layers[j]] = [draft.layers[j], draft.layers[sel]];
      select(j);
    };
    $('#shUp').addEventListener('click', () => swap(1));
    $('#shDown').addEventListener('click', () => swap(-1));
    $('#shDup').addEventListener('click', () => {
      const l = draft.layers[sel];
      if (!l) return;
      const c = JSON.parse(JSON.stringify(l));
      c.x = Math.min(1, c.x + 0.04); c.y = Math.min(1, c.y + 0.04);
      draft.layers.splice(sel + 1, 0, c);
      select(sel + 1);
    });
    $('#shDel').addEventListener('click', () => {
      if (sel < 0) return;
      draft.layers.splice(sel, 1);
      select(Math.min(sel, draft.layers.length - 1));
    });
    $('#shInv').addEventListener('change', (e) => { draft.invert = e.target.checked; redraw(); });
    $('#shAnim').addEventListener('change', redraw);

    /* ---------------------------------------------------- mouse sull'anteprima */
    const toCanvas = (e) => {
      const r = cv.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * cv.width, ((e.clientY - r.top) / r.height) * cv.height];
    };
    const hit = (px, py) => {
      for (let i = draft.layers.length - 1; i >= 0; i--) {
        const b = boxes[i], l = draft.layers[i];
        if (!b) continue;
        const a = (-(l.rot || 0) * Math.PI) / 180, dx = px - b.cx, dy = py - b.cy;
        const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
        if (Math.abs(lx) <= b.bw / 2 + 6 && Math.abs(ly) <= b.bh / 2 + 6) return i;
      }
      return -1;
    };
    let drag = null;
    cv.addEventListener('pointerdown', (e) => {
      const [px, py] = toCanvas(e);
      const i = hit(px, py);
      if (i >= 0 && i !== sel) select(i);
      const l = draft.layers[sel];
      if (!l) return;
      cv.setPointerCapture(e.pointerId);
      drag = { px, py, x: l.x, y: l.y };
      cv.classList.add('drag');
    });
    cv.addEventListener('pointermove', (e) => {
      const [px, py] = toCanvas(e);
      if (!drag) { cv.style.cursor = hit(px, py) >= 0 ? 'move' : 'default'; return; }
      const l = draft.layers[sel];
      let nx = drag.x + (px - drag.px) / cv.width, ny = drag.y + (py - drag.py) / cv.height;
      // aggancio al centro
      if (Math.abs(nx - 0.5) < 0.012) nx = 0.5;
      if (Math.abs(ny - 0.5) < 0.012) ny = 0.5;
      l.x = Math.max(-0.5, Math.min(1.5, nx));
      l.y = Math.max(-0.5, Math.min(1.5, ny));
      syncSliders(l);
      redraw();
    });
    const endDrag = () => { drag = null; cv.classList.remove('drag'); };
    cv.addEventListener('pointerup', endDrag);
    cv.addEventListener('pointercancel', endDrag);
    cv.addEventListener('wheel', (e) => {
      const l = draft.layers[sel];
      if (!l) return;
      e.preventDefault();
      if (e.shiftKey) l.rot = Math.max(-180, Math.min(180, Math.round((l.rot || 0) + Math.sign(e.deltaY || e.deltaX) * 2)));
      else l.size = Math.max(0.05, Math.min(1.5, l.size * Math.exp(-e.deltaY * 0.0015)));
      syncSliders(l);
      redraw();
    }, { passive: false });
    cv.addEventListener('keydown', (e) => {
      const l = draft.layers[sel];
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!l || !d) return;
      e.preventDefault(); e.stopPropagation();
      const st = e.shiftKey ? 0.05 : 0.005;
      l.x += d[0] * st; l.y += d[1] * st;
      syncSliders(l);
      redraw();
    });
    function syncSliders(l) {
      for (const key of ['x', 'y', 'size', 'rot']) {
        const inp = document.querySelector(`#shProps [data-k="${key}"]`);
        if (!inp) continue;
        inp.value = l[key];
        document.querySelector(`#shProps [data-v="${key}"]`).textContent = fmt(l[key], +inp.step);
      }
    }

    document.querySelectorAll('.sh-gen').forEach((b) => b.addEventListener('click', () => {
      A.loadGen(b.dataset.gen);
      document.querySelectorAll('.sh-gen').forEach((x) => x.classList.toggle('on', x === b));
    }));
    // i font web potrebbero non essere ancora pronti
    if (document.fonts) document.fonts.ready.then(redraw);
    draft.layers.forEach((l) => { if (l.kind === 'text') ensureFont(l); });
    select(sel);

    function commit() {
      draft.layers = draft.layers.filter((l) => (l.kind === 'text' ? (l.text || '').trim() : l.image));
      if (!draft.layers.length) draft.layers.push(S.layerOf({ kind: 'text' }));
      // nel progetto restano solo i font davvero usati
      const used = new Set(draft.layers.filter((l) => l.kind === 'text' && l.font.startsWith('file:')).map((l) => l.font.slice(5)));
      for (const n of Object.keys(draft.fonts)) if (!used.has(n)) delete draft.fonts[n];
      A.closeDialog();
      S.set(draft, true);
    }
  }

  function useAsMask() {
    if (!app.fx.some((f) => f.id === 'shape')) A.addFx('shape');
    else A.fxChanged();
    A.resetAll(true);
    A.status('Testo / Logo usato come maschera (effetto in fondo alla catena).');
  }
  function useAsInit() {
    const d = initParam(app.gen);
    if (!d) {
      A.resetAll(true);
      A.status(`${app.gen.name} non parte da una forma: prova ${initGens().map((g) => g.name).join(', ')} (oppure usala come maschera).`, 'busy');
      return;
    }
    app.params[d.key] = INIT;
    A.buildParamsUI();
    A.resetAll(true);
    A.status(`${app.gen.name} parte ora da Testo / Logo (${d.label}).`);
  }

  A.actions.shapeDlg = open;
})();
