// Real people's sentences and voices shipped with the app, chosen by hand from
// Tatoeba (data/sentences/README.md): nothing to search when a card opens.
//  • cards.json: the sentences of a card ("idioms|call-it-a-day");
//  • voices.json: the app's own sentences that someone has recorded word for
//    word, and the ones we know nobody has (no need to look for them);
//  • sents/ab.json: sentences for the dictionary's common words (in ab…).
// race(): our copy and Tatoeba, the first to answer wins.
// No DOM here: the build scripts use textKey() and hash() too.

/** Two texts with the same key are read the same way. */
export const textKey = (t) => String(t).toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9' -]+/g, ' ').replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
/** Short mark of a text (32 bits). */
export const hash = (t) => { let x = 2166136261; for (let i = 0; i < t.length; i++) { x ^= t.charCodeAt(i); x = Math.imul(x, 16777619); } return (x >>> 0).toString(36); };

const once = (file) => { let p = null; return () => (p ??= fetch(file).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).catch((e) => { p = null; throw e; })); };
const cardsFile = once('cards.json');
const voicesFile = once('voices.json');
const page = (id) => `https://tatoeba.org/fr/sentences/show/${id}`;
const audio = (d, [id, who, lic], here = true) => ({ id, ...(here ? { file: `voices/${id}.mp3` } : {}), url: `https://api.tatoeba.org/v1/audios/${id}/file`, author: d.who[who], license: d.lic[lic] });

/** The sentences of a card, voices first: [] when it has none. */
export async function cardSentences(card) {
  const d = await cardsFile();
  return (d.cards[card] || []).map(([id, en, fr, ours, ...a]) => ({
    id, en, fr, page: page(id), ...(ours ? { frBy: 'Dites-le' } : {}),
    ...(a.length ? { audio: audio(d, a) } : { source: 'Tatoeba', license: 'CC BY 2.0 FR' }),
  }));
}
/** The cards that have sentences. */
export const cardsWithSentences = () => cardsFile().then((d) => new Set(Object.keys(d.cards))).catch(() => new Set());

let none = null;
/** Someone's recording of exactly this text; null: nobody has one; undefined: not a text of the app. */
export async function voiceOf(text) {
  let d;
  try { d = await voicesFile(); } catch { return undefined; }
  const k = textKey(text);
  if (Object.hasOwn(d.say, k)) { const [id, ...a] = d.say[k]; return { id, en: text, page: page(id), audio: audio(d, a) }; }
  none ??= new Set(d.none.split(' '));
  return none.has(hash(k)) ? null : undefined;
}

const sents = new Map();
/** Recorded sentences with a common word: [] for the others. */
export async function wordSentences(word) {
  const w = String(word).toLowerCase().replace(/’/g, "'");
  const file = `sents/${/^[a-z]{2}/.exec(w)?.[0] || '_'}.json`;
  if (!sents.has(file)) sents.set(file, once(file));
  const d = await sents.get(file)();
  return (Object.hasOwn(d.words, w) ? d.words[w] : []).map(([id, en, fr, , ...a]) => ({ id, en, fr, page: page(id), audio: { ...audio(d, a, false), fast: `https://audio.tatoeba.org/sentences/eng/${id}.mp3` } }));
}

/**
 * Two ways to the same answer (a list): the first one that has something wins.
 * The second sets off when the first has nothing, fails, or is still silent
 * after `lead` ms: the fastest without always asking both. [] when neither has.
 */
export function race(first, second, lead = 700) {
  return new Promise((resolve) => {
    let left = 2; let off = false;
    const got = (list) => { if (list?.length) resolve(list); else if (--left === 0) resolve([]); };
    const run = (f) => Promise.resolve().then(f).then(got, () => got(null));
    const go = () => { if (!off) { off = true; clearTimeout(timer); run(second); } };
    const timer = setTimeout(go, lead);
    Promise.resolve().then(first).then((l) => { if (l?.length) { off = true; clearTimeout(timer); } got(l); if (!l?.length) go(); }, () => { got(null); go(); });
  });
}
