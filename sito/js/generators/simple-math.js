/* ==========================================================================
   SIMPLE MATH FUNCTIONS
   Due generatori fratelli basati su funzioni complesse elementari:

   NESTED FUNCTION — catene annidate di cos, sin, log, exp applicate a zᵖ
   (es. |log sin log cos zᵖ|): la composizione moltiplica le singolarità
   e le dispone con simmetria p-fold. Rotazione di 2π/p per loop → loop
   perfetto.

   LOG TRIG — funzioni trigonometriche dei logaritmi delle coordinate
   (es. cos(log y)·sin(log x)) prese modulo d. Il logaritmo di numeri
   negativi è complesso, quindi i quattro quadranti hanno tessiture
   diverse. Lo zoom di e^{2π} lascia invariate le funzioni periodiche in
   log → zoom infinito in loop.
   ========================================================================== */
(() => {
  'use strict';

  const TAU = Math.PI * 2;

  /* ---------- aritmetica complessa minimale (scrive su o = [re, im]) ---------- */
  const C = {
    cos(re, im, o) { const b = clampIm(im); o[0] = Math.cos(re) * Math.cosh(b); o[1] = -Math.sin(re) * Math.sinh(b); },
    sin(re, im, o) { const b = clampIm(im); o[0] = Math.sin(re) * Math.cosh(b); o[1] = Math.cos(re) * Math.sinh(b); },
    log(re, im, o) { o[0] = Math.log(Math.hypot(re, im) || 1e-300); o[1] = Math.atan2(im, re); },
    exp(re, im, o) { const e = Math.exp(Math.min(50, re)); o[0] = e * Math.cos(im); o[1] = e * Math.sin(im); },
    tan(re, im, o) {
      // tan z = sin 2x / (cos 2x + cosh 2y) + i sinh 2y / (cos 2x + cosh 2y)
      const b = clampIm(im) * 2, a = re * 2, d = Math.cos(a) + Math.cosh(b);
      o[0] = Math.sin(a) / d; o[1] = Math.sinh(b) / d;
    },
    mul(a, b, c, d, o) { o[0] = a * c - b * d; o[1] = a * d + b * c; },
  };
  function clampIm(v) { return v > 40 ? 40 : v < -40 ? -40 : v; }

  /** riduce una componente scelta a [0,1) */
  function mapValue(re, im, part, mode, dens) {
    let q;
    switch (part) {
      case 'reale': q = re; break;
      case 'immaginaria': q = im; break;
      case 'argomento': q = (Math.atan2(im, re) + Math.PI) / TAU; break;
      default: q = Math.hypot(re, im);
    }
    if (!isFinite(q)) return 0;
    if (mode === 'compressa') return Math.min(0.9999, 0.5 + Math.atan(q * dens) / Math.PI);
    q *= dens;
    q -= Math.floor(q);
    return q;
  }

  /* ======================================================== NESTED FUNCTION */
  const CHAINS = {
    'log sin log cos zᵖ': ['cos', 'log', 'sin', 'log'],
    'sin log cos zᵖ': ['cos', 'log', 'sin'],
    'log cos zᵖ': ['cos', 'log'],
    'cos log sin zᵖ': ['sin', 'log', 'cos'],
    'log sin exp zᵖ': ['exp', 'sin', 'log'],
    'tan log zᵖ': ['log', 'tan'],
    'sin sin zᵖ': ['sin', 'sin'],
    'log tan cos zᵖ': ['cos', 'tan', 'log'],
  };

  MJ.register({
    id: 'nested-function',
    seeded: false, // deterministico: le varianti 'seed' variano i parametri
    name: 'Ningal',
    category: 'Pattern Matematici',
    mode: 'NESTED FUNCTION MODE',
    description: "Dea della Luna, della fertilità e della maternità, era la compagna del dio Nanna e madre di Inanna e Utu in alcune tradizioni. Rappresentava la dolcezza, la protezione familiare e la forza generatrice della natura. Era venerata soprattutto nella città di Ur.",
    thumbFrames: 1,
    loop: 'native',

    params: [
      { key: 'chain', label: 'Funzione', type: 'select', options: Object.keys(CHAINS), value: 'log sin log cos zᵖ', group: 'Funzione' },
      { key: 'power', label: 'Potenza p', type: 'range', min: 1, max: 8, step: 1, value: 3 },
      { key: 'part', label: 'Componente', type: 'select', options: ['norma', 'reale', 'immaginaria', 'argomento'], value: 'norma' },
      { key: 'map', label: 'Mappatura', type: 'select', options: ['modulo', 'compressa'], value: 'modulo' },
      { key: 'density', label: 'Densità bande', type: 'range', min: 0.05, max: 6, step: 0.01, value: 1 },
      { key: 'size', label: 'Estensione', type: 'range', min: 0.3, max: 12, step: 0.01, value: 2.2, group: 'Inquadratura' },
      { key: 'cx', label: 'Centro x', type: 'range', min: -6, max: 6, step: 0.001, value: 0 },
      { key: 'cy', label: 'Centro y', type: 'range', min: -6, max: 6, step: 0.001, value: 0 },
      { key: 'cells', label: 'Risoluzione', type: 'range', min: 24, max: 600, step: 1, value: 240, rand: false },
      { key: 'spin', label: 'Rotazioni (2π/p) per loop', type: 'range', min: 0, max: 6, step: 1, value: 1, group: 'Animazione' },
      ...MJ.Grid.params({ view: 'bands', levels: 4, outline: 1.5 }),
    ],

    presets: {
      'Stella': { chain: 'log sin log cos zᵖ', power: 3, size: 2.2, part: 'norma', levels: 4 },
      'Esagono': { chain: 'sin log cos zᵖ', power: 6, size: 1.6, part: 'reale', density: 0.5, levels: 3, outline: 3 },
      'Trama': { chain: 'log cos zᵖ', power: 2, size: 3.2, part: 'immaginaria', density: 0.7, levels: 5, view: 'cells', cells: 160 },
      'Fiore': { chain: 'cos log sin zᵖ', power: 4, size: 1.8, part: 'argomento', density: 2, levels: 4 },
      'Vortice': { chain: 'tan log zᵖ', power: 5, size: 4, part: 'argomento', density: 1, levels: 6, view: 'cells', cells: 200 },
      'Ricamo': { chain: 'log tan cos zᵖ', power: 3, size: 2.4, part: 'norma', map: 'compressa', density: 0.8, levels: 5, view: 'halftone', cells: 120 },
    },

    setup() { return { grid: {}, o: [0, 0] }; },

    draw(env, s) {
      const { p, w, h, frame, L } = env;
      const gw = p.cells | 0;
      const gh = MJ.Grid.rowsFor(gw, w, h);
      const N = gw * gh;
      if (!s.vals || s.vals.length !== N) s.vals = new Float32Array(N);
      const vals = s.vals, o = s.o;
      const pw = p.power | 0;
      const rot = ((frame % L) / L) * (TAU / pw) * (p.spin | 0);
      const cr = Math.cos(rot), sr = Math.sin(rot);
      const sc = (2 * p.size) / Math.min(gw, gh);
      const ops = CHAINS[p.chain] || CHAINS['log sin log cos zᵖ'];
      for (let j = 0; j < gh; j++) {
        const yy = (j - (gh - 1) / 2) * sc;
        for (let i = 0; i < gw; i++) {
          const xx = (i - (gw - 1) / 2) * sc;
          const x = xx * cr - yy * sr + p.cx, y = xx * sr + yy * cr + p.cy;
          // z^p in forma polare
          const r = Math.pow(Math.hypot(x, y), pw), a = Math.atan2(y, x) * pw;
          let re = r * Math.cos(a), im = r * Math.sin(a);
          for (const op of ops) { C[op](re, im, o); re = o[0]; im = o[1]; }
          vals[j * gw + i] = mapValue(re, im, p.part, p.map, p.density);
        }
      }
      MJ.Grid.draw(env, s.grid, vals, gw, gh, p);
    },
  });

  /* ============================================================== LOG TRIG */
  // ogni equazione riceve log x e log y complessi e il punto (x, y)
  const EQS = {
    'cos(log y)·sin(log x)': (lx, ly, x, y, o) => { const a = [0, 0], b = [0, 0]; C.cos(ly[0], ly[1], a); C.sin(lx[0], lx[1], b); C.mul(a[0], a[1], b[0], b[1], o); },
    'cos(log x) + sin(log y)': (lx, ly, x, y, o) => { const a = [0, 0], b = [0, 0]; C.cos(lx[0], lx[1], a); C.sin(ly[0], ly[1], b); o[0] = a[0] + b[0]; o[1] = a[1] + b[1]; },
    'sin(log(x² + y²))': (lx, ly, x, y, o) => { C.sin(Math.log(x * x + y * y + 1e-300), 0, o); },
    'sin(log x)·sin(log y)·sin(log xy)': (lx, ly, x, y, o) => {
      const a = [0, 0], b = [0, 0], c = [0, 0], t = [0, 0];
      C.sin(lx[0], lx[1], a); C.sin(ly[0], ly[1], b); C.sin(lx[0] + ly[0], lx[1] + ly[1], c);
      C.mul(a[0], a[1], b[0], b[1], t); C.mul(t[0], t[1], c[0], c[1], o);
    },
    'cos(log x · log y)': (lx, ly, x, y, o) => { const t = [0, 0]; C.mul(lx[0], lx[1], ly[0], ly[1], t); C.cos(t[0], t[1], o); },
    'sin(log x / log y)': (lx, ly, x, y, o) => {
      const d = ly[0] * ly[0] + ly[1] * ly[1] || 1e-12;
      C.sin((lx[0] * ly[0] + lx[1] * ly[1]) / d, (lx[1] * ly[0] - lx[0] * ly[1]) / d, o);
    },
    'cos(log x)·cos(2 log y)': (lx, ly, x, y, o) => { const a = [0, 0], b = [0, 0]; C.cos(lx[0], lx[1], a); C.cos(2 * ly[0], 2 * ly[1], b); C.mul(a[0], a[1], b[0], b[1], o); },
  };
  const LOOPABLE = new Set(['cos(log y)·sin(log x)', 'cos(log x) + sin(log y)', 'sin(log(x² + y²))', 'sin(log x)·sin(log y)·sin(log xy)', 'cos(log x)·cos(2 log y)']);

  MJ.register({
    id: 'log-trig',
    seeded: false, // deterministico: le varianti 'seed' variano i parametri
    name: 'Erra',
    category: 'Pattern Matematici',
    mode: 'LOG TRIG MODE',
    description: "Dio della guerra, della distruzione e delle epidemie, era una divinità temuta per il suo carattere violento e imprevedibile. Si credeva che potesse provocare carestie, malattie e disordini tra gli uomini. La sua figura rappresentava il lato più oscuro e incontrollabile del potere divino.",
    thumbFrames: 1,
    loop: 'native',

    params: [
      { key: 'eq', label: 'Equazione', type: 'select', options: Object.keys(EQS), value: 'cos(log y)·sin(log x)', group: 'Funzione' },
      { key: 'part', label: 'Componente', type: 'select', options: ['norma', 'reale', 'immaginaria'], value: 'norma' },
      { key: 'divisor', label: 'Divisore d', type: 'range', min: 0.05, max: 6, step: 0.01, value: 2 },
      { key: 'size', label: 'Estensione', type: 'range', min: 0.5, max: 60, step: 0.1, value: 10, group: 'Inquadratura' },
      { key: 'cx', label: 'Centro x', type: 'range', min: -30, max: 30, step: 0.01, value: 0 },
      { key: 'cy', label: 'Centro y', type: 'range', min: -30, max: 30, step: 0.01, value: 0 },
      { key: 'cells', label: 'Risoluzione', type: 'range', min: 24, max: 600, step: 1, value: 240, rand: false },
      { key: 'zoomCycles', label: 'Zoom infinito (×e^2π per giro)', type: 'range', min: 0, max: 3, step: 1, value: 1, group: 'Animazione' },
      ...MJ.Grid.params({ view: 'bands', levels: 4, outline: 1.5 }),
    ],

    presets: {
      'Quadranti': { eq: 'cos(log y)·sin(log x)', part: 'norma', divisor: 2, size: 10, levels: 4 },
      'Anelli': { eq: 'sin(log(x² + y²))', part: 'reale', divisor: 1, size: 20, levels: 3, outline: 3 },
      'Tessuto': { eq: 'sin(log x / log y)', part: 'reale', divisor: 1, size: 3, levels: 4, view: 'cells', cells: 96, gap: 0.06 },
      'Croce': { eq: 'cos(log x) + sin(log y)', part: 'reale', divisor: 1.2, size: 8, levels: 4 },
      'Prisma': { eq: 'cos(log x · log y)', part: 'reale', divisor: 1.5, size: 3, levels: 6, zoomCycles: 0 },
      'Quadri': { eq: 'cos(log x)·cos(2 log y)', part: 'norma', divisor: 0.8, size: 12, levels: 3, view: 'cells', cells: 120, gap: 0.08 },
    },

    setup() { return { grid: {}, o: [0, 0], lx: [0, 0], ly: [0, 0] }; },

    draw(env, s) {
      const { p, w, h, frame, L } = env;
      const gw = p.cells | 0;
      const gh = MJ.Grid.rowsFor(gw, w, h);
      const N = gw * gh;
      if (!s.vals || s.vals.length !== N) s.vals = new Float32Array(N);
      const vals = s.vals, o = s.o, lx = s.lx, ly = s.ly;
      // zoom: scala × e^{-2π·k·fase} → per le equazioni periodiche in log è un loop perfetto
      const zc = LOOPABLE.has(p.eq) ? (p.zoomCycles | 0) : 0;
      const zoom = Math.exp(-TAU * zc * ((frame % L) / L));
      const sc = ((2 * p.size) / Math.min(gw, gh)) * zoom;
      const f = EQS[p.eq] || EQS['cos(log y)·sin(log x)'];
      const d = p.divisor;
      for (let j = 0; j < gh; j++) {
        const y = -(j - (gh - 1) / 2) * sc + p.cy * zoom;
        ly[0] = Math.log(Math.abs(y) || 1e-300); ly[1] = y < 0 ? Math.PI : 0;
        for (let i = 0; i < gw; i++) {
          const x = (i - (gw - 1) / 2) * sc + p.cx * zoom;
          lx[0] = Math.log(Math.abs(x) || 1e-300); lx[1] = x < 0 ? Math.PI : 0;
          f(lx, ly, x, y, o);
          let q;
          if (p.part === 'reale') q = o[0];
          else if (p.part === 'immaginaria') q = o[1];
          else q = Math.hypot(o[0], o[1]);
          if (!isFinite(q)) q = 0;
          q = (q % d) / d;
          if (q < 0) q += 1;
          vals[j * gw + i] = q;
        }
      }
      MJ.Grid.draw(env, s.grid, vals, gw, gh, p);
    },
  });
})();
