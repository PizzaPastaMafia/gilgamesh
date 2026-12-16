/* ==========================================================================
   WAVE CELLS
   Sovrapposizione di n onde piane con direzioni equispaziate:
       S(x,y) = Σ cos(k·(x cos θᵢ + y sin θᵢ) + φᵢ),   θᵢ = π·i/n
   Ne emergono celle, stelle e, per n = 5 o 7, simmetrie da quasicristallo.
   Animazione perfettamente periodica: fase delle onde (tutte insieme,
   alternate o "a vortice") oppure rotazione di π/n per loop (stessa figura).
   ========================================================================== */
(() => {
  'use strict';

  const TAU = Math.PI * 2;

  MJ.register({
    id: 'wave-cells',
    seeded: false, // deterministico: le varianti 'seed' variano i parametri
    name: 'Ninurta',
    category: 'Pattern Matematici',
    mode: 'WAVE CELLS MODE',
    description: "Dio della guerra, dell'agricoltura e della forza, era conosciuto come un valoroso guerriero che combatteva contro mostri e creature pericolose. Armato delle sue potenti armi divine, proteggeva l'ordine del mondo e aiutava gli uomini a ottenere raccolti abbondanti.",
    thumbFrames: 1,
    loop: 'native',

    params: [
      { key: 'n', label: 'Numero di onde', type: 'range', min: 2, max: 11, step: 1, value: 5, group: 'Onde' },
      { key: 'freq', label: 'Frequenza', type: 'range', min: 2, max: 120, step: 0.1, value: 28 },
      { key: 'phase', label: 'Fase', type: 'range', min: 0, max: 1, step: 0.001, value: 0 },
      { key: 'fn', label: 'Funzione', type: 'select', options: ['somma', 'assoluto', 'quadrato', 'modulo', 'prodotto'], value: 'somma' },
      { key: 'mod', label: 'Modulo (funz. modulo)', type: 'range', min: 0.1, max: 4, step: 0.01, value: 1 },
      { key: 'motion', label: 'Moto', type: 'select', options: ['fase comune', 'fasi alternate', 'vortice', 'rotazione'], value: 'fase comune', group: 'Animazione' },
      { key: 'cycles', label: 'Cicli per loop', type: 'range', min: 0, max: 8, step: 1, value: 1 },
      { key: 'rotate', label: 'Rotazione', type: 'range', min: -180, max: 180, step: 0.1, value: 0, group: 'Inquadratura' },
      { key: 'cx', label: 'Centro x', type: 'range', min: -1, max: 1, step: 0.001, value: 0 },
      { key: 'cy', label: 'Centro y', type: 'range', min: -1, max: 1, step: 0.001, value: 0 },
      { key: 'cells', label: 'Risoluzione', type: 'range', min: 24, max: 600, step: 1, value: 320, rand: false },
      ...MJ.Grid.params({ view: 'bands', levels: 4, outline: 2 }),
    ],

    presets: {
      'Quasicristallo 5': { n: 5, freq: 28, fn: 'somma', view: 'bands', levels: 4, motion: 'fase comune' },
      'Quasicristallo 7': { n: 7, freq: 34, fn: 'somma', view: 'bands', levels: 3, outline: 3, motion: 'vortice' },
      'Esagoni': { n: 3, freq: 22, fn: 'somma', view: 'cells', levels: 4, cells: 90, gap: 0.08, motion: 'fasi alternate' },
      'Scacchi': { n: 2, freq: 18, fn: 'prodotto', view: 'cells', levels: 2, cells: 72, motion: 'fase comune' },
      'Rosone': { n: 8, freq: 40, fn: 'assoluto', view: 'smooth', motion: 'rotazione' },
      'Puntinato': { n: 6, freq: 20, fn: 'somma', view: 'halftone', levels: 5, cells: 110, motion: 'vortice' },
      'Frange': { n: 4, freq: 16, fn: 'modulo', mod: 0.7, view: 'bands', levels: 3, outline: 2 },
    },

    setup() {
      return { grid: {} };
    },

    draw(env, s) {
      const { p, w, h, frame, L } = env;
      const gw = p.cells | 0;
      const gh = MJ.Grid.rowsFor(gw, w, h);
      const N = gw * gh;
      if (!s.vals || s.vals.length !== N) s.vals = new Float32Array(N);
      if (!s.acc || s.acc.length !== N) s.acc = new Float32Array(N);
      const vals = s.vals, acc = s.acc;
      const n = p.n | 0;
      const ph = ((frame % L) / L) * TAU * (p.cycles | 0);
      const rot0 = (p.rotate * Math.PI) / 180 + (p.motion === 'rotazione' ? (ph / TAU) * (Math.PI / n) : 0);
      const k = (Math.PI * p.freq) / Math.min(gw, gh); // freq/2 lunghezze d'onda sul lato corto
      const ox = (gw - 1) / 2 + p.cx * gw / 2, oy = (gh - 1) / 2 + p.cy * gh / 2;
      const prod = p.fn === 'prodotto';
      acc.fill(prod ? 1 : 0);

      // separabile: cos(ax + by + φ) = cos(ax)cos(by+φ) − sin(ax)sin(by+φ)
      const cxs = new Float32Array(gw), sxs = new Float32Array(gw);
      const cys = new Float32Array(gh), sys = new Float32Array(gh);
      for (let i = 0; i < n; i++) {
        const th = rot0 + (Math.PI * i) / n;
        const a = k * Math.cos(th), b = k * Math.sin(th);
        let phi = p.phase * TAU;
        switch (p.motion) {
          case 'fase comune': phi += ph; break;
          case 'fasi alternate': phi += i & 1 ? -ph : ph; break;
          case 'vortice': phi += ph * (1 + (i % 3)); break;
        }
        for (let x = 0; x < gw; x++) { const v = a * (x - ox); cxs[x] = Math.cos(v); sxs[x] = Math.sin(v); }
        for (let y = 0; y < gh; y++) { const v = b * (y - oy) + phi; cys[y] = Math.cos(v); sys[y] = Math.sin(v); }
        for (let y = 0; y < gh; y++) {
          const o = y * gw, cy = cys[y], sy = sys[y];
          if (prod) for (let x = 0; x < gw; x++) acc[o + x] *= cxs[x] * cy - sxs[x] * sy;
          else for (let x = 0; x < gw; x++) acc[o + x] += cxs[x] * cy - sxs[x] * sy;
        }
      }

      const fn = p.fn, m = p.mod;
      for (let i = 0; i < N; i++) {
        const S = prod ? acc[i] : acc[i] / n; // in [-1, 1]
        let v;
        switch (fn) {
          case 'assoluto': v = Math.abs(S); break;
          case 'quadrato': v = S * S; break;
          case 'modulo': { const q = (S * n) / m; v = q - Math.floor(q); break; }
          case 'prodotto': v = (S + 1) / 2; break;
          default: v = (S + 1) / 2;
        }
        vals[i] = v >= 1 ? 0.9999 : v < 0 ? 0 : v;
      }
      MJ.Grid.draw(env, s.grid, vals, gw, gh, p);
    },
  });
})();
