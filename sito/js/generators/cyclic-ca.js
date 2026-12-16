/* ==========================================================================
   CYCLIC CELLULAR AUTOMATA
   Ogni cella ha uno stato 0..N-1. Se almeno T vicini sono nello stato
   successivo (s+1 mod N), la cella avanza. Dal rumore iniziale emergono
   spirali, onde e cristalli.
   ========================================================================== */
(() => {
  'use strict';

  MJ.register({
    id: 'cyclic-ca',
    name: 'Marduk',
    category: 'Automi Cellulari',
    mode: 'CYCLIC AUTOMATA MODE',
    description: "Era il dio protettore di Babilonia e la divinità più importante della città. Coraggioso e potente, combatté contro Tiamat per salvare il mondo dal caos. Dopo averla sconfitta, dal suo corpo Marduk creò il cielo e la terra.",
    thumbFrames: 160,
    loop: 'crossfade',

    params: [
      { key: 'states', label: 'Stati', type: 'range', min: 2, max: 24, step: 1, value: 14, reset: true, group: 'Regola' },
      { key: 'threshold', label: 'Soglia', type: 'range', min: 1, max: 20, step: 1, value: 1, rmax: 6 },
      { key: 'range', label: 'Raggio', type: 'range', min: 1, max: 4, step: 1, value: 1, reset: true, rmax: 3 },
      { key: 'neigh', label: 'Vicinato', type: 'select', options: ['vonneumann', 'moore'], value: 'vonneumann', reset: true },
      { key: 'steps', label: 'Passi / frame', type: 'range', min: 1, max: 8, step: 1, value: 1, rand: false, group: 'Animazione' },
      { key: 'shift', label: 'Rotazione colori', type: 'range', min: 0, max: 1, step: 0.01, value: 0 },
      { key: 'scale', label: 'Dimensione cella', type: 'range', min: 1, max: 12, step: 1, value: 4, reset: true, rand: false, group: 'Griglia' },
      { key: 'smooth', label: 'Interpolazione (classico)', type: 'bool', value: false },
      ...MJ.Grid.params({ extraViews: ['classico'], view: 'cells', levels: 4, outline: 2 }),
      ...MJ.pingpongParams(),
    ],

    presets: {
      'Spirals': { states: 14, threshold: 1, range: 1, neigh: 'vonneumann' },
      '313': { states: 3, threshold: 3, range: 1, neigh: 'moore' },
      'Lava': { states: 8, threshold: 10, range: 3, neigh: 'moore' },
      'Weave': { states: 5, threshold: 4, range: 2, neigh: 'vonneumann' },
      'Crystal': { states: 4, threshold: 5, range: 2, neigh: 'moore' },
      'Tide': { states: 20, threshold: 2, range: 2, neigh: 'moore' },
      'Spirals classico': { states: 14, threshold: 1, range: 1, neigh: 'vonneumann', view: 'classico' },
      'Spirali a 2 colori': { states: 12, threshold: 1, range: 1, neigh: 'vonneumann', levels: 2, scale: 6 },
      'Mosaico': { states: 8, threshold: 3, range: 2, neigh: 'moore', levels: 4, gap: 0.12, scale: 10 },
      'Isobare': { states: 16, threshold: 2, range: 2, neigh: 'moore', view: 'bands', levels: 4, outline: 3 },
    },

    setup(env) {
      const { w, h, p, rng } = env;
      const cs = Math.max(1, Math.round(p.scale * (env.px || 1)));
      const gw = Math.max(8, Math.ceil(w / cs));
      const gh = Math.max(8, Math.ceil(h / cs));
      const N = p.states | 0;
      const a = new Uint8Array(gw * gh);
      for (let i = 0; i < a.length; i++) a[i] = (rng() * N) | 0;

      const r = p.range | 0;
      const offs = [];
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (!dx && !dy) continue;
        if (p.neigh === 'vonneumann' && Math.abs(dx) + Math.abs(dy) > r) continue;
        offs.push(dx, dy);
      }
      const off = document.createElement('canvas');
      off.width = gw; off.height = gh;
      const octx = off.getContext('2d');
      return { grid: {}, vals: new Float32Array(gw * gh), cs, gw, gh, a, b: new Uint8Array(gw * gh), offs: Int8Array.from(offs), off, octx, img: octx.createImageData(gw, gh) };
    },

    draw(env, s) {
      const { w, h, p, time, ctx, lut } = env;
      const { gw, gh, offs } = s;
      const N = p.states | 0;
      const T = Math.min(p.threshold | 0, offs.length / 2);
      const steps = p.steps | 0;

      for (let st = 0; st < steps; st++) {
        const a = s.a, b = s.b;
        for (let y = 0; y < gh; y++) {
          for (let x = 0; x < gw; x++) {
            const i = y * gw + x;
            const cur = a[i];
            const nx = cur + 1 === N ? 0 : cur + 1;
            let c = 0;
            for (let o = 0; o < offs.length; o += 2) {
              let xx = x + offs[o], yy = y + offs[o + 1];
              if (xx < 0) xx += gw; else if (xx >= gw) xx -= gw;
              if (yy < 0) yy += gh; else if (yy >= gh) yy -= gh;
              if (a[yy * gw + xx] === nx && ++c >= T) break;
            }
            b[i] = c >= T ? nx : cur;
          }
        }
        s.a = b; s.b = a;
      }

      if (p.view !== 'classico') {
        // bold: gli N stati raggruppati in pochi colori piatti
        const a = s.a, vals = s.vals;
        for (let i = 0; i < vals.length; i++) vals[i] = (a[i] + 0.5) / N;
        MJ.Grid.draw(env, s.grid, vals, gw, gh, p);
        return;
      }

      const px = new Uint32Array(s.img.data.buffer);
      const lut32 = lut.u32;
      const shift = env.loop
        ? env.phase * Math.round((p.shift * env.L) / env.fps)
        : time * p.shift;
      // tabella stato → colore (evita il LUT[0] troppo scuro)
      const map = new Uint32Array(N);
      for (let k = 0; k < N; k++) {
        const t = (k / N + shift) % 1;
        map[k] = lut32[(18 + t * 237) | 0];
      }
      const a = s.a;
      for (let i = 0; i < px.length; i++) px[i] = map[a[i]];
      s.octx.putImageData(s.img, 0, 0);
      ctx.imageSmoothingEnabled = !!p.smooth;
      ctx.drawImage(s.off, 0, 0, gw * s.cs, gh * s.cs);
    },
  });
})();
