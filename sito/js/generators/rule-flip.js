/* ==========================================================================
   RULE FLIP
   Automa cellulare elementare (1D, 2 stati, raggio 1) che a ogni passo
   alterna tra due regole A e B secondo uno schema. Il diagramma
   spazio-tempo scorre verso l'alto: le nuove generazioni entrano dal basso.
   Colore per stato, per regola usata o per configurazione del vicinato.
   ========================================================================== */
(() => {
  'use strict';

  const SCHEDULES = ['A B', 'A A B', 'A B B', 'A A B B', 'blocchi N', 'casuale'];

  MJ.register({
    id: 'rule-flip',
    name: 'Shamash',
    category: 'Automi Cellulari',
    mode: 'RULE FLIP MODE',
    description: "Dio del Sole e della giustizia, colui che attraversava il cielo portando la luce sulla terra. Si credeva che nulla potesse sfuggire al suo sguardo e che proteggesse gli innocenti dall’ingiustizia, rappresentando la verità e la speranza.",
    thumbFrames: 1,
    loop: 'crossfade',

    params: [
      { key: 'ruleA', label: 'Regola A', type: 'range', min: 0, max: 255, step: 1, value: 90, reset: true, group: 'Regole' },
      { key: 'ruleB', label: 'Regola B', type: 'range', min: 0, max: 255, step: 1, value: 30, reset: true },
      { key: 'schedule', label: 'Alternanza', type: 'select', options: SCHEDULES, value: 'A B', reset: true },
      { key: 'blockN', label: 'N (blocchi)', type: 'range', min: 1, max: 32, step: 1, value: 6, reset: true },
      { key: 'init', label: 'Condizione iniziale', type: 'select', options: ['una cella', 'due celle', 'casuale', 'rada'], value: 'una cella', reset: true, group: 'Spazio' },
      { key: 'cells', label: 'Celle', type: 'range', min: 16, max: 600, step: 1, value: 121, reset: true, rand: false },
      { key: 'wrap', label: 'Bordi toroidali', type: 'bool', value: true, reset: true },
      { key: 'speed', label: 'Righe per frame', type: 'range', min: 0, max: 8, step: 0.05, value: 0.5, group: 'Animazione' },
      { key: 'colorBy', label: 'Colora per', type: 'select', options: ['stato', 'regola', 'vicinato'], value: 'regola' },
      ...MJ.Grid.params({ view: 'cells', levels: false, gap: 0 }),
    ],

    presets: {
      'Sierpiński / caos': { ruleA: 90, ruleB: 30, schedule: 'A B', init: 'una cella', colorBy: 'regola' },
      'Frattura': { ruleA: 150, ruleB: 105, schedule: 'A A B', init: 'una cella', colorBy: 'vicinato', cells: 161 },
      'Tessuto': { ruleA: 60, ruleB: 102, schedule: 'blocchi N', blockN: 8, init: 'casuale', colorBy: 'stato', cells: 200 },
      'Cristallo': { ruleA: 18, ruleB: 22, schedule: 'A B B', init: 'una cella', colorBy: 'regola', cells: 241 },
      'Pioggia': { ruleA: 110, ruleB: 54, schedule: 'casuale', init: 'rada', colorBy: 'vicinato', speed: 1.5, cells: 160, gap: 0.12 },
    },

    setup(env) {
      const { p, w, h } = env;
      const gw = p.cells | 0;
      const gh = MJ.Grid.rowsFor(gw, w, h);
      const s = {
        gw, gh, t: 0, acc: 0, head: 0, grid: {},
        rows: Array.from({ length: gh }, () => new Uint8Array(gw)),
        cur: new Uint8Array(gw), nxt: new Uint8Array(gw),
        seed: (env.rng() * 1e9) | 0,
      };
      const r = env.rng;
      const c = s.cur;
      switch (p.init) {
        case 'due celle': c[Math.floor(gw / 3)] = 1; c[Math.floor((2 * gw) / 3)] = 1; break;
        case 'casuale': for (let i = 0; i < gw; i++) c[i] = r() < 0.5 ? 1 : 0; break;
        case 'rada': for (let i = 0; i < gw; i++) c[i] = r() < 0.06 ? 1 : 0; break;
        default: c[gw >> 1] = 1;
      }
      // prima riga: solo stato
      for (let i = 0; i < gw; i++) s.rows[0][i] = c[i];
      // riempi lo schermo; head = riga più vecchia (in cima)
      for (let j = 1; j < gh; j++) step(s, p, s.rows[j]);
      s.head = 0;
      return s;
    },

    draw(env, s) {
      const { p } = env;
      s.acc += p.speed;
      let n = Math.floor(s.acc);
      s.acc -= n;
      n = Math.min(n, s.gh);
      for (let i = 0; i < n; i++) { step(s, p, s.rows[s.head]); s.head = (s.head + 1) % s.gh; }

      const { gw, gh } = s;
      const N = gw * gh;
      if (!s.vals || s.vals.length !== N) s.vals = new Float32Array(N);
      const vals = s.vals;
      const by = p.colorBy;
      const K = by === 'stato' ? 2 : by === 'regola' ? 3 : 8;
      for (let j = 0; j < gh; j++) {
        const row = s.rows[(s.head + j) % gh];
        const o = j * gw;
        for (let i = 0; i < gw; i++) {
          const code = row[i];
          const st = code & 1;
          let q;
          if (by === 'stato') q = st;
          else if (by === 'regola') q = st ? 1 + ((code >> 1) & 1) : 0;
          else q = (code >> 2) & 7;
          vals[o + i] = (q + 0.5) / K;
        }
      }
      MJ.Grid.draw(env, s.grid, vals, gw, gh, p, K);
    },
  });

  function ruleAt(s, p, t) {
    switch (p.schedule) {
      case 'A A B': return t % 3 === 2 ? 1 : 0;
      case 'A B B': return t % 3 === 0 ? 0 : 1;
      case 'A A B B': return (t >> 1) & 1;
      case 'blocchi N': return Math.floor(t / Math.max(1, p.blockN | 0)) & 1;
      case 'casuale': return MJ.hash(t, 17, s.seed) < 0.5 ? 0 : 1;
      default: return t & 1;
    }
  }

  /** calcola una generazione e la scrive nella riga out */
  function step(s, p, out) {
    const { gw, cur, nxt } = s;
    const which = ruleAt(s, p, s.t);
    const rule = (which ? p.ruleB : p.ruleA) | 0;
    const wrap = p.wrap;
    for (let i = 0; i < gw; i++) {
      const l = i > 0 ? cur[i - 1] : wrap ? cur[gw - 1] : 0;
      const r = i < gw - 1 ? cur[i + 1] : wrap ? cur[0] : 0;
      const idx = (l << 2) | (cur[i] << 1) | r;
      const v = (rule >> idx) & 1;
      nxt[i] = v;
      out[i] = v | (which << 1) | (idx << 2);
    }
    s.cur = nxt; s.nxt = cur;
    s.t++;
  }
})();
