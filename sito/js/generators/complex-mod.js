/* ==========================================================================
   COMPLEX MOD
   Ogni cella è un punto z = x + iy del piano complesso. Si applica una
   funzione f(z) (potenze, inverse, seno…), se ne prende una componente
   (reale, immaginaria, modulo, argomento) e la si riduce modulo m.
   Il risultato quantizzato in pochi colori dà pattern simmetrici netti.
   Animazione: la costante c orbita su un cerchio e lo zoom pulsa,
   entrambi periodici sulla durata del loop.
   ========================================================================== */
(() => {
  'use strict';

  const TAU = Math.PI * 2;

  MJ.register({
    id: 'complex-mod',
    seeded: false, // deterministico: le varianti 'seed' variano i parametri
    name: 'Anu',
    category: 'Pattern Matematici',
    mode: 'COMPLEX MOD MODE',
    description: "Era il dio del cielo e il padre degli dei nella mitologia mesopotamica. Considerato una delle divinità più antiche e potenti, rappresentava l'autorità suprema e il potere celeste. La sua dimora si trovava nei cieli più alti, lontano dal mondo degli uomini.",
    thumbFrames: 2,
    loop: 'native',

    params: [
      { key: 'func', label: 'Funzione', type: 'select', options: ['zⁿ', '1/zⁿ', 'zⁿ + 1/zⁿ', 'zⁿ − z', 'sin(zⁿ)', 'zⁿ · z̄'], value: '1/zⁿ', group: 'Funzione' },
      { key: 'power', label: 'Potenza n', type: 'range', min: 1, max: 8, step: 1, value: 3 },
      { key: 'part', label: 'Componente', type: 'select', options: ['reale', 'immaginaria', 'modulo', 'argomento', 're × im'], value: 'reale' },
      { key: 'mod', label: 'Modulo m', type: 'range', min: 0.05, max: 8, step: 0.01, value: 2 },
      { key: 'cRe', label: 'Costante c (re)', type: 'range', min: -2, max: 2, step: 0.001, value: 0 },
      { key: 'cIm', label: 'Costante c (im)', type: 'range', min: -2, max: 2, step: 0.001, value: 0 },
      { key: 'range', label: 'Estensione piano', type: 'range', min: 0.1, max: 8, step: 0.01, value: 1.2, group: 'Inquadratura' },
      { key: 'cx', label: 'Centro x', type: 'range', min: -3, max: 3, step: 0.001, value: 0 },
      { key: 'cy', label: 'Centro y', type: 'range', min: -3, max: 3, step: 0.001, value: 0 },
      { key: 'rotate', label: 'Rotazione', type: 'range', min: -180, max: 180, step: 0.1, value: 90 },
      { key: 'cells', label: 'Celle (larghezza)', type: 'range', min: 16, max: 600, step: 1, value: 180, rand: false },
      { key: 'orbit', label: 'Orbita di c', type: 'range', min: 0, max: 1, step: 0.001, value: 0.15, group: 'Animazione' },
      { key: 'orbitCycles', label: 'Giri per loop', type: 'range', min: 0, max: 8, step: 1, value: 1 },
      { key: 'pulse', label: 'Pulsazione zoom', type: 'range', min: 0, max: 0.8, step: 0.001, value: 0.08 },
      ...MJ.Grid.params({ view: 'cells', levels: 4, outline: 0 }),
    ],

    presets: {
      'Lobi': { func: '1/zⁿ', power: 3, part: 'reale', mod: 2, range: 1.2, levels: 4 },
      'Rosone': { func: 'zⁿ + 1/zⁿ', power: 5, part: 'modulo', mod: 3, range: 1.15, levels: 3, view: 'bands', outline: 3 },
      'Frange': { func: 'zⁿ', power: 2, part: 'modulo', mod: 0.5, range: 3, levels: 2, cells: 220 },
      'Ventaglio': { func: 'zⁿ', power: 4, part: 'argomento', mod: 0.5, range: 2, levels: 4, cells: 120 },
      'Onde': { func: 'sin(zⁿ)', power: 2, part: 'reale', mod: 1, range: 2.4, levels: 3, view: 'bands', outline: 3 },
      'Tessuto': { func: 'zⁿ · z̄', power: 3, part: 're × im', mod: 1.5, range: 1.4, levels: 4, view: 'dots', gap: 0.1, cells: 90 },
    },

    setup(env) {
      return { grid: {} };
    },

    draw(env, s) {
      const { w, h, p, frame, L } = env;
      const gw = p.cells | 0;
      const gh = MJ.Grid.rowsFor(gw, w, h);
      const N = gw * gh;
      if (!s.vals || s.vals.length !== N) s.vals = new Float32Array(N);
      const vals = s.vals;

      const ph = (frame / L) * TAU;
      const oc = p.orbitCycles | 0;
      const cr = p.cRe + p.orbit * Math.cos(ph * oc);
      const ci = p.cIm + p.orbit * Math.sin(ph * oc);
      const range = p.range * (1 + p.pulse * Math.sin(ph));
      const n = p.power | 0;
      const m = p.mod;
      const rot = (p.rotate * Math.PI) / 180;
      const cr0 = Math.cos(rot), sr0 = Math.sin(rot);
      const scale = (2 * range) / Math.min(gw, gh);
      const fn = p.func, part = p.part;

      for (let j = 0; j < gh; j++) {
        const yy = (j - (gh - 1) / 2) * scale;
        for (let i = 0; i < gw; i++) {
          const xx = (i - (gw - 1) / 2) * scale;
          const x = xx * cr0 - yy * sr0 + p.cx;
          const y = xx * sr0 + yy * cr0 + p.cy;
          const r = Math.hypot(x, y);
          const th = Math.atan2(y, x);
          let re, im;
          const rn = Math.pow(r, n);
          switch (fn) {
            case 'zⁿ': re = rn * Math.cos(n * th); im = rn * Math.sin(n * th); break;
            case '1/zⁿ': {
              const q = r > 1e-9 ? 1 / rn : 1e9;
              re = q * Math.cos(-n * th); im = q * Math.sin(-n * th); break;
            }
            case 'zⁿ + 1/zⁿ': {
              const q = r > 1e-9 ? 1 / rn : 1e9;
              re = rn * Math.cos(n * th) + q * Math.cos(-n * th);
              im = rn * Math.sin(n * th) + q * Math.sin(-n * th); break;
            }
            case 'zⁿ − z': re = rn * Math.cos(n * th) - x; im = rn * Math.sin(n * th) - y; break;
            case 'sin(zⁿ)': {
              const a = rn * Math.cos(n * th), b = rn * Math.sin(n * th);
              const bb = Math.min(20, Math.max(-20, b));
              re = Math.sin(a) * Math.cosh(bb); im = Math.cos(a) * Math.sinh(bb); break;
            }
            default: { // zⁿ · z̄
              const a = rn * Math.cos(n * th), b = rn * Math.sin(n * th);
              re = a * x + b * y; im = b * x - a * y;
            }
          }
          re += cr; im += ci;
          let q;
          switch (part) {
            case 'immaginaria': q = im; break;
            case 'modulo': q = Math.hypot(re, im); break;
            case 'argomento': q = (Math.atan2(im, re) + Math.PI) / TAU; break; // 1 giro = 1 unità
            case 're × im': q = re * im; break;
            default: q = re;
          }
          if (!isFinite(q)) q = 0;
          let v = (q % m) / m;
          if (v < 0) v += 1;
          vals[j * gw + i] = v;
        }
      }
      MJ.Grid.draw(env, s.grid, vals, gw, gh, p);
    },
  });
})();
