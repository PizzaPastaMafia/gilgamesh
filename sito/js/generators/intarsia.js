/* ==========================================================================
   INTARSIA
   Una funzione f(x,y) presa modulo m su un dominio specchiato
   (|x|, |y| e, volendo, scambio diagonale): la riduzione modulare spezza
   le curve di livello in tessere nette, come un intarsio di legni.
   Animazione: i parametri b e c oscillano in modo periodico sul loop.
   ========================================================================== */
(() => {
  'use strict';

  const TAU = Math.PI * 2;

  const FUNCS = {
    'b·sin x·cos y': (x, y, b, c) => b * Math.sin(x) * Math.cos(y) + c * (x + y),
    'sin(x·y/b)': (x, y, b, c) => b * Math.sin((x * y) / b) + c * x,
    'x² + y²': (x, y, b, c) => (x * x + y * y) / b + c * Math.sin(x * y),
    'sin(bx) + cos(cy)': (x, y, b, c) => 2 * Math.sin((b * x) / 4) + 2 * Math.cos(c * y),
    'x·y': (x, y, b, c) => (x * y) / b + c * Math.cos(x - y),
    'tan(x+y)': (x, y, b, c) => Math.atan(Math.tan((x + y) / b) * c) * 2,
    'cerchi intrecciati': (x, y, b, c) => Math.hypot(x - b, y) + Math.hypot(x, y - b) + c * Math.sin(x),
    'iperboli': (x, y, b, c) => (x * x - y * y) / b + c * Math.sin(y),
    'onde radiali': (x, y, b, c) => b * Math.sin(Math.hypot(x, y)) + c * Math.atan2(y, x),
    'x mod y': (x, y, b, c) => ((x * b) % (y + c + 0.5)),
    'esponenziale': (x, y, b, c) => b * Math.exp(-((x * x + y * y) / 20)) * Math.cos(c * x * y),
    'prodotto di seni': (x, y, b, c) => b * Math.sin(x) * Math.sin(y) * Math.sin(c * (x + y)),
  };

  MJ.register({
    id: 'intarsia',
    seeded: false, // deterministico: le varianti 'seed' variano i parametri
    name: 'Eresh',
    category: 'Ornamenti',
    mode: 'INTARSIA MODE',
    description: "Divinità minore associata alla protezione e alla fertilità, compare in alcune tradizioni religiose mesopotamiche legate al culto delle forze naturali. La sua figura è meno conosciuta rispetto alle grandi divinità del pantheon, e le informazioni sui suoi attributi sono limitate.",
    thumbFrames: 1,
    loop: 'native',

    params: [
      { key: 'func', label: 'Funzione', type: 'select', options: Object.keys(FUNCS), value: 'b·sin x·cos y', group: 'Funzione' },
      { key: 'mod', label: 'Modulo m', type: 'range', min: 0.1, max: 8, step: 0.01, value: 3 },
      { key: 'b', label: 'b', type: 'range', min: 0.1, max: 20, step: 0.01, value: 4 },
      { key: 'c', label: 'c', type: 'range', min: -5, max: 5, step: 0.01, value: 0.6 },
      { key: 'size', label: 'Estensione dominio', type: 'range', min: 1, max: 40, step: 0.1, value: 6, group: 'Dominio' },
      { key: 'symmetry', label: 'Simmetria', type: 'select', options: ['quattro specchi', 'otto specchi', 'nessuna'], value: 'quattro specchi' },
      { key: 'cells', label: 'Risoluzione', type: 'range', min: 24, max: 600, step: 1, value: 320, rand: false },
      { key: 'animB', label: 'Oscillazione b', type: 'range', min: 0, max: 5, step: 0.01, value: 0.6, group: 'Animazione' },
      { key: 'animC', label: 'Oscillazione c', type: 'range', min: 0, max: 2, step: 0.01, value: 0.2 },
      { key: 'cycles', label: 'Cicli per loop', type: 'range', min: 1, max: 6, step: 1, value: 1 },
      ...MJ.Grid.params({ view: 'bands', levels: 5, outline: 1.5 }),
    ],

    presets: {
      'Intarsio': { func: 'b·sin x·cos y', mod: 3, b: 4, c: 0.6, size: 6, levels: 5 },
      'Tarsia': { func: 'sin(x·y/b)', mod: 1.5, b: 6, c: 0.3, size: 7, levels: 4, view: 'cells', cells: 140 },
      'Stella': { func: 'onde radiali', mod: 2, b: 4, c: 1, size: 16, symmetry: 'otto specchi', levels: 4, outline: 3 },
      'Pavimento': { func: 'x² + y²', mod: 2, b: 4, c: 0.8, size: 5, symmetry: 'otto specchi', levels: 3, view: 'cells', cells: 120 },
      'Iperboli': { func: 'iperboli', mod: 1.6, b: 3, c: 1, size: 3.2, levels: 4, outline: 2 },
      'Cerchi': { func: 'cerchi intrecciati', mod: 1.2, b: 3, c: 0.4, size: 7, levels: 4, view: 'cells', cells: 120, gap: 0.08 },
      'Mosaico': { func: 'prodotto di seni', mod: 1.2, b: 3, c: 0.3, size: 7, levels: 5, view: 'cells', cells: 96 },
    },

    setup() { return { grid: {} }; },

    draw(env, s) {
      const { p, w, h, frame, L } = env;
      const gw = p.cells | 0;
      const gh = MJ.Grid.rowsFor(gw, w, h);
      const N = gw * gh;
      if (!s.vals || s.vals.length !== N) s.vals = new Float32Array(N);
      const vals = s.vals;
      const ph = ((frame % L) / L) * TAU * (p.cycles | 0);
      const b = Math.max(0.05, p.b + p.animB * Math.sin(ph));
      const c = p.c + p.animC * Math.cos(ph);
      const f = FUNCS[p.func] || FUNCS['b·sin x·cos y'];
      const m = p.mod;
      const sc = (2 * p.size) / Math.min(gw, gh);
      const sym = p.symmetry;
      for (let j = 0; j < gh; j++) {
        let y0 = (j - (gh - 1) / 2) * sc;
        for (let i = 0; i < gw; i++) {
          let x = (i - (gw - 1) / 2) * sc, y = y0;
          if (sym !== 'nessuna') { x = Math.abs(x); y = Math.abs(y); }
          if (sym === 'otto specchi' && y > x) { const t = x; x = y; y = t; }
          let v = f(x, y, b, c);
          if (!isFinite(v)) v = 0;
          v = (v % m) / m;
          if (v < 0) v += 1;
          vals[j * gw + i] = v;
        }
      }
      MJ.Grid.draw(env, s.grid, vals, gw, gh, p);
    },
  });
})();
