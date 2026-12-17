#!/usr/bin/env node
/*
  Pre-renders the hub thumbnails: an animated loop for each generator card
  (sito/img/hub/<generator-id>.webp) and a 64 px still for the generator list
  in the side panel (sito/img/hub/<generator-id>.png).

  The hub used to simulate every generator in the browser at each page load,
  which blocked the main thread for seconds. Run this script whenever a
  generator's look changes, then commit the WebP files.

    npm install playwright      # once, anywhere on the machine
    node tools/hub-thumbs.mjs   # needs ffmpeg on PATH

  Then bump THUMB_V in sito/js/app.js so browsers fetch the new files.
  ONLY=boids,lenia renders just those generators; FPS, L and X override the
  defaults below.

  Each loop is reduced to one 256-colour palette, as a GIF would be, then
  stored as lossless animated WebP: the same pixels at about 60% of the GIF
  size.

  Each loop is seamless: generators with a native loop are rendered for
  exactly one period, the others get the same cross-fade the app uses for its
  own loop export. A generator can instead set thumbLoop: 'pingpong' to play
  its loop forward then backward, with thumbL (frames per direction) and
  thumbSkip (simulation steps per GIF frame, to speed it up).
*/
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..', 'sito');
const OUT = process.env.OUT || join(SITE, 'img', 'hub');
const SIZE = +process.env.SIZE || 500; // canvas size: sharp on a ~250 px card at 2x pixel density
const FPS = +process.env.FPS || 15; // playback rate of the GIF
const L = +process.env.L || 30;     // frames per loop (2 s at 15 fps)
const X = +process.env.X || 8;      // cross-fade overlap for generators without a native loop
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const server = createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const file = normalize(join(SITE, p));
  if (!file.startsWith(SITE)) { res.writeHead(403); return res.end(); }
  try {
    const body = readFileSync(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'load' });
const ids = (await page.evaluate(() => MJ.generators.map((g) => g.id))).filter((id) => !ONLY || ONLY.includes(id));
mkdirSync(OUT, { recursive: true });
const work = mkdtempSync(join(tmpdir(), 'hub-thumbs-'));

for (const id of ids) {
  // render the loop in the page, frame by frame, as PNG data URLs
  const { frames, still } = await page.evaluate(({ id, S, L, X }) => {
    const g = MJ.generators.find((x) => x.id === id);
    const native = g.loop === 'native';
    if (!native && g.thumbLoop === 'pingpong') L = g.thumbL || L;
    const pingpong = !native && g.thumbLoop === 'pingpong';
    const skip = pingpong ? g.thumbSkip || 1 : 1;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, S, S);
    const env = {
      ctx, w: S, h: S, p: Object.fromEntries(g.params.map((d) => [d.key, d.value])),
      rng: MJ.rng(7), noise: MJ.makeNoise(MJ.rng(62)),
      lut: MJ.lut(g.thumbPalette || 'metajpg'),
      frame: 0, time: 0, fps: 30, px: S / 1080, loop: native, L, phase: 0,
    };
    const st = g.setup(env);
    // native: one full period of pre-roll so trails are settled;
    // simulations: let them develop as long as the old thumbnails did
    const pre = native ? L : pingpong ? g.thumbFrames || 40 : Math.max(0, (g.thumbFrames || 40) - X);
    const out = [], head = [];
    const mix = document.createElement('canvas');
    mix.width = mix.height = S;
    const mctx = mix.getContext('2d');
    const total = pingpong ? pre + L * skip : pre + L + (native ? 0 : X);
    const small = document.createElement('canvas');
    small.width = small.height = 64;
    for (let i = 0; i < total; i++) {
      env.frame = i; env.time = i / 30; env.phase = (i % L) / L;
      g.draw(env, st);
      if (i < pre) continue;
      if (pingpong) {
        if ((i - pre) % skip) continue;
        if (i === pre) small.getContext('2d').drawImage(c, 0, 0, 64, 64);
        out.push(c.toDataURL());
        continue;
      }
      const j = i - pre;
      if (j === (native ? 0 : X)) small.getContext('2d').drawImage(c, 0, 0, 64, 64); // first frame of the loop
      if (native) { out.push(c.toDataURL()); continue; }
      if (j < X) {
        const keep = document.createElement('canvas');
        keep.width = keep.height = S;
        keep.getContext('2d').drawImage(c, 0, 0);
        head.push(keep);
      } else if (j >= L) {
        // last X frames fade into the first X, so frame L wraps to frame 0 cleanly
        mctx.globalAlpha = 1; mctx.drawImage(c, 0, 0);
        mctx.globalAlpha = (j - L + 1) / X; mctx.drawImage(head[j - L], 0, 0);
        out.push(mix.toDataURL());
      } else out.push(c.toDataURL());
    }
    // forward then back, without repeating the two turning frames
    if (pingpong) out.push(...out.slice(1, -1).reverse());
    return { frames: out, still: small.toDataURL() };
  }, { id, S: SIZE, L, X });

  const dir = join(work, id);
  mkdirSync(dir);
  frames.forEach((url, i) => writeFileSync(join(dir, `${String(i).padStart(4, '0')}.png`), Buffer.from(url.split(',')[1], 'base64')));
  // the still is shown at 32 CSS px: a 64-colour palette is plenty and keeps it ~3 KB
  writeFileSync(join(dir, 'still.png'), Buffer.from(still.split(',')[1], 'base64'));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(dir, 'still.png'),
    '-filter_complex', '[0:v]split[a][b];[a]palettegen=max_colors=64[p];[b][p]paletteuse=dither=none',
    '-pix_fmt', 'pal8', join(OUT, `${id}.png`)]);
  const out = join(OUT, `${id}.webp`);
  // one palette for the whole loop (the palettes are flat, so this is exact),
  // no dithering, then lossless WebP, which stores only what changes per frame
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', join(dir, '%04d.png'),
    '-filter_complex', '[0:v]split[a][b];[a]palettegen=max_colors=256:stats_mode=full:reserve_transparent=1[p];[b][p]paletteuse=dither=none',
    '-c:v', 'libwebp_anim', '-lossless', '1', '-compression_level', '4', '-loop', '0', out]);
  console.log(`${id.padEnd(24)} ${frames.length} frames  ${(statSync(out).size / 1024).toFixed(0)} KB`);
}

rmSync(work, { recursive: true, force: true });
await browser.close();
server.close();
