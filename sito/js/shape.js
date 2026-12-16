/* ==========================================================================
   GILGAMESH · testo e logo
   Una "forma" che l'animazione può usare:
     - come MASCHERA: effetto "Testo / Logo" nella catena effetti, mostra il
       generatore solo dentro (o fuori, o lungo il bordo) della forma;
     - come CONDIZIONE INIZIALE: alcuni generatori (Reazione-diffusione,
       Lenia, Physarum, Kuramoto) hanno l'innesco "testo / logo", cioè la
       simulazione parte dalla forma e la trasforma.
   La forma è fatta di LIVELLI sovrapposti: scritte (ognuna col suo carattere,
   peso, spaziatura, contorno…) e immagini/loghi, ciascuno con posizione,
   dimensione e rotazione. I caratteri possono essere quelli inclusi, quelli
   di sistema, un file di font caricato (viaggia nel progetto) o un font
   installato sul computer.
   La forma viaggia nel progetto e nel link (le immagini vengono ridotte a
   1024 px per restare leggere).
   ========================================================================== */
(() => {
  'use strict';

  /* ------------------------------------------------------------ caratteri */
  const FONTS = {
    pixel: "'Geist Pixel', ui-monospace, monospace",
    griglia: "'Bitcount Grid Single', ui-monospace, monospace",
    grottesco: "'Helvetica Neue', Helvetica, Arial, sans-serif",
    condensato: "Impact, Haettenschweiler, 'Arial Narrow Bold', 'Franklin Gothic Bold', sans-serif",
    geometrico: "Futura, 'Century Gothic', 'Avenir Next', 'Trebuchet MS', sans-serif",
    arrotondato: "'Arial Rounded MT Bold', 'SF Pro Rounded', 'Varela Round', 'Nunito', sans-serif",
    umanista: "'Gill Sans', 'Gill Sans MT', Optima, Candara, 'Segoe UI', sans-serif",
    serif: "Georgia, 'Times New Roman', serif",
    didone: "Didot, 'Bodoni 72', 'Bodoni MT', 'Bodoni 72 Oldstyle', serif",
    slab: "Rockwell, 'Rockwell Extra Bold', 'Roboto Slab', 'American Typewriter', serif",
    incisione: "Copperplate, 'Copperplate Gothic Bold', 'Copperplate Gothic Light', serif",
    corsivo: "'Snell Roundhand', 'Brush Script MT', 'Segoe Script', 'Apple Chancery', cursive",
    macchina: "'American Typewriter', 'Courier New', Courier, monospace",
    mono: "ui-monospace, Menlo, Consolas, monospace",
  };
  const BUNDLED = ['pixel', 'griglia']; // gli unici garantiti su ogni computer

  /** famiglia CSS di una chiave di carattere: incluso, "sys:Nome" (installato) o "file:Nome" (caricato) */
  function family(key) {
    if (FONTS[key]) return FONTS[key];
    if (key && key.startsWith('sys:')) return `"${key.slice(4).replace(/"/g, '')}", ${FONTS.grottesco}`;
    if (key && key.startsWith('file:')) return `"GLG ${key.slice(5).replace(/"/g, '')}", ${FONTS.grottesco}`;
    return FONTS.grottesco;
  }
  const fontLabel = (key) => (key.startsWith('sys:') || key.startsWith('file:') ? key.slice(key.indexOf(':') + 1) : key);

  /* --------------------------------------------------------------- livelli */
  const TEXT = { kind: 'text', text: 'GILGAMESH', font: 'grottesco', weight: 700, italic: false, upper: false, track: 0, lead: 1, align: 'center', outline: 0, x: 0.5, y: 0.5, size: 0.8, rot: 0 };
  const IMAGE = { kind: 'image', image: null, from: 'auto', thresh: 0.6, x: 0.5, y: 0.5, size: 0.8, rot: 0 };
  const layerOf = (l) => ({ ...(l.kind === 'image' ? IMAGE : TEXT), ...l });

  /** porta qualunque forma (anche dei progetti vecchi, a livello unico) al formato a livelli */
  function normalize(d) {
    d = d || {};
    if (Array.isArray(d.layers)) return { layers: d.layers.map(layerOf), invert: !!d.invert, fonts: { ...(d.fonts || {}) } };
    const l = d.kind === 'image'
      ? layerOf({ kind: 'image', image: d.image || null, size: d.scale ?? 0.8 })
      : layerOf({ kind: 'text', text: d.text ?? TEXT.text, font: d.font || 'grottesco', size: d.scale ?? 0.8 });
    return { layers: [l], invert: !!d.invert, fonts: {} };
  }

  const imgs = new Map();   // dataURL → HTMLImageElement decodificata
  const faces = new Map();  // nome → FontFace caricato
  const cache = new Map();

  const S = (MJ.shape = {
    FONTS, BUNDLED, TEXT, IMAGE, family, fontLabel, normalize, layerOf,
    def: normalize(null),
    version: 0,
    sysFonts: null, // elenco dei font del computer (dopo il permesso)
    set(d, silent) {
      this.def = normalize(JSON.parse(JSON.stringify(d || {})));
      this.version++;
      cache.clear();
      const waits = [];
      // font caricati da file: registrati nel documento
      for (const [name, data] of Object.entries(this.def.fonts)) if (!faces.has(name)) waits.push(registerFont(name, data));
      // immagini da decodificare
      for (const l of this.def.layers) if (l.kind === 'image' && l.image && !imgs.has(l.image)) waits.push(decode(l.image));
      // caratteri web non ancora pronti
      for (const l of this.def.layers) {
        if (l.kind !== 'text' || !document.fonts) continue;
        const f = fontCss(l, 100);
        if (!document.fonts.check(f, l.text || 'A')) waits.push(document.fonts.load(f, l.text || 'A').catch(() => {}));
      }
      if (waits.length) {
        const v = this.version;
        Promise.all(waits).then(() => {
          if (v !== this.version) return;
          this.version++; cache.clear();
          this.onChange && this.onChange();
        });
      }
      if (!silent && this.onChange) this.onChange();
    },
    get() { return JSON.parse(JSON.stringify(this.def)); },
    /** pronta da usare? (le immagini devono prima essere decodificate) */
    ready() { return this.def.layers.some((l) => usable(l)); },
    imageOf: (src) => imgs.get(src) || null,
    onChange: null,
  });

  function usable(l) {
    return l.kind === 'text' ? !!(l.text || '').trim() : !!(l.image && imgs.get(l.image));
  }
  function decode(src) {
    return new Promise((res) => {
      const im = new Image();
      im.onload = () => { imgs.set(src, im); res(); };
      im.onerror = () => res();
      im.src = src;
    });
  }
  S.decode = decode;
  async function registerFont(name, data) {
    try {
      const face = new FontFace(`GLG ${name}`, `url(${data})`);
      await face.load();
      document.fonts.add(face);
      faces.set(name, face);
    } catch (e) { console.warn('font non leggibile', name, e); }
  }
  S.registerFont = registerFont;

  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }
  const fontCss = (l, px) => `${l.italic ? 'italic ' : ''}${l.weight || 400} ${px}px ${family(l.font)}`;

  /* ---------------------------------------------------- disegno livelli */
  const EM = 100; // il testo si misura a 100 px e poi si scala

  /** misure di una scritta a 100 px: righe, larghezze, ascendenti */
  function measure(x, l) {
    let txt = l.text || '';
    if (l.upper) txt = txt.toUpperCase();
    const lines = txt.split('\n');
    while (lines.length > 1 && !lines[lines.length - 1].trim()) lines.pop();
    x.font = fontCss(l, EM);
    const sp = (l.track || 0) * EM;
    const widthOf = (s) => {
      if (!sp) return x.measureText(s).width;
      let w = 0;
      for (const ch of s) w += x.measureText(ch).width;
      return w + sp * Math.max(0, [...s].length - 1);
    };
    const ws = lines.map(widthOf);
    let asc = 0, desc = 0;
    for (const s of lines) {
      if (!s.trim()) continue;
      const m = x.measureText(s);
      asc = Math.max(asc, m.actualBoundingBoxAscent || EM * 0.72);
      desc = Math.max(desc, m.actualBoundingBoxDescent || 0);
    }
    if (!asc) asc = EM * 0.72;
    const lh = EM * 1.15 * (l.lead || 1);
    const tw = Math.max(1, ...ws);
    const th = asc + desc + lh * (lines.length - 1);
    // il contorno sporge dal glifo: lo si conta nell'ingombro
    const ow = (l.outline || 0) * EM * 0.12;
    return { lines, ws, asc, desc, lh, tw: tw + ow, th: th + ow, sp, ow };
  }

  function drawText(x, l, w, h) {
    const m = measure(x, l);
    const f = Math.min((w * l.size) / m.tw, (h * l.size) / m.th);
    x.save();
    x.translate(l.x * w, l.y * h);
    x.rotate(((l.rot || 0) * Math.PI) / 180);
    x.scale(f, f);
    x.font = fontCss(l, EM);
    x.textBaseline = 'alphabetic';
    x.textAlign = 'left';
    x.lineJoin = 'round';
    x.lineWidth = m.ow;
    const iw = m.tw - m.ow;
    m.lines.forEach((s, i) => {
      const lw = m.ws[i];
      const x0 = l.align === 'left' ? -iw / 2 : l.align === 'right' ? iw / 2 - lw : -lw / 2;
      const y0 = -(m.th - m.ow) / 2 + m.asc + i * m.lh;
      const put = (t, px) => (m.ow ? x.strokeText(t, px, y0) : x.fillText(t, px, y0));
      if (!m.sp) put(s, x0);
      else {
        let px = x0;
        for (const ch of s) { put(ch, px); px += x.measureText(ch).width + m.sp; }
      }
    });
    x.restore();
    return { cx: l.x * w, cy: l.y * h, bw: m.tw * f, bh: m.th * f };
  }

  /** sagoma di un'immagine (alfa bianco), in cache per immagine + impostazioni */
  const silCache = new Map();
  function silhouette(l) {
    const im = imgs.get(l.image);
    if (!im) return null;
    const key = `${l.image.length}:${l.image.slice(-40)}|${l.from}|${l.thresh}`;
    if (silCache.has(key)) return silCache.get(key);
    const t = canvas(Math.max(1, im.naturalWidth || im.width), Math.max(1, im.naturalHeight || im.height));
    const tx = t.getContext('2d', { willReadFrequently: true });
    tx.drawImage(im, 0, 0, t.width, t.height);
    const id = tx.getImageData(0, 0, t.width, t.height), p = id.data;
    let from = l.from;
    if (from === 'auto') {
      let transp = 0;
      for (let i = 3; i < p.length; i += 4) if (p[i] < 200) transp++;
      from = transp > p.length / 4 / 50 ? 'alfa' : 'scuro';
    }
    const th = l.thresh ?? 0.6;
    for (let i = 0; i < p.length; i += 4) {
      const lum = (p[i] * 0.299 + p[i + 1] * 0.587 + p[i + 2] * 0.114) / 255;
      const al = p[i + 3] / 255;
      let a;
      if (from === 'alfa') a = al;
      else if (from === 'chiaro') a = Math.max(0, Math.min(1, (lum - th) * 6 + 0.5)) * al;
      else a = Math.max(0, Math.min(1, (th - lum) * 6 + 0.5)) * al;
      p[i] = p[i + 1] = p[i + 2] = 255;
      p[i + 3] = Math.round(a * 255);
    }
    tx.putImageData(id, 0, 0);
    silCache.set(key, t);
    if (silCache.size > 16) silCache.delete(silCache.keys().next().value);
    return t;
  }

  function drawImageLayer(x, l, w, h) {
    const t = silhouette(l);
    if (!t) return null;
    const f = Math.min((w * l.size) / t.width, (h * l.size) / t.height);
    x.save();
    x.translate(l.x * w, l.y * h);
    x.rotate(((l.rot || 0) * Math.PI) / 180);
    x.imageSmoothingQuality = 'high';
    x.drawImage(t, (-t.width * f) / 2, (-t.height * f) / 2, t.width * f, t.height * f);
    x.restore();
    return { cx: l.x * w, cy: l.y * h, bw: t.width * f, bh: t.height * f };
  }

  /** disegna un livello in bianco su x; restituisce il suo ingombro (per le maniglie) */
  S.drawLayer = (x, l, w, h) => {
    x.fillStyle = x.strokeStyle = '#fff';
    return l.kind === 'image' ? drawImageLayer(x, l, w, h) : (l.text || '').trim() ? drawText(x, l, w, h) : null;
  };

  /** maschera w×h: bianco opaco = forma, trasparente = fuori */
  S.render = function (w, h) {
    const key = `r${w}x${h}:${this.version}`;
    if (cache.has(key)) return cache.get(key);
    const c = canvas(w, h), x = c.getContext('2d');
    for (const l of this.def.layers) S.drawLayer(x, l, w, h);
    if (this.def.invert) {
      x.globalCompositeOperation = 'xor';
      x.fillStyle = '#fff';
      x.fillRect(0, 0, w, h);
      x.globalCompositeOperation = 'source-over';
    }
    cache.set(key, c);
    if (cache.size > 12) cache.delete(cache.keys().next().value);
    return c;
  };

  /** copertura della forma su una griglia gw×gh (0..1 per cella) */
  S.sample = function (gw, gh) {
    const key = `s${gw}x${gh}:${this.version}`;
    if (cache.has(key)) return cache.get(key);
    const c = canvas(gw, gh), x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high';
    const big = Math.max(gw, gh) < 600 ? 3 : 1; // disegna più grande e riduci: bordi puliti
    x.drawImage(this.render(gw * big, gh * big), 0, 0, gw, gh);
    const p = x.getImageData(0, 0, gw, gh).data;
    const out = new Float32Array(gw * gh);
    for (let i = 0; i < out.length; i++) out[i] = p[i * 4 + 3] / 255;
    cache.set(key, out);
    return out;
  };

  /** riduce un'immagine caricata a max 1024 px (dataURL PNG); gli SVG vengono disegnati a 1024 */
  S.loadFile = (file) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      const isSvg = /svg/i.test(file.type) || /\.svg$/i.test(file.name);
      const W = im.naturalWidth || 1024, H = im.naturalHeight || 1024;
      const f = isSvg ? 1024 / Math.max(W, H) : Math.min(1, 1024 / Math.max(W, H));
      const c = canvas(Math.max(1, Math.round(W * f)), Math.max(1, Math.round(H * f)));
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/png'));
    };
    im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('immagine non leggibile')); };
    im.src = url;
  });

  /** file di font (TTF, OTF, WOFF, WOFF2) → { key, name, data } già registrato nel documento */
  S.loadFontFile = async (file) => {
    if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) throw new Error('serve un file TTF, OTF, WOFF o WOFF2');
    if (file.size > 2.5 * 1024 * 1024) throw new Error('font troppo pesante (oltre 2,5 MB)');
    const data = await new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = () => rej(new Error('file non leggibile'));
      r.readAsDataURL(file);
    });
    const name = file.name.replace(/\.[^.]+$/, '').replace(/[^\w\- ]+/g, ' ').trim().slice(0, 40) || 'font';
    await registerFont(name, data);
    if (!faces.has(name)) throw new Error('font non leggibile');
    return { key: 'file:' + name, name, data };
  };

  /** font installati sul computer (Chrome/Edge, chiede il permesso): elenco di famiglie */
  S.loadSystemFonts = async () => {
    if (S.sysFonts) return S.sysFonts;
    if (typeof window.queryLocalFonts !== 'function') return null;
    const list = await window.queryLocalFonts();
    S.sysFonts = [...new Set(list.map((f) => f.family))].sort((a, b) => a.localeCompare(b));
    return S.sysFonts;
  };

  /* ------------------------------------------------ effetto "Testo / Logo" */
  MJ.fx({
    id: 'shape', name: 'Testo / Logo',
    params: [
      { key: 'mode', label: 'Mostra animazione', type: 'select', options: ['dentro', 'fuori', 'contorno'], value: 'dentro' },
      { key: 'fill', label: 'Resto', type: 'select', options: ['colore scuro', 'colore chiaro', 'animazione attenuata'], value: 'colore scuro' },
      { key: 'edge', label: 'Spessore contorno', type: 'range', min: 1, max: 40, step: 1, value: 8 },
      { key: 'dim', label: 'Attenuazione', type: 'range', min: 0, max: 1, step: 0.01, value: 0.75 },
      { key: 'zoom', label: 'Scala forma', type: 'range', min: 0.1, max: 3, step: 0.01, value: 1 },
      { key: 'dx', label: 'Sposta orizzontale', type: 'range', min: -1, max: 1, step: 0.005, value: 0 },
      { key: 'dy', label: 'Sposta verticale', type: 'range', min: -1, max: 1, step: 0.005, value: 0 },
      { key: 'turn', label: 'Ruota forma (°)', type: 'range', min: -180, max: 180, step: 1, value: 0 },
      { key: 'soft', label: 'Bordo morbido', type: 'range', min: 0, max: 40, step: 0.5, value: 0 },
    ],
    apply({ src, ctx, w, h, p, st, lut, px }) {
      if (!S.ready()) { ctx.drawImage(src, 0, 0); return; }
      let m = S.render(w, h);
      // trasformazioni animabili (keyframe / LFO) e bordo morbido
      const zoom = p.zoom ?? 1, dx = p.dx || 0, dy = p.dy || 0, turn = p.turn || 0, soft = (p.soft || 0) * Math.max(px, 0.25);
      if (zoom !== 1 || dx || dy || turn || soft > 0.05) {
        if (!st.t || st.t.width !== w || st.t.height !== h) { st.t = canvas(w, h); st.tx = st.t.getContext('2d'); }
        const x = st.tx;
        x.setTransform(1, 0, 0, 1, 0, 0);
        x.clearRect(0, 0, w, h);
        if (soft > 0.05 && 'filter' in x) x.filter = `blur(${soft.toFixed(2)}px)`;
        x.translate(w / 2 + (dx * w) / 2, h / 2 + (dy * h) / 2);
        x.rotate((turn * Math.PI) / 180);
        x.scale(zoom, zoom);
        x.drawImage(m, -w / 2, -h / 2);
        x.setTransform(1, 0, 0, 1, 0, 0);
        x.filter = 'none';
        m = st.t;
      }
      if (p.mode !== 'dentro') {
        // fuori: maschera invertita; contorno: forma dilatata meno forma erosa
        if (!st.m || st.m.width !== w || st.m.height !== h) { st.m = canvas(w, h); st.mx = st.m.getContext('2d'); }
        const x = st.mx;
        x.globalCompositeOperation = 'source-over';
        x.clearRect(0, 0, w, h);
        if (p.mode === 'fuori') {
          x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
          x.globalCompositeOperation = 'destination-out';
          x.drawImage(m, 0, 0);
        } else {
          // dilatazione = unione di copie spostate; erosione = intersezione
          const r = Math.max(1, p.edge * Math.max(px, 0.25)) / 2;
          const dirs = Array.from({ length: 16 }, (_, a) => [Math.cos((a / 16) * Math.PI * 2) * r, Math.sin((a / 16) * Math.PI * 2) * r]);
          for (const [ddx, ddy] of dirs) x.drawImage(m, ddx, ddy);
          if (!st.e || st.e.width !== w || st.e.height !== h) { st.e = canvas(w, h); st.ex = st.e.getContext('2d'); }
          const ex = st.ex;
          ex.globalCompositeOperation = 'source-over';
          ex.clearRect(0, 0, w, h);
          ex.drawImage(m, 0, 0);
          ex.globalCompositeOperation = 'destination-in';
          for (const [ddx, ddy] of dirs) ex.drawImage(m, ddx, ddy);
          ex.globalCompositeOperation = 'source-over';
          x.globalCompositeOperation = 'destination-out';
          x.drawImage(st.e, 0, 0);
        }
        x.globalCompositeOperation = 'source-over';
        m = st.m;
      }
      // fondo
      const rgb = lut.rgb;
      if (p.fill === 'animazione attenuata') {
        ctx.drawImage(src, 0, 0);
        ctx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${p.dim})`;
        ctx.fillRect(0, 0, w, h);
      } else {
        const o = p.fill === 'colore chiaro' ? 765 : 0;
        ctx.fillStyle = `rgb(${rgb[o]},${rgb[o + 1]},${rgb[o + 2]})`;
        ctx.fillRect(0, 0, w, h);
      }
      // animazione ritagliata dalla maschera
      if (!st.c || st.c.width !== w || st.c.height !== h) { st.c = canvas(w, h); st.cx = st.c.getContext('2d'); }
      const cx = st.cx;
      cx.globalCompositeOperation = 'source-over';
      cx.clearRect(0, 0, w, h);
      cx.drawImage(m, 0, 0);
      cx.globalCompositeOperation = 'source-in';
      cx.drawImage(src, 0, 0);
      cx.globalCompositeOperation = 'source-over';
      ctx.drawImage(st.c, 0, 0);
    },
  });
})();
