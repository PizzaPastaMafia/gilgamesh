/* ==========================================================================
   GILGAMESH · formati extra
     - APNG          PNG animato senza perdita, con trasparenza
     - Sprite sheet  tutti i frame in una griglia PNG (per giochi e web)
     - WebM          video VP8/VP9; con lo sfondo trasparente conserva l'alfa
   e lo "scontorno" dello sfondo (MJ.keyer) usato da tutti i formati che
   supportano la trasparenza.
   Stessa interfaccia di js/encoders.js: create({w,h,fps,quality,alpha})
   → { w, h, add(canvas), finish() → Blob }.
   ========================================================================== */
(() => {
  'use strict';

  /* ------------------------------------------------------------ PNG / CRC */
  const CRC = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    CRC[n] = c >>> 0;
  }
  function crc32(parts) {
    let c = 0xffffffff;
    for (const u of parts) for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  const u32 = (v) => new Uint8Array([(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]);
  const u16 = (v) => new Uint8Array([(v >>> 8) & 255, v & 255]);
  const ascii = (s) => Uint8Array.from(s, (ch) => ch.charCodeAt(0));
  const cat = (arr) => {
    const out = new Uint8Array(arr.reduce((s, a) => s + a.length, 0));
    let o = 0;
    for (const a of arr) { out.set(a, o); o += a.length; }
    return out;
  };
  /** un chunk PNG: lunghezza, tipo, dati, CRC */
  function chunk(type, data) {
    const t = ascii(type);
    return cat([u32(data.length), t, data, u32(crc32([t, data]))]);
  }
  /** legge i chunk di un PNG */
  function pngChunks(u8) {
    const out = [];
    let o = 8;
    while (o + 8 <= u8.length) {
      const len = ((u8[o] << 24) | (u8[o + 1] << 16) | (u8[o + 2] << 8) | u8[o + 3]) >>> 0;
      const type = String.fromCharCode(u8[o + 4], u8[o + 5], u8[o + 6], u8[o + 7]);
      out.push({ type, data: u8.subarray(o + 8, o + 8 + len) });
      o += 12 + len;
      if (type === 'IEND') break;
    }
    return out;
  }
  const SIG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const toPNG = async (c) => new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/png'))).arrayBuffer());

  function scratchOf(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return [c, c.getContext('2d')];
  }

  /* ----------------------------------------------------------------- APNG */
  const apng = {
    id: 'apng', ext: 'png', alpha: true,
    supported: () => true,
    async create({ w, h, fps }) {
      const [sc, sx] = scratchOf(w, h);
      const frames = [];
      let ihdr = null;
      return {
        w, h,
        async add(canvas) {
          sx.clearRect(0, 0, w, h);
          sx.drawImage(canvas, 0, 0, w, h);
          const ch = pngChunks(await toPNG(sc));
          const hd = ch.find((c) => c.type === 'IHDR').data;
          if (!ihdr) ihdr = hd.slice();
          else if (hd[8] !== ihdr[8] || hd[9] !== ihdr[9]) throw new Error('formato PNG incoerente tra i frame');
          frames.push(cat(ch.filter((c) => c.type === 'IDAT').map((c) => c.data)));
        },
        async finish() {
          // un fotogramma dura 1/fps s: delay = 1 / fps (frazione esatta)
          const den = Math.max(1, Math.min(65535, Math.round(fps)));
          const parts = [SIG, chunk('IHDR', ihdr), chunk('acTL', cat([u32(frames.length), u32(0)]))];
          let seq = 0;
          frames.forEach((data, i) => {
            parts.push(chunk('fcTL', cat([u32(seq++), u32(w), u32(h), u32(0), u32(0), u16(1), u16(den), new Uint8Array([0, 0])])));
            parts.push(i === 0 ? chunk('IDAT', data) : chunk('fdAT', cat([u32(seq++), data])));
          });
          parts.push(chunk('IEND', new Uint8Array(0)));
          return new Blob(parts, { type: 'image/apng' });
        },
      };
    },
  };

  /* --------------------------------------------------------- sprite sheet
     Griglia il più possibile quadrata; se supera 8192 px per lato i frame
     vengono rimpiccioliti. Il nome del file dice colonne × righe e la misura
     di un frame, così è subito utilizzabile in un motore di gioco. */
  const sprite = {
    id: 'sprite', ext: 'png', alpha: true,
    supported: () => true,
    async create({ w, h }) {
      const frames = [];
      const enc = {
        w, h, suffix: '',
        async add(canvas) {
          frames.push(await createImageBitmap(canvas, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' }));
        },
        async finish() {
          const n = frames.length;
          let cols = Math.max(1, Math.round(Math.sqrt((n * h) / w)));
          let rows = Math.ceil(n / cols);
          const MAX = 8192;
          const k = Math.min(1, MAX / (cols * w), MAX / (rows * h));
          const fw = Math.max(1, Math.floor(w * k)), fh = Math.max(1, Math.floor(h * k));
          const [sc, sx] = scratchOf(cols * fw, rows * fh);
          sx.imageSmoothingQuality = 'high';
          frames.forEach((b, i) => { sx.drawImage(b, (i % cols) * fw, ((i / cols) | 0) * fh, fw, fh); b.close(); });
          enc.w = sc.width; enc.h = sc.height;
          enc.suffix = `_sprite_${cols}x${rows}_${fw}x${fh}`;
          return new Promise((r) => sc.toBlob(r, 'image/png'));
        },
      };
      return enc;
    },
  };

  /* ----------------------------------------------------------------- WebM
     WebCodecs non codifica l'alfa, MediaRecorder sì (VP8). MediaRecorder
     però lavora in tempo reale: i frame già calcolati vengono salvati in PNG
     e poi "suonati" a velocità esatta in un canvas registrato. */
  const webm = {
    id: 'webm', ext: 'webm', alpha: true,
    mime(alpha) {
      const list = alpha ? ['video/webm;codecs=vp8', 'video/webm;codecs=vp9'] : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
      return window.MediaRecorder ? list.find((t) => MediaRecorder.isTypeSupported(t)) : null;
    },
    supported() { return !!this.mime(false) && !!HTMLCanvasElement.prototype.captureStream; },
    async create({ w, h, fps, quality = 'alta', alpha = false, onPlay }) {
      const mime = this.mime(alpha);
      if (!mime) throw new Error('questo browser non registra WebM');
      const [sc, sx] = scratchOf(w, h);
      const blobs = [];
      return {
        w, h,
        async add(canvas) {
          sx.clearRect(0, 0, w, h);
          sx.drawImage(canvas, 0, 0, w, h);
          blobs.push(await new Promise((r) => sc.toBlob(r, 'image/png')));
        },
        async finish() {
          const [pc, px] = scratchOf(w, h);
          const stream = pc.captureStream(0);
          const track = stream.getVideoTracks()[0];
          const bps = { alta: 2.4e-6, media: 1.2e-6, leggera: 0.5e-6 }[quality] ?? 1.2e-6;
          const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: Math.round(Math.max(2e6, w * h * fps * bps * 8)) });
          const chunks = [];
          rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
          const done = new Promise((r) => { rec.onstop = r; });
          // decodifica in anticipo qualche frame, così il ritmo non salta
          const AHEAD = 6;
          const queue = [];
          const decode = (i) => (i < blobs.length ? createImageBitmap(blobs[i]) : null);
          for (let i = 0; i < Math.min(AHEAD, blobs.length); i++) queue.push(decode(i));
          const step = 1000 / fps;
          px.clearRect(0, 0, w, h);
          rec.start();
          const t0 = performance.now();
          for (let i = 0; i < blobs.length; i++) {
            const bmp = await queue.shift();
            const nx = decode(i + AHEAD);
            if (nx) queue.push(nx);
            const wait = t0 + i * step - performance.now();
            if (wait > 1) await new Promise((r) => setTimeout(r, wait));
            px.clearRect(0, 0, w, h);
            px.drawImage(bmp, 0, 0);
            bmp.close();
            track.requestFrame();
            if (onPlay) onPlay(i + 1, blobs.length);
          }
          // l'ultimo frame deve durare anche lui 1/fps
          await new Promise((r) => setTimeout(r, Math.max(0, t0 + blobs.length * step - performance.now())));
          rec.stop();
          await done;
          track.stop();
          return new Blob(chunks, { type: 'video/webm' });
        },
      };
    },
  };

  /* ------------------------------------------------------------ scontorno
     Lo sfondo è il colore più frequente del primo frame (come per Estrusione
     e Bevel). I pixel vicini a quel colore diventano trasparenti, con un
     bordo morbido; nei pixel di bordo il colore dello sfondo viene tolto
     ("decontaminazione"), così sopra un fondo diverso non resta un alone. */
  function keyer() {
    let bg = null, c = null, x = null;
    const T0 = 10, T1 = 48;
    return (src) => {
      const w = src.width, h = src.height;
      if (!c || c.width !== w || c.height !== h) [c, x] = scratchOf(w, h);
      x.clearRect(0, 0, w, h);
      x.drawImage(src, 0, 0);
      const id = x.getImageData(0, 0, w, h), d = id.data;
      if (!bg) {
        const count = new Map();
        const stepPx = Math.max(1, Math.floor((w * h) / 40000));
        for (let i = 0; i < d.length; i += 4 * stepPx) {
          const k = ((d[i] >> 2) << 12) | ((d[i + 1] >> 2) << 6) | (d[i + 2] >> 2);
          count.set(k, (count.get(k) || 0) + 1);
        }
        let best = 0, bk = 0;
        for (const [k, n] of count) if (n > best) { best = n; bk = k; }
        // media dei pixel di quel gruppo, per avere il colore preciso
        let r = 0, g = 0, b = 0, n = 0;
        for (let i = 0; i < d.length; i += 4 * stepPx) {
          if ((((d[i] >> 2) << 12) | ((d[i + 1] >> 2) << 6) | (d[i + 2] >> 2)) !== bk) continue;
          r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
        }
        bg = [r / n, g / n, b / n];
      }
      const [br, bgc, bb] = bg;
      for (let i = 0; i < d.length; i += 4) {
        const dist = Math.max(Math.abs(d[i] - br), Math.abs(d[i + 1] - bgc), Math.abs(d[i + 2] - bb));
        if (dist >= T1) continue;
        if (dist <= T0) { d[i + 3] = 0; continue; }
        const a = (dist - T0) / (T1 - T0);
        d[i] = Math.max(0, Math.min(255, (d[i] - br * (1 - a)) / a));
        d[i + 1] = Math.max(0, Math.min(255, (d[i + 1] - bgc * (1 - a)) / a));
        d[i + 2] = Math.max(0, Math.min(255, (d[i + 2] - bb * (1 - a)) / a));
        d[i + 3] = Math.round(a * d[i + 3]);
      }
      x.putImageData(id, 0, 0);
      return c;
    };
  }

  Object.assign(MJ.encoders, { apng, sprite, webm });
  MJ.encoders.webp.alpha = true;
  MJ.keyer = keyer;
})();
