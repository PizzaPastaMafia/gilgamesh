/* ==========================================================================
   GILGAMESH.MOV · core
   Registro dei generatori, RNG deterministico, rumore, palette/LUT.
   ========================================================================== */
(() => {
  'use strict';

  const MJ = (window.MJ = {
    version: '0.3',
    generators: [],
    register(gen) {
      this.generators.push(gen);
    },
  });

  /* ---------- RNG deterministico (mulberry32) ---------- */
  MJ.rng = (seed) => {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  /* ---------- Perlin noise 3D con permutazione seedata ---------- */
  MJ.makeNoise = (rng) => {
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = (rng() * (i + 1)) | 0;
      const t = p[i]; p[i] = p[j]; p[j] = t;
    }
    const perm = new Uint8Array(512);
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];

    const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    const lerp = (a, b, t) => a + t * (b - a);
    const grad = (h, x, y, z) => {
      h &= 15;
      const u = h < 8 ? x : y;
      const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
      return ((h & 1) ? -u : u) + ((h & 2) ? -v : v);
    };

    return (x, y, z = 0) => {
      let X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
      x -= X; y -= Y; z -= Z;
      X &= 255; Y &= 255; Z &= 255;
      const u = fade(x), v = fade(y), w = fade(z);
      const A = perm[X] + Y, AA = perm[A] + Z, AB = perm[A + 1] + Z;
      const B = perm[X + 1] + Y, BA = perm[B] + Z, BB = perm[B + 1] + Z;
      return lerp(
        lerp(lerp(grad(perm[AA], x, y, z), grad(perm[BA], x - 1, y, z), u),
             lerp(grad(perm[AB], x, y - 1, z), grad(perm[BB], x - 1, y - 1, z), u), v),
        lerp(lerp(grad(perm[AA + 1], x, y, z - 1), grad(perm[BA + 1], x - 1, y, z - 1), u),
             lerp(grad(perm[AB + 1], x, y - 1, z - 1), grad(perm[BB + 1], x - 1, y - 1, z - 1), u), v),
        w
      );
    };
  };

  /* ---------- Palette (tutte derivate dai 6 colori Gilgamesh) ---------- */
  MJ.colors = {
    chartreuse: '#CBC404',
    orange: '#CC3904',
    violet: '#5404CC',
    teal: '#04CCA3',
    olive: '#77742A',
    brown: '#4D3128',
  };

  MJ.palettes = [
    { id: 'metajpg', name: 'Gilgamesh', stops: ['#120c09', '#4D3128', '#77742A', '#CBC404', '#04CCA3'] },
    { id: 'ember', name: 'Ember', stops: ['#100806', '#4D3128', '#CC3904', '#CBC404', '#f6f2c4'] },
    { id: 'ultra', name: 'Ultra', stops: ['#0a0414', '#5404CC', '#CC3904', '#CBC404'] },
    { id: 'lagoon', name: 'Lagoon', stops: ['#0c0907', '#4D3128', '#5404CC', '#04CCA3', '#e6fff5'] },
    { id: 'acid', name: 'Acid', stops: ['#0d0c04', '#77742A', '#CBC404', '#f8f6c8'] },
    { id: 'spectrum', name: 'Spectrum', stops: ['#4D3128', '#CC3904', '#CBC404', '#04CCA3', '#5404CC'] },
    { id: 'mud', name: 'Mud', stops: ['#0e0a08', '#4D3128', '#77742A', '#c9c08a'] },
    // palette "bold": pochi colori pieni, pensate per i generatori a pattern
    { id: 'bold', name: 'Bold', stops: ['#0e0907', '#5404CC', '#CC3904', '#04CCA3', '#CBC404'] },
    { id: 'duo', name: 'Duo', stops: ['#4D3128', '#CBC404'] },
    { id: 'signal', name: 'Signal', stops: ['#5404CC', '#CC3904', '#CBC404'] },
    { id: 'mono', name: 'Mono', stops: ['#0e0907', '#f3ecd0'] },
    // seconda serie: terre, metalli, schermi e calore
    { id: 'lapis', name: 'Lapislazzuli', stops: ['#05060f', '#13235e', '#2f4fbf', '#c9a43a', '#f2e7c4'] },
    { id: 'bronze', name: 'Bronzo', stops: ['#0b0806', '#4D3128', '#8a5a2b', '#d9a441', '#f5e6b8'] },
    { id: 'ziggurat', name: 'Ziggurat', stops: ['#1a0f0a', '#6b3a1f', '#b5652a', '#e0b070', '#f7ecd2'] },
    { id: 'sepia', name: 'Seppia', stops: ['#120c08', '#3d2b1f', '#8c6a4a', '#d9c3a0', '#f7efe0'] },
    { id: 'thermal', name: 'Termica', stops: ['#000010', '#2a0a6b', '#a3127a', '#f05a28', '#fbe94a', '#ffffff'] },
    { id: 'infra', name: 'Infrarosso', stops: ['#000000', '#3b0a45', '#b0124b', '#f2622e', '#fde74c'] },
    { id: 'night', name: 'Notte', stops: ['#03040a', '#0d1b3d', '#1f5f8b', '#7fd1d9', '#f0fbff'] },
    { id: 'ice', name: 'Ghiaccio', stops: ['#02060b', '#0e3a5c', '#3d8fc4', '#bfe6f5', '#ffffff'] },
    { id: 'toxic', name: 'Tossico', stops: ['#050805', '#0f3d1e', '#2fbf3a', '#d4ff3a'] },
    { id: 'lcd', name: 'LCD', stops: ['#0f380f', '#306230', '#8bac0f', '#c4d66b'] },
    { id: 'cga', name: 'CGA', stops: ['#000000', '#55ffff', '#ff55ff', '#ffffff'] },
    { id: 'vapor', name: 'Vapore', stops: ['#1a0533', '#5404CC', '#ff3ea5', '#04CCA3', '#fff1a8'] },
    // sfondo diverso dal nero: il primo colore (lo sfondo) è un tono pieno
    { id: 'cobalt', name: 'Cobalto', stops: ['#0b2a8f', '#2f5bff', '#04CCA3', '#CBC404', '#fff6c8'] },
    { id: 'porpora', name: 'Porpora', stops: ['#3a0a4a', '#7a1a7a', '#ff3ea5', '#ffb347', '#fff1d0'] },
    { id: 'bosco', name: 'Bosco', stops: ['#0f3b2a', '#2e6b3f', '#8fbf4a', '#e8e07a', '#fffbe0'] },
    { id: 'terracotta', name: 'Terracotta', stops: ['#6b2a14', '#b5482a', '#e88a4a', '#f5c98a', '#fff3e0'] },
    { id: 'ocean', name: 'Oceano', stops: ['#063a4f', '#0b6e8a', '#2fc4c4', '#bff5e6', '#ffffff'] },
    { id: 'prugna', name: 'Prugna', stops: ['#2b1240', '#5404CC', '#a36bff', '#ffc2f0', '#fffaf0'] },
    { id: 'oliva', name: 'Oliva', stops: ['#3b3a12', '#77742A', '#CBC404', '#f0ee9a'] },
    { id: 'rust', name: 'Ruggine', stops: ['#4D3128', '#8a3a1a', '#CC3904', '#f2a65a', '#fde8c8'] },
    { id: 'violetto', name: 'Violetto', stops: ['#5404CC', '#ff3ea5', '#CBC404', '#fff6c8'] },
    { id: 'risograph', name: 'Risograph', stops: ['#ff4f8b', '#ffd23f', '#04CCA3', '#0b2a8f'] },
    { id: 'paper', name: 'Carta e inchiostro', stops: ['#f1e9d6', '#c9b891', '#5404CC', '#1e0b33'] },
    { id: 'bauhaus', name: 'Bauhaus', stops: ['#e8dcc0', '#CC3904', '#0b2a8f', '#CBC404', '#111111'] },
    { id: 'pastel', name: 'Pastello', stops: ['#ffd6e0', '#ffb3c6', '#7fd1d9', '#5404CC'] },
    { id: 'chartreuse', name: 'Chartreuse', stops: ['#CBC404', '#04CCA3', '#5404CC', '#1e0b33'] },
  ];

  const hexToRgb = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  MJ.hexToRgb = hexToRgb;

  /* parametro comune "Andata e ritorno": la simulazione avanza per metà loop,
     poi gli stessi frame vengono ripercorsi all'indietro fino al primo
     (0→10→0). Per i generatori che dopo i primi secondi si ripetono. */
  MJ.pingpongParams = () => [
    { key: 'pingpong', label: 'Andata e ritorno', type: 'bool', value: false, rand: false, group: 'Loop' },
    // punto di ritorno: la durata del loop diventa il doppio (andata + ritorno)
    { key: 'ppTurn', label: 'Torna indietro dopo (frame)', type: 'range', min: 5, max: 900, step: 1, value: 75, reset: true, rand: false },
  ];

  /* palette personali (codici esadecimali), salvate nel browser */
  const UPAL_KEY = 'gilgamesh.palettes';
  MJ.isHex = (h) => /^#[0-9a-f]{6}$/i.test(h);
  MJ.userPalettes = {
    load() {
      let list = [];
      try { list = JSON.parse(localStorage.getItem(UPAL_KEY) || '[]'); } catch (e) { list = []; }
      for (const p of list) {
        if (!p || !p.id || !Array.isArray(p.stops)) continue;
        const stops = p.stops.filter(MJ.isHex);
        if (stops.length >= 2) MJ.palettes.push({ id: p.id, name: String(p.name || 'Palette').slice(0, 24), stops, custom: true });
      }
    },
    save() {
      const list = MJ.palettes.filter((p) => p.custom).map(({ id, name, stops }) => ({ id, name, stops }));
      try { localStorage.setItem(UPAL_KEY, JSON.stringify(list)); } catch (e) { /* storage bloccato */ }
    },
    /** crea o aggiorna una palette personale; restituisce il suo id */
    put(pal) {
      const i = MJ.palettes.findIndex((p) => p.id === pal.id);
      const rec = { id: pal.id || 'u' + Date.now().toString(36), name: pal.name, stops: pal.stops.slice(), custom: true };
      if (i >= 0) MJ.palettes[i] = rec; else MJ.palettes.push(rec);
      MJ.lutClear(rec.id);
      this.save();
      return rec.id;
    },
    remove(id) {
      const i = MJ.palettes.findIndex((p) => p.id === id && p.custom);
      if (i >= 0) MJ.palettes.splice(i, 1);
      MJ.lutClear(id);
      this.save();
    },
  };

  const lutCache = {};
  MJ.lutClear = (id) => { for (const k in lutCache) if (k === id || k.startsWith(id + ':') || k.startsWith(id + '|')) delete lutCache[k]; };
  /** LUT a 256 voci: rgb (Uint8Array 768), u32 (ABGR little-endian per ImageData), css (stringhe) */
  // bg (opzionale, '#rrggbb'): sostituisce il primo colore della scala, cioè lo sfondo
  MJ.lut = (id, invert = false, bg = null) => {
    const key = id + (invert ? ':inv' : '') + (bg ? '|' + bg : '');
    if (lutCache[key]) return lutCache[key];
    const pal = MJ.palettes.find((p) => p.id === id) || MJ.palettes[0];
    let stops = pal.stops.map(hexToRgb);
    if (invert) stops = stops.slice().reverse();
    if (bg) stops[0] = hexToRgb(bg);
    const rgb = new Uint8Array(768);
    const u32 = new Uint32Array(256);
    const css = new Array(256);
    const n = stops.length - 1;
    for (let i = 0; i < 256; i++) {
      const t = (i / 255) * n;
      const j = Math.min(Math.floor(t), n - 1);
      const f = t - j;
      const a = stops[j], b = stops[j + 1];
      const r = Math.round(a[0] + (b[0] - a[0]) * f);
      const g = Math.round(a[1] + (b[1] - a[1]) * f);
      const bl = Math.round(a[2] + (b[2] - a[2]) * f);
      rgb[i * 3] = r; rgb[i * 3 + 1] = g; rgb[i * 3 + 2] = bl;
      u32[i] = ((255 << 24) | (bl << 16) | (g << 8) | r) >>> 0;
      css[i] = `rgb(${r},${g},${bl})`;
    }
    return (lutCache[key] = { id, rgb, u32, css });
  };

  MJ.userPalettes.load();

  MJ.clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);

  /* ---------- hash deterministico → [0,1) ---------- */
  MJ.hash = (a, b, seed = 0) => {
    let h = (Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };

  /* ---------- rumore loopabile ----------
     Mescola due campioni distanti "span" lungo z: a phase=0 e phase=1
     restituisce esattamente lo stesso valore → animazione ciclica. */
  MJ.loopNoise = (noise, x, y, z0, phase, span) =>
    (1 - phase) * noise(x, y, z0 + phase * span) + phase * noise(x, y, z0 + (phase - 1) * span);
})();
