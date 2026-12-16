/* ==========================================================================
   FLOW FIELD
   Migliaia di particelle seguono un campo vettoriale di Perlin noise che
   evolve nel tempo. Le scie si accumulano o svaniscono.

   Loop nativo: il campo usa rumore loopabile e ogni particella nasce
   secondo un calendario periodico (posizione di nascita = hash del suo
   indice e del numero di nascita mod N) → dopo un ciclo di pre-roll lo
   stato si ripete esattamente ogni L frame.
   ========================================================================== */
(() => {
  'use strict';

  const BUCKETS = 32;
  const TAIL_MAX = 96;

  function push(P, i, x, y) {
    const T = P.T;
    const hd = (P.hh[i] = (P.hh[i] + 1) % T);
    P.hx[i * T + hd] = x; P.hy[i * T + hd] = y;
    if (P.hc[i] < T) P.hc[i]++;
  }

  MJ.register({
    id: 'flow-field',
    name: 'Dumuzi',
    category: 'Particelle',
    mode: 'FLOW FIELD MODE',
    description: "La sua presenza è associata alla vegetazione, alla fertilità e al ciclo delle stagioni. Era l’amato marito di Inanna e la sua storia è segnata dall’amore e dalla tragedia. La sua discesa negli inferi divenne un simbolo della morte e del ritorno alla vita nella natura.",
    thumbFrames: 90,
    loop: 'native',

    params: [
      { key: 'count', label: 'Particelle', type: 'range', min: 100, max: 30000, step: 50, value: 1500, reset: true, rand: false, group: 'Sistema' },
      { key: 'life', label: 'Vita (frame)', type: 'range', min: 10, max: 800, step: 1, value: 220 },
      { key: 'noiseScale', label: 'Scala campo', type: 'range', min: 0.2, max: 10, step: 0.01, value: 2.2, group: 'Campo' },
      { key: 'turn', label: 'Torsione', type: 'range', min: 0.5, max: 8, step: 0.01, value: 2.0 },
      { key: 'octaves', label: 'Dettaglio', type: 'range', min: 0, max: 1, step: 0.01, value: 0.3 },
      { key: 'evolve', label: 'Evoluzione', type: 'range', min: 0, max: 1, step: 0.001, value: 0.12 },
      { key: 'speed', label: 'Velocità', type: 'range', min: 0.2, max: 8, step: 0.01, value: 1.6, group: 'Render' },
      { key: 'width', label: 'Spessore', type: 'range', min: 0.25, max: 24, step: 0.01, value: 3.5 },
      { key: 'alpha', label: 'Opacità', type: 'range', min: 0.02, max: 1, step: 0.01, value: 0.5 },
      { key: 'fade', label: 'Dissolvenza scie', type: 'range', min: 0, max: 0.3, step: 0.001, value: 0.03 },
      { key: 'colorMode', label: 'Colore da', type: 'select', options: ['angle', 'position', 'index'], value: 'angle' },
      { key: 'look', label: 'Aspetto', type: 'select', options: ['nastri', 'linee'], value: 'nastri', group: 'Bold' },
      { key: 'levels', label: 'Colori', type: 'range', min: 2, max: 8, step: 1, value: 4 },
      { key: 'tail', label: 'Lunghezza nastro', type: 'range', min: 2, max: 96, step: 1, value: 28 },
      { key: 'outline', label: 'Contorno (px)', type: 'range', min: 0, max: 8, step: 0.1, value: 1.5 },
      { key: 'lightInk', label: 'Inchiostro chiaro', type: 'bool', value: false },
    ],

    presets: {
      'Silk': { noiseScale: 1.4, turn: 1.6, octaves: 0.1, fade: 0, alpha: 0.12, width: 0.8, speed: 1.2 },
      'Storm': { noiseScale: 4.5, turn: 4, octaves: 0.6, fade: 0.06, alpha: 0.7, speed: 3 },
      'Contour': { noiseScale: 2.5, turn: 6, octaves: 0, fade: 0.015, alpha: 0.4, colorMode: 'position' },
      'Drift': { noiseScale: 0.8, turn: 1.2, evolve: 0.4, fade: 0.1, alpha: 0.9, width: 2.2, speed: 2 },
      'Silk linee': { noiseScale: 1.4, turn: 1.6, octaves: 0.1, fade: 0, alpha: 0.12, width: 0.8, speed: 1.2, look: 'linee' },
      'Nastri': { count: 900, noiseScale: 1.6, turn: 2, octaves: 0, width: 9, tail: 40, outline: 3, speed: 2.5, levels: 4 },
      'Spaghetti': { count: 2500, noiseScale: 2.6, turn: 3, octaves: 0.2, width: 4, tail: 60, outline: 1.5, levels: 3, colorMode: 'position' },
      'Pennellate': { count: 350, noiseScale: 1, turn: 1.4, octaves: 0, width: 22, tail: 24, outline: 4, levels: 5, speed: 3, colorMode: 'index' },
    },

    setup(env) {
      const { w, h, p, rng, ctx, lut } = env;
      const n = p.count | 0;
      const P = {
        n,
        x: new Float32Array(n),
        y: new Float32Array(n),
        age: new Float32Array(n),
        off: new Float32Array(n),
        birth: new Int32Array(n).fill(-1),
        dead: new Uint8Array(n),
        salt: (rng() * 1e6) | 0,
        buckets: Array.from({ length: BUCKETS }, () => []),
        // code dei nastri (look "nastri"): ring di T posizioni per particella
        T: TAIL_MAX,
        hx: new Float32Array(n * TAIL_MAX), hy: new Float32Array(n * TAIL_MAX),
        hh: new Uint16Array(n), hc: new Uint16Array(n), col: new Float32Array(n),
      };
      for (let i = 0; i < n; i++) {
        P.x[i] = rng() * w; P.y[i] = rng() * h;
        P.age[i] = rng() * p.life;
        P.off[i] = rng();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = lut.css[0];
      ctx.fillRect(0, 0, w, h);
      return P;
    },

    draw(env, P) {
      const { w, h, p, time, ctx, lut, noise, rng, frame } = env;
      const m = Math.min(w, h);
      const loop = env.loop;

      const bold = p.look !== 'linee';
      // in loop le scie devono svanire, altrimenti l'accumulo non si ripete
      const fade = loop ? Math.max(p.fade, 0.03) : p.fade;
      if (!bold && fade > 0) {
        ctx.globalAlpha = fade;
        ctx.fillStyle = lut.css[0];
        ctx.fillRect(0, 0, w, h);
      }

      const k = p.noiseScale / m;
      const z = time * p.evolve;
      const span = (env.L / env.fps) * p.evolve;
      const sp = p.speed * (m / 540);
      const ang = Math.PI * p.turn;
      const oct = p.octaves;
      const B = P.buckets;
      for (const b of B) b.length = 0;

      // calendario periodico delle nascite
      const nb = Math.max(1, Math.round(env.L / p.life));
      const lifeL = env.L / nb;

      const field = (x, y) => {
        let nv = loop ? MJ.loopNoise(noise, x * k, y * k, 0, env.phase, span) : noise(x * k, y * k, z);
        if (oct > 0) {
          nv += oct * 0.5 * (loop
            ? MJ.loopNoise(noise, x * k * 3.1, y * k * 3.1, 11, env.phase, span * 1.7)
            : noise(x * k * 3.1, y * k * 3.1, z * 1.7 + 11));
        }
        return nv;
      };

      for (let i = 0; i < P.n; i++) {
        if (loop) {
          // frame assoluto: bi(frame + L) = bi(frame) + nb → stesso slot
          const bi = Math.floor((frame + P.off[i] * lifeL) / lifeL);
          const slot = ((bi % nb) + nb) % nb;
          if (bi !== P.birth[i]) {
            P.birth[i] = bi;
            P.x[i] = MJ.hash(i, slot * 2, P.salt) * w;
            P.y[i] = MJ.hash(i, slot * 2 + 1, P.salt) * h;
            P.dead[i] = 0;
            P.hc[i] = 0;
            continue;
          }
          if (P.dead[i]) { if (P.hc[i] > 0) P.hc[i]--; continue; } // la coda si ritira
        }

        const x = P.x[i], y = P.y[i];
        const nv = field(x, y);
        const a = nv * ang;
        const nx = x + Math.cos(a) * sp;
        const ny = y + Math.sin(a) * sp;

        let t;
        if (p.colorMode === 'position') t = (x / w) * 0.5 + (y / h) * 0.5;
        else if (p.colorMode === 'index') t = i / P.n;
        else t = nv * 0.85 + 0.5;
        let bk = (t * BUCKETS) | 0;
        bk = bk < 0 ? 0 : bk >= BUCKETS ? BUCKETS - 1 : bk;
        if (bold) {
          if (P.hc[i] === 0) { P.col[i] = t; push(P, i, x, y); }
        } else B[bk].push(x, y, nx, ny);

        const out = nx < 0 || ny < 0 || nx > w || ny > h;
        if (loop) {
          if (out) P.dead[i] = 1;
          else { P.x[i] = nx; P.y[i] = ny; if (bold) push(P, i, nx, ny); }
        } else {
          P.age[i] += 1;
          if (out || P.age[i] > p.life) {
            P.x[i] = rng() * w; P.y[i] = rng() * h; P.age[i] = 0; P.hc[i] = 0;
          } else { P.x[i] = nx; P.y[i] = ny; if (bold) push(P, i, nx, ny); }
        }
      }

      ctx.lineCap = 'round';
      if (p.look !== 'linee') {
        // bold: nastri opachi a pochi colori piatti, con contorno d'inchiostro
        const K = Math.max(2, p.levels | 0);
        const lw = Math.max(0.5, p.width * (m / 1080));
        const ol = p.outline * (m / 1080);
        ctx.globalAlpha = 1;
        // si ridisegna tutto: code intere, prima i contorni poi i colori
        ctx.fillStyle = lut.css[0];
        ctx.fillRect(0, 0, w, h);
        ctx.lineJoin = 'round';
        const T = P.T, tl = Math.max(2, Math.min(T, p.tail | 0));
        const paths = Array.from({ length: K }, () => new Path2D());
        for (let i = 0; i < P.n; i++) {
          const c = Math.min(P.hc[i], tl);
          if (c < 2) continue;
          let q = Math.floor(P.col[i] * K);
          q = q < 0 ? 0 : q >= K ? K - 1 : q;
          const path = paths[q], o = i * T, hd = P.hh[i];
          let k0 = (hd - c + 1 + T) % T;
          path.moveTo(P.hx[o + k0], P.hy[o + k0]);
          for (let k = 1; k < c; k++) {
            k0 = (k0 + 1) % T;
            path.lineTo(P.hx[o + k0], P.hy[o + k0]);
          }
        }
        if (ol > 0) {
          ctx.strokeStyle = p.lightInk ? '#f3ecd0' : '#0c0907';
          ctx.lineWidth = lw + ol * 2;
          for (const path of paths) ctx.stroke(path);
        }
        ctx.lineWidth = lw;
        paths.forEach((path, q) => {
          ctx.strokeStyle = lut.css[Math.round(((q + 1) / K) * 255)];
          ctx.stroke(path);
        });
        return;
      }
      ctx.globalAlpha = p.alpha;
      ctx.lineWidth = Math.max(0.2, p.width * (m / 1080));
      for (let b = 0; b < BUCKETS; b++) {
        const seg = B[b];
        if (!seg.length) continue;
        ctx.strokeStyle = lut.css[(40 + ((b + 0.5) / BUCKETS) * 215) | 0];
        ctx.beginPath();
        for (let j = 0; j < seg.length; j += 4) {
          ctx.moveTo(seg[j], seg[j + 1]);
          ctx.lineTo(seg[j + 2], seg[j + 3]);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    },
  });
})();
