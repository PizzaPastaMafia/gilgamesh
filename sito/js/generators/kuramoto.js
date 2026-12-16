/* ==========================================================================
   KURAMOTO
   Reticolo di oscillatori di fase accoppiati ai vicini entro un raggio,
   con sfasamento α (modello di Kuramoto–Sakaguchi):
       dθᵢ/dt = ωᵢ + K/|V| · Σⱼ sin(θⱼ − θᵢ − α)
   Per α intermedi emergono spirali, onde e "chimere". La fase, presa in
   pochi livelli, diventa un campo di fasce piatte che ruotano.
   Ottimizzazione: Σ sin(θⱼ−θᵢ−α) = S·cos(θᵢ+α) − C·sin(θᵢ+α)
   con S = Σ sin θⱼ, C = Σ cos θⱼ.
   ========================================================================== */
(() => {
  'use strict';

  const TAU = Math.PI * 2;

  MJ.register({
    id: 'kuramoto',
    name: 'Inanna',
    category: 'Simulazione',
    mode: 'KURAMOTO MODE',
    description: "Dea dell’amore, della bellezza, della fertilità e della guerra; univa dolcezza e violenza, passione e potere. La sua discesa negli inferi, un viaggio oscuro dal quale cercò di tornare alla luce, viene raccontata ancora oggi.",
    thumbFrames: 120,
    loop: 'crossfade',

    params: [
      { key: 'radius', label: 'Raggio di accoppiamento', type: 'range', min: 1, max: 5, step: 0.1, value: 2, reset: true, group: 'Modello' },
      { key: 'alpha', label: 'Sfasamento α', type: 'range', min: 0, max: 1.57, step: 0.001, value: 0.65 },
      { key: 'coupling', label: 'Accoppiamento K', type: 'range', min: 0, max: 4, step: 0.01, value: 1.5 },
      { key: 'spread', label: 'Dispersione frequenze', type: 'range', min: 0, max: 1, step: 0.001, value: 0.05 },
      { key: 'omega', label: 'Frequenza media', type: 'range', min: -1, max: 1, step: 0.001, value: 0.2 },
      { key: 'init', label: 'Fasi iniziali', type: 'select', options: ['casuali', 'macchie', 'gradiente + rumore', 'testo / logo'], value: 'casuali', reset: true },
      { key: 'cells', label: 'Celle', type: 'range', min: 32, max: 240, step: 1, value: 128, reset: true, rand: false, group: 'Griglia' },
      { key: 'steps', label: 'Passi per frame', type: 'range', min: 1, max: 12, step: 1, value: 4, group: 'Animazione' },
      { key: 'dt', label: 'Passo dt', type: 'range', min: 0.02, max: 0.5, step: 0.01, value: 0.2 },
      ...MJ.Grid.params({ view: 'cells', levels: 5, gap: 0 }),
    ],

    presets: {
      'Spirali': { radius: 2, alpha: 0.65, coupling: 1.5, levels: 5 },
      'Onde': { radius: 3, alpha: 1.1, coupling: 1.2, spread: 0.02, levels: 4, view: 'bands', outline: 2 },
      'Chimere': { radius: 4, alpha: 1.45, coupling: 2, spread: 0.1, levels: 3, cells: 160 },
      'Sincronia': { radius: 2.5, alpha: 0.1, coupling: 2.5, spread: 0.2, init: 'macchie', levels: 6, view: 'smooth' },
      'Mosaico': { radius: 1.5, alpha: 0.9, coupling: 1, levels: 4, cells: 72, gap: 0.12, view: 'dots' },
    },

    setup(env) {
      const { p, w, h, rng, noise } = env;
      const gw = p.cells | 0;
      const gh = MJ.Grid.rowsFor(gw, w, h);
      const N = gw * gh;
      const th = new Float32Array(N), om = new Float32Array(N);
      const shp = p.init === 'testo / logo' && MJ.shape && MJ.shape.ready() ? MJ.shape.sample(gw, gh) : null;
      for (let i = 0; i < N; i++) {
        const x = i % gw, y = (i / gw) | 0;
        if (shp) th[i] = (shp[i] > 0.5 ? 0 : Math.PI) + (rng() - 0.5) * 0.4; // la forma in controfase
        else if (p.init === 'macchie') th[i] = (noise(x * 0.06, y * 0.06, 1.3) + 0.5) * TAU * 2;
        else if (p.init === 'gradiente + rumore') th[i] = (x / gw) * TAU * 2 + rng() * 1.5;
        else th[i] = rng() * TAU;
        om[i] = rng() * 2 - 1;
      }
      const r = p.radius, R = Math.ceil(r);
      const offs = [];
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        if ((dx || dy) && dx * dx + dy * dy <= r * r + 1e-9) offs.push(dx, dy);
      }
      return {
        gw, gh, th, om, offs: Int8Array.from(offs),
        sn: new Float32Array(N), cs: new Float32Array(N), grid: {}, vals: new Float32Array(N),
      };
    },

    draw(env, s) {
      const { p } = env;
      const { gw, gh, th, om, sn, cs, offs } = s;
      const N = gw * gh;
      const nb = offs.length / 2;
      const kk = p.coupling / Math.max(1, nb);
      const dt = p.dt, a = p.alpha;
      for (let st = 0; st < (p.steps | 0); st++) {
        for (let i = 0; i < N; i++) { sn[i] = Math.sin(th[i]); cs[i] = Math.cos(th[i]); }
        for (let y = 0; y < gh; y++) {
          for (let x = 0; x < gw; x++) {
            let S = 0, C = 0;
            for (let o = 0; o < offs.length; o += 2) {
              let xx = x + offs[o], yy = y + offs[o + 1];
              if (xx < 0) xx += gw; else if (xx >= gw) xx -= gw;
              if (yy < 0) yy += gh; else if (yy >= gh) yy -= gh;
              const j = yy * gw + xx;
              S += sn[j]; C += cs[j];
            }
            const i = y * gw + x;
            const ta = th[i] + a;
            let t = th[i] + dt * (p.omega + p.spread * om[i] + kk * (S * Math.cos(ta) - C * Math.sin(ta)));
            if (t > TAU) t -= TAU; else if (t < 0) t += TAU;
            th[i] = t;
          }
        }
      }
      const vals = s.vals;
      for (let i = 0; i < N; i++) { const v = th[i] / TAU; vals[i] = v >= 1 ? 0 : v; }
      MJ.Grid.draw(env, s.grid, vals, gw, gh, p);
    },
  });
})();
