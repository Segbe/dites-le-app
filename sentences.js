// Example sentences, said by real people (Tatoeba).
//  • sayButton(text): "listen" for a sentence. It plays a human recording of
//    exactly that sentence, or of its parts one after the other; when nobody
//    has recorded it, a real recorded sentence close to it, shown under the
//    button. Nothing at all? No button: a machine is no model. (The learner can
//    ask for the device's voice in the settings: "robot".)
//  • humanSentences(forms): sentences containing the word: real recordings
//    first, then written sentences from other open sources when needed,
//    with French translations, sources and voice credits. A card (idiom,
//    verb…) has its own, chosen in advance; the dictionary searches live.
import { h } from './dom.js';
import { api } from './api.js';
import { playUrl, speak, canSpeak } from './audio.js';
import { sayIt, withSayIt } from './sayit.js';
import { cardSentences, voiceOf, voicesOf, nearOf, slangIn, wordSentences, race } from './realvoice.js';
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
 * What can be heard for a text: { how, recs }.
 *  same   a person says exactly this     near   a person says something close
 *  robot  the device's voice, asked for  ask    not ours: look for it on a tap
 *  none   nothing
 * local: a text made on the spot (the AI's, the learner's): it is not sent to
 * Tatoeba to look for a recording.
 */
export async function voicesFor(text, { local = false } = {}) {
  const recs = await voicesOf(text).catch(() => null);
  if (recs) return { how: 'same', recs };
  const near = await nearOf(text);
  if (near) return { how: 'near', recs: [near] };
  if (!local && await voiceOf(text).catch(() => undefined) === undefined) return { how: 'ask', recs: [] };
  return { how: canSpeak() ? 'robot' : 'none', recs: [] };
}
const playAll = (recs, btn) => { const [first, ...rest] = recs.map((r) => api.sentenceSources(r)); return playUrl(first, btn, rest); };
const who = (recs) => [...new Set(recs.map((r) => `${r.audio.author || 'anonyme'} (${r.audio.license})`))].join(', ');

/** « Australian voice »: for a word recorded in its own country. */
const where = { AU: 'Australian voice', UK: 'British voice' };
const credit = (recs) => `Voix : ${who(recs)}, via ${recs[0].site || 'Tatoeba'}`;
/** Nobody says the whole sentence, but its slang has a voice: « arvo ». */
function slangButtons(text) {
  const box = h('span', { class: 'slang', hidden: true });
  slangIn(text).then((l) => {
    box.append(...l.map((r) => {
      const b = h('button', { type: 'button', class: 'say', title: credit([r]), 'aria-label': `Listen: « ${r.en} », ${where[r.accent]}` }, h('span', {}, `“${r.en}”`), h('small', {}, where[r.accent]));
      b.addEventListener('click', () => playAll([r], b));
      return b;
    }));
    box.hidden = !l.length;
  });
  return box;
}

const LOOK = 8000; // looking for a recording takes a second or two, never longer
/**
 * Play exactly this sentence, said by a person; the device's voice only if the
 * learner asked for it. Returns the recording, or null.
 */
export async function playSentence(text, btn = null, { lang, local = false } = {}) {
  btn?.classList.add('busy');
  const recs = await within(voicesOf(text).catch(() => null), LOOK);
  const found = recs || (local ? null : await within(findRecording(text), LOOK));
  btn?.classList.remove('busy');
  if (recs) playAll(recs, btn); else if (found) playUrl(api.sentenceSources(found), btn); else speak(text, lang, btn);
  return recs?.[0] || found;
}

/** The sentence really heard, when it isn't the one written. */
const nearLine = (s) => h('span', { class: 'nearby' }, h('span', { class: 'en', lang: 'en' }, `“${s.en}”`), s.fr ? h('span', { class: 'fr' }, s.fr) : null,
  h('span', { class: 'credit' }, `voix : ${who([s])} · `, h('a', { href: https(s.page), rel: 'noopener noreferrer' }, 'Tatoeba')));

/** practice: with its "Say it" (not for a few words out of a sentence: "on foot"). */
export function sayButton(text, { local = false, practice = true } = {}) {
  const label = h('span', {}, 'listen');
  const b = h('button', { type: 'button', class: 'say', hidden: true, 'aria-label': 'Listen to the sentence' }, label);
  const row = practice ? withSayIt(b, text) : b;
  const ready = voicesFor(text, { local });
  const name = { same: 'listen', near: practice ? 'hear a similar one' : 'hear it in a sentence', robot: 'listen · device voice', ask: 'listen' };
  ready.then(({ how, recs }) => {
    if (how === 'none') { b.replaceWith(slangButtons(text)); return; }
    label.textContent = recs[0]?.accent ? `listen · ${where[recs[0].accent]}` : name[how];
    if (how === 'near') b.setAttribute('aria-label', `Hear a similar sentence: ${recs[0].en}`);
    if (how === 'same') b.title = credit(recs);
    b.hidden = false;
  });
  b.addEventListener('click', async () => {
    const { how, recs } = await ready;
    if (how === 'robot') { speak(text, undefined, b); return; }
    if (how !== 'ask') {
      playAll(recs, b);
      if (how === 'near' && !b.parentNode.querySelector('.nearby')) b.parentNode.append(nearLine(recs[0]));
      return;
    }
    const found = await playSentence(text, b);
    label.textContent = found ? 'listen · human voice' : canSpeak() ? 'listen · device voice' : 'no recording yet';
    if (found) b.title = `Voix : ${who([found])}, via Tatoeba`; else if (!canSpeak()) b.disabled = true;
  });
  return row === b ? h('span', { class: 'sayrow' }, b) : row;
}

/**
 * Nobody has recorded this word alone: play a real sentence that has it, and
 * show which one (quiet: not in a game where it would give the answer away).
 * Returns the sentence, or null.
 */
export async function playInSentence(word, btn = null, { quiet = false } = {}) {
  const s = await nearOf(word) || (await wordSentences(word).catch(() => []))[0];
  if (!s) return null;
  playUrl(api.sentenceSources(s), btn);
  if (!quiet) notice(h('span', {}, h('b', {}, 'Dans une phrase : '), h('span', { lang: 'en' }, highlight(s.en, [word])), h('small', {}, ` · voix : ${who([s])}, Tatoeba`)));
  return s;
}
/** Is there one? */
export const hasSentence = async (word) => Boolean(await nearOf(word) || (await wordSentences(word).catch(() => [])).length);
/**
 * "Listen" for an expression (spill the beans): said alone if someone recorded
 * it, else in a real sentence. Hidden when there is neither.
 */
export function phraseButton(text, label = 'Listen') {
  const word = h('span', {}, label);
  const b = h('button', { type: 'button', class: 'form-btn', hidden: true, 'aria-label': `Listen: « ${text} »` }, h('span', { class: 'mini-ic', 'aria-hidden': 'true' }), word);
  const ready = voicesFor(text, { local: true });
  ready.then(({ how, recs }) => {
    b.hidden = how === 'none';
    if (how === 'near' && label) word.textContent = 'In a sentence';
    if (how === 'same') b.title = credit(recs);
  });
  b.addEventListener('click', async () => {
    const { how, recs } = await ready;
    if (how === 'same') playAll(recs, b); else if (how === 'near') playInSentence(text, b); else speak(text, undefined, b);
  });
  return withSayIt(b, text);
}

/**
 * The button of a line in a conversation, and its sound if the learner likes
 * them to come by themselves. Only what a person says word for word, or the
 * device's voice if it was asked for; else the line is there to be read.
 */
export function lineButton(text, lang) {
  const b = h('button', { type: 'button', class: 'rpplay', hidden: true, 'aria-label': 'Listen again' }, h('span', { class: 'mini-ic', 'aria-hidden': 'true' }));
  const play = (recs) => (recs ? playAll(recs, b) : speak(text, lang, b));
  voicesOf(text).catch(() => null).then((recs) => {
    if (!recs && !canSpeak()) { b.replaceWith(slangButtons(text)); return; }
    b.hidden = false;
    b.addEventListener('click', () => play(recs));
    if (get('autoplay') && b.isConnected) play(recs);
  });
  return b;
}
let bye = 0;
/** A line at the bottom of the screen, for a few seconds. */
export function notice(...what) {
  document.querySelector('.heardline')?.remove();
  const el = h('div', { class: 'heardline', role: 'status' }, what);
  document.body.append(el);
  clearTimeout(bye);
  bye = setTimeout(() => el.remove(), 7000);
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
  const play = canSpeak() ? h('button', { type: 'button', class: 'form-btn synth', 'aria-label': 'Listen (device voice)' }, h('span', { class: 'mini-ic', 'aria-hidden': 'true' })) : null;
  play?.addEventListener('click', () => speak(s.en, undefined, play));
  const page = https(s.page);
  const src = page ? h('a', { href: page, rel: 'noopener noreferrer' }, s.source) : s.source;
  return h('li', {}, h('span', { class: 'hs-btns' }, play, sayIt(s.en, { mini: true })),
    h('span', { class: 'hs-t' },
      h('span', { class: 'en', lang: 'en' }, highlight(s.en, forms, re)),
      s.fr ? h('span', { class: 'fr' }, s.fr) : null,
      h('span', { class: 'credit' }, play ? [h('span', { class: 'tag' }, 'voix de synthèse'), ' '] : null, s.credit ? `${s.credit} · ` : '', src, ` · ${s.license}`, frBy(s))));
}

/**
 * Sentences containing the word, from several sources: recordings by real
 * people first (Tatoeba); when there aren't enough, written sentences
 * (Wiktionary quotations, Tatoeba, Wikipedia), to read.
 * @param {string[]} forms   word or verb forms to look for
 * @param {{level?: string, limit?: number, extra?: object[], card?: string, find?: boolean, match?: string[], what?: string}} [opts]
 *        card: "idioms|call-it-a-day": the sentences chosen for this card,
 *        shipped with the app (realvoice.js); nothing is searched, unless
 *        find is set and none was chosen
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
export function loadSentences(forms, { limit = 6, extra = [], card = '', find = false, match = null } = {}) {
  const key = JSON.stringify([forms, limit, card, extra.length]);
  if (loaded.has(key)) return loaded.get(key);
  const p = (async () => {
    if (card) {
      const list = (await cardSentences(card)).slice(0, limit);
      if (list.length || !find) return { human: list.filter((s) => s.audio), written: list.filter((s) => !s.audio), re: match ? marker(match) : null, picked: true };
    }
    const human = (await race(() => wordSentences(forms[0]), () => api.sentences(forms))).slice(0, limit);
    // Not enough: written ones follow, without holding back the first.
    const re = match ? marker(match) : null;
    const more = human.length >= limit ? null : writtenSentences(forms, limit - human.length, human, extra);
    if (more && !human.length) return { human, written: await more, re };
    return { human, written: [], re, more };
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
  const show = (human, written, re, picked) => {
    if (!human.length && !written.length) {
      if (opts.card) { box.remove(); return; } // its own example is enough
      box.replaceChildren(h(level, {}, `Phrases avec ${what}`), h('p', { class: 'note' }, 'Aucune phrase trouvée pour l’instant.'));
      return;
    }
    box.replaceChildren(
      h(level, {}, written.length ? `Phrases avec ${what}` : 'Phrases dites par de vraies personnes'),
      sentenceList({ human, written, re }, forms),
      h('p', { class: 'note' }, picked ? 'Phrases de la communauté Tatoeba, choisies une par une.'
        : !written.length ? 'Enregistrements de la communauté Tatoeba : de vraies voix, avec leurs auteurs et licences.'
          : human.length ? 'D’abord de vraies voix (Tatoeba), puis des phrases écrites (Wiktionary, Tatoeba, Wikipédia).'
            : 'Pas encore d’enregistrement humain : phrases écrites (Wiktionary, Tatoeba, Wikipédia).'));
  };
  (async () => {
    const { human, written, re, more, picked } = await loadSentences(forms, opts);
    show(human, written, re, picked);
    preload(human);
    const late = await more;
    if (late?.length) show(human, late, re);
  })().catch(() => box.remove());
  return box;
}
