/* ==========================================================================
   GILGAMESH.MOV · automazione parametri
   Ogni parametro numerico può avere una "traccia":
     { keys: [{ f, v, ease }], lfo: { on, shape, cycles, depth, phase } }
   - keys: keyframe interpolati. In modalità loop la curva è ciclica
     (dall'ultimo key si torna al primo) → loop sempre perfetti.
   - lfo: oscillatore sommato al valore. La frequenza è espressa in
     "cicli per durata della timeline", quindi è sempre loopabile.
   ========================================================================== */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const frac = (x) => x - Math.floor(x);

  const Auto = {
    EASES: ['linear', 'smooth', 'in', 'out', 'hold'],
    SHAPES: ['sine', 'triangle', 'saw', 'square', 'wobble', 'random'],

    ease(name, t) {
      switch (name) {
        case 'linear': return t;
        case 'in': return t * t * t;
        case 'out': return 1 - Math.pow(1 - t, 3);
        case 'hold': return 0;
        default: return t * t * (3 - 2 * t); // smooth
      }
    },

    wave(shape, ph) {
      const x = frac(ph);
      switch (shape) {
        case 'triangle': return x < 0.5 ? 4 * x - 1 : 3 - 4 * x;
        case 'saw': return 2 * x - 1;
        case 'square': return x < 0.5 ? 1 : -1;
        case 'wobble':
          return (Math.sin(TAU * x) + 0.5 * Math.sin(2 * TAU * x + 1.3) + 0.33 * Math.sin(3 * TAU * x + 2.1)) / 1.45;
        case 'random': {
          // sample & hold, 8 gradini per ciclo (periodico)
          const s = Math.floor(x * 8);
          return MJ.hash(s, 91, 7) * 2 - 1;
        }
        default: return Math.sin(TAU * x);
      }
    },

    seg(a, fa, b, fb, f) {
      const span = fb - fa;
      if (span <= 0) return b.v;
      const t = (f - fa) / span;
      return a.v + (b.v - a.v) * this.ease(a.ease, t);
    },

    /** valore dei soli keyframe al frame f (già ridotto al ciclo) */
    sample(keys, f, L, loop) {
      const n = keys.length;
      if (n === 1) return keys[0].v;
      const first = keys[0], last = keys[n - 1];
      if (f <= first.f) return loop ? this.seg(last, last.f - L, first, first.f, f) : first.v;
      if (f >= last.f) return loop ? this.seg(last, last.f, first, first.f + L, f) : last.v;
      for (let i = 0; i < n - 1; i++) {
        if (f >= keys[i].f && f < keys[i + 1].f) return this.seg(keys[i], keys[i].f, keys[i + 1], keys[i + 1].f, f);
      }
      return last.v;
    },

    frameOf(frame, L, loop) {
      return loop ? ((frame % L) + L) % L : frame;
    },

    /** valore senza LFO (keyframe o base) */
    keysValue(tr, base, frame, L, loop) {
      if (!tr || !tr.keys.length) return base;
      return this.sample(tr.keys, this.frameOf(frame, L, loop), L, loop);
    },

    eval(tr, base, def, frame, L, loop) {
      const f = this.frameOf(frame, L, loop);
      let v = tr.keys.length ? this.sample(tr.keys, f, L, loop) : base;
      const l = tr.lfo;
      if (l && l.on) {
        v += this.wave(l.shape, (f / L) * l.cycles + l.phase) * l.depth * (def.max - def.min) * 0.5;
      }
      v = v < def.min ? def.min : v > def.max ? def.max : v;
      if (def.step >= 1) v = Math.round(v);
      return v;
    },
  };

  MJ.Auto = Auto;
})();
