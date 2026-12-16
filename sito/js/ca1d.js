/* ==========================================================================
   GILGAMESH.MOV · CA1D
   Strumenti condivisi dagli automi 1D (elementari e a raggio 2):
   passo di evoluzione, condizioni iniziali, ring buffer di righe per i
   diagrammi spazio-tempo che scorrono, box blur per i campi di densità.
   ========================================================================== */
(() => {
  'use strict';

  const C = (MJ.CA1D = {});

  /** un passo: rule = numero di regola (uint32), r = raggio (1 o 2) */
  C.step = (cur, nxt, rule, r, wrap) => {
    const n = cur.length;
    rule = rule >>> 0;
    for (let i = 0; i < n; i++) {
      let idx = 0;
      for (let d = -r; d <= r; d++) {
        let k = i + d, v;
        if (k < 0) v = wrap ? cur[k + n] : 0;
        else if (k >= n) v = wrap ? cur[k - n] : 0;
        else v = cur[k];
        idx = (idx << 1) | v;
      }
      nxt[i] = (rule >>> idx) & 1;
    }
  };

  /** condizioni iniziali standard */
  C.init = (row, mode, rng, density = 0.5) => {
    const n = row.length;
    row.fill(0);
    switch (mode) {
      case 'una cella': row[n >> 1] = 1; break;
      case 'due celle': row[Math.floor(n / 3)] = 1; row[Math.floor((2 * n) / 3)] = 1; break;
      case 'un buco': row.fill(1); row[n >> 1] = 0; break;
      default: for (let i = 0; i < n; i++) row[i] = rng() < density ? 1 : 0;
    }
  };

  /** ring buffer di gh righe da gw celle: row(0) = la più vecchia */
  C.Ring = class {
    constructor(gw, gh, Type = Uint8Array) {
      this.gw = gw; this.gh = gh; this.head = 0;
      this.rows = Array.from({ length: gh }, () => new Type(gw));
      this.t = new Float64Array(gh); // passo assoluto di ogni riga
    }
    /** restituisce la riga da sovrascrivere (diventa la più recente) */
    push(t) {
      const r = this.rows[this.head];
      this.t[this.head] = t;
      this.head = (this.head + 1) % this.gh;
      return r;
    }
    row(j) { return this.rows[(this.head + j) % this.gh]; }
    time(j) { return this.t[(this.head + j) % this.gh]; }
  };

  /** box blur separabile (in place, bordi clampati), passes ≈ gaussiano */
  C.blur = (a, w, h, r, passes = 3, tmp) => {
    r = Math.max(0, Math.round(r));
    if (!r) return a;
    tmp = tmp && tmp.length === a.length ? tmp : new Float32Array(a.length);
    const inv = 1 / (2 * r + 1);
    for (let p = 0; p < passes; p++) {
      // orizzontale a → tmp
      for (let y = 0; y < h; y++) {
        const o = y * w;
        let s = 0;
        for (let k = -r; k <= r; k++) s += a[o + Math.min(w - 1, Math.max(0, k))];
        for (let x = 0; x < w; x++) {
          tmp[o + x] = s * inv;
          s += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)];
        }
      }
      // verticale tmp → a
      for (let x = 0; x < w; x++) {
        let s = 0;
        for (let k = -r; k <= r; k++) s += tmp[Math.min(h - 1, Math.max(0, k)) * w + x];
        for (let y = 0; y < h; y++) {
          a[y * w + x] = s * inv;
          s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
        }
      }
    }
    return a;
  };

  /** normalizza in [0, 0.9999] */
  C.normalize = (a) => {
    let mn = Infinity, mx = -Infinity;
    for (let i = 0; i < a.length; i++) { const v = a[i]; if (v < mn) mn = v; if (v > mx) mx = v; }
    const k = mx > mn ? 0.9999 / (mx - mn) : 0;
    for (let i = 0; i < a.length; i++) a[i] = (a[i] - mn) * k;
    return a;
  };
})();
