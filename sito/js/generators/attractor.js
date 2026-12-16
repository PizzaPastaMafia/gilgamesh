/* ==========================================================================
   STRANGE ATTRACTOR
   Iteriamo una mappa 2D caotica centinaia di migliaia di volte per frame,
   accumulando i punti in un istogramma di densità (con persistenza).
   I coefficienti oscillano lentamente → l'attrattore "respira".
   ========================================================================== */
(() => {
  'use strict';

  const FORMULAS = {
    // x' = sin(a y) + c cos(a x) ; y' = sin(b x) + d cos(b y)
    clifford: {
      step(s, a, b, c, d) {
        const nx = Math.sin(a * s.y) + c * Math.cos(a * s.x);
        s.y = Math.sin(b * s.x) + d * Math.cos(b * s.y);
        s.x = nx;
      },
      bounds: (a, b, c, d) => [1 + Math.abs(c), 1 + Math.abs(d)],
    },
    // x' = sin(a y) - cos(b x) ; y' = sin(c x) - cos(d y)
    dejong: {
      step(s, a, b, c, d) {
        const nx = Math.sin(a * s.y) - Math.cos(b * s.x);
        s.y = Math.sin(c * s.x) - Math.cos(d * s.y);
        s.x = nx;
      },
      bounds: () => [2, 2],
    },
    // x' = d sin(a x) - sin(b y) ; y' = c cos(a x) + cos(b y)
    svensson: {
      step(s, a, b, c, d) {
        const nx = d * Math.sin(a * s.x) - Math.sin(b * s.y);
        s.y = c * Math.cos(a * s.x) + Math.cos(b * s.y);
        s.x = nx;
      },
      bounds: (a, b, c, d) => [1 + Math.abs(d), 1 + Math.abs(c)],
    },
  };

  // misura quanto "riempie" lo spazio un set di coefficienti (per randomize)
  function coverage(type, k) {
    const f = FORMULAS[type];
    const [rx, ry] = f.bounds(k.a, k.b, k.c, k.d);
    const G = 48, grid = new Uint8Array(G * G);
    const s = { x: 0.1, y: 0.1 };
    let filled = 0;
    for (let i = 0; i < 6000; i++) {
      f.step(s, k.a, k.b, k.c, k.d);
      if (i < 100) continue;
      const gx = (((s.x / rx) * 0.5 + 0.5) * G) | 0;
      const gy = (((s.y / ry) * 0.5 + 0.5) * G) | 0;
      if (gx < 0 || gy < 0 || gx >= G || gy >= G) continue;
      const idx = gy * G + gx;
      if (!grid[idx]) { grid[idx] = 1; filled++; }
    }
    return filled / (G * G);
  }

  MJ.register({
    id: 'attractor',
    seeded: false, // deterministico: le varianti 'seed' variano i parametri
    name: 'Enlil',
    category: 'Caos',
    mode: 'STRANGE ATTRACTOR MODE',
    description: "Potente dio dell’aria, del vento e delle tempeste. Uno dei sovrani del mondo divino, la sua volontà porta fertilità e prosperità, ma anche distruzione. Era una figura temuta e rispettata, capace di influenzare il destino dell’umanità.",
    thumbFrames: 30,
    loop: 'native',

    params: [
      { key: 'type', label: 'Formula', type: 'select', options: ['clifford', 'dejong', 'svensson'], value: 'clifford', reset: true, group: 'Equazione' },
      { key: 'a', label: 'a', type: 'range', min: -3, max: 3, step: 0.001, value: -1.4 },
      { key: 'b', label: 'b', type: 'range', min: -3, max: 3, step: 0.001, value: 1.6 },
      { key: 'c', label: 'c', type: 'range', min: -3, max: 3, step: 0.001, value: 1.0 },
      { key: 'd', label: 'd', type: 'range', min: -3, max: 3, step: 0.001, value: 0.7 },
      { key: 'drift', label: 'Ampiezza drift', type: 'range', min: 0, max: 0.6, step: 0.001, value: 0.12, group: 'Animazione' },
      { key: 'speed', label: 'Velocità drift', type: 'range', min: 0, max: 2, step: 0.01, value: 0.3 },
      { key: 'persist', label: 'Persistenza', type: 'range', min: 0, max: 0.99, step: 0.01, value: 0.85 },
      { key: 'points', label: 'Punti / frame (k)', type: 'range', min: 20, max: 1500, step: 10, value: 300, rand: false, group: 'Render' },
      { key: 'exposure', label: 'Esposizione', type: 'range', min: 0.3, max: 4, step: 0.01, value: 1.3 },
      { key: 'gamma', label: 'Gamma', type: 'range', min: 0.2, max: 2.5, step: 0.01, value: 0.8 },
      { key: 'zoom', label: 'Zoom', type: 'range', min: 0.3, max: 2.5, step: 0.01, value: 0.95, rand: false },
      { key: 'look', label: 'Aspetto', type: 'select', options: ['bande', 'luce'], value: 'bande', group: 'Bold' },
      { key: 'levels', label: 'Colori', type: 'range', min: 2, max: 10, step: 1, value: 4 },
      { key: 'spread', label: 'Ingrossa (px)', type: 'range', min: 0, max: 24, step: 0.5, value: 3 },
      { key: 'outline', label: 'Contorno bande', type: 'range', min: 0, max: 10, step: 0.1, value: 2 },
      { key: 'lightInk', label: 'Inchiostro chiaro', type: 'bool', value: false },
    ],

    presets: {
      'Classic': { type: 'clifford', a: -1.4, b: 1.6, c: 1.0, d: 0.7 },
      'Silk': { type: 'clifford', a: 1.7, b: 1.7, c: 0.06, d: 1.2 },
      'Moth': { type: 'clifford', a: -1.7, b: 1.3, c: -0.1, d: -1.21 },
      'Nebula': { type: 'dejong', a: -2.24, b: 0.43, c: -0.65, d: -2.43 },
      'Smoke': { type: 'dejong', a: 2.01, b: -2.53, c: 1.61, d: -0.33 },
      'Lace': { type: 'svensson', a: 1.4, b: 1.56, c: 1.4, d: -2.56 },
      'Classic luce': { type: 'clifford', a: -1.4, b: 1.6, c: 1.0, d: 0.7, look: 'luce' },
      'Sagoma': { type: 'clifford', a: 1.7, b: 1.7, c: 0.06, d: 1.2, levels: 2, spread: 6, outline: 0, exposure: 2.5 },
      'Topografia': { type: 'dejong', a: -2.24, b: 0.43, c: -0.65, d: -2.43, levels: 6, spread: 8, outline: 3 },
    },

    randomize(cur) {
      const r = () => Math.round((Math.random() * 6 - 3) * 1000) / 1000;
      let best = null, bestScore = -1;
      for (let t = 0; t < 300; t++) {
        const k = { a: r(), b: r(), c: r(), d: r() };
        const sc = coverage(cur.type, k);
        if (sc > 0.16 && sc < 0.75) return k;
        if (sc > bestScore) { bestScore = sc; best = k; }
      }
      return best;
    },

    setup(env) {
      const { w, h, ctx } = env;
      return {
        hist: new Float32Array(w * h),
        img: ctx.createImageData(w, h),
        grid: {},
        tab: new Uint8Array(1024),
        pt: { x: 0.1, y: 0.1 },
      };
    },

    draw(env, s) {
      const { w, h, p, time, ctx, lut } = env;
      const f = FORMULAS[p.type] || FORMULAS.clifford;
      const dr = p.drift;
      let a, b, c, d;
      if (env.loop) {
        // frequenze armoniche intere → ciclo perfetto sulla durata del loop
        const C = Math.max(1, Math.round((p.speed * env.L) / env.fps / Math.PI));
        const th = Math.PI * 2 * env.phase * C;
        a = p.a + dr * Math.sin(th);
        b = p.b + dr * Math.sin(2 * th + 1.7);
        c = p.c + dr * Math.sin(th + 3.1);
        d = p.d + dr * Math.sin(3 * th + 4.2);
      } else {
        const tt = time * p.speed;
        a = p.a + dr * Math.sin(tt * 1.0);
        b = p.b + dr * Math.sin(tt * 1.31 + 1.7);
        c = p.c + dr * Math.sin(tt * 0.73 + 3.1);
        d = p.d + dr * Math.sin(tt * 1.13 + 4.2);
      }

      const hist = s.hist;
      if (p.persist <= 0) hist.fill(0);

      const [rx, ry] = f.bounds(a, b, c, d);
      const sc = Math.min(w / (2 * rx), h / (2 * ry)) * p.zoom * 0.94;
      const cx = w / 2, cy = h / 2;
      const pt = s.pt;
      const rs = env.px || 1;
      const n = (p.points * 1000 * rs * rs) | 0;
      const step = f.step;

      for (let i = 0; i < n; i++) {
        step(pt, a, b, c, d);
        const px = (cx + pt.x * sc) | 0;
        const py = (cy + pt.y * sc) | 0;
        if (px >= 0 && py >= 0 && px < w && py < h) hist[py * w + px] += 1;
      }
      if (!isFinite(pt.x) || !isFinite(pt.y)) { pt.x = 0.1; pt.y = 0.1; }

      // tone mapping logaritmico → indice LUT (il decadimento è applicato
      // qui, nella stessa passata: il frame successivo parte già attenuato)
      let max = 0;
      for (let i = 0; i < hist.length; i++) if (hist[i] > max) max = hist[i];
      const decay = p.persist > 0 ? p.persist : 0;
      const lm = Math.log(1 + max) || 1;
      const tab = s.tab;
      for (let q = 0; q < 1024; q++) {
        const v = Math.pow(q / 1023, p.gamma) * p.exposure;
        tab[q] = v >= 1 ? 255 : (v * 255) | 0;
      }
      const k = 1023 / lm;
      if (p.look !== 'luce') {
        // bold: valore tonale → (ingrossato) → poche fasce piatte con contorno.
        // Si lavora a metà risoluzione (massimo dei 2×2): il render "bands"
        // interpola e riporta i bordi lisci a piena risoluzione.
        const ds = w >= 400 ? 2 : 1;
        const vw = Math.ceil(w / ds), vh = Math.ceil(h / ds);
        if (!s.V || s.V.length !== vw * vh) { s.V = new Float32Array(vw * vh); s.T = new Float32Array(vw * vh); }
        const V = s.V;
        V.fill(0);
        for (let y = 0; y < h; y++) {
          const o = y * w, vo = ((y / ds) | 0) * vw;
          for (let x = 0; x < w; x++) {
            const i = o + x;
            const hv = hist[i];
            if (hv < 0.02) { hist[i] = 0; continue; }
            hist[i] = hv * decay;
            let q = (Math.log(1 + hv) * k) | 0;
            if (q > 1023) q = 1023;
            const v = tab[q] / 255;
            const j = vo + ((x / ds) | 0);
            if (v > V[j]) V[j] = v;
          }
        }
        const r = (p.spread * rs) / ds;
        if (r >= 0.5) {
          MJ.CA1D.blur(V, vw, vh, r, 2, s.T);
          // la sfocatura abbassa i picchi: si rinormalizza sul massimo
          let mx = 0;
          for (let i = 0; i < V.length; i++) if (V[i] > mx) mx = V[i];
          const g = mx > 0 ? Math.min(6, 1 / mx) : 1;
          for (let i = 0; i < V.length; i++) V[i] *= g;
        }
        for (let i = 0; i < V.length; i++) if (V[i] > 0.9999) V[i] = 0.9999;
        MJ.Grid.draw(env, s.grid, V, vw, vh, { view: 'bands', levels: p.levels, outline: p.outline, lightInk: p.lightInk, colorOffset: 0, cycle: 0 });
        return;
      }
      const px32 = new Uint32Array(s.img.data.buffer);
      const lut32 = lut.u32;
      const bg = lut32[0];
      for (let i = 0; i < hist.length; i++) {
        const hv = hist[i];
        if (hv < 0.02) { px32[i] = bg; hist[i] = 0; continue; }
        hist[i] = hv * decay;
        let q = (Math.log(1 + hv) * k) | 0;
        if (q > 1023) q = 1023;
        px32[i] = lut32[tab[q]];
      }
      ctx.putImageData(s.img, 0, 0);
    },
  });
})();
