/* ==========================================================================
   REACTION-DIFFUSION (Gray-Scott)
   Due sostanze A e B diffondono e reagiscono: A + 2B → 3B.
   Un campo di rumore modula "kill" nello spazio e nel tempo, così il
   pattern non si congela mai.
   ========================================================================== */
(() => {
  'use strict';

  MJ.register({
    id: 'reaction-diffusion',
    name: 'Enki',
    category: 'Simulazione',
    mode: 'REACTION DIFFUSION MODE',
    description: "Il dio della saggezza, dell’acqua dolce e della magia. Intelligente e misterioso, era il protettore dell’umanità e spesso interveniva per salvare le persone dalle decisioni crudeli degli altri dei. Rappresentava la conoscenza e il potere della creazione.",
    thumbFrames: 140,
    thumbLoop: 'pingpong', // hub thumbnail: forward and back instead of a cross-fade
    thumbL: 45,
    thumbSkip: 3,
    loop: 'crossfade',

    params: [
      { key: 'feed', label: 'Feed', type: 'range', min: 0.01, max: 0.1, step: 0.0001, value: 0.0545, group: 'Chimica', rmin: 0.02, rmax: 0.07 },
      { key: 'kill', label: 'Kill', type: 'range', min: 0.04, max: 0.075, step: 0.0001, value: 0.062, rmin: 0.055, rmax: 0.066 },
      { key: 'dA', label: 'Diffusione A', type: 'range', min: 0.2, max: 1.4, step: 0.01, value: 1.0, rand: false },
      { key: 'dB', label: 'Diffusione B', type: 'range', min: 0.1, max: 0.8, step: 0.01, value: 0.5, rand: false },
      { key: 'iter', label: 'Iterazioni / frame', type: 'range', min: 1, max: 40, step: 1, value: 14, rand: false },
      { key: 'warp', label: 'Deformazione', type: 'range', min: 0, max: 1, step: 0.01, value: 0.35, group: 'Animazione' },
      { key: 'warpScale', label: 'Scala deform.', type: 'range', min: 0.3, max: 8, step: 0.01, value: 2.2 },
      { key: 'warpSpeed', label: 'Velocità deform.', type: 'range', min: 0, max: 1, step: 0.01, value: 0.15 },
      { key: 'scale', label: 'Dimensione cella', type: 'range', min: 1, max: 8, step: 1, value: 3, reset: true, rand: false, group: 'Griglia' },
      { key: 'seedMode', label: 'Innesco', type: 'select', options: ['center', 'scatter', 'noise', 'testo / logo'], value: 'scatter', reset: true },
      { key: 'contrast', label: 'Contrasto', type: 'range', min: 0.5, max: 4, step: 0.01, value: 1.7, group: 'Render' },
      { key: 'smooth', label: 'Interpolazione (classico)', type: 'bool', value: true },
      ...MJ.Grid.params({ extraViews: ['classico'], view: 'bands', levels: 3, outline: 2.5 }),
    ],

    presets: {
      'Coral': { feed: 0.0545, kill: 0.062 },
      'Mitosis': { feed: 0.0367, kill: 0.0649 },
      'Worms': { feed: 0.078, kill: 0.061 },
      'Maze': { feed: 0.029, kill: 0.057 },
      'Solitons': { feed: 0.03, kill: 0.062 },
      'U-Skate': { feed: 0.062, kill: 0.0609 },
      'Waves': { feed: 0.014, kill: 0.045 },
      'Coral classico': { feed: 0.0545, kill: 0.062, view: 'classico' },
      'Macchie piatte': { feed: 0.0367, kill: 0.0649, view: 'cells', levels: 2, contrast: 2.4 },
      'Labirinto a fasce': { feed: 0.029, kill: 0.057, view: 'bands', levels: 4, outline: 4 },
      'Puntini': { feed: 0.078, kill: 0.061, view: 'halftone', levels: 4, scale: 6 },
    },

    setup(env) {
      const { w, h, p, rng, noise } = env;
      const cs = Math.max(1, Math.round(p.scale * (env.px || 1)));
      const gw = Math.max(16, Math.floor(w / cs));
      const gh = Math.max(16, Math.floor(h / cs));
      const N = gw * gh;
      const s = {
        gw, gh,
        A: new Float32Array(N).fill(1), B: new Float32Array(N),
        A2: new Float32Array(N), B2: new Float32Array(N),
        K: new Float32Array(N),
        off: document.createElement('canvas'),
        grid: {}, vals: new Float32Array(N),
      };
      s.off.width = gw; s.off.height = gh;
      s.octx = s.off.getContext('2d');
      s.img = s.octx.createImageData(gw, gh);

      const disc = (cx, cy, r) => {
        for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
          if (x * x + y * y > r * r) continue;
          const xx = (cx + x + gw) % gw, yy = (cy + y + gh) % gh;
          s.B[yy * gw + xx] = 1; s.A[yy * gw + xx] = 0.5;
        }
      };
      if (p.seedMode === 'testo / logo' && MJ.shape && MJ.shape.ready()) {
        // la forma (Testo / Logo) è il reagente B: la scritta si trasforma
        const m = MJ.shape.sample(gw, gh);
        for (let i = 0; i < N; i++) if (m[i] > 0.5) { s.B[i] = 1; s.A[i] = 0.5; }
      } else if (p.seedMode === 'center') {
        const r = Math.max(3, Math.min(gw, gh) * 0.08) | 0;
        for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
          const i = ((gh >> 1) + y) * gw + (gw >> 1) + x;
          if (rng() < 0.85) { s.B[i] = 1; s.A[i] = 0.5; }
        }
      } else if (p.seedMode === 'scatter') {
        const n = 10 + ((rng() * 25) | 0);
        for (let k = 0; k < n; k++) disc((rng() * gw) | 0, (rng() * gh) | 0, 2 + ((rng() * 5) | 0));
      } else {
        const sc = 6 / Math.min(gw, gh);
        for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
          if (noise(x * sc, y * sc, 3.3) > 0.28) { const i = y * gw + x; s.B[i] = 1; s.A[i] = 0.5; }
        }
      }
      return s;
    },

    draw(env, s) {
      const { w, h, p, time, ctx, lut, noise } = env;
      const { gw, gh, K } = s;
      const f = p.feed, kill = p.kill, dA = p.dA, dB = p.dB;

      // mappa di kill modulata dal rumore
      if (p.warp > 0) {
        const sx = p.warpScale / gw, sy = p.warpScale / gw;
        const z = time * p.warpSpeed;
        const amp = p.warp * 0.0045;
        const span = (env.L / env.fps) * p.warpSpeed;
        for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
          K[y * gw + x] = kill + amp * (env.loop
            ? MJ.loopNoise(noise, x * sx, y * sy, 0, env.phase, span)
            : noise(x * sx, y * sy, z));
        }
      } else K.fill(kill);

      const iters = p.iter | 0;
      for (let it = 0; it < iters; it++) {
        const A = s.A, B = s.B, A2 = s.A2, B2 = s.B2;
        for (let y = 0; y < gh; y++) {
          const y0 = y * gw;
          const ym = (y === 0 ? gh - 1 : y - 1) * gw;
          const yp = (y === gh - 1 ? 0 : y + 1) * gw;
          for (let x = 0; x < gw; x++) {
            const xm = x === 0 ? gw - 1 : x - 1;
            const xp = x === gw - 1 ? 0 : x + 1;
            const i = y0 + x;
            const a = A[i], b = B[i];
            const la = 0.2 * (A[y0 + xm] + A[y0 + xp] + A[ym + x] + A[yp + x]) +
                       0.05 * (A[ym + xm] + A[ym + xp] + A[yp + xm] + A[yp + xp]) - a;
            const lb = 0.2 * (B[y0 + xm] + B[y0 + xp] + B[ym + x] + B[yp + x]) +
                       0.05 * (B[ym + xm] + B[ym + xp] + B[yp + xm] + B[yp + xp]) - b;
            const abb = a * b * b;
            let na = a + dA * la - abb + f * (1 - a);
            let nb = b + dB * lb + abb - (K[i] + f) * b;
            A2[i] = na < 0 ? 0 : na > 1 ? 1 : na;
            B2[i] = nb < 0 ? 0 : nb > 1 ? 1 : nb;
          }
        }
        s.A = A2; s.A2 = A; s.B = B2; s.B2 = B;
      }

      // render bold: campo → fasce piatte del motore Grid
      if (p.view !== 'classico') {
        const A = s.A, B = s.B, vals = s.vals;
        const c = p.contrast * 0.5;
        for (let i = 0; i < vals.length; i++) {
          const v = (1 - A[i] + B[i]) * c;
          vals[i] = v < 0 ? 0 : v > 0.9999 ? 0.9999 : v;
        }
        MJ.Grid.draw(env, s.grid, vals, gw, gh, p);
        return;
      }

      // colore (classico)
      const px = new Uint32Array(s.img.data.buffer);
      const A = s.A, B = s.B, lut32 = lut.u32;
      const cst = p.contrast * 0.5 * 255;
      for (let i = 0; i < px.length; i++) {
        let v = (1 - A[i] + B[i]) * cst;
        v = v < 0 ? 0 : v > 255 ? 255 : v;
        px[i] = lut32[v | 0];
      }
      s.octx.putImageData(s.img, 0, 0);
      ctx.imageSmoothingEnabled = !!p.smooth;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(s.off, 0, 0, w, h);
    },
  });
})();
