/* ==========================================================================
   GILGAMESH.MOV · lingue (IT / EN / DE)
   L'interfaccia è scritta in italiano. Questo modulo traduce al volo ogni
   testo che compare nel documento (nodi di testo + attributi title/placeholder),
   anche quelli creati dopo dal codice, tramite un MutationObserver:
     - dizionario esatto  MJ.I18N[lang][testo italiano] = traduzione
       (i18n-en.js / i18n-de.js, scaricati solo quando quella lingua serve)
     - pattern per i testi con parti variabili (messaggi di stato ecc.,
       i18n-pat.js, sempre caricato perché è piccolo)
   Il testo originale di ogni nodo viene ricordato, così si può tornare
   all'italiano o passare a un'altra lingua in qualsiasi momento.
   I testi disegnati su canvas usano MJ.t('…') direttamente.
   ========================================================================== */
(() => {
  'use strict';

  MJ.I18N = MJ.I18N || {};
  MJ.I18N_PAT = MJ.I18N_PAT || [];
  // i dizionari stanno accanto a questo script, con la stessa ?v= per la cache
  const me = document.currentScript;
  const DICT_BASE = me ? me.src.replace(/[?#].*$/, '').replace(/[^/]*$/, '') : 'js/';
  const DICT_QS = me && me.src.includes('?') ? '?' + me.src.split('?')[1] : '';
  const pending = {};
  function loadDict(l) {
    if (MJ.I18N[l]) return Promise.resolve();
    return (pending[l] ||= new Promise((resolve, reject) => {
      const sc = document.createElement('script');
      sc.src = `${DICT_BASE}i18n-${l}.js${DICT_QS}`;
      sc.onload = () => (MJ.I18N[l] ? resolve() : reject(new Error('dizionario vuoto: ' + l)));
      sc.onerror = () => { delete pending[l]; reject(new Error('dizionario non caricato: ' + l)); };
      document.head.append(sc);
    }));
  }
  const KEY = 'gilgamesh.lang';
  let lang = 'it';
  try { lang = localStorage.getItem(KEY) || 'it'; } catch (e) { /* storage bloccato */ }
  if (!['it', 'en', 'de'].includes(lang)) lang = 'it';

  /** traduce una stringa italiana nella lingua corrente (o la restituisce invariata) */
  function t(s) {
    if (lang === 'it' || !s) return s;
    const d = MJ.I18N[lang];
    if (!d) return s; // dizionario ancora in arrivo: resta l'italiano
    const k = s.trim().replace(/\s+/g, ' ');
    if (!k) return s;
    let r = d[k];
    if (r === undefined) {
      for (const [re, tr] of MJ.I18N_PAT) {
        const m = k.match(re);
        if (m && tr[lang] !== undefined) {
          r = typeof tr[lang] === 'function' ? tr[lang](m, t) : tr[lang].replace(/\$(\d)/g, (_, i) => t(m[i] || ''));
          break;
        }
      }
    }
    if (r === undefined) { if (MJ.i18nMissing) MJ.i18nMissing.add(k); return s; }
    // conserva gli spazi esterni del nodo originale
    const lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0];
    return lead + r + trail;
  }

  // nodo di testo → { orig, shown }
  const mem = new WeakMap();
  const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE']);
  const ATTRS = ['title', 'placeholder', 'aria-label'];
  let busy = false;

  function doText(n) {
    const p = n.parentNode;
    if (!p || SKIP.has(p.nodeName) || p.closest?.('[data-noi18n]')) return;
    const v = n.nodeValue;
    if (!/[A-Za-zÀ-ú]/.test(v)) return;
    let m = mem.get(n);
    if (!m || v !== m.shown) { m = { orig: v, shown: v }; mem.set(n, m); }
    const out = t(m.orig);
    if (out !== v) { m.shown = out; n.nodeValue = out; }
  }
  const amem = new WeakMap();
  function doAttrs(el) {
    for (const a of ATTRS) {
      if (!el.hasAttribute(a)) continue;
      const v = el.getAttribute(a);
      let rec = amem.get(el);
      if (!rec) amem.set(el, (rec = {}));
      let m = rec[a];
      if (!m || v !== m.shown) m = rec[a] = { orig: v, shown: v };
      const out = t(m.orig);
      if (out !== v) { m.shown = out; el.setAttribute(a, out); }
    }
  }
  function walk(root) {
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1 || SKIP.has(root.nodeName)) return;
    doAttrs(root);
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let n;
    while ((n = tw.nextNode())) {
      if (n.nodeType === 3) doText(n);
      else if (!SKIP.has(n.nodeName)) doAttrs(n);
    }
  }

  const obs = new MutationObserver((list) => {
    if (busy) return;
    busy = true;
    try {
      for (const r of list) {
        if (r.type === 'characterData') doText(r.target);
        else if (r.type === 'attributes') doAttrs(r.target);
        else for (const n of r.addedNodes) walk(n);
      }
    } finally { busy = false; }
  });
  function observe() {
    obs.observe(document.documentElement, {
      subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: ATTRS,
    });
  }

  function setLang(l) {
    if (!['it', 'en', 'de'].includes(l)) return;
    try { localStorage.setItem(KEY, l); } catch (e) { /* storage bloccato */ }
    document.querySelectorAll('.lang-sw [data-lang]').forEach((b) => b.classList.toggle('on', b.dataset.lang === l));
    want = l;
    if (l !== 'it' && !MJ.I18N[l]) {
      loadDict(l).then(() => { if (want === l) apply(l); }, (err) => console.error(err));
      return;
    }
    apply(l);
  }
  let want = lang;
  function apply(l) {
    lang = l;
    document.documentElement.lang = l;
    busy = true;
    try { walk(document.body); } finally { busy = false; }
    obs.takeRecords();
    document.querySelectorAll('.lang-sw [data-lang]').forEach((b) => b.classList.toggle('on', b.dataset.lang === l));
    window.dispatchEvent(new CustomEvent('mj-lang', { detail: l }));
  }

  MJ.t = t;
  MJ.lang = () => lang;
  MJ.setLang = setLang;

  function init() {
    observe();
    document.addEventListener('click', (e) => {
      const b = e.target.closest?.('.lang-sw [data-lang]');
      if (b) setLang(b.dataset.lang);
    });
    setLang(lang);
  }
  if (document.body) init();
  else document.addEventListener('DOMContentLoaded', init);
})();
