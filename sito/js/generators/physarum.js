/* ==========================================================================
   PHYSARUM
   Modello ad agenti della muffa mucillaginosa (alla Jeff Jones):
   ogni agente annusa la traccia con tre sensori (sinistra, avanti, destra),
   ruota verso il più forte, avanza e deposita. La traccia diffonde (3×3)
   ed evapora. Ne nascono reti di vene che si riorganizzano di continuo.
   La traccia, compressa con 1 − e^(−k·t), passa al Grid renderer:
   vene a bande di colore piatto.
   ========================================================================== */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;

  MJ.register({
    id: 'physarum',
    name: 'Etana',
    category: 'Particelle',
    mode: 'PHYSARUM MODE',
    description: "Leggendario re della città di Kish, ricordato per il suo desiderio di raggiungere i cieli e ottenere una pianta in grado di garantirgli un erede. Durante il suo viaggio, fu trasportato in alto da un’aquila, in un’avventura che fa da ponte tra il mondo degli uomini e quello degli dei.",
    thumbFrames: 140,
    loop: 'crossfade',

    params: [
      { key: 'agents', label: 'Agenti (migliaia)', type: 'range', min: 2, max: 200, step: 1, value: 60, reset: true, rand: false, group: 'Agenti' },
      { key: 'sa', label: 'Angolo sensori', type: 'range', min: 5, max: 90, step: 0.5, value: 45 },
      { key: 'so', label: 'Distanza sensori', type: 'range', min: 1, max: 30, step: 0.1, value: 12 },
      { key: 'ra', label: 'Rotazione', type: 'range', min: 2, max: 90, step: 0.5, value: 22.5 },
      { key: 'speed', label: 'Passo', type: 'range', min: 0.2, max: 3, step: 0.01, value: 1 },
      { key: 'jitter', label: 'Casualità', type: 'range', min: 0, max: 1, step: 0.01, value: 0.1 },
      { key: 'deposit', label: 'Deposito', type: 'range', min: 0.1, max: 5, step: 0.01, value: 1 },
      { key: 'decay', label: 'Evaporazione', type: 'range', min: 0.01, max: 0.5, step: 0.001, value: 0.1, group: 'Traccia' },
      { key: 'diffuse', label: 'Diffusione', type: 'range', min: 0, max: 1, step: 0.01, value: 0.6 },
      { key: 'gain', label: 'Esposizione', type: 'range', min: 0.02, max: 2, step: 0.01, value: 0.25 },
      { key: 'steps', label: 'Passi per frame', type: 'range', min: 1, max: 4, step: 1, value: 2, rand: false },
      { key: 'cells', label: 'Risoluzione', type: 'range', min: 120, max: 540, step: 1, value: 320, reset: true, rand: false, group: 'Griglia' },
      { key: 'init', label: 'Disposizione iniziale', type: 'select', options: ['disco verso il centro', 'casuale', 'anello', 'punto', 'testo / logo'], value: 'casuale', reset: true },
      ...MJ.Grid.params({ view: 'bands', levels: 4, outline: 1.5 }),
      ...MJ.pingpongParams(),
    ],

    presets: {
      'Rete': { sa: 45, so: 12, ra: 22.5, decay: 0.1, init: 'casuale', levels: 4 },
      'Implosione': { sa: 30, so: 9, ra: 40, decay: 0.1, init: 'disco verso il centro', levels: 4 },
      'Vene': { sa: 22.5, so: 14, ra: 22.5, decay: 0.05, deposit: 1.5, gain: 0.15, levels: 5, view: 'bands', outline: 2 },
      'Cellule': { sa: 45, so: 20, ra: 45, decay: 0.2, diffuse: 0.9, gain: 0.35, init: 'casuale', levels: 3 },
      'Anelli': { sa: 60, so: 6, ra: 60, decay: 0.15, init: 'anello', levels: 4, view: 'smooth' },
      'Fulmine': { sa: 12, so: 24, ra: 8, speed: 1.6, decay: 0.08, init: 'punto', agents: 40, levels: 3 },
      'Trama': { sa: 35, so: 10, ra: 35, decay: 0.12, cells: 160, agents: 30, init: 'casuale', gain: 0.4, levels: 4, view: 'cells', gap: 0.12 },
    },

    setup(env) {
      const { p, w, h, rng } = env;
      const gw = p.cells | 0;
      const gh = MJ.Grid.rowsFor(gw, w, h);
      const n = Math.round(p.agents * 1000);
      const ax = new Float32Array(n), ay = new Float32Array(n), ah = new Float32Array(n);
      const cx = gw / 2, cy = gh / 2, R = Math.min(gw, gh) * 0.4;
      const shp = p.init === 'testo / logo' && MJ.shape && MJ.shape.ready() ? MJ.shape.sample(gw, gh) : null;
      for (let i = 0; i < n; i++) {
        let x, y, a;
        switch (shp ? 'forma' : p.init) {
          case 'forma': {
            // tentativi a caso finché il punto cade dentro la forma
            for (let t = 0; t < 40; t++) { x = rng() * gw; y = rng() * gh; if (shp[(y | 0) * gw + (x | 0)] > 0.5) break; }
            a = rng() * TAU; break;
          }
          case 'casuale':
            x = rng() * gw; y = rng() * gh; a = rng() * TAU; break;
          case 'anello': {
            const t = rng() * TAU, r = R * (0.9 + rng() * 0.1);
            x = cx + Math.cos(t) * r; y = cy + Math.sin(t) * r; a = t + Math.PI / 2; break;
          }
          case 'punto': {
            const t = rng() * TAU, r = rng() * 3;
            x = cx + Math.cos(t) * r; y = cy + Math.sin(t) * r; a = t; break;
          }
          default: {
            const t = rng() * TAU, r = R * Math.sqrt(rng());
            x = cx + Math.cos(t) * r; y = cy + Math.sin(t) * r; a = t + Math.PI; // rivolti al centro
          }
        }
        ax[i] = x; ay[i] = y; ah[i] = a;
      }
      return {
        gw, gh, n, ax, ay, ah,
        T: new Float32Array(gw * gh), T2: new Float32Array(gw * gh),
        vals: new Float32Array(gw * gh), grid: {},
      };
    },

    draw(env, s) {
      const { p, rng } = env;
      const { gw, gh, n, ax, ay, ah } = s;
      const sa = p.sa * DEG, ra = p.ra * DEG, so = p.so, sp = p.speed, dep = p.deposit, jit = p.jitter;
      const sense = (T, x, y) => {
        let xi = Math.floor(x) % gw, yi = Math.floor(y) % gh;
        if (xi < 0) xi += gw;
        if (yi < 0) yi += gh;
        return T[yi * gw + xi];
      };
      for (let st = 0; st < (p.steps | 0); st++) {
        const T = s.T;
        for (let i = 0; i < n; i++) {
          const x = ax[i], y = ay[i], a = ah[i];
          const f = sense(T, x + Math.cos(a) * so, y + Math.sin(a) * so);
          const l = sense(T, x + Math.cos(a - sa) * so, y + Math.sin(a - sa) * so);
          const r = sense(T, x + Math.cos(a + sa) * so, y + Math.sin(a + sa) * so);
          let na = a;
          if (f >= l && f >= r) { /* dritto */ } else if (f < l && f < r) na += (rng() < 0.5 ? -1 : 1) * ra;
          else if (l > r) na -= ra;
          else na += ra;
          if (jit > 0) na += (rng() - 0.5) * jit * ra;
          let nx = x + Math.cos(na) * sp, ny = y + Math.sin(na) * sp;
          if (nx < 0) nx += gw; else if (nx >= gw) nx -= gw;
          if (ny < 0) ny += gh; else if (ny >= gh) ny -= gh;
          ax[i] = nx; ay[i] = ny; ah[i] = na;
          T[((ny | 0) % gh) * gw + ((nx | 0) % gw)] += dep;
        }
        // diffusione 3×3 + evaporazione (toroidale)
        const T2 = s.T2, kd = p.diffuse, keep = 1 - p.decay;
        for (let y = 0; y < gh; y++) {
          const ym = (y === 0 ? gh - 1 : y - 1) * gw, y0 = y * gw, yp = (y === gh - 1 ? 0 : y + 1) * gw;
          for (let x = 0; x < gw; x++) {
            const xm = x === 0 ? gw - 1 : x - 1, xp = x === gw - 1 ? 0 : x + 1;
            const avg = (T[ym + xm] + T[ym + x] + T[ym + xp] + T[y0 + xm] + T[y0 + x] + T[y0 + xp] + T[yp + xm] + T[yp + x] + T[yp + xp]) / 9;
            T2[y0 + x] = (T[y0 + x] + (avg - T[y0 + x]) * kd) * keep;
          }
        }
        s.T = T2; s.T2 = T;
      }
      const T = s.T, vals = s.vals, k = p.gain;
      for (let i = 0; i < T.length; i++) {
        const v = 1 - Math.exp(-T[i] * k);
        vals[i] = v > 0.999 ? 0.999 : v;
      }
      MJ.Grid.draw(env, s.grid, vals, gw, gh, p);
    },
  });
})();
