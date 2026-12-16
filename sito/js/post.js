/* ==========================================================================
   GILGAMESH.MOV · post-processing a catena
   Ogni effetto riceve il frame precedente della catena (src) e disegna
   su dst. Gli effetti sono ordinabili, attivabili e i loro parametri
   numerici sono automatizzabili come quelli dei generatori.

   apply(io) con io = { src, dst, ctx, w, h, p, st, frame, lf, lut, seed, px, still }
     st    → stato privato per viewport (canvas temporanei, buffer feedback)
     lf    → frame ridotto al ciclo del loop (per grana/glitch loopabili)
     px    → fattore di scala della viewport (1 = render finale)
     still → ridisegno da fermo: non avanzare lo stato (feedback)
   ========================================================================== */
(() => {
  'use strict';

  MJ.effects = [];
  MJ.fx = (def) => MJ.effects.push(def);
  MJ.effect = (id) => MJ.effects.find((e) => e.id === id);

  /** canvas temporaneo cacheato nello stato dell'effetto */
  const tmp = (st, key, w, h, read = false) => {
    let c = st[key];
    if (!c) {
      c = st[key] = document.createElement('canvas');
      c._ctx = c.getContext('2d', { willReadFrequently: read });
    }
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    return c;
  };
  const reset = (c) => {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    c.imageSmoothingEnabled = true;
  };
  const DEG = Math.PI / 180;

  /* ---------------------------------------------------------------------
     Indice di palette inverso: da un colore RGB risale alla posizione
     (0..255) nella LUT corrente. Gli effetti lavorano su questo indice
     invece che sulla luminanza, così due tinte con luminanza simile
     (es. teal e chartreuse) restano distinte. Cache a 15 bit per LUT.
     --------------------------------------------------------------------- */
  const invOf = (lut) => {
    if (lut._inv) return lut._inv;
    const tab = new Int16Array(32768).fill(-1), rgb = lut.rgb;
    const f = (r, g, b) => {
      const k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      let v = tab[k];
      if (v < 0) {
        const R = (r & ~7) + 4, G = (g & ~7) + 4, B = (b & ~7) + 4;
        let best = 1e12;
        for (let i = 0; i < 256; i++) {
          const dr = rgb[i * 3] - R, dg = rgb[i * 3 + 1] - G, db = rgb[i * 3 + 2] - B;
          const dd = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
          if (dd < best) { best = dd; v = i; }
        }
        tab[k] = v;
      }
      return v;
    };
    return (lut._inv = f);
  };

  /** colori dominanti di un frame (max n), per riportare un effetto alle tinte piatte originali */
  const dominant = (d, n = 12) => {
    const cnt = new Map();
    const step = Math.max(4, ((d.length / 4 / 40000) | 0) * 4);
    for (let i = 0; i < d.length; i += step) {
      const k = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3);
      cnt.set(k, (cnt.get(k) || 0) + 1);
    }
    const tot = d.length / step;
    return [...cnt.entries()].filter(([, c]) => c / tot > 0.004).sort((a, b) => b[1] - a[1]).slice(0, n)
      .map(([k]) => [((k >> 10) & 31) * 8 + 4, ((k >> 5) & 31) * 8 + 4, (k & 31) * 8 + 4]);
  };
  /** riporta ogni pixel di d al colore più vicino fra cols (cache a 15 bit) */
  const snapTo = (d, cols, tab) => {
    tab.fill(-1);
    for (let i = 0; i < d.length; i += 4) {
      const k = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3);
      let v = tab[k];
      if (v < 0) {
        let best = 1e12;
        for (let j = 0; j < cols.length; j++) {
          const c = cols[j], dr = c[0] - d[i], dg = c[1] - d[i + 1], db = c[2] - d[i + 2];
          const dd = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
          if (dd < best) { best = dd; v = j; }
        }
        tab[k] = v;
      }
      const c = cols[v];
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2];
    }
  };

  /* ------------------------------------------------------------- MIRROR */
  MJ.fx({
    id: 'mirror', name: 'Mirror / Kaleido',
    params: [
      { key: 'mode', label: 'Modo', type: 'select', options: ['kaleido', 'x', 'y', 'quad'], value: 'kaleido' },
      { key: 'segments', label: 'Segmenti', type: 'range', min: 2, max: 16, step: 1, value: 6 },
      { key: 'rotate', label: 'Rotazione', type: 'range', min: -180, max: 180, step: 0.1, value: 0 },
      { key: 'offset', label: 'Offset sorgente', type: 'range', min: -0.5, max: 0.5, step: 0.001, value: 0.12 },
    ],
    apply({ src, ctx, w, h, p }) {
      if (p.mode === 'x' || p.mode === 'quad') {
        const hw = w / 2, hh = p.mode === 'quad' ? h / 2 : h;
        const draw = (sx, sy) => {
          ctx.save();
          ctx.translate(sx < 0 ? w : 0, sy < 0 ? h : 0);
          ctx.scale(sx, sy);
          ctx.drawImage(src, 0, 0, hw, hh, 0, 0, hw, hh);
          ctx.restore();
        };
        draw(1, 1); draw(-1, 1);
        if (p.mode === 'quad') { draw(1, -1); draw(-1, -1); }
        return;
      }
      if (p.mode === 'y') {
        ctx.drawImage(src, 0, 0, w, h / 2, 0, 0, w, h / 2);
        ctx.save(); ctx.translate(0, h); ctx.scale(1, -1);
        ctx.drawImage(src, 0, 0, w, h / 2, 0, 0, w, h / 2);
        ctx.restore();
        return;
      }
      // kaleido
      const n = p.segments | 0;
      const a = (Math.PI * 2) / n;
      const R = Math.hypot(w, h);
      for (let i = 0; i < n; i++) {
        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.rotate(i * a);
        if (i % 2) ctx.scale(1, -1);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, R, -a / 2 - 0.004, a / 2 + 0.004);
        ctx.closePath();
        ctx.clip();
        ctx.rotate(p.rotate * DEG);
        ctx.drawImage(src, -w / 2 + p.offset * w, -h / 2);
        ctx.restore();
      }
    },
  });

  /* ----------------------------------------------------------- FEEDBACK */
  MJ.fx({
    id: 'feedback', name: 'Feedback',
    params: [
      { key: 'amount', label: 'Quantità', type: 'range', min: 0, max: 0.99, step: 0.001, value: 0.85 },
      { key: 'zoom', label: 'Zoom', type: 'range', min: 0.9, max: 1.1, step: 0.0005, value: 1.015 },
      { key: 'rotate', label: 'Rotazione', type: 'range', min: -10, max: 10, step: 0.01, value: 0.6 },
      { key: 'dx', label: 'Deriva X', type: 'range', min: -0.05, max: 0.05, step: 0.0005, value: 0 },
      { key: 'dy', label: 'Deriva Y', type: 'range', min: -0.05, max: 0.05, step: 0.0005, value: 0 },
      { key: 'blend', label: 'Fusione', type: 'select', options: ['lighten', 'screen', 'source-over', 'difference', 'darken'], value: 'lighten' },
      { key: 'flat', label: 'Tinte piatte (colori del frame)', type: 'bool', value: true },
      { key: 'place', label: 'Scia', type: 'select', options: ['dietro al pattern', 'sopra al pattern'], value: 'dietro al pattern' },
    ],
    apply({ src, ctx, w, h, p, st, still, px }) {
      const prev = tmp(st, 'prev', w, h);
      if (st.primed && p.place === 'dietro al pattern') {
        // la scia compare solo sullo sfondo: il pattern corrente resta intatto sopra
        const sc = tmp(st, 'src', w, h, true);
        sc._ctx.globalCompositeOperation = 'copy';
        sc._ctx.drawImage(src, 0, 0);
        const id = sc._ctx.getImageData(0, 0, w, h), d = id.data;
        const cols = dominant(d);
        const bg = cols[0] || [0, 0, 0];
        for (let i = 0; i < d.length; i += 4) {
          const dr = d[i] - bg[0], dg = d[i + 1] - bg[1], db = d[i + 2] - bg[2];
          if (dr * dr + dg * dg + db * db < 300) d[i + 3] = 0;
        }
        sc._ctx.putImageData(id, 0, 0);
        ctx.fillStyle = `rgb(${bg[0]},${bg[1]},${bg[2]})`;
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha = p.amount;
        ctx.save();
        ctx.translate(w / 2 + p.dx * w, h / 2 + p.dy * h);
        ctx.rotate(p.rotate * DEG);
        ctx.scale(p.zoom, p.zoom);
        // leggera sfocatura prima dello snap: la scia resta a campiture nette, senza retinature
        if (p.flat) ctx.filter = `blur(${Math.max(0.6, 1.6 * px).toFixed(2)}px)`;
        ctx.drawImage(prev, -w / 2, -h / 2);
        ctx.filter = 'none';
        ctx.restore();
        reset(ctx);
        if (p.flat && cols.length) {
          const od = ctx.getImageData(0, 0, w, h);
          snapTo(od.data, cols, st.tab || (st.tab = new Int16Array(32768)));
          ctx.putImageData(od, 0, 0);
        }
        ctx.drawImage(sc, 0, 0);
        if (!still) {
          prev._ctx.globalCompositeOperation = 'copy';
          prev._ctx.drawImage(ctx.canvas, 0, 0);
          prev._ctx.globalCompositeOperation = 'source-over';
        }
        return;
      }
      ctx.drawImage(src, 0, 0);
      if (st.primed) {
        ctx.globalCompositeOperation = p.blend;
        ctx.globalAlpha = p.amount;
        ctx.save();
        ctx.translate(w / 2 + p.dx * w, h / 2 + p.dy * h);
        ctx.rotate(p.rotate * DEG);
        ctx.scale(p.zoom, p.zoom);
        ctx.drawImage(prev, -w / 2, -h / 2);
        ctx.restore();
        reset(ctx);
        if (p.flat) {
          // la scia viene riportata ai colori presenti nel frame sorgente: niente aloni sfumati
          const sc = tmp(st, 'src', w, h, true);
          sc._ctx.drawImage(src, 0, 0);
          const cols = dominant(sc._ctx.getImageData(0, 0, w, h).data);
          if (cols.length) {
            const id = ctx.getImageData(0, 0, w, h);
            snapTo(id.data, cols, st.tab || (st.tab = new Int16Array(32768)));
            ctx.putImageData(id, 0, 0);
          }
        }
      }
      if (!still) {
        const pc = prev._ctx;
        pc.globalCompositeOperation = 'copy';
        pc.drawImage(ctx.canvas, 0, 0);
        pc.globalCompositeOperation = 'source-over';
        st.primed = true;
      }
    },
  });

  /* ------------------------------------------------------------ PIXELATE */
  MJ.fx({
    id: 'pixelate', name: 'Pixelate',
    params: [
      { key: 'size', label: 'Dimensione pixel', type: 'range', min: 2, max: 64, step: 1, value: 8 },
      { key: 'sample', label: 'Campionamento', type: 'select', options: ['netto', 'media'], value: 'netto' },
    ],
    apply({ src, ctx, w, h, p, st, px }) {
      const s = Math.max(1, Math.round(p.size * px));
      const sw = Math.max(1, Math.ceil(w / s)), sh = Math.max(1, Math.ceil(h / s));
      const c = tmp(st, 's', sw, sh);
      // 'netto' prende un solo pixel per blocco: nessun colore intermedio
      c._ctx.imageSmoothingEnabled = p.sample === 'media';
      c._ctx.imageSmoothingQuality = 'medium';
      c._ctx.drawImage(src, 0, 0, sw * s, sh * s, 0, 0, sw, sh);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(c, 0, 0, sw * s, sh * s);
    },
  });

  /* ----------------------------------------------------------- ESTRUSIONE
     Sostituisce il vecchio bloom: le forme proiettano una profondità a tinta
     piatta (look da scritta 3D anni 2000). Lo sfondo è il colore più scuro
     della palette: tutto ciò che sta sotto la soglia non proietta nulla. */
  MJ.fx({
    id: 'extrude', name: 'Estrusione',
    params: [
      { key: 'depth', label: 'Profondità', type: 'range', min: 1, max: 80, step: 1, value: 14 },
      { key: 'angle', label: 'Direzione', type: 'range', min: -180, max: 180, step: 1, value: 45 },
      { key: 'steps', label: 'Gradini', type: 'range', min: 1, max: 24, step: 1, value: 6 },
      { key: 'threshold', label: 'Soglia sfondo', type: 'range', min: 0, max: 0.9, step: 0.01, value: 0.15 },
      { key: 'shade', label: 'Colore profondità', type: 'range', min: 0, max: 1, step: 0.01, value: 0.08 },
      { key: 'banded', label: 'Gradini alternati', type: 'bool', value: true },
    ],
    apply({ src, ctx, w, h, p, st, lut, px }) {
      // silhouette: pixel di sfondo trasparenti
      const c = tmp(st, 'cut', w, h, true);
      const cc = c._ctx;
      cc.globalCompositeOperation = 'source-over';
      cc.clearRect(0, 0, w, h);
      cc.drawImage(src, 0, 0);
      const id = cc.getImageData(0, 0, w, h), d = id.data;
      const inv = invOf(lut), th = p.threshold * 255;
      // sfondo = colore più frequente del frame (oltre ai toni sotto la soglia)
      const bg = dominant(d, 1)[0];
      const bk = bg ? (((bg[0] >> 3) << 10) | ((bg[1] >> 3) << 5) | (bg[2] >> 3)) : -1;
      for (let i = 0; i < d.length; i += 4) {
        const k = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3);
        if (k === bk || inv(d[i], d[i + 1], d[i + 2]) <= th) d[i + 3] = 0;
      }
      cc.putImageData(id, 0, 0);
      // due sagome tinte (gradino scuro e gradino alternato)
      const tint = (key, idx) => {
        const t = tmp(st, key, w, h);
        const tc = t._ctx;
        tc.globalCompositeOperation = 'source-over';
        tc.clearRect(0, 0, w, h);
        tc.drawImage(c, 0, 0);
        tc.globalCompositeOperation = 'source-in';
        tc.fillStyle = lut.css[Math.max(0, Math.min(255, Math.round(idx)))];
        tc.fillRect(0, 0, w, h);
        tc.globalCompositeOperation = 'source-over';
        return t;
      };
      const base = p.shade * 255;
      const A = tint('ta', base), B = p.banded ? tint('tb', Math.min(255, base + 40)) : A;
      ctx.drawImage(src, 0, 0);
      const n = p.steps | 0, dd = p.depth * px;
      const ax = Math.cos(p.angle * DEG), ay = Math.sin(p.angle * DEG);
      ctx.imageSmoothingEnabled = false;
      for (let k = n; k >= 1; k--) {
        const o = (k / n) * dd;
        ctx.drawImage(k % 2 ? A : B, Math.round(ax * o), Math.round(ay * o));
      }
      ctx.drawImage(c, 0, 0);
      reset(ctx);
    },
  });

  /* ----------------------------------------------------------- RGB SHIFT */
  MJ.fx({
    id: 'rgbshift', name: 'RGB Shift',
    params: [
      { key: 'amount', label: 'Distanza', type: 'range', min: 0, max: 60, step: 0.1, value: 6 },
      { key: 'angle', label: 'Angolo', type: 'range', min: -180, max: 180, step: 0.1, value: 0 },
    ],
    apply({ src, ctx, w, h, p, st, px }) {
      const t = tmp(st, 't', w, h);
      const tc = t._ctx;
      const d = p.amount * px;
      const ax = Math.cos(p.angle * DEG) * d, ay = Math.sin(p.angle * DEG) * d;
      const chans = [['#ff0000', -1], ['#00ff00', 0], ['#0000ff', 1]];
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);
      for (const [col, k] of chans) {
        tc.globalCompositeOperation = 'source-over';
        tc.fillStyle = '#000';
        tc.fillRect(0, 0, w, h);
        tc.drawImage(src, ax * k, ay * k);
        tc.globalCompositeOperation = 'multiply';
        tc.fillStyle = col;
        tc.fillRect(0, 0, w, h);
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(t, 0, 0);
      }
      tc.globalCompositeOperation = 'source-over';
      reset(ctx);
    },
  });

  /* -------------------------------------------------------------- DITHER */
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => v / 16 - 0.5);
  MJ.fx({
    id: 'dither', name: 'Dither',
    params: [
      { key: 'levels', label: 'Livelli', type: 'range', min: 2, max: 8, step: 1, value: 3 },
      { key: 'pixel', label: 'Dimensione pixel', type: 'range', min: 1, max: 12, step: 1, value: 3 },
      { key: 'spread', label: 'Diffusione', type: 'range', min: 0, max: 1.5, step: 0.01, value: 0.8 },
      { key: 'pattern', label: 'Pattern', type: 'select', options: ['bayer', 'noise', 'none'], value: 'bayer' },
      { key: 'colors', label: 'Colori', type: 'select', options: ['palette', 'gray'], value: 'palette' },
    ],
    apply({ src, ctx, w, h, p, st, px, lut, lf, seed }) {
      const s = Math.max(1, Math.round(p.pixel * Math.max(px, 0.34)));
      const sw = Math.max(1, Math.ceil(w / s)), sh = Math.max(1, Math.ceil(h / s));
      const c = tmp(st, 's', sw, sh, true);
      c._ctx.imageSmoothingEnabled = false;
      c._ctx.drawImage(src, 0, 0, sw * s, sh * s, 0, 0, sw, sh);
      const id = c._ctx.getImageData(0, 0, sw, sh), d = id.data;
      const L = (p.levels | 0) - 1;
      const sp = p.spread / L;
      const rgb = lut.rgb, inv = invOf(lut);
      for (let y = 0, i = 0; y < sh; y++) {
        for (let x = 0; x < sw; x++, i += 4) {
          let l = p.colors === 'gray' ? (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255 : inv(d[i], d[i + 1], d[i + 2]) / 255;
          if (p.pattern === 'bayer') l += BAYER[((y & 3) << 2) | (x & 3)] * sp;
          else if (p.pattern === 'noise') l += (MJ.hash(x + y * 7919, lf, seed) - 0.5) * sp;
          let q = Math.round((l < 0 ? 0 : l > 1 ? 1 : l) * L) / L;
          if (p.colors === 'gray') { d[i] = d[i + 1] = d[i + 2] = q * 255; }
          else {
            const k = ((q * 255) | 0) * 3;
            d[i] = rgb[k]; d[i + 1] = rgb[k + 1]; d[i + 2] = rgb[k + 2];
          }
        }
      }
      c._ctx.putImageData(id, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(c, 0, 0, sw * s, sh * s);
    },
  });

  /* --------------------------------------------------------------- BEVEL
     Ogni area di colore diventa un "tasto" in rilievo, come i preset bevel
     dei programmi di grafica: luce da un lato, ombra dall'altro.
       1. i bordi sono i pixel che confinano con un colore diverso;
       2. una trasformata di distanza (chamfer, due passate) dice quanto
          ogni pixel è lontano dal bordo, fino alla larghezza del bevel;
       3. il profilo trasforma la distanza in altezza (cuscino, smusso…);
       4. la pendenza dell'altezza, confrontata con la direzione della luce,
          schiarisce o scurisce il pixel. Con "Gradini" > 0 la luce è a
          bande piatte, coerente con le tinte piatte del resto. */
  const PROFILES = {
    cuscino: (t) => Math.sin((t * Math.PI) / 2),
    smusso: (t) => t,
    cupola: (t) => Math.sqrt(1 - (1 - t) * (1 - t)),
    inciso: (t) => -Math.sin((t * Math.PI) / 2),
    cornice: (t) => Math.sin(t * Math.PI),
    doppio: (t) => (t < 0.4 ? t / 0.4 : t < 0.6 ? 1 : 1 + (t - 0.6) / 0.4),
  };
  MJ.fx({
    id: 'bevel', name: 'Bevel',
    params: [
      { key: 'profile', label: 'Profilo', type: 'select', options: Object.keys(PROFILES), value: 'cuscino' },
      { key: 'width', label: 'Larghezza bordo', type: 'range', min: 1, max: 60, step: 1, value: 10 },
      { key: 'strength', label: 'Intensità', type: 'range', min: 0, max: 1.5, step: 0.01, value: 0.75 },
      { key: 'angle', label: 'Direzione luce', type: 'range', min: -180, max: 180, step: 1, value: -135 },
      { key: 'steps', label: 'Gradini di luce', type: 'range', min: 0, max: 6, step: 1, value: 3 },
      { key: 'light', label: 'Colori luce', type: 'select', options: ['palette', 'bianco e nero'], value: 'palette' },
      { key: 'skipBg', label: 'Sfondo piatto', type: 'bool', value: true },
    ],
    apply({ src, ctx, w, h, p, st, lut, px }) {
      const c = tmp(st, 'b', w, h, true);
      const cc = c._ctx;
      cc.globalCompositeOperation = 'source-over';
      cc.drawImage(src, 0, 0);
      const id = cc.getImageData(0, 0, w, h), d = id.data;
      const N = w * h;
      if (!st.key || st.key.length !== N) { st.key = new Int32Array(N); st.dist = new Float32Array(N); }
      const key = st.key, dist = st.dist;
      for (let i = 0, j = 0; j < N; i += 4, j++) key[j] = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3);
      // bordi tra colori diversi (il perimetro dell'immagine non conta)
      const INF = 1e9;
      for (let y = 0, j = 0; y < h; y++) {
        for (let x = 0; x < w; x++, j++) {
          const k = key[j];
          dist[j] = (x > 0 && key[j - 1] !== k) || (x < w - 1 && key[j + 1] !== k) ||
            (y > 0 && key[j - w] !== k) || (y < h - 1 && key[j + w] !== k) ? 0.5 : INF;
        }
      }
      const D = 1.4142;
      for (let y = 0, j = 0; y < h; y++) {
        for (let x = 0; x < w; x++, j++) {
          let v = dist[j];
          if (v === 0.5) continue;
          if (x > 0) v = Math.min(v, dist[j - 1] + 1);
          if (y > 0) {
            v = Math.min(v, dist[j - w] + 1);
            if (x > 0) v = Math.min(v, dist[j - w - 1] + D);
            if (x < w - 1) v = Math.min(v, dist[j - w + 1] + D);
          }
          dist[j] = v;
        }
      }
      for (let y = h - 1, j = N - 1; y >= 0; y--) {
        for (let x = w - 1; x >= 0; x--, j--) {
          let v = dist[j];
          if (v === 0.5) continue;
          if (x < w - 1) v = Math.min(v, dist[j + 1] + 1);
          if (y < h - 1) {
            v = Math.min(v, dist[j + w] + 1);
            if (x < w - 1) v = Math.min(v, dist[j + w + 1] + D);
            if (x > 0) v = Math.min(v, dist[j + w - 1] + D);
          }
          dist[j] = v;
        }
      }
      // distanza → altezza secondo il profilo
      const W = Math.max(1, p.width * Math.max(px, 0.25));
      const f = PROFILES[p.profile] || PROFILES.cuscino;
      for (let j = 0; j < N; j++) { const t = dist[j] / W; dist[j] = f(t > 1 ? 1 : t); }
      // luce
      const lx = Math.cos(p.angle * DEG), ly = Math.sin(p.angle * DEG);
      const rgb = lut.rgb;
      const pal = p.light === 'palette';
      const HI = pal ? [rgb[765], rgb[766], rgb[767]] : [255, 255, 255];
      const LO = pal ? [rgb[0], rgb[1], rgb[2]] : [0, 0, 0];
      let bk = -1;
      if (p.skipBg) {
        const bg = dominant(d, 1)[0];
        if (bg) bk = ((bg[0] >> 3) << 10) | ((bg[1] >> 3) << 5) | (bg[2] >> 3);
      }
      const n = p.steps | 0, gain = p.strength * W * 0.5;
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1, j = y * w + 1; x < w - 1; x++, j++) {
          if (key[j] === bk) continue;
          // pendenza (in unità "altezza per larghezza del bordo"); verso l'interno l'altezza sale
          const gx = (dist[j + 1] - dist[j - 1]) * gain, gy = (dist[j + w] - dist[j - w]) * gain;
          let sh = -(gx * lx + gy * ly);
          if (sh > -0.004 && sh < 0.004) continue;
          if (n) sh = Math.round(sh * n) / n;
          if (sh === 0) continue;
          const T = sh > 0 ? HI : LO, k = Math.min(1, Math.abs(sh)), i = j * 4;
          d[i] += (T[0] - d[i]) * k; d[i + 1] += (T[1] - d[i + 1]) * k; d[i + 2] += (T[2] - d[i + 2]) * k;
        }
      }
      cc.putImageData(id, 0, 0);
      ctx.drawImage(c, 0, 0);
    },
  });

  const TAU = Math.PI * 2;
  const phaseOf = (lf, L) => (L ? (((lf % L) + L) % L) / L : 0);
  const luma = (d, i) => (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;

  /* ------------------------------------------------------ RIMAPPA PALETTE */
  MJ.fx({
    id: 'posterize', name: 'Rimappa palette',
    params: [
      { key: 'levels', label: 'Livelli', type: 'range', min: 2, max: 12, step: 1, value: 4 },
      { key: 'shift', label: 'Spostamento colori', type: 'range', min: 0, max: 1, step: 0.001, value: 0 },
      { key: 'cycles', label: 'Rotazioni per loop', type: 'range', min: 0, max: 4, step: 1, value: 0 },
      { key: 'contrast', label: 'Contrasto', type: 'range', min: 0.3, max: 3, step: 0.01, value: 1 },
    ],
    apply({ src, ctx, w, h, p, st, lut, lf, L }) {
      const c = tmp(st, 'c', w, h, true);
      c._ctx.drawImage(src, 0, 0);
      const id = c._ctx.getImageData(0, 0, w, h), d = id.data, rgb = lut.rgb, inv = invOf(lut);
      const K = p.levels | 0;
      const off = p.shift + (p.cycles | 0) * phaseOf(lf, L);
      const cols = [];
      for (let k = 0; k < K; k++) {
        let q = (k / (K - 1) + off) % 1;
        cols.push(((q * 255) | 0) * 3);
      }
      for (let i = 0; i < d.length; i += 4) {
        let l = (inv(d[i], d[i + 1], d[i + 2]) / 255 - 0.5) * p.contrast + 0.5;
        const k = Math.max(0, Math.min(K - 1, Math.floor((l < 0 ? 0 : l >= 1 ? 0.9999 : l) * K)));
        const o = cols[k];
        d[i] = rgb[o]; d[i + 1] = rgb[o + 1]; d[i + 2] = rgb[o + 2];
      }
      c._ctx.putImageData(id, 0, 0);
      ctx.drawImage(c, 0, 0);
    },
  });

  /* -------------------------------------------------------------- RETINO */
  MJ.fx({
    id: 'halftone', name: 'Retino',
    params: [
      { key: 'cell', label: 'Cella', type: 'range', min: 4, max: 80, step: 1, value: 18 },
      { key: 'angle', label: 'Angolo', type: 'range', min: -90, max: 90, step: 0.1, value: 30 },
      { key: 'gain', label: 'Peso', type: 'range', min: 0.2, max: 2, step: 0.01, value: 1 },
      { key: 'shape', label: 'Forma', type: 'select', options: ['cerchi', 'quadrati', 'linee', 'croci'], value: 'cerchi' },
      { key: 'colors', label: 'Colori', type: 'select', options: ['palette', 'due tinte'], value: 'palette' },
    ],
    apply({ src, ctx, w, h, p, st, lut, px }) {
      const cell = Math.max(3, p.cell * px);
      const sw = Math.max(1, Math.ceil(w / 4)), sh = Math.max(1, Math.ceil(h / 4));
      const c = tmp(st, 's', sw, sh, true);
      c._ctx.imageSmoothingEnabled = false;
      c._ctx.drawImage(src, 0, 0, sw, sh);
      const d = c._ctx.getImageData(0, 0, sw, sh).data, inv = invOf(lut);
      const a = p.angle * DEG, ca = Math.cos(a), sa = Math.sin(a);
      ctx.fillStyle = lut.css[0];
      ctx.fillRect(0, 0, w, h);
      const R = Math.hypot(w, h) / 2, cx = w / 2, cy = h / 2;
      const n = Math.ceil(R / cell);
      const B = 8, buckets = Array.from({ length: B }, () => []);
      for (let j = -n; j <= n; j++) {
        for (let i = -n; i <= n; i++) {
          const u = (i + 0.5) * cell, v = (j + 0.5) * cell;
          const x = cx + u * ca - v * sa, y = cy + u * sa + v * ca;
          if (x < -cell || y < -cell || x > w + cell || y > h + cell) continue;
          const sx = Math.min(sw - 1, Math.max(0, (x / 4) | 0)), sy = Math.min(sh - 1, Math.max(0, (y / 4) | 0));
          const o = (sy * sw + sx) * 4;
          const l = Math.min(1, (inv(d[o], d[o + 1], d[o + 2]) / 255) * p.gain);
          if (l < 0.04) continue;
          buckets[Math.min(B - 1, (l * B) | 0)].push(x, y, l);
        }
      }
      const half = cell / 2;
      for (let b = 0; b < B; b++) {
        const arr = buckets[b];
        if (!arr.length) continue;
        ctx.fillStyle = p.colors === 'palette' ? lut.css[Math.round(64 + (191 * (b + 0.5)) / B)] : lut.css[255];
        ctx.beginPath();
        for (let k = 0; k < arr.length; k += 3) {
          const x = arr[k], y = arr[k + 1], l = arr[k + 2];
          if (p.shape === 'cerchi') {
            const r = half * Math.sqrt(l) * 1.15;
            ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU);
          } else if (p.shape === 'quadrati') {
            const r = half * Math.sqrt(l);
            ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.rect(-r, -r, 2 * r, 2 * r); ctx.restore();
          } else if (p.shape === 'linee') {
            const r = half * l;
            ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.rect(-half - 0.5, -r, cell + 1, 2 * r); ctx.restore();
          } else {
            const r = half * Math.sqrt(l), t = Math.max(1, r * 0.45);
            ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.rect(-r, -t, 2 * r, 2 * t); ctx.rect(-t, -r, 2 * t, 2 * r); ctx.restore();
          }
        }
        ctx.fill();
      }
    },
  });

  /* ------------------------------------------------------------ CONTORNI */
  MJ.fx({
    id: 'edges', name: 'Contorni',
    params: [
      { key: 'threshold', label: 'Soglia', type: 'range', min: 0.02, max: 1, step: 0.01, value: 0.15 },
      { key: 'thick', label: 'Spessore', type: 'range', min: 1, max: 6, step: 1, value: 2 },
      { key: 'tone', label: 'Colore linee', type: 'range', min: 0, max: 1, step: 0.01, value: 1 },
      { key: 'mode', label: 'Modo', type: 'select', options: ['sopra immagine', 'solo linee', 'inchiostro nero'], value: 'sopra immagine' },
    ],
    apply({ src, ctx, w, h, p, st, lut, px }) {
      const s = Math.max(1, Math.round(p.thick * Math.max(px, 0.4)));
      const sw = Math.max(3, Math.ceil(w / s)), sh = Math.max(3, Math.ceil(h / s));
      const c = tmp(st, 's', sw, sh, true);
      c._ctx.clearRect(0, 0, sw, sh);
      c._ctx.imageSmoothingEnabled = false;
      c._ctx.drawImage(src, 0, 0, sw, sh);
      const id = c._ctx.getImageData(0, 0, sw, sh), d = id.data;
      const lm = st.lm && st.lm.length === sw * sh ? st.lm : (st.lm = new Float32Array(sw * sh));
      const inv = invOf(lut);
      for (let i = 0, k = 0; k < lm.length; i += 4, k++) lm[k] = inv(d[i], d[i + 1], d[i + 2]) / 255;
      const o = Math.round(p.tone * 255) * 3, rgb = lut.rgb;
      const R = p.mode === 'inchiostro nero' ? 8 : rgb[o], G = p.mode === 'inchiostro nero' ? 6 : rgb[o + 1], Bc = p.mode === 'inchiostro nero' ? 5 : rgb[o + 2];
      const th = p.threshold;
      for (let y = 0; y < sh; y++) {
        for (let x = 0; x < sw; x++) {
          const i = (y * sw + x) * 4;
          let e = 0;
          if (x > 0 && y > 0 && x < sw - 1 && y < sh - 1) {
            const k = y * sw + x;
            const gx = lm[k - sw + 1] + 2 * lm[k + 1] + lm[k + sw + 1] - lm[k - sw - 1] - 2 * lm[k - 1] - lm[k + sw - 1];
            const gy = lm[k + sw - 1] + 2 * lm[k + sw] + lm[k + sw + 1] - lm[k - sw - 1] - 2 * lm[k - sw] - lm[k - sw + 1];
            e = Math.abs(gx) + Math.abs(gy);
          }
          if (e > th) { d[i] = R; d[i + 1] = G; d[i + 2] = Bc; d[i + 3] = 255; } else d[i + 3] = 0;
        }
      }
      c._ctx.putImageData(id, 0, 0);
      if (p.mode === 'solo linee') { ctx.fillStyle = lut.css[0]; ctx.fillRect(0, 0, w, h); }
      else ctx.drawImage(src, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(c, 0, 0, sw * s, sh * s);
      reset(ctx);
    },
  });

  /* --------------------------------------------------------- GRIGLIA HUD
     Sostituisce l'eco temporale: una griglia da interfaccia sovrapposta
     all'immagine (linee, punti o croci da mirino, righello ai bordi). */
  MJ.fx({
    id: 'hudgrid', name: 'Griglia HUD',
    params: [
      { key: 'cell', label: 'Passo griglia', type: 'range', min: 8, max: 300, step: 1, value: 72 },
      { key: 'style', label: 'Segni', type: 'select', options: ['croci', 'linee', 'punti'], value: 'croci' },
      { key: 'thick', label: 'Spessore', type: 'range', min: 1, max: 8, step: 1, value: 2 },
      { key: 'tone', label: 'Colore', type: 'range', min: 0, max: 1, step: 0.01, value: 1 },
      { key: 'alpha', label: 'Opacità', type: 'range', min: 0, max: 1, step: 0.01, value: 0.7 },
      { key: 'ruler', label: 'Righello ai bordi', type: 'bool', value: true },
      { key: 'scroll', label: 'Scorrimento per loop', type: 'range', min: 0, max: 4, step: 1, value: 0 },
    ],
    apply({ src, ctx, w, h, p, lut, lf, L, px }) {
      ctx.drawImage(src, 0, 0);
      const s = Math.max(4, p.cell * px), t = Math.max(1, Math.round(p.thick * Math.max(px, 0.5)));
      const off = ((p.scroll | 0) * phaseOf(lf, L) * s) % s;
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = lut.css[Math.round(p.tone * 255)];
      const x0 = (w / 2) % s + off - s, y0 = (h / 2) % s + off - s; // griglia centrata
      if (p.style === 'linee') {
        for (let x = x0; x < w; x += s) ctx.fillRect(Math.round(x - t / 2), 0, t, h);
        for (let y = y0; y < h; y += s) ctx.fillRect(0, Math.round(y - t / 2), w, t);
      } else {
        const arm = p.style === 'croci' ? Math.max(t * 2, s * 0.12) : 0;
        for (let x = x0; x < w + s; x += s) {
          for (let y = y0; y < h + s; y += s) {
            const X = Math.round(x), Y = Math.round(y);
            if (arm) { ctx.fillRect(X - arm, Y - (t >> 1), arm * 2, t); ctx.fillRect(X - (t >> 1), Y - arm, t, arm * 2); }
            else ctx.fillRect(X - t, Y - t, t * 2, t * 2);
          }
        }
      }
      if (p.ruler) {
        const sub = s / 4, big = Math.max(6, s * 0.18), small = big / 2;
        let i = 0;
        for (let x = x0 - s; x < w + s; x += sub, i++) {
          const len = i % 4 === 0 ? big : small, X = Math.round(x);
          ctx.fillRect(X, 0, t, len); ctx.fillRect(X, h - len, t, len);
        }
        i = 0;
        for (let y = y0 - s; y < h + s; y += sub, i++) {
          const len = i % 4 === 0 ? big : small, Y = Math.round(y);
          ctx.fillRect(0, Y, len, t); ctx.fillRect(w - len, Y, len, t);
        }
      }
      reset(ctx);
    },
  });

  /* --------------------------------------------------------- TASSELLATURA */
  MJ.fx({
    id: 'tile', name: 'Tassellatura',
    params: [
      { key: 'tiles', label: 'Ripetizioni', type: 'range', min: 1, max: 8, step: 1, value: 3 },
      { key: 'mirror', label: 'Specchia tessere', type: 'bool', value: true },
      { key: 'gap', label: 'Fuga', type: 'range', min: 0, max: 0.2, step: 0.001, value: 0.02 },
      { key: 'cycles', label: 'Scorrimento per loop', type: 'range', min: 0, max: 4, step: 1, value: 0 },
    ],
    apply({ src, ctx, w, h, p, lut, lf, L }) {
      const n = p.tiles | 0, tw = w / n, th = h / n;
      const g = p.gap * Math.min(tw, th);
      ctx.fillStyle = lut.css[0];
      ctx.fillRect(0, 0, w, h);
      const off = (p.cycles | 0) * phaseOf(lf, L) * tw * (p.mirror ? 2 : 1);
      for (let j = -1; j <= n; j++) {
        const rowOff = j % 2 ? off : -off;
        for (let i = -2; i <= n + 1; i++) {
          const x = i * tw + (((rowOff % (tw * 2)) + tw * 2) % (tw * 2)) - tw, y = j * th;
          if (x > w || x + tw < 0 || y > h || y + th < 0) continue;
          ctx.save();
          ctx.translate(x + tw / 2, y + th / 2);
          if (p.mirror) ctx.scale(((i % 2) + 2) % 2 ? -1 : 1, ((j % 2) + 2) % 2 ? -1 : 1);
          ctx.drawImage(src, -tw / 2 + g / 2, -th / 2 + g / 2, tw - g, th - g);
          ctx.restore();
        }
      }
    },
  });

  /* ---------------------------------------------------------------- ONDA */
  MJ.fx({
    id: 'wave', name: 'Onda',
    params: [
      { key: 'amp', label: 'Ampiezza', type: 'range', min: 0, max: 0.25, step: 0.001, value: 0.04 },
      { key: 'freq', label: 'Onde', type: 'range', min: 0.5, max: 20, step: 0.1, value: 3 },
      { key: 'strip', label: 'Altezza fette', type: 'range', min: 1, max: 60, step: 1, value: 6 },
      { key: 'cycles', label: 'Cicli per loop', type: 'range', min: 0, max: 6, step: 1, value: 1 },
      { key: 'axis', label: 'Asse', type: 'select', options: ['orizzontale', 'verticale'], value: 'orizzontale' },
    ],
    apply({ src, ctx, w, h, p, px, lf, L, st }) {
      // spostamento per fette fatto sui pixel in un solo passaggio: con molte fette
      // sottili le chiamate drawImage (2 per fetta) costavano centinaia di ms
      const ph = (p.cycles | 0) * phaseOf(lf, L) * TAU;
      const hor = p.axis === 'orizzontale';
      const span = hor ? h : w, len = hor ? w : h;
      const sH = Math.max(1, Math.round(p.strip * px));
      const sc = src.getContext('2d');
      const a = new Uint32Array(sc.getImageData(0, 0, w, h).data.buffer);
      const out = st.out && st.out.width === w && st.out.height === h ? st.out : (st.out = new ImageData(w, h));
      const o = new Uint32Array(out.data.buffer);
      for (let y = 0; y < span; y += sH) {
        const sh = Math.min(sH, span - y);
        let dx = p.amp * len * Math.sin((TAU * p.freq * (y + sh / 2)) / span + ph);
        dx = Math.round(((dx % len) + len) % len) % len;
        if (hor) {
          for (let r = y; r < y + sh; r++) {
            const row = r * w;
            // riga ruotata di dx: [w-dx..w) → [0..dx), [0..w-dx) → [dx..w)
            o.set(a.subarray(row + w - dx, row + w), row);
            o.set(a.subarray(row, row + w - dx), row + dx);
          }
        } else {
          for (let c = y; c < y + sh; c++) {
            for (let r = 0; r < h; r++) {
              let nr = r + dx; if (nr >= h) nr -= h;
              o[nr * w + c] = a[r * w + c];
            }
          }
        }
      }
      ctx.putImageData(out, 0, 0);
    },
  });

  /* -------------------------------------------------------------- GLITCH */
  MJ.fx({
    id: 'glitch', name: 'Glitch',
    params: [
      { key: 'amount', label: 'Probabilità', type: 'range', min: 0, max: 1, step: 0.01, value: 0.35 },
      { key: 'slices', label: 'Fette', type: 'range', min: 1, max: 60, step: 1, value: 14 },
      { key: 'shift', label: 'Spostamento', type: 'range', min: 0, max: 0.5, step: 0.001, value: 0.06 },
      { key: 'rate', label: 'Frame per variazione', type: 'range', min: 1, max: 20, step: 1, value: 2 },
    ],
    apply({ src, ctx, w, h, p, lf, seed }) {
      ctx.drawImage(src, 0, 0);
      const r = MJ.rng(seed * 31 + Math.floor(lf / (p.rate | 0)) * 977 + 5);
      const n = p.slices | 0;
      for (let i = 0; i < n; i++) {
        if (r() > p.amount) continue;
        const y = r() * h;
        const hh = Math.max(2, r() * h * 0.07);
        const dx = (r() * 2 - 1) * p.shift * w;
        ctx.drawImage(src, 0, y, w, hh, dx, y, w, hh);
        ctx.drawImage(src, 0, y, w, hh, dx - Math.sign(dx) * w, y, w, hh);
        if (r() < 0.2) {
          ctx.globalCompositeOperation = 'difference';
          ctx.globalAlpha = 0.6;
          ctx.drawImage(src, 0, y, w, hh, -dx * 0.5, y, w, hh);
          reset(ctx);
        }
      }
    },
  });
})();
