/* ==========================================================================
   LENIA
   Automa cellulare continuo: stato A ∈ [0,1], vicinato pesato da un nucleo
   ad anelli lisci di raggio R, crescita gaussiana:
       U = K * A                     (convoluzione)
       G(U) = 2·exp(−(U−μ)² / 2σ²) − 1
       A ← clamp(A + dt·G(U))
   Con μ, σ piccoli nascono "creature" morbide che nuotano; con σ più ampio
   labirinti e bolle. La convoluzione usa una lista sparsa di offset del
   nucleo (solo i pesi non nulli) su un toro.
   Se la popolazione si estingue, nuove macchie vengono seminate.
   ========================================================================== */
(() => {
  'use strict';

  MJ.register({
    id: 'lenia',
    name: 'Atrahasis',
    category: 'Automi Cellulari',
    mode: 'LENIA MODE',
    description: "L’uomo scelto dagli dei per sopravvivere a un terribile diluvio destinato a distruggere l’umanità. Avvertito in segreto da Enki, costruì un’arca per salvare se stesso e tutte le creature viventi. La sua storia rappresenta la speranza di una rinascita dopo una grande distruzione.",
    thumbFrames: 160,
    loop: 'crossfade',

    params: [
      { key: 'R', label: 'Raggio nucleo', type: 'range', min: 4, max: 18, step: 1, value: 10, reset: true, group: 'Nucleo' },
      { key: 'rings', label: 'Anelli', type: 'select', options: ['1', '2 (1 · ½)', '3 (½ · 1 · ⅔)', '2 (⅓ · 1)'], value: '1', reset: true },
      { key: 'mu', label: 'Crescita μ', type: 'range', min: 0.05, max: 0.45, step: 0.0005, value: 0.16, group: 'Crescita' },
      { key: 'sigma', label: 'Ampiezza σ', type: 'range', min: 0.005, max: 0.1, step: 0.0005, value: 0.018 },
      { key: 'dt', label: 'Passo dt', type: 'range', min: 0.02, max: 0.5, step: 0.005, value: 0.1 },
      { key: 'steps', label: 'Passi per frame', type: 'range', min: 1, max: 6, step: 1, value: 2, rand: false },
      { key: 'cells', label: 'Celle', type: 'range', min: 48, max: 220, step: 1, value: 128, reset: true, rand: false, group: 'Griglia' },
      { key: 'init', label: 'Innesco', type: 'select', options: ['macchie', 'rumore', 'anello', 'testo / logo'], value: 'macchie', reset: true },
      { key: 'blobs', label: 'Macchie', type: 'range', min: 1, max: 40, step: 1, value: 12, reset: true },
      { key: 'reseed', label: 'Risemina se si estingue', type: 'bool', value: true },
      { key: 'gain', label: 'Esposizione', type: 'range', min: 0.5, max: 4, step: 0.01, value: 1.6, group: 'Render' },
      ...MJ.Grid.params({ view: 'bands', levels: 4, outline: 2 }),
      ...MJ.pingpongParams(),
    ],

    presets: {
      'Creature': { R: 10, rings: '1', mu: 0.16, sigma: 0.018, dt: 0.1, blobs: 14, levels: 4, gain: 1.8 },
      'Nuotatori': { R: 12, rings: '1', mu: 0.18, sigma: 0.022, dt: 0.1, blobs: 10, cells: 140, levels: 5, view: 'smooth', gain: 1.6 },
      'Labirinto': { R: 8, rings: '1', mu: 0.26, sigma: 0.036, dt: 0.12, init: 'rumore', levels: 3, view: 'bands', outline: 3 },
      'Bolle': { R: 9, rings: '2 (⅓ · 1)', mu: 0.22, sigma: 0.04, dt: 0.1, init: 'rumore', levels: 4, view: 'cells' },
      'Gemelli': { R: 12, rings: '3 (½ · 1 · ⅔)', mu: 0.26, sigma: 0.036, dt: 0.1, blobs: 10, levels: 5 },
      'Coralli': { R: 7, rings: '2 (1 · ½)', mu: 0.2, sigma: 0.03, dt: 0.15, init: 'anello', levels: 4, view: 'halftone' },
      'Pixel': { R: 6, rings: '1', mu: 0.16, sigma: 0.02, dt: 0.1, cells: 72, blobs: 8, levels: 3, view: 'cells', gap: 0.1, gain: 2 },
    },

    setup(env) {
      const { p, w, h, rng } = env;
      const gw = p.cells | 0;
      const gh = MJ.Grid.rowsFor(gw, w, h);
      const N = gw * gh;
      // nucleo: anelli a campana, normalizzato a somma 1
      const peaks = {
        '1': [1], '2 (1 · ½)': [1, 0.5], '3 (½ · 1 · ⅔)': [0.5, 1, 0.667], '2 (⅓ · 1)': [0.333, 1],
      }[p.rings] || [1];
      const R = p.R | 0;
      const off = [], wts = [];
      let sum = 0;
      for (let dy = -R; dy <= R; dy++) {
        for (let dx = -R; dx <= R; dx++) {
          const r = Math.hypot(dx, dy) / R;
          if (r >= 1 || r === 0) continue;
          const B = peaks.length;
          const br = B * r, k = Math.min(B - 1, Math.floor(br)), f = br - k;
          const bump = f > 0 && f < 1 ? Math.exp(4 - 1 / (f * (1 - f))) : 0;
          const wgt = peaks[k] * bump;
          if (wgt < 1e-4) continue;
          off.push(dx, dy); wts.push(wgt); sum += wgt;
        }
      }
      const s = {
        gw, gh, A: new Float32Array(N), U: new Float32Array(N),
        off: Int16Array.from(off), wts: Float32Array.from(wts.map((x) => x / sum)),
        grid: {}, vals: new Float32Array(N), R,
      };
      seed(s, p, rng, p.init);
      return s;
    },

    draw(env, s) {
      const { p, rng } = env;
      const { gw, gh, A, U, off, wts } = s;
      const N = gw * gh, nk = wts.length;
      const mu = p.mu, inv2s2 = 1 / (2 * p.sigma * p.sigma), dt = p.dt;
      for (let st = 0; st < (p.steps | 0); st++) {
        // convoluzione toroidale: righe/colonne con wrap precalcolato
        for (let y = 0; y < gh; y++) {
          for (let x = 0; x < gw; x++) {
            let u = 0;
            for (let k = 0, o = 0; k < nk; k++, o += 2) {
              let xx = x + off[o], yy = y + off[o + 1];
              if (xx < 0) xx += gw; else if (xx >= gw) xx -= gw;
              if (yy < 0) yy += gh; else if (yy >= gh) yy -= gh;
              u += A[yy * gw + xx] * wts[k];
            }
            U[y * gw + x] = u;
          }
        }
        let mass = 0;
        for (let i = 0; i < N; i++) {
          const d = U[i] - mu;
          let a = A[i] + dt * (2 * Math.exp(-d * d * inv2s2) - 1);
          a = a < 0 ? 0 : a > 1 ? 1 : a;
          A[i] = a;
          mass += a;
        }
        if (p.reseed && mass < N * 0.002) seed(s, p, rng, 'macchie');
      }
      const vals = s.vals;
      const g = p.gain;
      for (let i = 0; i < N; i++) { const v = A[i] * g; vals[i] = v > 0.999 ? 0.999 : v; }
      MJ.Grid.draw(env, s.grid, vals, gw, gh, p);
    },
  });

  function seed(s, p, rng, mode) {
    const { gw, gh, A, R } = s;
    if (mode === 'testo / logo' && MJ.shape && MJ.shape.ready()) {
      const m = MJ.shape.sample(gw, gh);
      for (let i = 0; i < A.length; i++) A[i] = m[i] > 0.5 ? rng() * 0.6 + 0.4 : 0;
      return;
    }
    if (mode === 'rumore') {
      for (let i = 0; i < A.length; i++) A[i] = rng() < 0.5 ? rng() : 0;
      return;
    }
    if (mode === 'anello') {
      const cx = gw / 2, cy = gh / 2, r0 = Math.min(gw, gh) * 0.3;
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
        const d = Math.abs(Math.hypot(x - cx, y - cy) - r0);
        A[y * gw + x] = d < R * 0.8 ? rng() * 0.9 + 0.1 : 0;
      }
      return;
    }
    // macchie di rumore grandi circa quanto il nucleo
    const n = p.blobs | 0, sz = Math.max(3, Math.round(R * 1.6));
    for (let b = 0; b < n; b++) {
      const bx = (rng() * gw) | 0, by = (rng() * gh) | 0;
      for (let y = 0; y < sz; y++) for (let x = 0; x < sz; x++) {
        const xx = (bx + x) % gw, yy = (by + y) % gh;
        const dx = x / sz - 0.5, dy = y / sz - 0.5;
        if (dx * dx + dy * dy < 0.25) A[yy * gw + xx] = rng();
      }
    }
  }
})();
