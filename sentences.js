// Example sentences: recorded by real people (Tatoeba) or written (Wiktionary,
// Tatoeba, Wikipedia) and read by the device's voice; always labelled.
//  • sayButton(text): "listen" for an example sentence. It plays a human
//    recording of that exact sentence when Tatoeba has one, otherwise the
//    device's voice, and says which one it is.
//  • humanSentences(forms): sentences containing the word: real recordings
//    first, then written sentences from other open sources when needed,
//    with French translations, sources and voice credits. A card (idiom,
//    verb…) has its own, chosen in advance; the dictionary searches live.
import { h } from './dom.js';
import { api } from './api.js';
import { playUrl, speak } from './audio.js';
import { sayIt, withSayIt } from './sayit.js';
import { cardSentences, voiceOf, wordSentences, race } from './realvoice.js';
import { get } from './settings.js';

const https = (u) => { try { const x = new URL(u); return x.protocol === 'https:' ? x.href : ''; } catch { return ''; } };

// Human recordings of exact sentences, looked up once per sentence.
const recordings = new Map();
/** The Tatoeba recording of exactly this sentence, or null. */
export function findRecording(text) {
  if (!recordings.has(text)) {
    // Our own sentences: known at once. Others (the dictionary's): ask Tatoeba.
    const p = voiceOf(text).then((v) => (v === undefined ? api.sentenceAudio(text) : v)).catch(() => null);
    recordings.set(text, p);
    // No recording (or no network): ask again next time; the API keeps its own cache.
    p.then((r) => { if (!r) recordings.delete(text); });
  }
  return recordings.get(text);
}

const frBy = (s) => (s.frBy ? ` · traduction : ${s.frBy}` : '');

/** Resolves with the promise's value, or with null after ms (the promise keeps going). */
export const within = (p, ms) => Promise.race([p, new Promise((r) => { setTimeout(() => r(null), ms); })]);

/**
 * Play a sentence: a real voice when there is one, else the device voice.
 * Sound starts within 1.2 s: if the recording isn't found by then (slow
 * network, Tatoeba down), the device voice plays now and the search goes on,
 * so the next tap gets the human voice. Returns the recording or null.
 */
export async function playSentence(text, btn = null) {
  btn?.classList.add('busy');
  const found = await within(findRecording(text), 1200);
  btn?.classList.remove('busy');
  if (found) playUrl(api.sentenceSources(found), btn);
  else speak(text, undefined, btn);
  return found;
}

export function sayButton(text) {
  const label = h('span', {}, 'listen');
  const b = h('button', { type: 'button', class: 'say', 'aria-label': 'Listen to the sentence' }, label);
  b.addEventListener('click', async () => {
    const found = await playSentence(text, b);
    label.textContent = found ? 'listen · human voice' : 'listen · device voice';
    b.title = found
      ? `Voix : ${found.audio.author} (${found.audio.license}), via Tatoeba`
      : 'Pas d’enregistrement humain de cette phrase : voix de synthèse de l’appareil';
  });
  return withSayIt(b, text);
}

/** Highlight the word (or idiom, with a ready-made regular expression). */
function highlight(text, forms, re = null) {
  if (!re) {
    const alts = forms.map((f) => f.replace(/[^a-zA-Z' -]/g, '')).filter(Boolean).sort((a, b) => b.length - a.length);
    if (!alts.length) return text;
    re = new RegExp(`\\b(${alts.join('|')})\\b`, 'i');
  }
  return text.split(re).map((part, i) => (i % 2 ? h('b', {}, part) : part));
}

/** For idioms: highlights the words that match one of the patterns ("spilled the beans"). */
const marker = (match) => { try { return new RegExp(`\\b((?:${match.join(')|(?:')}))\\b`, 'i'); } catch { return null; } };

const plainKey = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function humanItem(s, forms, re) {
  const play = h('button', { type: 'button', class: 'form-btn', 'aria-label': 'Listen (human voice)' }, h('span', { class: 'mini-ic', 'aria-hidden': 'true' }));
  play.addEventListener('click', () => playUrl(api.sentenceSources(s), play));
  const page = https(s.page);
  return h('li', {}, h('span', { class: 'hs-btns' }, play, sayIt(s.en, { mini: true })),
    h('span', { class: 'hs-t' },
      h('span', { class: 'en', lang: 'en' }, highlight(s.en, forms, re)),
      s.fr ? h('span', { class: 'fr' }, s.fr) : null,
      h('span', { class: 'credit' }, h('span', { class: 'tag human-tag' }, 'voix humaine'), ` ${s.audio.author || 'anonyme'} · ${s.audio.license}`,
        page ? [' · ', h('a', { href: page, rel: 'noopener noreferrer' }, 'Tatoeba')] : ' · Tatoeba', frBy(s))));
}

function writtenItem(s, forms, re) {
  const play = h('button', { type: 'button', class: 'form-btn synth', 'aria-label': 'Listen (device voice)' }, h('span', { class: 'mini-ic', 'aria-hidden': 'true' }));
  play.addEventListener('click', () => speak(s.en, undefined, play));
  const page = https(s.page);
  const src = page ? h('a', { href: page, rel: 'noopener noreferrer' }, s.source) : s.source;
  return h('li', {}, h('span', { class: 'hs-btns' }, play, sayIt(s.en, { mini: true })),
    h('span', { class: 'hs-t' },
      h('span', { class: 'en', lang: 'en' }, highlight(s.en, forms, re)),
      s.fr ? h('span', { class: 'fr' }, s.fr) : null,
      h('span', { class: 'credit' }, h('span', { class: 'tag' }, 'voix de synthèse'), ' ', s.credit ? `${s.credit} · ` : '', src, ` · ${s.license}`, frBy(s))));
}

/**
 * Sentences containing the word, from several sources: recordings by real
 * people first (Tatoeba); when there aren't enough, written sentences
 * (Wiktionary quotations, Tatoeba, Wikipedia) read by the device's voice.
 * @param {string[]} forms   word or verb forms to look for
 * @param {{level?: string, limit?: number, extra?: object[], card?: string, match?: string[], what?: string}} [opts]
 *        card: "idioms|call-it-a-day": the sentences chosen for this card,
 *        shipped with the app (realvoice.js); nothing is searched
 *        match: patterns to highlight (idioms, phrasal verbs)
 *        extra: written sentences already at hand (Wiktionary quotations)
 * loadSentences fetches (and caches) the list, so the app can fetch it ahead
 * of time while you scroll; humanSentences displays it.
 */
const loaded = new Map();
/** Written sentences to complete a list: Wiktionary quotations and other sources in turn. */
async function writtenSentences(forms, room, human, extra) {
  const seen = new Set(human.map((s) => plainKey(s.en)));
  const out = [];
  const a = [...extra];
  const b = api.moreSentences ? [...await api.moreSentences(forms).catch(() => [])] : [];
  while ((a.length || b.length) && out.length < room) {
    for (const s of [a.shift(), b.shift()]) {
      if (!s || out.length >= room || seen.has(plainKey(s.en))) continue;
      seen.add(plainKey(s.en));
      out.push(s);
    }
  }
  return out;
}
export function loadSentences(forms, { limit = 6, extra = [], card = '', match = null } = {}) {
  const key = JSON.stringify([forms, limit, card, extra.length]);
  if (loaded.has(key)) return loaded.get(key);
  const p = (async () => {
    if (card) {
      const list = (await cardSentences(card)).slice(0, limit);
      return { human: list.filter((s) => s.audio), written: list.filter((s) => !s.audio), re: match ? marker(match) : null };
    }
    const human = (await race(() => wordSentences(forms[0]), () => api.sentences(forms))).slice(0, limit);
    // Not enough: written ones follow, without holding back the first.
    const more = human.length >= limit ? null : writtenSentences(forms, limit - human.length, human, extra);
    if (more && !human.length) return { human, written: await more, re: null };
    return { human, written: [], re: null, more };
  })();
  loaded.set(key, p);
  p.catch(() => loaded.delete(key));
  return p;
}

/** The sentences as a list: listen, say it, French, credits. */
export const sentenceList = ({ human, written, re }, forms) => h('ul', { class: 'hs' }, human.map((s) => humanItem(s, forms, re)), written.map((s) => writtenItem(s, forms, re)));

/** Voices that come from Tatoeba take a second or more to arrive: ask for the first ones early. */
function preload(human) {
  if (!get('ahead')) return;
  for (const s of human.filter((x) => !x.audio.file).slice(0, 3)) for (const u of api.sentenceSources(s).slice(0, 1)) { const a = new Audio(); a.preload = 'auto'; a.src = u; }
}

export function humanSentences(forms, opts = {}) {
  const { level = 'h2', what = 'ce mot' } = opts;
  const box = h('section', { class: `human${level === 'h2' ? ' card' : ''}` },
    h(level, {}, `Phrases avec ${what}`),
    h('div', { class: 'skel' }));
  const show = (human, written, re) => {
    if (!human.length && !written.length) {
      if (opts.card) { box.remove(); return; } // its own example is enough
      box.replaceChildren(h(level, {}, `Phrases avec ${what}`), h('p', { class: 'note' }, 'Aucune phrase trouvée pour l’instant.'));
      return;
    }
    box.replaceChildren(
      h(level, {}, written.length ? `Phrases avec ${what}` : 'Phrases dites par de vraies personnes'),
      sentenceList({ human, written, re }, forms),
      h('p', { class: 'note' }, opts.card ? 'Phrases de la communauté Tatoeba, choisies une par une.'
        : !written.length ? 'Enregistrements de la communauté Tatoeba : de vraies voix, avec leurs auteurs et licences.'
          : human.length ? 'D’abord de vraies voix (Tatoeba), puis des phrases écrites (Wiktionary, Tatoeba, Wikipédia) lues par la voix de votre appareil.'
            : 'Pas encore d’enregistrement humain : phrases écrites (Wiktionary, Tatoeba, Wikipédia) lues par la voix de votre appareil.'));
  };
  (async () => {
    const { human, written, re, more } = await loadSentences(forms, opts);
    show(human, written, re);
    preload(human);
    const late = await more;
    if (late?.length) show(human, late, re);
  })().catch(() => box.remove());
  return box;
}
