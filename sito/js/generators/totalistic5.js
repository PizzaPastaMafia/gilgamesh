/* ==========================================================================
   TOTALISTIC 5
   Automa 2D a 2 stati, vicinato di von Neumann (cella + 4 vicini),
   regola "outer totalistic": il nuovo stato dipende dallo stato della
   cella e dalla somma dei 4 vicini. Codice 0–1023, bit = 2·somma + centro.
   Da una cella sola crescono fiocchi, croci e labirinti simmetrici.
   ========================================================================== */
(() => {
  'use strict';

  MJ.register({
    id: 'totalistic5',
    name: 'Ereshkigal',
    category: 'Automi Cellulari',
    mode: 'TOTALISTIC 5 MODE',
    description: "Regina degli inferi, sovrana del regno oscuro dei morti. Avvolta nel silenzio e nel mistero, era una divinità potente e temuta. La sua storia è legata a quella di sua sorella Inanna, che un giorno scese nel suo regno per affrontarla.",
    thumbFrames: 60,
    loop: 'crossfade',

    params: [
      { key: 'code', label: 'Codice regola', type: 'range', min: 0, max: 1023, step: 1, value: 462, reset: true, group: 'Regola' },
      { key: 'init', label: 'Seme', type: 'select', options: ['una cella', 'croce', 'macchia casuale', 'anello'], value: 'una cella', reset: true },
      { key: 'cells', label: 'Celle (larghezza)', type: 'range', min: 21, max: 401, step: 2, value: 151, reset: true, rand: false, group: 'Griglia' },
      { key: 'maxSteps', label: 'Passi prima del riavvio', type: 'range', min: 0, max: 400, step: 1, value: 0, reset: true, rand: false },
      { key: 'speed', label: 'Passi per frame', type: 'range', min: 0, max: 4, step: 0.05, value: 0.5, group: 'Animazione' },
      { key: 'colorBy', label: 'Colora per', type: 'select', options: ['stato', 'età', 'vicini'], value: 'età' },
      { key: 'ageBand', label: 'Larghezza anelli età', type: 'range', min: 1, max: 24, step: 1, value: 6 },
      ...MJ.Grid.params({ view: 'cells', levels: 5, gap: 0.06 }),
    ],

    presets: {
      'Fiocco 462': { code: 462, init: 'una cella', colorBy: 'età', levels: 5 },
      'Croce 942': { code: 942, init: 'una cella', colorBy: 'età', levels: 4 },
      'Telaio 286': { code: 286, init: 'una cella', colorBy: 'stato', cells: 151, gap: 0.08 },
      'Croci 614': { code: 614, init: 'una cella', colorBy: 'stato', cells: 121, speed: 0.3, view: 'dots', gap: 0.05 },
      'Merletto 750': { code: 750, init: 'croce', colorBy: 'vicini', levels: 5 },
      'Cornice 510': { code: 510, init: 'una cella', colorBy: 'età', ageBand: 10, levels: 3 },
      'Coralli 366': { code: 366, init: 'macchia casuale', colorBy: 'età', levels: 4, view: 'dots' },
      'Pulsar 174': { code: 174, init: 'anello', colorBy: 'età', levels: 3, view: 'halftone' },
    },

    setup(env) {
      const { p, w, h } = env;
      const gw = p.cells | 0;
      const gh = MJ.Grid.rowsFor(gw, w, h);
      const s = { gw, gh, grid: {}, acc: 0, seed: (env.rng() * 1e9) | 0 };
      seed(s, p, env.rng);
      return s;
    },

    draw(env, s) {
      const { p } = env;
      s.acc += p.speed;
      let n = Math.floor(s.acc);
      s.acc -= n;
      n = Math.min(n, 16);
      for (let i = 0; i < n; i++) {
        if (p.maxSteps > 0 && s.t >= p.maxSteps) seed(s, p, MJ.rng(s.seed + s.t));
        step(s, p.code | 0);
      }

      const { gw, gh, a, last } = s;
      const N = gw * gh;
      if (!s.vals || s.vals.length !== N) s.vals = new Float32Array(N);
      const vals = s.vals;
      const by = p.colorBy;
      let K = 2;
      if (by === 'stato') {
        for (let i = 0; i < N; i++) vals[i] = (a[i] + 0.5) / 2;
      } else if (by === 'età') {
        // celle vive: colore = fascia del passo in cui sono cambiate l'ultima volta
        // (la crescita è ~1 cella/passo → anelli concentrici); morte = 0
        K = Math.max(2, p.levels | 0);
        const band = Math.max(1, p.ageBand | 0);
        for (let i = 0; i < N; i++) {
          vals[i] = a[i] ? (1 + (Math.floor(last[i] / band) % (K - 1)) + 0.5) / K : 0.5 / K;
        }
      } else {
        K = 6;
        for (let y = 0; y < gh; y++) {
          const yu = (y - 1 + gh) % gh, yd = (y + 1) % gh;
          for (let x = 0; x < gw; x++) {
            const xl = (x - 1 + gw) % gw, xr = (x + 1) % gw;
            const i = y * gw + x;
            const sum = a[yu * gw + x] + a[yd * gw + x] + a[y * gw + xl] + a[y * gw + xr];
            vals[i] = a[i] ? (1 + sum + 0.5) / K : 0.5 / K;
          }
        }
      }
      MJ.Grid.draw(env, s.grid, vals, gw, gh, p, K);
    },
  });

  function seed(s, p, rng) {
    const { gw, gh } = s;
    const N = gw * gh;
    s.a = new Uint8Array(N);
    s.b = new Uint8Array(N);
    s.last = new Uint16Array(N);
    s.t = 0;
    const cx = gw >> 1, cy = gh >> 1;
    const set = (x, y) => { if (x >= 0 && y >= 0 && x < gw && y < gh) s.a[y * gw + x] = 1; };
    switch (p.init) {
      case 'croce':
        for (let d = -2; d <= 2; d++) { set(cx + d, cy); set(cx, cy + d); }
        break;
      case 'macchia casuale': {
        const R = 4;
        for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
          // simmetria a 4 assi per un risultato ordinato
          if (x >= 0 && y >= 0 && x >= y && rng() < 0.45) {
            for (const [u, v] of [[x, y], [y, x], [-x, y], [-y, x], [x, -y], [y, -x], [-x, -y], [-y, -x]]) set(cx + u, cy + v);
          }
        }
        break;
      }
      case 'anello': {
        const R = 6;
        for (let k = 0; k < 64; k++) {
          const an = (k / 64) * Math.PI * 2;
          set(cx + Math.round(Math.cos(an) * R), cy + Math.round(Math.sin(an) * R));
        }
        break;
      }
      default: set(cx, cy);
    }
  }

  function step(s, code) {
    const { gw, gh, a, b, last } = s;
    s.t++;
    const t = s.t;
    for (let y = 0; y < gh; y++) {
      const ru = ((y - 1 + gh) % gh) * gw, rd = ((y + 1) % gh) * gw, r = y * gw;
      for (let x = 0; x < gw; x++) {
        const xl = x === 0 ? gw - 1 : x - 1, xr = x === gw - 1 ? 0 : x + 1;
        const c = a[r + x];
        const sum = a[ru + x] + a[rd + x] + a[r + xl] + a[r + xr];
        const v = (code >> (2 * sum + c)) & 1;
        b[r + x] = v;
        if (v !== c) last[r + x] = t;
      }
    }
    s.a = b; s.b = a;
  }
})();
