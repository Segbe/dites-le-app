// The dictionary the other way round: a French word → its English equivalents.
// Everything is in the app's own files (built by scripts/build-french.mjs), so
// the word typed is sent to nobody:
//   french.txt      word, how common (0 to 6; 7: a form of another word), « e »
//                   when it is also an English word
//   frdict/ma.json  { w: { maison: [part of speech…] }, f: { maisons: ['maison'] } }
//   defs/ho.json    { house: [[part of speech, definition, synonyms, example]…] }
// The meanings come from Wiktionary, the English definitions from Princeton
// WordNet. The publishers' own dictionaries (Larousse, Oxford…) can't be copied:
// each word has a link to its page there.
import { h } from './dom.js';
import { sayIt } from './sayit.js';
import { sayButton } from './sentences.js';

export const FR_WORD = /^[A-Za-zÀ-ÖØ-öø-ÿŒœ](?:[A-Za-zÀ-ÖØ-öø-ÿŒœ'’-]|\s(?=[A-Za-zÀ-ÖØ-öø-ÿŒœ])){0,47}$/;
export const accented = (t) => /[À-ÖØ-öø-ÿŒœ]/.test(t);
export const fold = (t) => String(t).toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'");
/** The file a word is in. */
export const shard = (w) => fold(w).replace(/[^a-z]/g, '').slice(0, 2).padEnd(2, '_');

const files = new Map();
function file(name, read) {
  if (!files.has(name)) {
    const p = fetch(name).then((r) => { if (r.status === 404) return null; if (!r.ok) throw new Error(String(r.status)); return read(r); });
    files.set(name, p);
    p.catch(() => files.delete(name));
  }
  return files.get(name);
}
export function parseList(text) {
  const words = text.split('\n').filter(Boolean).map((l) => { const [w, t, e] = l.split(','); return { w, k: fold(w), t: Number(t), e: e === 'e' }; });
  const by = new Map();
  for (const x of words) { if (!by.has(x.k)) by.set(x.k, []); by.get(x.k).push(x); }
  return { words, by };
}
const list = () => file('french.txt', async (r) => parseList(await r.text()));
/** Ready before the first letter is typed. */
export const warmFrench = () => { list().catch(() => {}); };

/** « la maison », « se souvenir » → also without the little word in front. */
export const bare = (t) => t.replace(/^(?:(?:le|la|les|un|une|des|du|se)\s+|[ls]['’])/i, '');
/** The French words written like this, the exact spelling first: [{ w, t, e }]. */
export function matches({ by }, text) {
  for (const t of new Set([text, bare(text)])) {
    const l = by.get(fold(t)) || [];
    const low = t.toLowerCase().replace(/’/g, "'");
    const same = l.filter((x) => x.w === t || x.w.toLowerCase() === low);
    // Accents typed count; without any, « ecole » finds « école ».
    const found = same.length || accented(t) ? same : l;
    if (found.length) return [...found].sort((a, b) => a.t - b.t);
  }
  return [];
}
export const frenchWords = async (text) => matches(await list(), text);

export function suggestIn({ words }, prefix, limit = 8) {
  const k = fold(prefix);
  if (!k) return [];
  let lo = 0;
  let hi = words.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (words[mid].k < k) lo = mid + 1; else hi = mid; }
  const out = [];
  const low = prefix.toLowerCase();
  for (let i = lo; i < words.length && words[i].k.startsWith(k); i++) if (words[i].t < 7 && (!accented(prefix) || words[i].w.toLowerCase().startsWith(low))) out.push(words[i]);
  return out.map((x) => ({ x, s: (x.k === k ? -30 : 0) + x.t * 6 + x.w.length })).sort((a, b) => a.s - b.s).slice(0, limit).map(({ x }) => x);
}
export const suggestFrench = async (prefix, limit) => suggestIn(await list(), prefix, limit);

/** { word, forms: [lemma], entries: [{ word, blocks }] }, or null when the word is unknown. */
export async function lookupFrench(text) {
  const [first, ...others] = await frenchWords(text);
  if (!first) return null;
  const entries = [];
  const forms = [];
  const add = async (w) => {
    const d = await file(`frdict/${shard(w)}.json`, (r) => r.json());
    if (d?.w && Object.hasOwn(d.w, w) && !entries.some((e) => e.word === w)) entries.push({ word: w, blocks: d.w[w] });
    return d?.f && Object.hasOwn(d.f, w) ? d.f[w] : [];
  };
  for (const { w } of [first, ...others.slice(0, 2)]) {
    for (const lemma of await add(w)) { await add(lemma); if (w === first.w) forms.push(lemma); }
  }
  return entries.length ? { word: first.w, english: first.e, forms, entries } : null;
}
/** The main equivalents, to say in one line: ['bread', 'food']. */
export const inShort = (d) => [...new Set(d.entries.flatMap((e) => e.blocks.flatMap((b) => b.s.filter((s) => !s.m).map((s) => s.e[0]).filter(Boolean))))].slice(0, 3);

/** WordNet's definitions: [[pos, definition, synonyms, example]…]. */
export async function definitions(...words) {
  for (const w of words) {
    const low = String(w || '').toLowerCase();
    if (!low) continue;
    const d = await file(`defs/${shard(low)}.json`, (r) => r.json());
    if (d && Object.hasOwn(d, low)) return { word: low, list: d[low] };
  }
  return null;
}

// ------------------------------------------------------------------ screens
const out = (href, text) => h('a', { href, rel: 'noopener noreferrer', target: '_blank' }, text);
const slug = (w) => encodeURIComponent(w.toLowerCase().trim().replace(/['’\s]+/g, '-'));
/** The publishers' dictionaries, at the page of the word. */
export function publishers(word, lang) {
  const w = encodeURIComponent(word.toLowerCase());
  const links = lang === 'fr'
    ? [['Larousse', `https://www.larousse.fr/dictionnaires/francais-anglais/${w}`], ['Cambridge', `https://dictionary.cambridge.org/dictionary/french-english/${slug(word)}`], ['Collins', `https://www.collinsdictionary.com/dictionary/french-english/${slug(word)}`]]
    : [['Oxford', `https://www.oxfordlearnersdictionaries.com/definition/english/${slug(word)}`], ['Cambridge', `https://dictionary.cambridge.org/dictionary/english/${slug(word)}`], ['Collins', `https://www.collinsdictionary.com/dictionary/english/${slug(word)}`], ['Merriam-Webster', `https://www.merriam-webster.com/dictionary/${w}`]];
  return h('p', { class: 'pubs' }, h('span', {}, 'Vérifier chez un éditeur :'), links.map(([name, href]) => out(href, name)));
}
const POS = { n: 'Nom', v: 'Verbe', a: 'Adjectif', r: 'Adverbe' };
const WORDNET = 'https://wordnet.princeton.edu';

/** « Définitions en anglais », from WordNet. */
export function definitionList({ list: defs }, { open }) {
  const groups = [];
  for (const [p, d, syn, ex] of defs) {
    if (groups.at(-1)?.p !== p) groups.push({ p, l: [] });
    groups.at(-1).l.push(h('li', {}, d, syn.length ? h('span', { class: 'syn' }, '= ', syn.map((s, i) => [i ? ', ' : '', open(s) ? h('button', { type: 'button', class: 'synb', onclick: () => open(s)() }, s) : s])) : null, ex ? h('ul', { class: 'ex' }, h('li', {}, h('i', { lang: 'en' }, ex, sayButton(ex)))) : null));
  }
  return [groups.map((g) => [h('h3', {}, POS[g.p]), h('ol', { class: 'defs', lang: 'en' }, g.l)]), h('p', { class: 'note' }, 'Définitions : ', out(WORDNET, 'WordNet'), ', la base de référence de l’université de Princeton.')];
}

/** « to miss » → the word to look up; « mobile phone (UK) » → without the country. */
export const headword = (e) => e.replace(/\s*\((?:UK|US)\)$/, '').replace(/^to /, '');

/**
 * The page of a French word.
 * ctx: { playWord, openWord, canOpen, openFrench }
 */
export function frenchEntry(d, ctx) {
  const eq = (e) => {
    const w = headword(e);
    const listen = h('button', { type: 'button', class: 'say eqsay', 'aria-label': `Listen: ${w}` }, h('span', {}, 'listen'));
    listen.addEventListener('click', () => ctx.playWord(w, listen));
    const word = ctx.canOpen(w) ? h('button', { type: 'button', class: 'eqw', lang: 'en', title: `Tout savoir sur « ${w} »`, onclick: () => ctx.openWord(w) }, e) : h('b', { class: 'eqw', lang: 'en' }, e);
    return h('span', { class: 'eq' }, word, listen, sayIt(w, { mini: true }));
  };
  const sense = (s) => h('li', {},
    s.l || s.n || s.t ? h('p', { class: 'eqn' }, (s.l || []).map((t) => h('span', { class: 'eql' }, t)), s.n || s.t ? h('span', { lang: 'en' }, [s.n, s.t].filter(Boolean).join(' · ')) : null) : null,
    s.e.length ? h('div', { class: 'eqs' }, s.e.map(eq)) : null,
    s.d ? h('p', { class: 'eqd', lang: 'en' }, s.e.length > 1 ? h('b', {}, `${s.d[0]} : `) : null, s.d[1]) : null,
    s.x ? h('ul', { class: 'ex' }, h('li', {}, h('span', { class: 'exfr', lang: 'fr' }, s.x[0]), h('i', { lang: 'en' }, s.x[1], sayButton(s.x[1])))) : null);
  const senses = (l) => h('ol', { class: 'defs' }, l.map(sense));
  const cards = d.entries.map((e) => {
    const more = e.blocks.map((b) => ({ ...b, s: b.s.filter((s) => s.m) })).filter((b) => b.s.length);
    const main = e.blocks.map((b) => ({ ...b, s: b.s.filter((s) => !s.m) })).filter((b) => b.s.length);
    const part = (b) => [h('h3', {}, [b.p, b.g].filter(Boolean).join(' ')), senses(b.s)];
    return h('section', { class: 'card frcard' },
      d.entries.length > 1 || e.word !== d.word ? h('h2', { lang: 'fr' }, e.word) : null,
      (main.length ? main : more).map(part),
      main.length && more.length ? h('details', { class: 'en' }, h('summary', {}, 'Autres traductions'), more.map(part)) : null,
      publishers(e.word, 'fr'));
  });
  const other = d.forms.filter((f) => f !== d.word);
  return h('article', { class: 'entry fr' },
    h('div', { class: 'head' },
      h('p', { class: 'frdir' }, 'Français → anglais'),
      h('h1', { class: 'word', lang: 'fr' }, d.word),
      other.length ? h('p', { class: 'note' }, `Une forme de « ${other.join(' », « ')} ».`) : null,
      d.english && ctx.canOpen(d.word) ? h('p', { class: 'also' }, `« ${d.word} » est aussi un mot anglais. `, h('button', { type: 'button', class: 'link-btn', onclick: () => ctx.openWord(d.word) }, 'Voir le mot anglais →')) : null),
    h('div', { class: 'stackc' }, cards),
    h('p', { class: 'src' }, 'Sources : ', out(`https://en.wiktionary.org/wiki/${encodeURIComponent(d.entries[0].word)}#French`, 'Wiktionary'), ' (CC BY-SA 4.0) · définitions : ', out(WORDNET, 'Princeton WordNet 3.0')));
}

/** On the page of an English word that is also a French one. */
export async function alsoFrench(word, open) {
  const [m] = (await frenchWords(word)).filter((x) => x.w.toLowerCase() === word.toLowerCase());
  const d = m && await lookupFrench(m.w);
  if (!d) return null;
  const short = inShort(d).filter((e) => headword(e).toLowerCase() !== word.toLowerCase());
  if (!short.length) return null; // « table » is a table on both sides
  return h('p', { class: 'also' }, `Vous cherchiez le mot français « ${d.word} » ? `, h('b', { lang: 'en' }, short.join(', ')), ' ', h('button', { type: 'button', class: 'link-btn', onclick: () => open(d.word) }, 'Voir →'));
}
