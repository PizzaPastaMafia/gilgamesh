/* ==========================================================================
   CONTINUOUS CA
   Automa cellulare 1D a valori continui in [0,1):
       nuovo = frac( F(media del vicinato) + c )
   Ogni frame ricalcola l'intero diagramma spazio-tempo (righe = tempo)
   con una costante c che oscilla periodicamente → loop perfetto.
   Le viste "bands" e "smooth" corrispondono a curve di livello e densità.
   ========================================================================== */
(() => {
  'use strict';

  const TAU = Math.PI * 2;

  MJ.register({
    id: 'continuous-ca',
    name: 'Nergal',
    category: 'Automi Cellulari',
    mode: 'CONTINUOUS CA MODE',
    description: "Impavido dio della guerra, delle pestilenze e della morte. Con la sua natura impetuosa e distruttiva, governava gli inferi al fianco di Ereshkigal. Secondo la tradizione mitologica, divenne suo marito dopo averla incontrata nel regno oscuro dei morti.",
    thumbFrames: 1,
    loop: 'native',

    params: [
      { key: 'fn', label: 'Funzione F', type: 'select', options: ['media', 'a · media', 'media²', 'sin(π·media)', 'somma'], value: 'media', group: 'Regola' },
      { key: 'c', label: 'Costante c', type: 'range', min: 0, max: 1, step: 0.001, value: 0.2 },
      { key: 'mult', label: 'Moltiplicatore a', type: 'range', min: 0.1, max: 4, step: 0.001, value: 1.5 },
      { key: 'radius', label: 'Raggio vicinato', type: 'range', min: 1, max: 4, step: 1, value: 1 },
      { key: 'init', label: 'Condizione iniziale', type: 'select', options: ['sinc', 'seno', 'rumore', 'gradino', 'una cella', 'gauss'], value: 'sinc', group: 'Spazio' },
      { key: 'initScale', label: 'Scala iniziale', type: 'range', min: 0.05, max: 4, step: 0.01, value: 1 },
      { key: 'cells', label: 'Celle', type: 'range', min: 10, max: 400, step: 1, value: 60, rand: false },
      { key: 'drift', label: 'Oscillazione di c', type: 'range', min: 0, max: 0.5, step: 0.001, value: 0.01, group: 'Animazione' },
      { key: 'cycles', label: 'Cicli per loop', type: 'range', min: 1, max: 8, step: 1, value: 1 },
      { key: 'scroll', label: 'Scorrimento iniziale', type: 'range', min: 0, max: 8, step: 1, value: 0 },
      ...MJ.Grid.params({ view: 'cells', levels: 4, gap: 0, outline: 2 }),
    ],

    presets: {
      'Sinc': { fn: 'media', c: 0.2, init: 'sinc', cells: 60, levels: 4 },
      'Contorni': { fn: 'media', c: 0.2, init: 'sinc', cells: 80, view: 'bands', levels: 5, outline: 3 },
      'Densità': { fn: 'a · media', mult: 1.3, c: 0.11, init: 'seno', initScale: 0.4, cells: 120, view: 'smooth' },
      'Ventaglio': { fn: 'somma', radius: 1, c: 0.05, init: 'una cella', cells: 101, levels: 3, gap: 0.08 },
      'Rumore fuso': { fn: 'sin(π·media)', c: 0.37, init: 'rumore', cells: 140, levels: 4, view: 'bands' },
      'Gradino': { fn: 'media²', c: 0.29, radius: 2, init: 'gradino', cells: 90, levels: 7, view: 'dots', gap: 0.05 },
    },

    setup(env) {
      return { grid: {}, seed: (env.rng() * 1e9) | 0 };
    },

    draw(env, s) {
      const { p, w, h, frame, L } = env;
      const gw = p.cells | 0;
      const gh = MJ.Grid.rowsFor(gw, w, h);
      const N = gw * gh;
      if (!s.vals || s.vals.length !== N) s.vals = new Float32Array(N);
      if (!s.row || s.row.length !== gw) { s.row = new Float64Array(gw); s.nxt = new Float64Array(gw); }
      const vals = s.vals;
      let row = s.row, nxt = s.nxt;

      // condizione iniziale
      const half = Math.floor(gw / 2);
      const sc = p.initScale;
      const shift = (p.scroll | 0) ? Math.floor(((frame % L) / L) * (p.scroll | 0) * gw) : 0;
      for (let i = 0; i < gw; i++) {
        const x = (((i + shift) % gw) - half) * sc;
        let v;
        switch (p.init) {
          case 'seno': v = (1 + Math.sin(x)) / 2; break;
          case 'rumore': v = MJ.hash(i, 3, s.seed) < 0.5 ? 0 : 1; break;
          case 'gradino': v = x >= 0 ? 1 : 0; break;
          case 'una cella': v = Math.abs(x) < sc * 0.5 ? 1 : 0; break;
          case 'gauss': v = Math.exp(-(x * x) / 8); break;
          default: v = 0.1 + (x === 0 ? 1 : Math.sin(x) / x) / 2;
        }
        row[i] = v;
      }

      const c = p.c + p.drift * Math.sin(((frame % L) / L) * TAU * (p.cycles | 0));
      const r = p.radius | 0, span = 2 * r + 1;
      const fn = p.fn, a = p.mult;
      for (let j = 0; j < gh; j++) {
        const o = j * gw;
        for (let i = 0; i < gw; i++) {
          let v = row[i] % 1;
          if (v < 0) v += 1;
          vals[o + i] = v;
        }
        if (j === gh - 1) break;
        for (let i = 0; i < gw; i++) {
          let sum = 0;
          for (let d = -r; d <= r; d++) {
            let k = i + d;
            if (k < 0) k += gw; else if (k >= gw) k -= gw;
            sum += row[k];
          }
          const m = sum / span;
          let f;
          switch (fn) {
            case 'a · media': f = a * m; break;
            case 'media²': f = m * m; break;
            case 'sin(π·media)': f = Math.sin(Math.PI * m); break;
            case 'somma': f = sum; break;
            default: f = m;
          }
          f += c;
          f -= Math.floor(f);
          nxt[i] = f;
        }
        const t = row; row = nxt; nxt = t;
      }
      s.row = row; s.nxt = nxt;
      MJ.Grid.draw(env, s.grid, vals, gw, gh, p);
    },
  });
})();
