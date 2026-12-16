/* ==========================================================================
   GILGAMESH.MOV · Grid renderer "bold"
   Motore condiviso dai generatori a pattern: riceve un campo di valori
   [0,1) su una griglia gw×gh e lo disegna a piena risoluzione con colori
   piatti e quantizzati.

   Viste:
     cells    → celle quadrate nette (con spazio/mesh opzionale)
     dots     → un cerchio per cella
     halftone → cerchi con raggio proporzionale al livello
     smooth   → interpolazione bilineare, colore continuo
     bands    → interpolazione + quantizzazione: bande piatte con contorno
   ========================================================================== */
(() => {
  'use strict';

  const G = (MJ.Grid = {});
  const INK_DARK = ((255 << 24) | (7 << 16) | (9 << 8) | 12) >>> 0;     // #0c0907
  const INK_LIGHT = ((255 << 24) | (208 << 16) | (236 << 8) | 243) >>> 0; // #f3ecd0

  /** parametri di render comuni. opts.levels=false se i livelli sono fissati dal generatore */
  G.params = (opts = {}) => {
    const out = [
      { key: 'view', label: 'Vista', type: 'select', options: [...(opts.extraViews || []), 'cells', 'dots', 'halftone', 'bands', 'smooth'], value: opts.view || 'cells', group: 'Render' },
    ];
    if (opts.levels !== false) {
      out.push({ key: 'levels', label: 'Colori', type: 'range', min: 2, max: 16, step: 1, value: opts.levels || 4 });
    }
    out.push(
      { key: 'gap', label: 'Spazio tra celle', type: 'range', min: 0, max: 0.7, step: 0.01, value: opts.gap ?? 0, rand: false },
      { key: 'outline', label: 'Contorno bande', type: 'range', min: 0, max: 10, step: 0.1, value: opts.outline ?? 2, rand: false },
      { key: 'lightInk', label: 'Inchiostro chiaro', type: 'bool', value: false },
      { key: 'colorOffset', label: 'Offset colori', type: 'range', min: 0, max: 1, step: 0.001, value: 0 },
      { key: 'cycle', label: 'Rotazione colori / loop', type: 'range', min: 0, max: 8, step: 1, value: opts.cycle ?? 0 },
    );
    return out;
  };

  function maps(st, w, h, gw, gh) {
    if (st.mw === w && st.mh === h && st.mgw === gw && st.mgh === gh) return;
    st.mw = w; st.mh = h; st.mgw = gw; st.mgh = gh;
    // celle: indice e frazione della cella per ogni colonna / riga di pixel
    st.xi = new Int32Array(w); st.xf = new Float32Array(w);
    st.yi = new Int32Array(h); st.yf = new Float32Array(h);
    // bilineare: indici dei due campioni e peso
    st.bx0 = new Int32Array(w); st.bx1 = new Int32Array(w); st.bxt = new Float32Array(w);
    st.by0 = new Int32Array(h); st.by1 = new Int32Array(h); st.byt = new Float32Array(h);
    const fill = (n, g, ci, cf, b0, b1, bt) => {
      for (let i = 0; i < n; i++) {
        const c = ((i + 0.5) * g) / n;
        const k = Math.min(g - 1, Math.floor(c));
        ci[i] = k; cf[i] = c - k;
        let s = c - 0.5;
        if (s < 0) s = 0;
        if (s > g - 1) s = g - 1;
        const s0 = Math.floor(s);
        b0[i] = s0; b1[i] = Math.min(g - 1, s0 + 1); bt[i] = s - s0;
      }
    };
    fill(w, gw, st.xi, st.xf, st.bx0, st.bx1, st.bxt);
    fill(h, gh, st.yi, st.yf, st.by0, st.by1, st.byt);
  }

  /**
   * vals: Float32Array gw*gh con valori in [0,1)
   * K: numero di livelli/colori (se il generatore lo fissa) altrimenti p.levels
   */
  G.draw = (env, st, vals, gw, gh, p, K) => {
    const { w, h, ctx, lut, frame } = env;
    K = Math.max(2, (K || p.levels || 4) | 0);
    if (!st.img || st.img.width !== w || st.img.height !== h) {
      st.img = ctx.createImageData(w, h);
      st.px = new Uint32Array(st.img.data.buffer);
      st.band = new Uint8Array(w * h);
    }
    maps(st, w, h, gw, gh);
    const px = st.px;
    const lut32 = lut.u32;
    const ink = p.lightInk ? INK_LIGHT : INK_DARK;
    const shift = ((p.cycle || 0) * frame) / env.L + (p.colorOffset || 0);

    const pal = new Uint32Array(K);
    for (let q = 0; q < K; q++) pal[q] = lut32[Math.round((q / (K - 1)) * 255)];
    const quant = (v) => {
      v += shift;
      v -= Math.floor(v);
      const q = (v * K + 1e-6) | 0;
      return q >= K ? K - 1 : q;
    };

    const view = p.view || 'cells';
    const { xi, xf, yi, yf } = st;

    if (view === 'cells' || view === 'dots' || view === 'halftone') {
      const N = gw * gh;
      if (!st.ci || st.ci.length !== N) st.ci = new Uint8Array(N);
      const ci = st.ci;
      for (let i = 0; i < N; i++) ci[i] = quant(vals[i]);
      const gap = p.gap || 0, g2 = gap / 2, hi = 1 - g2;
      let o = 0;
      if (view === 'cells') {
        for (let y = 0; y < h; y++) {
          const row = yi[y] * gw, fy = yf[y];
          const yGap = gap > 0 && (fy < g2 || fy > hi);
          for (let x = 0; x < w; x++, o++) {
            if (yGap || (gap > 0 && (xf[x] < g2 || xf[x] > hi))) px[o] = ink;
            else px[o] = pal[ci[row + xi[x]]];
          }
        }
      } else {
        // raggio per livello (dots: costante, halftone: ∝ sqrt(livello))
        const rad = new Float32Array(K);
        for (let q = 0; q < K; q++) {
          const r = view === 'dots' ? 0.5 * (1 - gap) : 0.5 * (1 - gap) * Math.sqrt((q + 1) / K) * 1.08;
          rad[q] = r * r;
        }
        for (let y = 0; y < h; y++) {
          const row = yi[y] * gw, dy = yf[y] - 0.5, dy2 = dy * dy;
          for (let x = 0; x < w; x++, o++) {
            const q = ci[row + xi[x]];
            const dx = xf[x] - 0.5;
            px[o] = dx * dx + dy2 > rad[q] ? ink : pal[q];
          }
        }
      }
    } else {
      // bilineare
      const { bx0, bx1, bxt, by0, by1, byt } = st;
      const band = st.band;
      const smooth = view === 'smooth';
      let o = 0;
      for (let y = 0; y < h; y++) {
        const r0 = by0[y] * gw, r1 = by1[y] * gw, ty = byt[y];
        for (let x = 0; x < w; x++, o++) {
          const a = bx0[x], b = bx1[x], tx = bxt[x];
          const top = vals[r0 + a] + (vals[r0 + b] - vals[r0 + a]) * tx;
          const bot = vals[r1 + a] + (vals[r1 + b] - vals[r1 + a]) * tx;
          let v = top + (bot - top) * ty;
          if (smooth) {
            v += shift;
            v -= Math.floor(v);
            px[o] = lut32[(v * 255) | 0];
          } else {
            const q = quant(v);
            band[o] = q;
            px[o] = pal[q];
          }
        }
      }
      // contorni tra bande
      const t = Math.round((p.outline || 0) * (w / 1080));
      if (!smooth && p.outline > 0) {
        const tt = Math.max(1, t);
        for (let y = 0; y < h - tt; y++) {
          let i = y * w;
          for (let x = 0; x < w - tt; x++, i++) {
            const b = band[i];
            if (b !== band[i + tt] || b !== band[i + tt * w]) px[i] = ink;
          }
        }
      }
    }
    ctx.putImageData(st.img, 0, 0);
  };

  /** righe della griglia per celle quadrate dato il numero di colonne */
  G.rowsFor = (gw, w, h) => Math.max(1, Math.round((gw * h) / w));
})();
