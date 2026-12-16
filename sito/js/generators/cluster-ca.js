/* ==========================================================================
   CLUSTER CA (legge di potenza)
   Automa elementare da condizione casuale. Le regioni connesse dello
   stesso stato (cluster) vengono etichettate e colorate: per classe di
   dimensione (scala logaritmica) o una tinta per cluster. In molte regole
   le dimensioni seguono una legge di potenza: un grafico log-log
   opzionale mostra la distribuzione P(S ≥ s) e la sua pendenza.
   ========================================================================== */
(() => {
  'use strict';

  MJ.register({
    id: 'cluster-ca',
    name: 'Enkidu',
    category: 'Automi Cellulari',
    mode: 'POWER LAW MODE',
    description: "Era una creatura selvaggia nata dalla natura, inizialmente molto lontana dalla civiltà e dalla vita umana. Dopo aver combattuto e perso contro Gilgamesh, divenne suo amico inseparabile. La sua morte lasciò un profondo vuoto nel cuore del re e segnò l’inizio della sua ricerca del segreto dell’immortalità.",
    thumbFrames: 1,
    loop: 'crossfade',

    params: [
      { key: 'rule', label: 'Regola', type: 'range', min: 0, max: 255, step: 1, value: 182, reset: true, group: 'Regola' },
      { key: 'density', label: 'Probabilità occupazione', type: 'range', min: 0.01, max: 0.99, step: 0.01, value: 0.5, reset: true },
      { key: 'init', label: 'Condizione iniziale', type: 'select', options: ['casuale', 'una cella', 'un buco'], value: 'casuale', reset: true },
      { key: 'cells', label: 'Celle', type: 'range', min: 32, max: 500, step: 1, value: 160, reset: true, rand: false, group: 'Spazio' },
      { key: 'speed', label: 'Righe per frame', type: 'range', min: 0, max: 6, step: 0.05, value: 0.5, group: 'Animazione' },
      { key: 'target', label: 'Cluster di', type: 'select', options: ['celle bianche', 'celle nere'], value: 'celle nere', group: 'Cluster' },
      { key: 'conn', label: 'Connessione', type: 'select', options: ['4 vicini', '8 vicini'], value: '4 vicini' },
      { key: 'colorBy', label: 'Colora per', type: 'select', options: ['dimensione', 'cluster'], value: 'dimensione' },
      { key: 'logStep', label: 'Classe (×2^n)', type: 'range', min: 0.25, max: 4, step: 0.05, value: 1 },
      { key: 'plot', label: 'Grafico log-log', type: 'bool', value: false },
      ...MJ.Grid.params({ view: 'cells', levels: 6, gap: 0 }),
    ],

    presets: {
      'Regola 182': { rule: 182, target: 'celle nere', colorBy: 'dimensione', levels: 6 },
      'Triangoli 18': { rule: 18, target: 'celle bianche', colorBy: 'cluster', levels: 5, cells: 140 },
      'Regola 146': { rule: 146, target: 'celle bianche', colorBy: 'dimensione', levels: 5, gap: 0.08 },
      'Isole 126': { rule: 126, target: 'celle bianche', colorBy: 'dimensione', levels: 4, view: 'bands', outline: 2 },
      'Grafico': { rule: 182, target: 'celle nere', plot: true, levels: 5, cells: 200 },
      'Cluster 30': { rule: 30, target: 'celle bianche', conn: '8 vicini', colorBy: 'cluster', levels: 6, cells: 180 },
      'Mosaico 22': { rule: 22, density: 0.3, target: 'celle bianche', colorBy: 'cluster', levels: 7, gap: 0.1, cells: 120 },
    },

    setup(env) {
      const { p, w, h, rng } = env;
      const gw = p.cells | 0;
      const gh = MJ.Grid.rowsFor(gw, w, h);
      const s = {
        gw, gh, grid: {}, acc: 0, t: 0,
        ring: new MJ.CA1D.Ring(gw, gh),
        cur: new Uint8Array(gw), nxt: new Uint8Array(gw),
        lab: new Int32Array(gw * gh), size: new Int32Array(gw * gh),
      };
      MJ.CA1D.init(s.cur, p.init, rng, p.density);
      s.ring.push(0).set(s.cur);
      for (let j = 1; j < gh; j++) advance(s, p);
      return s;
    },

    draw(env, s) {
      const { p } = env;
      s.acc += p.speed;
      let n = Math.floor(s.acc);
      s.acc -= n;
      n = Math.min(n, s.gh);
      for (let i = 0; i < n; i++) advance(s, p);

      const { gw, gh, ring, lab, size } = s;
      const N = gw * gh;
      const tv = p.target === 'celle nere' ? 1 : 0;
      const diag = p.conn === '8 vicini';

      // union-find sui cluster 4-connessi (righe = tempo, colonne cicliche)
      const find = (i) => { while (lab[i] !== i) { lab[i] = lab[lab[i]]; i = lab[i]; } return i; };
      const st = (j) => ring.row(j);
      for (let j = 0; j < gh; j++) {
        const row = st(j), up = j > 0 ? st(j - 1) : null;
        for (let i = 0; i < gw; i++) {
          const k = j * gw + i;
          if (row[i] !== tv) { lab[k] = -1; continue; }
          lab[k] = k;
          if (i > 0 && row[i - 1] === tv) union(lab, find, k, k - 1);
          if (up && up[i] === tv) union(lab, find, k, k - gw);
          if (diag && up) {
            const il = i === 0 ? gw - 1 : i - 1, ir = i === gw - 1 ? 0 : i + 1;
            if (up[il] === tv) union(lab, find, k, (j - 1) * gw + il);
            if (up[ir] === tv) union(lab, find, k, (j - 1) * gw + ir);
          }
        }
        if (row[0] === tv && row[gw - 1] === tv) union(lab, find, j * gw, j * gw + gw - 1);
      }
      size.fill(0);
      for (let k = 0; k < N; k++) if (lab[k] >= 0) size[find(k)]++;

      if (!s.vals || s.vals.length !== N) s.vals = new Float32Array(N);
      const vals = s.vals;
      const K = Math.max(2, p.levels | 0);
      const ls = Math.max(0.05, p.logStep);
      for (let k = 0; k < N; k++) {
        let q = 0;
        if (lab[k] >= 0) {
          const r = find(k);
          if (p.colorBy === 'cluster') {
            // tinta stabile: legata al passo assoluto e alla colonna della radice
            const j = (r / gw) | 0, i = r % gw;
            q = 1 + Math.floor(MJ.hash(ring.time(j), i, 91) * (K - 1));
          } else {
            q = 1 + Math.min(K - 2, Math.floor(Math.log2(size[r]) / ls));
          }
        }
        vals[k] = (q + 0.5) / K;
      }
      MJ.Grid.draw(env, s.grid, vals, gw, gh, p, K);
      if (p.plot) drawPlot(env, s);
    },
  });

  function union(lab, find, a, b) {
    const ra = find(a), rb = find(b);
    if (ra !== rb) { if (ra < rb) lab[rb] = ra; else lab[ra] = rb; }
  }

  function advance(s, p) {
    MJ.CA1D.step(s.cur, s.nxt, p.rule, 1, true);
    const t = s.cur; s.cur = s.nxt; s.nxt = t;
    s.t++;
    s.ring.push(s.t).set(s.cur);
  }

  /** riquadro HUD con P(S ≥ s) in scala log-log e pendenza stimata */
  function drawPlot(env, s) {
    const { ctx, w, h, lut } = env;
    const { lab, size } = s;
    const sizes = [];
    for (let k = 0; k < lab.length; k++) if (lab[k] === k && size[k] > 0) sizes.push(size[k]);
    if (sizes.length < 3) return;
    sizes.sort((a, b) => a - b);
    const n = sizes.length;
    const pts = [];
    for (let i = 0; i < n; i++) {
      if (i < n - 1 && sizes[i + 1] === sizes[i]) continue;
      // P(S ≥ s) = elementi da i in poi... usiamo il primo indice del valore
      let f = i; while (f > 0 && sizes[f - 1] === sizes[i]) f--;
      pts.push([Math.log10(sizes[i]), Math.log10((n - f) / n)]);
    }
    // regressione lineare
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const [x, y] of pts) { sx += x; sy += y; sxx += x * x; sxy += x * y; }
    const m = pts.length;
    const slope = (m * sxy - sx * sy) / (m * sxx - sx * sx || 1);
    const icp = (sy - slope * sx) / m;

    const u = w / 1080;
    const W = 330 * u, H = 230 * u, X = w - W - 24 * u, Y = 24 * u;
    ctx.save();
    ctx.fillStyle = 'rgba(12,9,7,0.88)';
    ctx.fillRect(X, Y, W, H);
    ctx.strokeStyle = lut.css[230];
    ctx.lineWidth = Math.max(1, 2 * u);
    ctx.strokeRect(X, Y, W, H);
    ctx.beginPath(); ctx.rect(X, Y, W, H); ctx.clip();
    const px0 = X + 40 * u, py0 = Y + H - 34 * u, pw = W - 60 * u, ph = H - 70 * u;
    const xmax = Math.max(1, pts[pts.length - 1][0]);
    const ymin = Math.min(-1, pts[pts.length - 1][1]);
    const mx = (x) => px0 + (x / xmax) * pw;
    const my = (y) => py0 - ph + (y / ymin) * ph; // y=0 (P=1) in alto
    ctx.beginPath();
    ctx.moveTo(px0, py0 - ph); ctx.lineTo(px0, py0); ctx.lineTo(px0 + pw, py0);
    ctx.stroke();
    ctx.fillStyle = lut.css[200];
    for (const [x, y] of pts) {
      ctx.fillRect(mx(x) - 3 * u, my(y) - 3 * u, 6 * u, 6 * u);
    }
    ctx.strokeStyle = lut.css[120];
    ctx.setLineDash([6 * u, 5 * u]);
    ctx.beginPath();
    ctx.moveTo(mx(0), my(icp));
    ctx.lineTo(mx(xmax), my(icp + slope * xmax));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#f3ecd0';
    ctx.font = `${Math.round(17 * u)}px "Geist Pixel", monospace`;
    ctx.fillText(MJ.t('P(S ≥ s)  ·  log-log'), X + 14 * u, Y + 24 * u);
    ctx.fillStyle = lut.css[230];
    ctx.font = `bold ${Math.round(20 * u)}px "Doto", monospace`;
    ctx.textAlign = 'right';
    ctx.fillText(`${MJ.t('pendenza')} ${slope.toFixed(2)}`, X + W - 14 * u, Y + H - 12 * u);
    ctx.restore();
  }
})();
