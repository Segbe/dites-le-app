// Example sentences: recorded by real people (Tatoeba) or written (Wiktionary,
// Tatoeba, Wikipedia) and read by the device's voice; always labelled.
//  • sayButton(text): "listen" for an example sentence. It plays a human
//    recording of that exact sentence when Tatoeba has one, otherwise the
//    device's voice, and says which one it is.
//  • humanSentences(forms): sentences containing the word: real recordings
//    first, then written sentences from other open sources when needed,
//    with French translations, sources and voice credits.
import { h } from './dom.js';
import { api } from './api.js';
import { playUrl, speak } from './audio.js';
import { sayIt, withSayIt } from './sayit.js';

const https = (u) => { try { const x = new URL(u); return x.protocol === 'https:' ? x.href : ''; } catch { return ''; } };

// Human recordings of exact sentences, looked up once per sentence.
const recordings = new Map();
/** The Tatoeba recording of exactly this sentence, or null. */
export function findRecording(text) {
  if (!recordings.has(text)) {
    const p = api.sentenceAudio(text).catch(() => null);
    recordings.set(text, p);
    // No recording (or no network): ask again next time; the API keeps its own cache.
    p.then((r) => { if (!r) recordings.delete(text); });
  }
  return recordings.get(text);
}

// Tatoeba has no French for some sentences used in Expressions and Phrasal
// verbs: ours are in sentences-fr.json ({ Tatoeba id: French }), written from
// the list made by scripts/harvest-sentences.mjs. Empty: a sentence to hide.
let ours = null;
const loadOurs = () => (ours ??= fetch('sentences-fr.json').then((r) => (r.ok ? r.json() : {})).catch(() => { ours = null; return {}; }));
const idOf = (s) => String(s.id ?? /\/show\/(\d+)$/.exec(s.page || '')?.[1] ?? '');
const hidden = (s, map) => map[idOf(s)] === '';
/** Adds our translation where Tatoeba has none (frBy: who wrote it); drops the sentences to hide. */
export const addFrench = (list, map) => list.filter((s) => !hidden(s, map)).map((s) => (!s.fr && typeof map[idOf(s)] === 'string' ? { ...s, fr: map[idOf(s)], frBy: 'Dites-le' } : s));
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

/**
 * For idioms: a test that keeps real uses only ("spilled the beans", not "I ate
 * a piece of cake"), and the regular expression that highlights them.
 */
function idiomFilter(match, avoid) {
  const res = (match || []).map((m) => { try { return new RegExp(`\\b(?:${m})\\b`, 'i'); } catch { return null; } }).filter(Boolean);
  if (!res.length) return null;
  const bad = new Set(avoid || []);
  const hl = new RegExp(`\\b((?:${match.join(')|(?:')}))\\b`, 'i');
  return {
    hl,
    ok: (t) => res.some((re) => re.test(t)) && !String(t).toLowerCase().split(/[^a-z']+/).some((w) => bad.has(w)),
  };
}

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
 * @param {{level?: string, limit?: number, extra?: object[], phrase?: boolean, match?: string[], avoid?: string[], what?: string}} [opts]
 *        extra: written sentences already at hand (Wiktionary quotations)
 *        phrase, match, avoid: idiom mode (search whole phrases, keep real uses)
 * loadSentences fetches (and caches) the list, so the app can fetch it ahead
 * of time while you scroll; humanSentences displays it.
 */
const loaded = new Map();
export function loadSentences(forms, { limit = 6, extra = [], phrase = false, match = null, avoid = null } = {}) {
  const key = JSON.stringify([forms, limit, phrase, match, avoid, extra.length]);
  if (loaded.has(key)) return loaded.get(key);
  const filter = phrase ? idiomFilter(match, avoid) : null;
  const keep = (s) => !filter || filter.ok(s.en);
  const p = (async () => {
    const map = phrase ? await loadOurs() : {};
    let human;
    let spare = []; // no French: shown only when there is nothing else
    if (phrase && api.phraseSearch) {
      // Idioms: fast search, keep real uses, then fetch those recordings.
      // A few extra: some recordings can't be reused (no licence) and are skipped.
      const found = (await api.phraseSearch(forms).catch(() => [])).filter((x) => keep(x) && !hidden(x, map)).slice(0, limit + 4);
      human = (await Promise.all(found.map((x) => api.sentenceById(x.id).catch(() => null)))).filter(Boolean);
      human = addFrench(human, map);
      spare = human.filter((x) => !x.fr);
      human = human.filter((x) => x.fr).slice(0, limit);
    } else {
      human = (await api.sentences(forms, { phrase }).catch(() => [])).filter(keep).slice(0, limit);
    }
    const written = [];
    if (human.length < limit) {
      let more = api.moreSentences ? (await api.moreSentences(forms, { phrase }).catch(() => [])).filter(keep) : [];
      if (phrase) more = addFrench(more, map).filter((x) => x.fr || !spare.push(x));
      const seen = new Set(human.map((s) => plainKey(s.en)));
      // Mix: alternate Wiktionary quotations with the other written sources.
      const a = [...extra];
      const b = [...more];
      while ((a.length || b.length) && human.length + written.length < limit) {
        for (const s of [a.shift(), b.shift()]) {
          if (!s || human.length + written.length >= limit || seen.has(plainKey(s.en))) continue;
          seen.add(plainKey(s.en));
          written.push(s);
        }
      }
    }
    if (!human.length && !written.length) for (const s of spare.slice(0, limit)) (s.audio ? human : written).push(s);
    return { human, written, re: filter?.hl || null };
  })();
  loaded.set(key, p);
  p.catch(() => loaded.delete(key));
  return p;
}

export function humanSentences(forms, opts = {}) {
  const { level = 'h2', what = 'ce mot' } = opts;
  const box = h('section', { class: `human${level === 'h2' ? ' card' : ''}` },
    h(level, {}, `Phrases avec ${what}`),
    h('div', { class: 'skel' }));
  (async () => {
    const { human, written, re } = await loadSentences(forms, opts);
    const title = written.length ? `Phrases avec ${what}` : 'Phrases dites par de vraies personnes';
    if (!human.length && !written.length) {
      box.replaceChildren(h(level, {}, title), h('p', { class: 'note' }, 'Aucune phrase trouvée pour l’instant.'));
      return;
    }
    box.replaceChildren(
      h(level, {}, title),
      h('ul', { class: 'hs' }, human.map((s) => humanItem(s, forms, re)), written.map((s) => writtenItem(s, forms, re))),
      h('p', { class: 'note' }, written.length
        ? (human.length
          ? 'D’abord de vraies voix (Tatoeba), puis des phrases écrites (Wiktionary, Tatoeba, Wikipédia) lues par la voix de votre appareil.'
          : 'Pas encore d’enregistrement humain : phrases écrites (Wiktionary, Tatoeba, Wikipédia) lues par la voix de votre appareil.')
        : 'Enregistrements de la communauté Tatoeba : de vraies voix, avec leurs auteurs et licences.'));
  })().catch(() => box.remove());
  return box;
}
