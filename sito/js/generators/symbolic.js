/* ==========================================================================
   SYMBOLIC SYSTEMS
   Sistemi di riscrittura simbolica: espressioni fatte solo del simbolo e
   applicato a se stesso, come e[e[e][e]][e][e]. A ogni passo tutte le
   occorrenze (non sovrapposte, dall'esterno) del motivo e[x][y] vengono
   sostituite da un modello costruito con x, y ed e.
   Ogni passo è una riga: si scrive l'espressione senza le "e" e si
   colorano le parentesi aperte/chiuse (o la profondità di annidamento).
   ========================================================================== */
(() => {
  'use strict';

  const RULES = ['x[e[y]][x]', 'x[x[y]]', 'x[y[x]]', 'x[e[x]][y]', 'y[x][e[y]]', 'x[x][y[e]]', 'e[x[y]][x]', 'y[e[x]][y]'];
  const INITS = ['e[e[e][e]][e][e]', 'e[e][e][e]', 'e[e[e]][e][e[e]]', 'e[e][e[e][e]][e]', 'e[e[e[e]]][e][e]'];

  const E = { e: true };
  const app = (f, a) => ({ f, a });

  /** parser: term := atom ('[' term ']')*  — restituisce (x, y) → albero */
  function compile(src) {
    let i = 0;
    const term = () => {
      const c = src[i++];
      let node = c === 'x' ? (x) => x : c === 'y' ? (x, y) => y : () => E;
      while (src[i] === '[') {
        i++;
        const arg = term();
        i++; // ']'
        const f = node;
        node = (x, y) => app(f(x, y), arg(x, y));
      }
      return node;
    };
    return term();
  }

  /** applica la regola a tutte le occorrenze (dall'esterno, senza rientrare) */
  function rewrite(t, rhs, memo, budget) {
    const go = (n) => {
      if (n === E) return E;
      let r = memo.get(n);
      if (r) return r;
      if (memo.size > budget.max) { budget.over = true; return n; }
      if (n.f !== E && n.f.f === E) r = rhs(n.f.a, n.a);      // e[x][y]
      else r = app(go(n.f), go(n.a));
      memo.set(n, r);
      return r;
    };
    return go(t);
  }

  /** scrive l'espressione senza "e": 1 = "(", 2 = ")"; depth per carattere */
  function print(t, chars, depth, limit) {
    let len = 0, d = 0;
    const st = [t];
    while (st.length && len < limit) {
      const n = st.pop();
      if (n === 1) { chars[len] = 1; depth[len++] = d; d++; continue; }
      if (n === 2) { d--; chars[len] = 2; depth[len++] = d; continue; }
      if (n === E) continue;
      st.push(2, n.a, 1, n.f);
    }
    return len;
  }

  MJ.register({
    id: 'symbolic',
    seeded: false, // deterministico: le varianti 'seed' variano i parametri
    name: 'Nanna (Sin)',
    category: 'Pattern Matematici',
    mode: 'SYMBOLIC SYSTEM MODE',
    description: "Dio della Luna, era una divinità molto importante nella città di Ur. Attraversava il cielo durante la notte, illuminando l'oscurità e regolando il passare dei mesi. Era associato al tempo, alla saggezza e ai cicli della natura.",
    thumbFrames: 1,
    loop: 'native',

    params: [
      { key: 'rule', label: 'Regola e[x][y] →', type: 'select', options: RULES, value: RULES[0], group: 'Regola' },
      { key: 'init', label: 'Espressione iniziale', type: 'select', options: INITS, value: INITS[0] },
      { key: 'start', label: 'Primo passo', type: 'range', min: 0, max: 60, step: 1, value: 0 },
      { key: 'cells', label: 'Colonne', type: 'range', min: 24, max: 600, step: 1, value: 160, rand: false, group: 'Griglia' },
      { key: 'colorBy', label: 'Colora per', type: 'select', options: ['parentesi', 'profondità', 'profondità pari'], value: 'parentesi' },
      { key: 'offset', label: 'Scostamento', type: 'range', min: 0, max: 2000, step: 1, value: 0, group: 'Animazione' },
      { key: 'sweep', label: 'Panoramica per loop', type: 'range', min: 0, max: 1000, step: 1, value: 80 },
      ...MJ.Grid.params({ view: 'cells', levels: 5, gap: 0 }),
    ],

    presets: {
      'Classico': { rule: RULES[0], init: INITS[0], colorBy: 'parentesi', cells: 160 },
      'Profondità': { rule: RULES[0], init: INITS[0], colorBy: 'profondità', levels: 5, cells: 220 },
      'Doppio': { rule: 'x[x[y]]', init: INITS[4], colorBy: 'profondità', levels: 4, cells: 140, gap: 0.08 },
      'Annidato': { rule: 'x[y[x]]', init: INITS[1], colorBy: 'parentesi', cells: 120, view: 'dots', gap: 0.06 },
      'Pettine': { rule: 'y[x][e[y]]', init: INITS[3], colorBy: 'profondità pari', cells: 180 },
      'Barre': { rule: 'e[x[y]][x]', init: INITS[0], colorBy: 'profondità', levels: 3, cells: 100, sweep: 300 },
      'Scala': { rule: 'x[x][y[e]]', init: INITS[2], colorBy: 'profondità', levels: 6, cells: 200 },
    },

    setup() {
      return { grid: {} };
    },

    draw(env, s) {
      const { p, w, h, frame, L } = env;
      const gw = p.cells | 0;
      const gh = MJ.Grid.rowsFor(gw, w, h);
      const off = Math.round(p.offset + p.sweep * 0.5 * (1 - Math.cos(((frame % L) / L) * Math.PI * 2)));
      // larghezza calcolata: copre tutta la panoramica (arrotondata per non ricalcolare a ogni frame)
      const limit = Math.ceil((gw + p.offset + p.sweep + 1) / 256) * 256;
      const steps = gh + (p.start | 0);
      const key = `${p.rule}|${p.init}|${steps}|${limit}`;
      if (s.key !== key) {
        s.key = key;
        evolve(s, p, steps, limit);
      }

      const N = gw * gh;
      if (!s.vals || s.vals.length !== N) s.vals = new Float32Array(N);
      const vals = s.vals;
      const by = p.colorBy;
      const K = by === 'parentesi' ? 3 : by === 'profondità pari' ? 3 : Math.max(2, p.levels | 0);
      const st0 = p.start | 0;
      for (let j = 0; j < gh; j++) {
        const r = s.rows[st0 + j];
        for (let i = 0; i < gw; i++) {
          const c = i + off;
          let q = 0;
          if (r && c < r.len) {
            if (by === 'parentesi') q = r.chars[c];
            else if (by === 'profondità pari') q = 1 + (r.depth[c] & 1);
            else q = 1 + (r.depth[c] % (K - 1));
          }
          vals[j * gw + i] = (q + 0.5) / K;
        }
      }
      MJ.Grid.draw(env, s.grid, vals, gw, gh, p, K);
    },
  });

  function evolve(s, p, steps, limit) {
    const rhs = compile(p.rule);
    let t = compile(p.init)();
    s.rows = [];
    const budget = { max: 400000, over: false };
    for (let k = 0; k < steps; k++) {
      const chars = new Uint8Array(limit), depth = new Uint16Array(limit);
      const len = print(t, chars, depth, limit);
      s.rows.push({ chars, depth, len });
      if (budget.over) continue; // espressione troppo grande: si ferma
      t = rewrite(t, rhs, new Map(), budget);
    }
  }
})();
