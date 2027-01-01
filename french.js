// The dictionary the other way round: a French word → its English equivalents.
// Everything is in the app's own files (built by scripts/build-french.mjs), so
// the word typed is sent to nobody:
//   french.txt      word, how common (0 to 6; 7: a form of another word), « e »
//                   when it is also an English word
//   frdict/ma.json  { w: { maison: [part of speech…] }, f: { maisons: ['maison'] } }
//   defs/ho.json    { house: { d: [[part of speech, definition, synonyms, example]…], f: [['Nom', ['maison']]…] } }
// The meanings come from both Wiktionaries, the English definitions from
// Princeton WordNet and TERMIUM Plus, which also confirms the equivalents. The publishers' own dictionaries (Larousse, Oxford…) can't be copied:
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
/** The main equivalents, one for each meaning: [{ e: 'bread', f: 'la matière', o }]. */
export function inShort(d, max = 3) {
  const out = [];
  const blocks = d.entries.flatMap((e) => e.blocks).map((b) => ({ p: b.p, l: b.s.filter((s) => !s.m && s.e.length) })).filter((b) => b.l.length);
  // Homographs (« avocat ») and forms (« joues ») each get their turn; the other
  // parts of speech only if there is room.
  const all = blocks.filter((b, i) => b.p === blocks[0].p || i < d.entries.length).map((b) => b.l);
  const main = all.length;
  for (let i = 0; i < 6 && out.length < max; i++) for (const l of all) if (l[i] && out.length < max && !out.some((x) => headword(x.e) === headword(l[i].e[0]))) out.push({ e: l[i].e[0], f: l[i].f || '', o: l[i].o?.includes(0) });
  for (const b of blocks.length > main ? blocks : []) if (out.length < max && !out.some((x) => headword(x.e) === headword(b.l[0].e[0]))) out.push({ e: b.l[0].e[0], f: b.l[0].f || '', o: b.l[0].o?.includes(0) });
  return out;
}

/** What the app itself knows of an English word: { d: definitions, f: [['Nom', ['maison']]…] }. */
export async function english(word) {
  const low = String(word || '').toLowerCase();
  const all = low && await file(`defs/${shard(low)}.json`, (r) => r.json());
  return all && Object.hasOwn(all, low) ? all[low] : null;
}
/** All the English words of the app that start like this one. */
export const sameFile = async (word) => Object.keys(await file(`defs/${shard(word)}.json`, (r) => r.json()) || {});
/** WordNet's definitions of the first of these words that has some. */
export async function definitions(...words) {
  for (const w of words) { const x = await english(w); if (x?.d) return { word: w.toLowerCase(), list: x.d }; }
  return null;
}
/** A few words to show next to a suggestion. */
export async function hint(word, lang) {
  if (lang === 'en') return (await english(word))?.f?.[0][1].slice(0, 2).join(', ') || '';
  const d = await file(`frdict/${shard(word)}.json`, (r) => r.json());
  const blocks = d?.w && Object.hasOwn(d.w, word) ? d.w[word] : null;
  return blocks ? inShort({ entries: [{ word, blocks }] }, 2).map((x) => headword(x.e)).join(', ') : '';
}

// ------------------------------------------------------------------ screens
const out = (href, text) => h('a', { href, rel: 'noopener noreferrer', target: '_blank' }, text);
const slug = (w) => encodeURIComponent(w.toLowerCase().trim().replace(/['’\s]+/g, '-'));
const TERMIUM = 'https://www.btb.termiumplus.gc.ca/tpv2alpha/alpha-fra.html?lang=fra';
/** The publishers' dictionaries, at the page of the word. */
export function publishers(word, lang) {
  const w = encodeURIComponent(word.toLowerCase());
  const links = lang === 'fr'
    ? [['Larousse', `https://www.larousse.fr/dictionnaires/francais-anglais/${w}`], ['Cambridge', `https://dictionary.cambridge.org/dictionary/french-english/${slug(word)}`], ['Collins', `https://www.collinsdictionary.com/dictionary/french-english/${slug(word)}`]]
    : [['Oxford', `https://www.oxfordlearnersdictionaries.com/definition/english/${slug(word)}`], ['Cambridge', `https://dictionary.cambridge.org/dictionary/english/${slug(word)}`], ['Collins', `https://www.collinsdictionary.com/dictionary/english/${slug(word)}`], ['Merriam-Webster', `https://www.merriam-webster.com/dictionary/${w}`]];
  return h('p', { class: 'pubs' }, h('span', {}, 'Voir aussi :'), links.map(([name, href]) => out(href, name)));
}
/** A word that exists in both languages: which one is shown, and the other one. */
export function langSwitch(word, lang, go) {
  const b = (l, t) => { const x = h('button', { type: 'button', class: 'seg', 'aria-pressed': String(l === lang) }, t); x.addEventListener('click', () => { if (l !== lang) go(word, l); }); return x; };
  return h('div', { class: 'segs lgsw', role: 'group', 'aria-label': `« ${word} » existe dans les deux langues` }, b('en', 'Mot anglais'), b('fr', 'Mot français'));
}
export const isFrenchToo = async (word) => (await frenchWords(word)).some((x) => x.w.toLowerCase() === word.toLowerCase());

const POS = { n: 'Nom', v: 'Verbe', a: 'Adjectif', r: 'Adverbe' };
const WORDNET = 'https://wordnet.princeton.edu';
/** « En bref » for an English word: its French words, each opens its page. */
export const brief = (f, open) => h('div', { class: 'bref' }, f.map(([pos, words]) => h('p', {}, h('span', { class: 'eql' }, pos), ' ', words.map((w, i) => [i ? ', ' : '', h('button', { type: 'button', class: 'brefw', lang: 'fr', onclick: () => open(w) }, w)]))));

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
const SENSES = 5; // of a part of speech, before « autres sens »

/**
 * The page of a French word.
 * ctx: { playWord, openWord, canOpen, go }
 */
export function frenchEntry(d, ctx) {
  const word = (e, cls) => { const w = headword(e); return ctx.canOpen(w) ? h('button', { type: 'button', class: cls, lang: 'en', title: `Tout savoir sur « ${w} »`, onclick: () => ctx.openWord(w) }, e) : h('b', { class: cls, lang: 'en' }, e); };
  const sure = () => h('span', { class: 'eqok', role: 'img', title: 'Équivalent confirmé par TERMIUM Plus®', 'aria-label': 'confirmé par TERMIUM Plus' }, '✓');
  /** A word with its sound, and the button to say it. */
  const eq = (e, ok) => {
    const w = headword(e);
    const listen = h('button', { type: 'button', class: 'say eqsay', 'aria-label': `Listen: ${w}` }, h('span', {}, 'listen'));
    listen.addEventListener('click', () => ctx.playWord(w, listen));
    return h('span', { class: 'eq' }, word(e, 'eqw'), ok ? sure() : null, listen, sayIt(w, { mini: true }));
  };
  const sense = (s) => h('li', {},
    s.l || s.f || s.n || s.t ? h('p', { class: 'eqn' }, s.f ? h('span', { lang: 'fr', class: 'eqf' }, s.f) : null, (s.l || []).map((t) => h('span', { class: 'eql' }, t)), s.n || s.t ? h('span', { lang: 'en' }, [s.n, s.t].filter(Boolean).join(' · ')) : null) : null,
    s.e.length ? h('div', { class: 'eqs' }, eq(s.e[0], s.o?.includes(0)), s.e.length > 1 ? h('span', { class: 'eqm' }, 'ou ', s.e.slice(1).map((e, i) => [i ? ', ' : '', word(e, 'eqx'), s.o?.includes(i + 1) ? sure() : null])) : null) : null,
    s.d ? h('p', { class: 'eqd', lang: 'en' }, headword(s.e[0]) !== s.d[0] ? h('b', {}, `${s.d[0]} : `) : null, s.d[1], s.d[2] ? h('span', { class: 'eqt' }, ' TERMIUM') : null) : null,
    s.x ? h('ul', { class: 'ex' }, h('li', {}, h('span', { class: 'exfr', lang: 'fr' }, s.x[0]), h('i', { lang: 'en' }, s.x[1], sayButton(s.x[1])))) : null);
  const fold2 = (title, ...kids) => h('details', { class: 'en' }, h('summary', {}, title), kids);
  const part = (b) => {
    const rest = b.s.length > SENSES + 1 ? b.s.slice(SENSES) : [];
    const list = (l, start = 1) => h('ol', { class: 'defs', start: start > 1 ? String(start) : null }, l.map(sense));
    return [h('h3', {}, [b.p, b.g].filter(Boolean).join(' ')), list(rest.length ? b.s.slice(0, SENSES) : b.s), rest.length ? fold2(`${rest.length} autres sens`, list(rest, SENSES + 1)) : null];
  };
  const cards = d.entries.map((e) => {
    const more = e.blocks.map((b) => ({ ...b, s: b.s.filter((s) => s.m) })).filter((b) => b.s.length);
    const main = e.blocks.map((b) => ({ ...b, s: b.s.filter((s) => !s.m) })).filter((b) => b.s.length);
    return h('section', { class: 'card frcard' },
      d.entries.length > 1 || e.word !== d.word ? h('h2', { lang: 'fr' }, e.word) : null,
      (main.length ? main : more).map(part),
      main.length && more.length ? fold2('Autres traductions', more.map(part)) : null,
      publishers(e.word, 'fr'));
  });
  const other = d.forms.filter((f) => f !== d.word);
  const short = inShort(d);
  const many = d.entries.flatMap((e) => e.blocks.flatMap((b) => b.s)).filter((s) => !s.m).length;
  const official = d.entries.some((e) => e.blocks.some((b) => b.s.some((s) => s.o?.length || s.d?.[2])));
  return h('article', { class: 'entry fr' },
    h('div', { class: 'head' },
      d.english && ctx.canOpen(d.word) ? langSwitch(d.word, 'fr', ctx.go) : h('p', { class: 'frdir' }, 'Français → anglais'),
      h('h1', { class: 'word', lang: 'fr' }, d.word),
      other.length ? h('p', { class: 'note' }, `Une forme de « ${other.join(' », « ')} ».`) : null,
      short.length > 1 && many > 3 ? h('div', { class: 'bref' }, h('div', { class: 'eqs' }, short.map((x) => h('div', { class: 'brefeq' }, eq(x.e, x.o), x.f ? h('span', { class: 'note', lang: 'fr' }, x.f) : null)))) : null),
    h('div', { class: 'stackc' }, cards),
    h('p', { class: 'src' }, official ? ['✓ : équivalent confirmé par ', out(TERMIUM, 'TERMIUM Plus®'), ', la banque de données du gouvernement du Canada. '] : null, 'Sources : ', out(`https://en.wiktionary.org/wiki/${encodeURIComponent(d.entries[0].word)}#French`, 'Wiktionary'), ' et ', out(`https://fr.wiktionary.org/wiki/${encodeURIComponent(d.entries[0].word)}`, 'Wiktionnaire'), ' (CC BY-SA 4.0) · définitions : ', out(WORDNET, 'Princeton WordNet 3.0'), official ? ' et TERMIUM Plus®' : '', '.'));
}
