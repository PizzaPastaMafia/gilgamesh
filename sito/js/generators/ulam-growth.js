/* ==========================================================================
   ULAM GROWTH
   Crescita ricorsiva alla Schrandt–Ulam su griglia quadrata.
   Una cella vuota nasce alla generazione n+1 se:
     1) confina (lato) con una e una sola cella della generazione n (il genitore);
     2) non tocca altre celle già occupate, salvo genitore e nonno;
     3) non tocca altre nuove nate, salvo quelle con lo stesso genitore.
   "Tocca" = 8 vicini (diagonale) oppure solo 4 (ortogonale): varianti.
   Il colore segue la generazione → anelli concentrici netti.
   ========================================================================== */
(() => {
  'use strict';

  const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

  MJ.register({
    id: 'ulam-growth',
    seeded: false, // deterministico: le varianti 'seed' variano i parametri
    name: 'Tiamat',
    category: 'Automi Cellulari',
    mode: 'ULAM GROWTH MODE',
    description: "È la divinità primordiale delle acque salate e rappresentava il caos primordiale da cui nacque il mondo. Veniva descritta come una creatura immensa e terrificante, simbolo delle forze selvagge della natura. La sua battaglia contro Marduk è una delle storie più sanguinose della mitologia babilonese.",
    thumbFrames: 120,
    loop: 'crossfade',

    params: [
      { key: 'touch', label: 'Contatto', type: 'select', options: ['diagonale', 'ortogonale'], value: 'diagonale', reset: true, group: 'Regola' },
      { key: 'grand', label: 'Ammetti il nonno', type: 'bool', value: true, reset: true },
      { key: 'siblings', label: 'Fratelli possono toccarsi', type: 'bool', value: true, reset: true },
      { key: 'init', label: 'Seme', type: 'select', options: ['una cella', 'due celle', 'linea', 'quadrato', 'quattro semi'], value: 'una cella', reset: true },
      { key: 'cells', label: 'Celle (larghezza)', type: 'range', min: 31, max: 401, step: 2, value: 161, reset: true, rand: false, group: 'Griglia' },
      { key: 'speed', label: 'Generazioni per frame', type: 'range', min: 0, max: 4, step: 0.05, value: 0.6, group: 'Animazione' },
      { key: 'restart', label: 'Ricomincia a fine crescita', type: 'bool', value: true },
      { key: 'hold', label: 'Pausa finale (frame)', type: 'range', min: 0, max: 120, step: 1, value: 30 },
      { key: 'colorBy', label: 'Colora per', type: 'select', options: ['anelli', 'gradiente', 'parità', 'età'], value: 'anelli' },
      { key: 'band', label: 'Generazioni per anello', type: 'range', min: 1, max: 32, step: 1, value: 4 },
      ...MJ.Grid.params({ view: 'cells', levels: 4, gap: 0.08 }),
      ...MJ.pingpongParams(),
    ],

    presets: {
      'Rombo': { touch: 'diagonale', init: 'una cella', colorBy: 'anelli', band: 4, levels: 4 },
      'Gradiente': { touch: 'diagonale', init: 'una cella', colorBy: 'gradiente', levels: 6, gap: 0 },
      'Croci': { touch: 'ortogonale', init: 'una cella', colorBy: 'parità', levels: 2, gap: 0.12, cells: 121 },
      'Quattro semi': { touch: 'diagonale', init: 'quattro semi', colorBy: 'anelli', band: 3, levels: 5, cells: 201 },
      'Linea': { touch: 'diagonale', init: 'linea', colorBy: 'età', band: 6, levels: 4, view: 'dots', gap: 0.05 },
      'Senza nonno': { touch: 'diagonale', grand: false, siblings: true, init: 'quadrato', colorBy: 'anelli', band: 2, levels: 3 },
    },

    setup(env) {
      const { p, w, h } = env;
      const gw = p.cells | 0;
      const gh = MJ.Grid.rowsFor(gw, w, h);
      const s = { gw, gh, grid: {}, acc: 0 };
      seed(s, p);
      return s;
    },

    draw(env, s) {
      const { p } = env;
      if (s.done) {
        if (p.restart && ++s.wait > p.hold) seed(s, p);
      } else {
        s.acc += p.speed;
        let n = Math.floor(s.acc);
        s.acc -= n;
        while (n-- > 0 && !s.done) grow(s, p);
      }

      const { gw, gh, gen } = s;
      const N = gw * gh;
      if (!s.vals || s.vals.length !== N) s.vals = new Float32Array(N);
      const vals = s.vals;
      const K = Math.max(2, p.levels | 0);
      const G = Math.max(1, s.n);
      const band = Math.max(1, p.band | 0);
      for (let i = 0; i < N; i++) {
        const g = gen[i];
        let q;
        if (g < 0) q = 0;
        else if (p.colorBy === 'gradiente') q = 1 + Math.min(K - 2, Math.floor((g / (G + 1)) * (K - 1)));
        else if (p.colorBy === 'parità') q = 1 + (g & 1) % (K - 1);
        else if (p.colorBy === 'età') q = 1 + Math.min(K - 2, Math.floor((s.n - g) / band));
        else q = 1 + (Math.floor(g / band) % (K - 1));
        vals[i] = (q + 0.5) / K;
      }
      MJ.Grid.draw(env, s.grid, vals, gw, gh, p, K);
    },
  });

  function seed(s, p) {
    const { gw, gh } = s;
    const N = gw * gh;
    s.gen = new Int16Array(N).fill(-1);
    s.par = new Int32Array(N).fill(-1);
    s.cnt = new Uint8Array(N);
    s.mark = new Int32Array(N);
    s.n = 0; s.done = false; s.wait = 0; s.stamp = 0;
    s.front = [];
    const cx = gw >> 1, cy = gh >> 1;
    const put = (x, y) => {
      if (x < 0 || y < 0 || x >= gw || y >= gh) return;
      const i = y * gw + x;
      if (s.gen[i] >= 0) return;
      s.gen[i] = 0; s.front.push(i);
    };
    const d = Math.max(4, Math.round(gw / 6));
    switch (p.init) {
      case 'due celle': put(cx - d, cy); put(cx + d, cy); break;
      case 'linea': for (let k = -2; k <= 2; k++) put(cx + k, cy); break;
      case 'quadrato': for (let k = -2; k <= 2; k++) { put(cx + k, cy - 2); put(cx + k, cy + 2); put(cx - 2, cy + k); put(cx + 2, cy + k); } break;
      case 'quattro semi': put(cx - d, cy - d); put(cx + d, cy - d); put(cx - d, cy + d); put(cx + d, cy + d); break;
      default: put(cx, cy);
    }
  }

  function grow(s, p) {
    const { gw, gh, gen, par, cnt, mark } = s;
    const touchN = p.touch === 'ortogonale' ? N4 : N8;
    const stamp = ++s.stamp;
    const cand = [];
    // 1) celle vuote adiacenti (lato) a esattamente una cella del fronte
    for (const c of s.front) {
      const x = c % gw, y = (c / gw) | 0;
      for (const [dx, dy] of N4) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
        const q = yy * gw + xx;
        if (gen[q] >= 0) continue;
        if (mark[q] !== stamp) { mark[q] = stamp; cnt[q] = 0; cand.push(q); }
        cnt[q]++;
        par[q] = c;
      }
    }
    // 2) niente contatti con celle occupate diverse da genitore e nonno
    const ok = [];
    for (const q of cand) {
      if (cnt[q] !== 1) continue;
      const pa = par[q], gp = p.grand ? par[pa] : -2;
      const x = q % gw, y = (q / gw) | 0;
      let good = true;
      for (const [dx, dy] of touchN) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
        const r = yy * gw + xx;
        if (gen[r] >= 0 && r !== pa && r !== gp) { good = false; break; }
      }
      if (good) ok.push(q);
    }
    // 3) le nuove nate che si toccano si eliminano (salvo stesso genitore)
    const stamp2 = ++s.stamp;
    for (const q of ok) mark[q] = stamp2;
    const born = [];
    for (const q of ok) {
      const x = q % gw, y = (q / gw) | 0;
      let good = true;
      for (const [dx, dy] of touchN) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
        const r = yy * gw + xx;
        if (mark[r] === stamp2 && !(p.siblings && par[r] === par[q])) { good = false; break; }
      }
      if (good) born.push(q);
    }
    s.n++;
    for (const q of born) gen[q] = s.n;
    s.front = born;
    if (!born.length) { s.done = true; s.wait = 0; s.n--; }
  }
})();
