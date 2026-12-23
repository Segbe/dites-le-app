// Tatoeba (tatoeba.org): open collection of example sentences, many recorded
// by real people, with French translations. Sentences are CC BY 2.0 FR; each
// recording has its own licence and author, which the app always shows.
// Shared by the server and the browser-only editions.

const API = 'https://api.tatoeba.org/v1/sentences';

/** Words and apostrophes only: safe inside a search query. */
const words = (s) => String(s).toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9' -]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Normalised form of a sentence: two sentences with the same one are the same. */
export const sentenceKey = (s) => words(s).replace(/-/g, ' ');
/** Normalised form used to compare two sentences. */
export const sameSentence = (a, b) => words(a).replace(/-/g, ' ') === words(b).replace(/-/g, ' ');

function url(q, limit) {
  const p = new URLSearchParams({
    lang: 'eng', q, has_audio: 'yes', sort: 'words', limit: String(limit), include: 'audios',
  });
  p.set('showtrans:lang', 'fra');
  return `${API}?${p}`;
}

/** Search terms: exact words (=word), or whole phrases ("spill the beans") when phrase is set. */
export function tatoebaQuery(forms, phrase = false) {
  if (phrase) {
    const list = [...new Set(forms.map(words).filter((f) => /^[a-z][a-z' -]{1,60}$/.test(f)))].slice(0, 4);
    return list.map((f) => `"${f}"`).join(' | ');
  }
  const list = [...new Set(forms.map(words).filter((f) => /^[a-z][a-z'-]*$/.test(f)))].slice(0, 4);
  return list.map((f) => `=${f}`).join(' | ');
}

/** Sentences containing any of the given forms, with a French translation and a human recording. */
export function tatoebaWordsUrl(forms, limit = 8, { phrase = false } = {}) {
  // Phrase searches also return literal uses ("I ate a piece of cake"): ask for
  // more, the app keeps only real uses of the idiom.
  const p = new URL(url(tatoebaQuery(forms, phrase), phrase ? 30 : limit));
  // Words: only sentences translated into French. Idioms are rarer: keep them all.
  if (!phrase) p.searchParams.set('trans:lang', 'fra');
  // A phrase search that also asks for the recordings takes Tatoeba a minute or
  // more: search first, then fetch the few sentences kept (tatoebaSentenceUrl).
  if (phrase) p.searchParams.delete('include');
  return p.href;
}

/** One sentence with its recordings and French translations. */
export const tatoebaSentenceUrl = (id) => `${API}/${Number(id)}?include=audios&showtrans%3Alang=fra`;

/** Result of tatoebaSentenceUrl → the sentence with a reusable recording, or null. */
export const parseTatoebaOne = (data) => parseTatoeba({ data: data?.data ? [data.data] : [] })[0] || null;

/** Result of a phrase search (no recordings yet): ids, English, French. */
export function parseTatoebaIds(data) {
  const out = [];
  for (const s of Array.isArray(data?.data) ? data.data : []) {
    if (!Number.isInteger(s?.id) || s.lang !== 'eng' || s.is_unapproved) continue;
    out.push({ id: s.id, en: clean(s.text) });
  }
  return out;
}

/** Look for this exact sentence (to read an example with a human voice). */
export function tatoebaExactUrl(sentence) {
  const w = words(sentence).replace(/'/g, ' ').replace(/-/g, ' ').trim();
  return url(`"${w}"`, 10);
}

/** Recording file. (The API's own download_url field points to a path that returns 404.) */
export const tatoebaAudioUrl = (id) => `https://api.tatoeba.org/v1/audios/${Number(id)}/file`;

/** The same recording on Tatoeba's file host, 4 times faster; only when the sentence has a single one. */
export const tatoebaFastUrl = (sentenceId) => `https://audio.tatoeba.org/sentences/eng/${Number(sentenceId)}.mp3`;

function pickAudio(audios, sentenceId) {
  for (const a of Array.isArray(audios) ? audios : []) {
    const license = typeof a?.license === 'string' ? a.license.trim() : '';
    // No licence means the author doesn't allow reuse outside Tatoeba.
    if (!Number.isInteger(a?.id) || !license || /PROBLEM/i.test(license)) continue;
    const credit = typeof a.attribution_url === 'string' && /^https?:\/\//.test(a.attribution_url) ? a.attribution_url : '';
    return { url: tatoebaAudioUrl(a.id), ...(audios.length === 1 ? { fast: tatoebaFastUrl(sentenceId) } : {}), author: String(a.author || '').slice(0, 60), license: license.slice(0, 40), credit };
  }
  return null;
}

// Some sentences carry markup ("<b>Ring</b> me back"): drop tags, then any stray < >.
const clean = (s, max = 300) => (typeof s === 'string' ? s.replace(/<\/?[a-z][^>]{0,40}>/gi, '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Parse a search response into sentences that have a reusable human recording. */
export function parseTatoeba(data) {
  const out = [];
  for (const s of Array.isArray(data?.data) ? data.data : []) {
    if (!Number.isInteger(s?.id) || s.lang !== 'eng' || s.is_unapproved) continue;
    const audio = pickAudio(s.audios, s.id);
    if (!audio) continue;
    const trans = (Array.isArray(s.translations) ? s.translations : []).filter((t) => t?.lang === 'fra' && !t.is_unapproved);
    const fr = (trans.find((t) => t.is_direct) || trans[0])?.text;
    out.push({
      id: s.id,
      en: clean(s.text),
      fr: clean(fr),
      audio,
      page: `https://tatoeba.org/fr/sentences/show/${s.id}`,
    });
  }
  return out;
}

/** The recording of exactly this sentence, if Tatoeba has one. */
export function findExact(data, sentence) {
  return parseTatoeba(data).find((s) => sameSentence(s.en, sentence)) || null;
}
