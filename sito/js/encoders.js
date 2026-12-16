/* ==========================================================================
   GILGAMESH · encoder di output (nessuna libreria esterna)
     MJ.encoders.mp4   H.264 via WebCodecs + muxer MP4 minimale (moov in coda)
     MJ.encoders.gif   GIF animata: tavolozza per frame + LZW, loop infinito
     MJ.encoders.webp  WebP animata: frame da canvas.toBlob('image/webp')
                       impacchettati in un contenitore RIFF ANIM/ANMF
   Interfaccia comune:
     const enc = await MJ.encoders[id].create({ w, h, fps, quality })
     await enc.add(canvas)        // un frame, già alla dimensione w×h
     const blob = await enc.finish()
   ========================================================================== */
(() => {
  'use strict';

  /* ------------------------------------------------ utilità binarie */
  class Bytes {
    constructor() { this.parts = []; this.len = 0; }
    push(u8) { this.parts.push(u8); this.len += u8.length; }
    u8(v) { this.push(Uint8Array.of(v & 255)); }
    u16(v) { this.push(Uint8Array.of((v >> 8) & 255, v & 255)); }
    u24(v) { this.push(Uint8Array.of((v >> 16) & 255, (v >> 8) & 255, v & 255)); }
    u32(v) { this.push(Uint8Array.of((v >>> 24) & 255, (v >> 16) & 255, (v >> 8) & 255, v & 255)); }
    str(s) { this.push(new TextEncoder().encode(s)); }
    zeros(n) { this.push(new Uint8Array(n)); }
    concat() {
      const out = new Uint8Array(this.len);
      let o = 0;
      for (const p of this.parts) { out.set(p, o); o += p.length; }
      return out;
    }
  }

  /* =================================================================== MP4 */
  const box = (type, ...children) => {
    const b = new Bytes();
    let size = 8;
    for (const c of children) size += c.length;
    b.u32(size); b.str(type);
    for (const c of children) b.push(c);
    return b.concat();
  };
  const full = (type, version, flags, ...children) => {
    const h = new Bytes();
    h.u8(version); h.u24(flags);
    return box(type, h.concat(), ...children);
  };
  const raw = (fn) => { const b = new Bytes(); fn(b); return b.concat(); };
  const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000];

  function buildMp4({ w, h, fps, samples, description }) {
    const TS = fps * 1000, DELTA = 1000; // timescale della traccia: un frame = 1000 unità
    const n = samples.length;
    const durMs = Math.round((n / fps) * 1000);
    const ftyp = box('ftyp', raw((b) => { b.str('isom'); b.u32(512); b.str('isomiso2avc1mp41'); }));
    let mdatLen = 0;
    for (const s of samples) mdatLen += s.data.length;
    const mdatHeader = raw((b) => { b.u32(8 + mdatLen); b.str('mdat'); });
    const dataStart = ftyp.length + mdatHeader.length;

    const mvhd = full('mvhd', 0, 0, raw((b) => {
      b.u32(0); b.u32(0); b.u32(1000); b.u32(durMs);
      b.u32(0x10000); b.u16(0x100); b.zeros(10);
      MATRIX.forEach((m) => b.u32(m));
      b.zeros(24); b.u32(2);
    }));
    const tkhd = full('tkhd', 0, 3, raw((b) => {
      b.u32(0); b.u32(0); b.u32(1); b.u32(0); b.u32(durMs);
      b.zeros(8); b.u16(0); b.u16(0); b.u16(0); b.u16(0);
      MATRIX.forEach((m) => b.u32(m));
      b.u32(w * 0x10000); b.u32(h * 0x10000);
    }));
    const mdhd = full('mdhd', 0, 0, raw((b) => { b.u32(0); b.u32(0); b.u32(TS); b.u32(n * DELTA); b.u16(0x55c4); b.u16(0); }));
    const hdlr = full('hdlr', 0, 0, raw((b) => { b.u32(0); b.str('vide'); b.zeros(12); b.str('Gilgamesh video'); b.u8(0); }));
    const vmhd = full('vmhd', 0, 1, raw((b) => b.zeros(8)));
    const dinf = box('dinf', full('dref', 0, 0, raw((b) => b.u32(1)), full('url ', 0, 1)));
    const avcC = box('avcC', description);
    const avc1 = box('avc1', raw((b) => {
      b.zeros(6); b.u16(1); b.zeros(16);
      b.u16(w); b.u16(h); b.u32(0x480000); b.u32(0x480000); b.u32(0); b.u16(1);
      const name = new Uint8Array(32); b.push(name);
      b.u16(0x18); b.u16(0xffff);
    }), avcC);
    const stsd = full('stsd', 0, 0, raw((b) => b.u32(1)), avc1);
    const stts = full('stts', 0, 0, raw((b) => { b.u32(1); b.u32(n); b.u32(DELTA); }));
    const keys = [];
    samples.forEach((s, i) => { if (s.key) keys.push(i + 1); });
    const stss = full('stss', 0, 0, raw((b) => { b.u32(keys.length); keys.forEach((k) => b.u32(k)); }));
    const stsc = full('stsc', 0, 0, raw((b) => { b.u32(1); b.u32(1); b.u32(n); b.u32(1); }));
    const stsz = full('stsz', 0, 0, raw((b) => { b.u32(0); b.u32(n); samples.forEach((s) => b.u32(s.data.length)); }));
    const stco = full('stco', 0, 0, raw((b) => { b.u32(1); b.u32(dataStart); }));
    const stbl = box('stbl', stsd, stts, stss, stsc, stsz, stco);
    const minf = box('minf', vmhd, dinf, stbl);
    const mdia = box('mdia', mdhd, hdlr, minf);
    const trak = box('trak', tkhd, mdia);
    const moov = box('moov', mvhd, trak);
    return new Blob([ftyp, mdatHeader, ...samples.map((s) => s.data), moov], { type: 'video/mp4' });
  }

  // profili H.264 in ordine di preferenza (High → Main → Baseline, livelli alti per il 4K)
  const AVC = ['avc1.640034', 'avc1.640033', 'avc1.64002A', 'avc1.4D4034', 'avc1.4D402A', 'avc1.42E034', 'avc1.42E02A', 'avc1.42001F'];

  const mp4 = {
    id: 'mp4', ext: 'mp4',
    supported: () => typeof window.VideoEncoder === 'function',
    async create({ w, h, fps, quality = 'alta' }) {
      if (!this.supported()) throw new Error('questo browser non supporta WebCodecs (serve Chrome, Edge o Safari recenti)');
      // H.264 vuole dimensioni pari
      w -= w % 2; h -= h % 2;
      const bpp = { alta: 0.25, media: 0.12, leggera: 0.06 }[quality] ?? 0.12;
      const bitrate = Math.round(Math.min(80e6, Math.max(2e6, w * h * fps * bpp)));
      let config = null;
      for (const codec of AVC) {
        const c = { codec, width: w, height: h, bitrate, framerate: fps, avc: { format: 'avc' }, latencyMode: 'quality' };
        try { if ((await VideoEncoder.isConfigSupported(c)).supported) { config = c; break; } } catch { /* prova il prossimo */ }
      }
      if (!config) throw new Error(`nessun profilo H.264 disponibile per ${w}×${h}`);
      const samples = [];
      let description = null, failure = null;
      const encoder = new VideoEncoder({
        output: (chunk, meta) => {
          if (meta?.decoderConfig?.description && !description) description = new Uint8Array(meta.decoderConfig.description);
          const data = new Uint8Array(chunk.byteLength);
          chunk.copyTo(data);
          samples.push({ data, key: chunk.type === 'key' });
        },
        error: (e) => { failure = e; },
      });
      encoder.configure(config);
      const scratch = document.createElement('canvas');
      scratch.width = w; scratch.height = h;
      const sctx = scratch.getContext('2d');
      let i = 0;
      return {
        w, h,
        async add(canvas) {
          if (failure) throw failure;
          sctx.drawImage(canvas, 0, 0, w, h);
          const frame = new VideoFrame(scratch, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
          encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
          frame.close();
          i++;
          while (encoder.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 4));
        },
        async finish() {
          await encoder.flush();
          encoder.close();
          if (failure) throw failure;
          if (!description) throw new Error('il codificatore non ha fornito la configurazione H.264');
          return buildMp4({ w, h, fps, samples, description });
        },
      };
    },
  };

  /* =================================================================== GIF */
  function lzw(indices, minCode) {
    const out = new Bytes();
    let block = new Uint8Array(255), bl = 0;
    let acc = 0, nbits = 0;
    const flushByte = (v) => { block[bl++] = v; if (bl === 255) { out.u8(255); out.push(block); block = new Uint8Array(255); bl = 0; } };
    const clear = 1 << minCode, eoi = clear + 1;
    let size = minCode + 1, next = eoi + 1;
    let dict = new Map();
    const emit = (code) => {
      acc |= code << nbits; nbits += size;
      while (nbits >= 8) { flushByte(acc & 255); acc >>>= 8; nbits -= 8; }
    };
    emit(clear);
    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i];
      const key = (prefix << 8) | k;
      const hit = dict.get(key);
      if (hit !== undefined) { prefix = hit; continue; }
      emit(prefix);
      if (next < 4096) {
        dict.set(key, next++);
        if (next > (1 << size) && size < 12) size++;
      } else {
        emit(clear);
        dict = new Map(); size = minCode + 1; next = eoi + 1;
      }
      prefix = k;
    }
    emit(prefix);
    emit(eoi);
    if (nbits > 0) flushByte(acc & 255);
    if (bl) { out.u8(bl); out.push(block.subarray(0, bl)); }
    out.u8(0);
    return out.concat();
  }

  /** riduce un frame a ≤256 colori: le immagini sono a tinte piatte, di solito bastano i colori esatti */
  function quantize(d) {
    const N = d.length >> 2;
    const idx = new Uint8Array(N);
    const map = new Map();
    const pal = [];
    let exact = true;
    for (let i = 0, j = 0; j < N; i += 4, j++) {
      const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
      let v = map.get(key);
      if (v === undefined) {
        if (pal.length >= 256) { exact = false; break; }
        v = pal.length; map.set(key, v); pal.push(key);
      }
      idx[j] = v;
    }
    if (exact) return { idx, pal };
    // troppi colori (sfumature da effetti): tavolozza dei 256 colori più frequenti a 5 bit per canale
    const hist = new Map();
    for (let i = 0; i < d.length; i += 4) {
      const k = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3);
      hist.set(k, (hist.get(k) || 0) + 1);
    }
    const top = [...hist.entries()].sort((a, b) => b[1] - a[1]).slice(0, 256).map(([k]) => k);
    const P = top.map((k) => [((k >> 10) & 31) * 8 + 4, ((k >> 5) & 31) * 8 + 4, (k & 31) * 8 + 4]);
    const cache = new Map();
    for (let i = 0, j = 0; j < N; i += 4, j++) {
      const k = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3);
      let v = cache.get(k);
      if (v === undefined) {
        let best = 0, bd = Infinity;
        for (let p = 0; p < P.length; p++) {
          const dr = P[p][0] - d[i], dg = P[p][1] - d[i + 1], db = P[p][2] - d[i + 2];
          const dd = dr * dr + dg * dg + db * db;
          if (dd < bd) { bd = dd; best = p; }
        }
        cache.set(k, (v = best));
      }
      idx[j] = v;
    }
    return { idx, pal: P.map(([r, g, b]) => (r << 16) | (g << 8) | b) };
  }

  const gif = {
    id: 'gif', ext: 'gif',
    supported: () => true,
    async create({ w, h, fps }) {
      const out = new Bytes();
      out.str('GIF89a'); out.push(Uint8Array.of(w & 255, w >> 8, h & 255, h >> 8, 0x00, 0, 0));
      // loop infinito
      out.push(Uint8Array.of(0x21, 0xff, 11)); out.str('NETSCAPE2.0'); out.push(Uint8Array.of(3, 1, 0, 0, 0));
      const scratch = document.createElement('canvas');
      scratch.width = w; scratch.height = h;
      const sctx = scratch.getContext('2d', { willReadFrequently: true });
      let tAcc = 0, tPrev = 0, i = 0;
      return {
        w, h,
        async add(canvas) {
          sctx.drawImage(canvas, 0, 0, w, h);
          const { idx, pal } = quantize(sctx.getImageData(0, 0, w, h).data);
          // ritardo in centesimi: si accumula l'errore così la durata totale resta esatta
          i++; tAcc = Math.round((i * 100) / fps);
          const delay = Math.max(2, tAcc - tPrev); tPrev = tAcc;
          let bits = 1;
          while ((1 << bits) < pal.length) bits++;
          const size = 1 << bits;
          out.push(Uint8Array.of(0x21, 0xf9, 4, 0x04, delay & 255, delay >> 8, 0, 0));
          out.push(Uint8Array.of(0x2c, 0, 0, 0, 0, w & 255, w >> 8, h & 255, h >> 8, 0x80 | (bits - 1)));
          const ct = new Uint8Array(size * 3);
          pal.forEach((c, k) => { ct[k * 3] = c >> 16; ct[k * 3 + 1] = (c >> 8) & 255; ct[k * 3 + 2] = c & 255; });
          out.push(ct);
          const minCode = Math.max(2, bits);
          out.u8(minCode);
          out.push(lzw(idx, minCode));
          await new Promise((r) => setTimeout(r, 0));
        },
        async finish() {
          out.u8(0x3b);
          return new Blob([out.concat()], { type: 'image/gif' });
        },
      };
    },
  };

  /* ================================================================== WEBP */
  const le = (b, v, n) => { for (let k = 0; k < n; k++) b.u8((v >>> (8 * k)) & 255); };
  function riffChunks(u8) {
    // restituisce i chunk del file WebP (dopo "RIFF....WEBP")
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const chunks = [];
    for (let o = 12; o + 8 <= u8.length;) {
      const tag = String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
      const size = dv.getUint32(o + 4, true);
      chunks.push({ tag, bytes: u8.subarray(o, o + 8 + size + (size & 1)) });
      o += 8 + size + (size & 1);
    }
    return chunks;
  }

  const webp = {
    id: 'webp', ext: 'webp',
    supported: () => {
      const c = document.createElement('canvas'); c.width = c.height = 1;
      return c.toDataURL('image/webp').startsWith('data:image/webp');
    },
    async create({ w, h, fps, quality = 'alta', alpha = false }) {
      if (!this.supported()) throw new Error('questo browser non sa codificare WebP');
      const q = { alta: 0.95, media: 0.85, leggera: 0.7 }[quality] ?? 0.85;
      const frames = [];
      const scratch = document.createElement('canvas');
      scratch.width = w; scratch.height = h;
      const sctx = scratch.getContext('2d');
      let i = 0, tPrev = 0;
      return {
        w, h,
        async add(canvas) {
          sctx.clearRect(0, 0, w, h);
          sctx.drawImage(canvas, 0, 0, w, h);
          const blob = await new Promise((r) => scratch.toBlob(r, 'image/webp', q));
          const u8 = new Uint8Array(await blob.arrayBuffer());
          i++;
          const t = Math.round((i * 1000) / fps);
          frames.push({ chunks: riffChunks(u8).filter((c) => c.tag === 'VP8 ' || c.tag === 'VP8L' || c.tag === 'ALPH'), dur: t - tPrev });
          tPrev = t;
        },
        async finish() {
          const body = new Bytes();
          body.str('WEBP');
          body.str('VP8X'); le(body, 10, 4); body.u8(alpha ? 0x12 : 0x02); body.zeros(3); le(body, w - 1, 3); le(body, h - 1, 3); // flag: animazione (+ alfa)
          body.str('ANIM'); le(body, 6, 4); le(body, 0, 4); le(body, 0, 2); // sfondo, loop infinito
          for (const f of frames) {
            const payload = f.chunks.reduce((s, c) => s + c.bytes.length, 0);
            body.str('ANMF'); le(body, 16 + payload, 4);
            le(body, 0, 3); le(body, 0, 3); le(body, w - 1, 3); le(body, h - 1, 3);
            le(body, f.dur, 3); body.u8(0x02); // niente fusione col frame precedente
            f.chunks.forEach((c) => body.push(c.bytes));
          }
          const head = new Bytes();
          head.str('RIFF'); le(head, body.len, 4);
          return new Blob([head.concat(), body.concat()], { type: 'image/webp' });
        },
      };
    },
  };

  MJ.encoders = { mp4, gif, webp };
})();
