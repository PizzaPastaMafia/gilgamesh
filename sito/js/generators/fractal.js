/* ==========================================================================
   FRACTAL EXPLORER
   Insiemi a tempo di fuga: Mandelbrot, Julia, Burning Ship, Tricorn,
   Multibrot. Il conteggio di iterazioni "continuo" (normalized iteration
   count) viene preso modulo 1 con una densità: ne escono bande nette di
   colore piatto, disegnate dal Grid renderer.

   Animazioni, tutte in loop perfetto:
     - respiro zoom: lo zoom va e torna (coseno) di N ottave
     - orbita Julia: il parametro c gira su un cerchio attorno al suo valore
     - rotazione: la vista ruota di giri interi
     - colori: le bande scorrono di cicli interi
   ========================================================================== */
(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const LN2 = Math.log(2);

  MJ.register({
    id: 'fractal',
    seeded: false, // deterministico: le varianti 'seed' variano i parametri
    name: 'Geshtinanna',
    category: 'Pattern Matematici',
    mode: 'FRACTAL MODE',
    description: "Dea della saggezza, dei sogni e della scrittura, era la sorella di Dumuzi. Conosciuta per la sua sensibilità e intelligenza, era legata al mondo degli inferi e alla capacità di interpretare i sogni. Secondo il mito, accettò di condividere con il fratello il destino di trascorrere parte dell'anno nel regno dei morti.",
    thumbFrames: 1,
    loop: 'native',

    params: [
      { key: 'set', label: 'Insieme', type: 'select', options: ['mandelbrot', 'julia', 'burning ship', 'tricorn', 'multibrot 3', 'julia 3'], value: 'mandelbrot', group: 'Insieme' },
      { key: 'cx', label: 'Centro x', type: 'range', min: -2.5, max: 1.5, step: 0.0001, value: -0.7436, rand: false },
      { key: 'cy', label: 'Centro y', type: 'range', min: -1.5, max: 1.5, step: 0.0001, value: 0.1318, rand: false },
      { key: 'zoom', label: 'Zoom (ottave)', type: 'range', min: -1, max: 16, step: 0.01, value: 6.5 },
      { key: 'jr', label: 'Julia c reale', type: 'range', min: -1.5, max: 1.5, step: 0.0001, value: -0.7269 },
      { key: 'ji', label: 'Julia c immag.', type: 'range', min: -1.5, max: 1.5, step: 0.0001, value: 0.1889 },
      { key: 'iter', label: 'Iterazioni', type: 'range', min: 16, max: 600, step: 1, value: 160, rand: false },
      { key: 'density', label: 'Densità bande', type: 'range', min: 0.005, max: 1, step: 0.001, value: 0.06 },
      { key: 'inside', label: 'Interno', type: 'select', options: ['scuro', 'chiaro', 'bande interne'], value: 'scuro' },
      { key: 'breath', label: 'Respiro zoom (ottave)', type: 'range', min: 0, max: 6, step: 0.01, value: 1.2, group: 'Animazione' },
      { key: 'orbit', label: 'Orbita Julia', type: 'range', min: 0, max: 0.3, step: 0.0001, value: 0.02 },
      { key: 'spin', label: 'Giri di rotazione', type: 'range', min: -3, max: 3, step: 1, value: 0 },
      { key: 'flow', label: 'Cicli colore', type: 'range', min: -6, max: 6, step: 1, value: 1 },
      { key: 'cells', label: 'Risoluzione', type: 'range', min: 80, max: 720, step: 1, value: 300, rand: false, group: 'Griglia' },
      ...MJ.Grid.params({ view: 'cells', levels: 5, outline: 1.5 }),
    ],

    presets: {
      'Cavalluccio': { set: 'mandelbrot', cx: -0.7436, cy: 0.1318, zoom: 7, iter: 320, density: 0.05, levels: 5 },
      'Elefanti': { set: 'mandelbrot', cx: 0.2822, cy: 0.0101, zoom: 6, iter: 240, density: 0.05, levels: 4, breath: 1.5 },
      'Intero': { set: 'mandelbrot', cx: -0.6, cy: 0, zoom: -0.3, density: 0.25, levels: 4, breath: 0.4, flow: 1 },
      'Coniglio': { set: 'julia', cx: 0, cy: 0, zoom: 0.2, jr: -0.123, ji: 0.745, density: 0.12, orbit: 0.03, levels: 5, breath: 0.3 },
      'Dendrite': { set: 'julia', cx: 0, cy: 0, zoom: 0.4, jr: 0, ji: 1, density: 0.2, orbit: 0.06, levels: 4, breath: 0.5, inside: 'chiaro' },
      'Spirale Julia': { set: 'julia', cx: 0, cy: 0, zoom: 0.3, jr: -0.7269, ji: 0.1889, density: 0.08, orbit: 0.012, levels: 6, breath: 0.6 },
      'Armada': { set: 'burning ship', cx: -1.7615, cy: -0.0285, zoom: 4.6, density: 0.08, levels: 4, breath: 0.8 },
      'Tricorn': { set: 'tricorn', cx: -0.3, cy: 0, zoom: 0, density: 0.18, levels: 5, spin: 1, breath: 0.2 },
      'Trifoglio': { set: 'julia 3', cx: 0, cy: 0, zoom: 0.1, jr: 0.4, ji: 0.1, density: 0.15, orbit: 0.05, levels: 4, view: 'bands', outline: 2 },
      'Mosaico': { set: 'mandelbrot', cx: -0.7436, cy: 0.1318, zoom: 4.5, iter: 200, density: 0.04, levels: 4, cells: 96, gap: 0.1, view: 'cells' },
    },

    setup() { return { grid: {} }; },

    draw(env, s) {
      const { p, w, h, frame, L } = env;
      const gw = p.cells | 0;
      const gh = MJ.Grid.rowsFor(gw, w, h);
      const N = gw * gh;
      if (!s.vals || s.vals.length !== N) s.vals = new Float32Array(N);
      const vals = s.vals;

      const ph = ((frame % L) / L) * TAU;
      // respiro: 0 → +breath → 0 sul loop
      const oct = p.zoom + p.breath * 0.5 * (1 - Math.cos(ph));
      const scale = 3.2 / Math.pow(2, oct) / Math.min(gw, gh);
      const rot = ph * p.spin;
      const cr = Math.cos(rot), sr = Math.sin(rot);
      const jr = p.jr + p.orbit * Math.cos(ph), ji = p.ji + p.orbit * Math.sin(ph);
      const shift = (p.flow * (frame % L)) / L;
      const maxIt = p.iter | 0;
      const set = p.set;
      const julia = set === 'julia' || set === 'julia 3';
      const cubic = set === 'multibrot 3' || set === 'julia 3';
      const lnPow = Math.log(cubic ? 3 : 2);
      const dens = p.density;
      const insideV = p.inside === 'chiaro' ? 0.999 : 0;
      const B = 256; // raggio di fuga ampio: bande più regolari

      for (let j = 0; j < gh; j++) {
        const vy = (j - gh / 2 + 0.5) * scale;
        for (let i = 0; i < gw; i++) {
          const vx = (i - gw / 2 + 0.5) * scale;
          const px = p.cx + vx * cr - vy * sr;
          const py = p.cy + vx * sr + vy * cr;
          let zx, zy, ax, ay;
          if (julia) { zx = px; zy = py; ax = jr; ay = ji; } else { zx = 0; zy = 0; ax = px; ay = py; }
          let n = 0, m2 = 0, minR = 1e9;
          // Mandelbrot: punti nel cardioide principale o nel bulbo di periodo 2 non scappano mai
          if (set === 'mandelbrot' && p.inside !== 'bande interne') {
            const qx = ax - 0.25, q = qx * qx + ay * ay;
            if (q * (q + qx) <= 0.25 * ay * ay || (ax + 1) * (ax + 1) + ay * ay <= 0.0625) n = maxIt;
          }
          for (; n < maxIt; n++) {
            let nx, ny;
            if (set === 'burning ship') { zx = Math.abs(zx); zy = Math.abs(zy); }
            if (cubic) {
              const x2 = zx * zx, y2 = zy * zy;
              nx = zx * (x2 - 3 * y2); ny = zy * (3 * x2 - y2);
            } else if (set === 'tricorn') {
              nx = zx * zx - zy * zy; ny = -2 * zx * zy;
            } else {
              nx = zx * zx - zy * zy; ny = 2 * zx * zy;
            }
            zx = nx + ax; zy = ny + ay;
            m2 = zx * zx + zy * zy;
            if (m2 < minR) minR = m2;
            if (m2 > B) break;
          }
          let v;
          if (n >= maxIt) {
            v = p.inside === 'bande interne' ? Math.sqrt(minR) * 2 + shift : insideV;
          } else {
            // conteggio continuo: niente salti tra un'iterazione e l'altra
            const mu = n + 1 - Math.log(Math.log(m2) / 2 / LN2) / lnPow;
            v = mu * dens + shift;
          }
          v -= Math.floor(v);
          vals[j * gw + i] = v;
        }
      }
      MJ.Grid.draw(env, s.grid, vals, gw, gh, p);
    },
  });
})();
