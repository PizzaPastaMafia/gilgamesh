/* ==========================================================================
   EPICYCLOID ORNAMENTS
   Un fascio di segmenti tesi tra due curve epicicloidali:
       A(t) = (cos t + m·cos(b t),  sin t + m·sin(b t))
       B(t) = s · A(c·t + δ)  ruotata di ρ
   Le strisce fra segmenti consecutivi vengono riempite a tinte piatte
   alternate → nastri, ali e ventagli. Simmetrie a specchio opzionali.
   Animazione: lo sfasamento δ compie giri interi sul loop (loop perfetto).
   ========================================================================== */
(() => {
  'use strict';

  const TAU = Math.PI * 2;

  MJ.register({
    id: 'epicycloid',
    seeded: false, // deterministico: le varianti 'seed' variano i parametri
    name: 'Ishkur (Adad)',
    category: 'Ornamenti',
    mode: 'EPICYCLOID MODE',
    description: "Dio della pioggia, dei temporali e delle tempeste, era considerato colui che portava l'acqua necessaria per rendere fertili i campi. La sua forza poteva essere benefica, garantendo raccolti abbondanti, oppure distruttiva, attraverso fulmini e inondazioni. Era una divinità fondamentale per le popolazioni agricole.",
    thumbFrames: 1,
    loop: 'native',

    params: [
      { key: 'mix', label: 'Miscela m', type: 'range', min: -1.5, max: 1.5, step: 0.001, value: 0.4, group: 'Curve' },
      { key: 'b', label: 'Frequenza b', type: 'range', min: -9, max: 9, step: 0.1, value: -5.9 },
      { key: 'c', label: 'Rapporto c', type: 'range', min: -3, max: 3, step: 0.01, value: 1 },
      { key: 'scale', label: 'Scala seconda curva', type: 'range', min: 0, max: 2.5, step: 0.01, value: 1.34 },
      { key: 'turn', label: 'Rotazione seconda', type: 'range', min: -180, max: 180, step: 0.1, value: 90 },
      { key: 'tmax', label: 'Estensione t', type: 'range', min: 0.2, max: 6.3, step: 0.01, value: 3.4 },
      { key: 'count', label: 'Segmenti', type: 'range', min: 4, max: 400, step: 1, value: 90 },
      { key: 'symmetry', label: 'Simmetria', type: 'select', options: ['nessuna', 'specchio x', 'specchio y', 'quattro', 'rotazione 3', 'rotazione 5'], value: 'specchio x', group: 'Ornamento' },
      { key: 'fill', label: 'Riempimento', type: 'select', options: ['strisce', 'linee', 'fasce alterne'], value: 'strisce' },
      { key: 'levels', label: 'Colori', type: 'range', min: 1, max: 8, step: 1, value: 3 },
      { key: 'thick', label: 'Spessore linee (modo linee)', type: 'range', min: 0.2, max: 12, step: 0.1, value: 2 },
      { key: 'zoom', label: 'Zoom', type: 'range', min: 0.2, max: 3, step: 0.01, value: 1, rand: false },
      { key: 'cycles', label: 'Giri dello sfasamento', type: 'range', min: 0, max: 6, step: 1, value: 1, group: 'Animazione' },
      { key: 'breath', label: 'Respiro scala', type: 'range', min: 0, max: 1, step: 0.001, value: 0.15 },
    ],

    presets: {
      'Farfalla': { mix: 0.4, b: -5.9, tmax: 3.4, scale: 1.34, symmetry: 'specchio x', fill: 'strisce', levels: 3 },
      'Ventaglio': { mix: 0.8, b: 3, c: 1, scale: 0.4, turn: 0, tmax: 6.28, count: 160, symmetry: 'nessuna', fill: 'fasce alterne', levels: 2 },
      'Rosone': { mix: 0.55, b: -4, c: 2, scale: 1, turn: 45, tmax: 6.28, count: 120, symmetry: 'rotazione 5', fill: 'linee', levels: 4, thick: 2 },
      'Nastro': { mix: -0.6, b: 2.5, c: -1, scale: 1.8, turn: 0, tmax: 2.2, count: 60, symmetry: 'quattro', fill: 'strisce', levels: 4 },
      'Maschera': { mix: 0.3, b: -7, c: 0.5, scale: 1.1, turn: 120, tmax: 3, count: 70, symmetry: 'specchio x', fill: 'fasce alterne', levels: 3, thick: 3 },
    },

    setup() { return {}; },

    draw(env, s) {
      const { ctx, w, h, p, frame, L, lut } = env;
      const ph = ((frame % L) / L) * TAU;
      const delta = ph * (p.cycles | 0);
      const sc2 = p.scale * (1 + p.breath * 0.3 * Math.sin(ph));
      const rot = (p.turn * Math.PI) / 180;
      const cr = Math.cos(rot), sr = Math.sin(rot);
      const n = p.count | 0;
      const m = p.mix, b = p.b, c = p.c;
      const A = (t) => [Math.cos(t) + m * Math.cos(b * t), Math.sin(t) + m * Math.sin(b * t)];

      // punti dei segmenti
      const P = new Float64Array((n + 1) * 2), Q = new Float64Array((n + 1) * 2);
      let ext = 0;
      for (let i = 0; i <= n; i++) {
        const t = -p.tmax + (2 * p.tmax * i) / n;
        const a = A(t);
        const bb = A(c * t + delta);
        const qx = sc2 * (bb[0] * cr - bb[1] * sr), qy = sc2 * (bb[0] * sr + bb[1] * cr);
        P[i * 2] = a[0]; P[i * 2 + 1] = a[1]; Q[i * 2] = qx; Q[i * 2 + 1] = qy;
        ext = Math.max(ext, Math.abs(a[0]), Math.abs(a[1]), Math.abs(qx), Math.abs(qy));
      }
      const k = (Math.min(w, h) * 0.46 * p.zoom) / Math.max(1e-6, ext);
      const K = Math.max(1, p.levels | 0);
      const col = (q) => lut.css[Math.round((K === 1 ? 1 : 0.25 + (0.75 * q) / (K - 1)) * 255)];

      ctx.fillStyle = lut.css[0];
      ctx.fillRect(0, 0, w, h);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      const copies = transforms(p.symmetry);
      for (const T of copies) {
        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.transform(T[0] * k, T[1] * k, T[2] * k, T[3] * k, 0, 0);
        const lw = (p.thick * (Math.min(w, h) / 1080)) / k;
        const seam = 1.2 / k;
        if (p.fill !== 'linee') {
          for (let i = 0; i < n; i++) {
            if (p.fill === 'fasce alterne' && i % 2) continue;
            ctx.beginPath();
            ctx.moveTo(P[i * 2], P[i * 2 + 1]);
            ctx.lineTo(Q[i * 2], Q[i * 2 + 1]);
            ctx.lineTo(Q[i * 2 + 2], Q[i * 2 + 3]);
            ctx.lineTo(P[i * 2 + 2], P[i * 2 + 3]);
            ctx.closePath();
            const q = p.fill === 'fasce alterne' ? Math.floor(i / 2) % K : i % K;
            ctx.fillStyle = col(q);
            ctx.fill();
            // bordo dello stesso colore: chiude le fessure antialias tra strisce adiacenti
            ctx.strokeStyle = ctx.fillStyle;
            ctx.lineWidth = seam;
            ctx.stroke();
          }
        }
        if (p.fill === 'linee') {
          ctx.beginPath();
          for (let i = 0; i <= n; i++) {
            ctx.moveTo(P[i * 2], P[i * 2 + 1]);
            ctx.lineTo(Q[i * 2], Q[i * 2 + 1]);
          }
          ctx.lineWidth = lw;
          ctx.strokeStyle = col(K - 1);
          ctx.stroke();
          if (K > 1) {
            // linee alternate in un secondo colore
            ctx.beginPath();
            for (let i = 1; i <= n; i += 2) {
              ctx.moveTo(P[i * 2], P[i * 2 + 1]);
              ctx.lineTo(Q[i * 2], Q[i * 2 + 1]);
            }
            ctx.strokeStyle = col(0);
            ctx.stroke();
          }
        }
        ctx.restore();
      }
    },
  });

  /** matrici 2×2 (a,b,c,d) per le copie simmetriche */
  function transforms(sym) {
    const I = [1, 0, 0, 1];
    const rotN = (N) => Array.from({ length: N }, (_, i) => {
      const a = (i * Math.PI * 2) / N;
      return [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a)];
    });
    switch (sym) {
      case 'specchio x': return [I, [-1, 0, 0, 1]];
      case 'specchio y': return [I, [1, 0, 0, -1]];
      case 'quattro': return [I, [-1, 0, 0, 1], [1, 0, 0, -1], [-1, 0, 0, -1]];
      case 'rotazione 3': return rotN(3);
      case 'rotazione 5': return rotN(5);
      default: return [I];
    }
  }
})();
