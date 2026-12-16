#!/usr/bin/env node
/*
  Builds the deployable site: copies sito/ to dist/ with

  - all the <script src="js/..."> files of index.html joined, in order, into
    one minified js/gilgamesh.min.js
  - css/fonts.css + css/metajpg.css joined into one minified css/gilgamesh.min.css
  - the language dictionaries (js/i18n-en.js, js/i18n-de.js) minified but kept
    separate, because i18n.js downloads only the one the visitor picks
  - every ?v= of those files set to a hash of their content, so a new build
    is always fetched and an unchanged one stays cached

  The original files are copied too. Nothing in the new index.html loads them,
  but a browser holding an old index.html in its cache still finds the files
  it asks for instead of getting 404s.

  sito/ itself is untouched and still runs as-is for local development.
  The deploy workflow runs this and publishes dist/.

    npm ci
    node tools/build.mjs
*/
import { transform } from 'esbuild';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'sito');
const OUT = join(ROOT, 'dist');
const DICTS = ['js/i18n-en.js', 'js/i18n-de.js'];

let html = readFileSync(join(SRC, 'index.html'), 'utf8');
const scriptTag = /^[ \t]*<script src="(js\/[^"?]+\.js)(?:\?[^"]*)?"><\/script>[ \t]*\r?\n/gm;
const scripts = [...html.matchAll(scriptTag)].map((m) => m[1]);
const styleTag = /^[ \t]*<link rel="stylesheet" href="(css\/[^"?]+\.css)(?:\?[^"]*)?">[ \t]*\r?\n/gm;
const styles = [...html.matchAll(styleTag)].map((m) => m[1]);
if (!scripts.length || !styles.length) throw new Error('no scripts or stylesheets found in index.html');

const read = (f) => readFileSync(join(SRC, f), 'utf8');
// each file is a classic script: joining them keeps them in the same global scope,
// exactly as separate <script> tags; the ';' guards against a missing final semicolon
const js = (await transform(scripts.map((f) => `${read(f)}\n;`).join('\n'), { loader: 'js', minify: true, legalComments: 'none' })).code;
const css = (await transform(styles.map(read).join('\n'), { loader: 'css', minify: true, legalComments: 'none' })).code;
const dicts = await Promise.all(DICTS.map(async (f) => (await transform(read(f), { loader: 'js', minify: true, legalComments: 'none' })).code));

const v = createHash('sha256').update(js).update(css).update(dicts.join('')).digest('hex').slice(0, 10);

let firstScript = true, firstStyle = true;
html = html.replace(scriptTag, () => (firstScript ? ((firstScript = false), `<script src="js/gilgamesh.min.js?v=${v}"></script>\n`) : ''));
html = html.replace(styleTag, () => (firstStyle ? ((firstStyle = false), `  <link rel="stylesheet" href="css/gilgamesh.min.css?v=${v}">\n`) : ''));

rmSync(OUT, { recursive: true, force: true });
cpSync(SRC, OUT, { recursive: true, filter: (f) => !/\.DS_Store$/.test(f) });
writeFileSync(join(OUT, 'index.html'), html);
writeFileSync(join(OUT, 'js', 'gilgamesh.min.js'), js);
writeFileSync(join(OUT, 'css', 'gilgamesh.min.css'), css);
DICTS.forEach((f, i) => writeFileSync(join(OUT, f), dicts[i]));
if (!existsSync(join(OUT, 'css', 'fonts'))) throw new Error('fonts missing from dist/');

const kb = (s) => (Buffer.byteLength(s) / 1024).toFixed(0) + ' KB';
console.log(`${scripts.length} scripts -> js/gilgamesh.min.js ${kb(js)}`);
console.log(`${styles.length} stylesheets -> css/gilgamesh.min.css ${kb(css)}`);
DICTS.forEach((f, i) => console.log(`${f} ${kb(dicts[i])}`));
console.log(`version ${v} -> dist/`);
