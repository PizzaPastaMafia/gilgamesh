/* ==========================================================================
   BOIDS
   Stormi alla Reynolds: ogni agente guarda i vicini entro un raggio e
   somma tre spinte — separazione, allineamento, coesione — più un punto
   d'attrazione che percorre una curva di Lissajous e, volendo, un
   predatore che li disperde. Più specie possono allinearsi solo con la
   propria. Ricerca dei vicini con griglia spaziale; mondo toroidale in
   coordinate normalizzate (identico in anteprima ed export).

   Look:
     frecce   → triangoli piatti colorati per direzione / specie / velocità
     scie     → nastri delle ultime posizioni, a tinta piena
     densità  → densità dello stormo sfocata e passata al Grid renderer
   ========================================================================== */
(() => {
  'use strict';

  const TAU = Math.PI * 2;

  MJ.register({
    id: 'boids',
    name: 'Pazuzu',
    category: 'Particelle',
    mode: 'BOIDS MODE',
    description: "Uno spirito demoniaco associato a venti distruttivi e tempeste. Aveva un aspetto terrificante, con un volto mostruoso, ali e artigli. Nonostante la sua natura spaventosa, era anche invocato come figura protettrice contro altri spiriti maligni, specialmente per difendere le donne incinte e i neonati.",
    thumbFrames: 120,
    loop: 'crossfade',

    params: [
      { key: 'count', label: 'Agenti', type: 'range', min: 20, max: 2500, step: 1, value: 500, reset: true, rand: false, group: 'Stormo' },
      { key: 'species', label: 'Specie', type: 'range', min: 1, max: 4, step: 1, value: 1, reset: true },
      { key: 'vision', label: 'Raggio visivo', type: 'range', min: 0.01, max: 0.15, step: 0.001, value: 0.05 },
      { key: 'sep', label: 'Separazione', type: 'range', min: 0, max: 4, step: 0.01, value: 1.6 },
      { key: 'ali', label: 'Allineamento', type: 'range', min: 0, max: 4, step: 0.01, value: 1 },
      { key: 'coh', label: 'Coesione', type: 'range', min: 0, max: 4, step: 0.01, value: 0.8 },
      { key: 'speed', label: 'Velocità', type: 'range', min: 0.001, max: 0.012, step: 0.0001, value: 0.004 },
      { key: 'turn', label: 'Agilità', type: 'range', min: 0.02, max: 0.5, step: 0.001, value: 0.12 },
      { key: 'attract', label: 'Attrazione bersaglio', type: 'range', min: 0, max: 2, step: 0.01, value: 0.3, group: 'Ambiente' },
      { key: 'predator', label: 'Predatore', type: 'range', min: 0, max: 4, step: 0.01, value: 0 },
      { key: 'pathCycles', label: 'Giri del bersaglio', type: 'range', min: 1, max: 4, step: 1, value: 1 },
      { key: 'look', label: 'Look', type: 'select', options: ['frecce', 'scie', 'densità'], value: 'frecce', group: 'Render' },
      { key: 'colorBy', label: 'Colore per', type: 'select', options: ['direzione', 'specie', 'velocità'], value: 'direzione' },
      { key: 'size', label: 'Dimensione', type: 'range', min: 2, max: 40, step: 0.1, value: 18 },
      { key: 'trail', label: 'Lunghezza scie', type: 'range', min: 2, max: 40, step: 1, value: 14, reset: true },
      { key: 'levels', label: 'Colori', type: 'range', min: 2, max: 8, step: 1, value: 4 },
      { key: 'blob', label: 'Morbidezza densità', type: 'range', min: 1, max: 6, step: 1, value: 3 },
      { key: 'cells', label: 'Celle densità', type: 'range', min: 40, max: 300, step: 1, value: 140, rand: false },
      ...MJ.Grid.params({ view: 'bands', levels: false, outline: 2 }),
    ],

    presets: {
      'Stormo': { look: 'frecce', colorBy: 'direzione', count: 500, size: 20, ali: 1.4, coh: 1, levels: 4 },
      'Banchi': { look: 'frecce', colorBy: 'specie', species: 3, count: 800, size: 13, vision: 0.045, ali: 1.4, coh: 1.1, levels: 3 },
      'Nastri': { look: 'scie', colorBy: 'direzione', count: 260, size: 9, trail: 24, levels: 5 },
      'Fuga': { look: 'frecce', predator: 2.5, attract: 0.1, count: 900, size: 12, colorBy: 'velocità' },
      'Nuvole': { look: 'densità', count: 1500, blob: 4, levels: 4, view: 'bands', outline: 3 },
      'Sciame a pixel': { look: 'densità', count: 1200, cells: 70, blob: 2, levels: 3, view: 'cells', gap: 0.1 },
      'Vortice': { look: 'scie', attract: 1.2, coh: 0.4, ali: 2, count: 400, trail: 30, size: 7, levels: 3, pathCycles: 2 },
    },

    setup(env) {
      const { p, w, h, rng } = env;
      const H = h / w;
      const n = p.count | 0;
      const s = {
        n, H,
        x: new Float32Array(n), y: new Float32Array(n), vx: new Float32Array(n), vy: new Float32Array(n),
        sp: new Uint8Array(n), T: Math.max(2, p.trail | 0), hx: null, hy: null, hk: 0, hn: 0,
        grid: {},
      };
      for (let i = 0; i < n; i++) {
        s.x[i] = rng(); s.y[i] = rng() * H;
        const a = rng() * TAU;
        s.vx[i] = Math.cos(a) * p.speed; s.vy[i] = Math.sin(a) * p.speed;
        s.sp[i] = (rng() * Math.max(1, p.species | 0)) | 0;
      }
      s.hx = new Float32Array(n * s.T); s.hy = new Float32Array(n * s.T);
      return s;
    },

    draw(env, s) {
      const { p, w, h, ctx, lut, frame, L } = env;
      step(s, p, frame, L);
      const K = Math.max(2, p.levels | 0);
      const levelOf = (i) => {
        let t;
        if (p.colorBy === 'specie') t = s.sp[i] / Math.max(1, (p.species | 0) - 1 || 1);
        else if (p.colorBy === 'velocità') t = Math.min(1, Math.hypot(s.vx[i], s.vy[i]) / (p.speed * 1.6));
        else t = (Math.atan2(s.vy[i], s.vx[i]) / TAU + 1) % 1;
        return Math.min(K - 1, (t * K) | 0);
      };
      const col = (q) => lut.css[Math.round((0.45 + (0.55 * q) / (K - 1)) * 255)];

      if (p.look === 'densità') return drawDensity(env, s, p);

      ctx.fillStyle = lut.css[0];
      ctx.fillRect(0, 0, w, h);
      const k = w; // mondo normalizzato → pixel
      const sz = p.size * (w / 1080);
      const n = s.n;

      if (p.look === 'scie') {
        const T = s.T, hn = s.hn;
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.lineWidth = sz;
        for (let q = 0; q < K; q++) {
          ctx.beginPath();
          for (let i = 0; i < n; i++) {
            if (levelOf(i) !== q) continue;
            let started = false, px0 = 0, py0 = 0;
            for (let j = hn - 1; j >= 0; j--) {
              const o = i * T + ((s.hk - 1 - j + T * 2) % T);
              const X = s.hx[o] * k, Y = s.hy[o] * k;
              // salta il tratto che attraversa il bordo del toro
              if (!started || Math.abs(X - px0) > w / 3 || Math.abs(Y - py0) > h / 3) ctx.moveTo(X, Y);
              else ctx.lineTo(X, Y);
              started = true; px0 = X; py0 = Y;
            }
          }
          ctx.strokeStyle = col(q);
          ctx.stroke();
        }
        return;
      }

      // frecce: triangoli piatti, un colore per livello
      for (let q = 0; q < K; q++) {
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          if (levelOf(i) !== q) continue;
          const X = s.x[i] * k, Y = s.y[i] * k;
          const m = Math.hypot(s.vx[i], s.vy[i]) || 1;
          const ux = s.vx[i] / m, uy = s.vy[i] / m;
          ctx.moveTo(X + ux * sz, Y + uy * sz);
          ctx.lineTo(X - ux * sz * 0.6 - uy * sz * 0.55, Y - uy * sz * 0.6 + ux * sz * 0.55);
          ctx.lineTo(X - ux * sz * 0.25, Y - uy * sz * 0.25);
          ctx.lineTo(X - ux * sz * 0.6 + uy * sz * 0.55, Y - uy * sz * 0.6 - ux * sz * 0.55);
          ctx.closePath();
        }
        ctx.fillStyle = col(q);
        ctx.fill();
      }
    },
  });

  function step(s, p, frame, L) {
    const { n, H, x, y, vx, vy, sp } = s;
    const R = p.vision, R2 = R * R, sepR2 = R2 * 0.25;
    // griglia spaziale
    const cw = Math.max(1, Math.floor(1 / R)), ch = Math.max(1, Math.floor(H / R));
    const cellOf = (i) => (Math.min(ch - 1, (y[i] / H * ch) | 0)) * cw + Math.min(cw - 1, (x[i] * cw) | 0);
    if (!s.head || s.head.length !== cw * ch) s.head = new Int32Array(cw * ch);
    if (!s.next || s.next.length !== n) s.next = new Int32Array(n);
    const head = s.head, next = s.next;
    head.fill(-1);
    for (let i = 0; i < n; i++) { const c = cellOf(i); next[i] = head[c]; head[c] = i; }

    // bersaglio su Lissajous (periodico sul loop) e predatore in controfase
    const ph = ((frame % L) / L) * TAU * (p.pathCycles | 0);
    const tx = 0.5 + 0.32 * Math.sin(ph), ty = H * (0.5 + 0.32 * Math.sin(2 * ph + 0.7));
    const qx = 0.5 + 0.35 * Math.sin(ph * 2 + 2), qy = H * (0.5 + 0.35 * Math.cos(ph * 3));
    const vmax = p.speed, fmax = p.turn * vmax;
    const multi = (p.species | 0) > 1;

    for (let i = 0; i < n; i++) {
      let sx = 0, sy = 0, axs = 0, ays = 0, cxs = 0, cys = 0, cnt = 0;
      const ci = Math.min(cw - 1, (x[i] * cw) | 0), cj = Math.min(ch - 1, (y[i] / H * ch) | 0);
      for (let dj = -1; dj <= 1; dj++) {
        const jj = (cj + dj + ch) % ch;
        for (let di = -1; di <= 1; di++) {
          const ii = (ci + di + cw) % cw;
          for (let j = head[jj * cw + ii]; j >= 0; j = next[j]) {
            if (j === i) continue;
            let dx = x[j] - x[i], dy = y[j] - y[i];
            if (dx > 0.5) dx -= 1; else if (dx < -0.5) dx += 1;
            if (dy > H / 2) dy -= H; else if (dy < -H / 2) dy += H;
            const d2 = dx * dx + dy * dy;
            if (d2 > R2 || d2 === 0) continue;
            if (d2 < sepR2) { sx -= dx / d2; sy -= dy / d2; }
            if (multi && sp[j] !== sp[i]) { sx -= dx / d2 * 0.3; sy -= dy / d2 * 0.3; continue; }
            axs += vx[j]; ays += vy[j]; cxs += dx; cys += dy; cnt++;
          }
        }
      }
      let fx = 0, fy = 0;
      const steer = (ux, uy, wgt) => {
        const m = Math.hypot(ux, uy);
        if (m < 1e-9 || wgt === 0) return;
        fx += ((ux / m) * vmax - vx[i]) * wgt;
        fy += ((uy / m) * vmax - vy[i]) * wgt;
      };
      steer(sx, sy, p.sep);
      if (cnt) { steer(axs, ays, p.ali); steer(cxs, cys, p.coh); }
      if (p.attract > 0) {
        let dx = tx - x[i], dy = ty - y[i];
        if (dx > 0.5) dx -= 1; else if (dx < -0.5) dx += 1;
        if (dy > H / 2) dy -= H; else if (dy < -H / 2) dy += H;
        steer(dx, dy, p.attract * 0.3);
      }
      if (p.predator > 0) {
        let dx = x[i] - qx, dy = y[i] - qy;
        if (dx > 0.5) dx -= 1; else if (dx < -0.5) dx += 1;
        if (dy > H / 2) dy -= H; else if (dy < -H / 2) dy += H;
        const d2 = dx * dx + dy * dy;
        if (d2 < 0.04) steer(dx, dy, p.predator * (1 - d2 / 0.04) * 2);
      }
      const fm = Math.hypot(fx, fy);
      if (fm > fmax) { fx *= fmax / fm; fy *= fmax / fm; }
      let nvx = vx[i] + fx, nvy = vy[i] + fy;
      const vm = Math.hypot(nvx, nvy);
      const lim = vmax * (p.predator > 0 ? 1.6 : 1);
      if (vm > lim) { nvx *= lim / vm; nvy *= lim / vm; }
      else if (vm < vmax * 0.4) { nvx *= (vmax * 0.4) / (vm || 1); nvy *= (vmax * 0.4) / (vm || 1); }
      vx[i] = nvx; vy[i] = nvy;
    }
    for (let i = 0; i < n; i++) {
      let nx = x[i] + vx[i], ny = y[i] + vy[i];
      if (nx < 0) nx += 1; else if (nx >= 1) nx -= 1;
      if (ny < 0) ny += H; else if (ny >= H) ny -= H;
      x[i] = nx; y[i] = ny;
    }
    // storia per le scie
    const T = s.T;
    for (let i = 0; i < n; i++) { s.hx[i * T + s.hk] = x[i]; s.hy[i * T + s.hk] = y[i]; }
    s.hk = (s.hk + 1) % T;
    s.hn = Math.min(T, s.hn + 1);
  }

  function drawDensity(env, s, p) {
    const { w, h } = env;
    const gw = p.cells | 0, gh = MJ.Grid.rowsFor(gw, w, h);
    const N = gw * gh;
    if (!s.D || s.D.length !== N) { s.D = new Float32Array(N); s.D2 = new Float32Array(N); s.vals = new Float32Array(N); }
    const D = s.D;
    D.fill(0);
    for (let i = 0; i < s.n; i++) {
      const cx = Math.min(gw - 1, (s.x[i] * gw) | 0), cy = Math.min(gh - 1, (s.y[i] / s.H * gh) | 0);
      D[cy * gw + cx] += 1;
    }
    MJ.CA1D.blur(D, gw, gh, p.blob | 0, 2, s.D2);
    let mx = 0;
    for (let i = 0; i < N; i++) if (D[i] > mx) mx = D[i];
    // scala fissata alla densità media: niente "pompaggio" del contrasto fra un frame e l'altro
    const ref = Math.max(1e-6, (s.n / N) * 6);
    const vals = s.vals;
    for (let i = 0; i < N; i++) { const v = 1 - Math.exp(-D[i] / ref); vals[i] = v > 0.999 ? 0.999 : v; }
    MJ.Grid.draw(env, s.grid, vals, gw, gh, p, p.levels | 0);
  }
})();
