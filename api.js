// Data layer, GitHub Pages edition: there is no server, so the browser talks
// to the open sources directly. The page's Content-Security-Policy only allows
// the hosts listed below, so nothing else (ads, trackers) can load.
//
// Same parsing and merging code as the server (../shared/), so results match.
import { parseWiktionnaire, wiktionnaireUrl, pageContent } from './shared/wiktionnaire.js';
import { parseFreeDict, freeDictUrl } from './shared/freedict.js';
import { buildEntry, titleCandidates } from './shared/entry.js';
import { enWiktionaryMultiUrl, enTitles, parseEnWiktionary } from './shared/enwiktionary.js';
import { parseGdeltClips, parseArchiveTv, parseSepia, gdeltUrl, archiveTvUrl, sepiaUrl, topicsFor, DEFAULT_PEERTUBE } from './shared/videos.js';
import { parseTatoeba, findExact, tatoebaWordsUrl, tatoebaExactUrl, tatoebaSentenceUrl, parseTatoebaOne, parseTatoebaIds } from './shared/tatoeba.js';
import { tatoebaTextUrl, parseTatoebaText, wikipediaUrl, parseWikipedia, mixSentences } from './shared/textsentences.js';
import { pageImagesUrl, parsePageImages, fileInfoUrl, parseFileInfo, joinPhotos, validTitle, MAX_TITLES } from './shared/wikiphotos.js';

const API_HOSTS = new Set(['fr.wiktionary.org', 'en.wiktionary.org', 'api.dictionaryapi.dev', 'archive.org', 'api.gdeltproject.org', 'sepiasearch.org', 'api.tatoeba.org', 'en.wikipedia.org']);
const AUDIO_HOSTS = new Set(['upload.wikimedia.org', 'api.dictionaryapi.dev', 'api.tatoeba.org']);
const PEERTUBE_HOSTS = new Set(DEFAULT_PEERTUBE.map((o) => new URL(o).hostname));
const IMG_HOST = (h) => h === 'archive.org' || h.endsWith('.archive.org') || h === 'upload.wikimedia.org' || PEERTUBE_HOSTS.has(h);

// Clickjacking guard (GitHub Pages can't send frame-ancestors / X-Frame-Options).
if (window.top !== window.self) {
  document.documentElement.replaceChildren();
  throw new Error('Dites-le refuses to run inside a frame.');
}

class HttpError extends Error {
  constructor(status) { super(`HTTP ${status}`); this.status = status; }
}

async function getJson(url, signal, maxChars = 3_000_000, ms = 10_000) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !API_HOSTS.has(u.hostname)) throw new HttpError(400);
  const timeout = AbortSignal.timeout(ms);
  const res = await fetch(u, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: { accept: 'application/json' },
  });
  if (!res.ok) throw new HttpError(res.status);
  const text = await res.text();
  if (text.length > maxChars) throw new HttpError(413);
  try { return JSON.parse(text); } catch { throw new HttpError(502); }
}

// ------------------------------------------------- offline word list + IPA
// words.csv: word,ipa,tier (SCOWL frequency tiers with CMUdict IPA), loaded once.
let dictPromise = null;
function loadDict() {
  dictPromise ??= (async () => {
    const map = new Map();
    try {
      const res = await fetch('words.csv');
      if (res.ok) {
        for (const line of (await res.text()).split('\n')) {
          const [w, ipa, tier] = line.split(',');
          if (w) map.set(w, { ipa: ipa || null, tier: Number(tier) || 0 });
        }
      }
    } catch { /* autocomplete off, lookups still work */ }
    return { map, words: [...map.keys()] };
  })();
  return dictPromise;
}
loadDict();
const withTimeout = (p, ms, fallback) => Promise.race([p, new Promise((r) => setTimeout(() => r(fallback), ms))]);

async function suggestFrom(prefix, limit = 8) {
  const { map, words } = await loadDict();
  let lo = 0, hi = words.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (words[mid] < prefix) lo = mid + 1; else hi = mid; }
  const out = [];
  for (let i = lo; i < words.length && out.length < 3000 && words[i].startsWith(prefix); i++) out.push(words[i]);
  return out
    .map((w) => ({ w, s: map.get(w).tier * 12 + (map.get(w).ipa ? 0 : 10) + w.length }))
    .sort((a, b) => a.s - b.s || (a.w < b.w ? -1 : 1))
    .slice(0, limit)
    .map((x) => x.w);
}

// ------------------------------------------------------------- dictionary
async function wiktionnaire(word, signal) {
  for (const title of titleCandidates(word)) {
    const text = pageContent(await getJson(wiktionnaireUrl(title), signal));
    if (!text) continue;
    const parsed = parseWiktionnaire(text);
    if (parsed && (parsed.senses.length || parsed.ipa.length || parsed.audio.length)) return { title, ...parsed };
  }
  return null;
}

async function enWiktionary(word, signal) {
  const titles = enTitles(word);
  return parseEnWiktionary(await getJson(enWiktionaryMultiUrl(titles), signal, 3_000_000), titles);
}

async function freeDictionary(word, signal) {
  try {
    return parseFreeDict(await getJson(freeDictUrl(word), signal, 1_500_000));
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) return null;
    throw e;
  }
}

const wordCache = new Map();
const sentenceCache = new Map();
const exactCache = new Map();

export const api = {
  edition: 'static',

  async word(word, signal) {
    const key = word.toLowerCase();
    if (wordCache.has(key)) return wordCache.get(key);
    const [wk, fd, ew] = await Promise.allSettled([wiktionnaire(word, signal), freeDictionary(word, signal), enWiktionary(word, signal)]);
    if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
    const { map } = await withTimeout(loadDict(), 3000, { map: new Map() });
    const entry = buildEntry({
      word,
      wiki: wk.status === 'fulfilled' ? wk.value : null,
      free: fd.status === 'fulfilled' ? fd.value : null,
      enw: ew.status === 'fulfilled' ? ew.value : null,
      enwFailed: ew.status === 'rejected',
      cmu: map.get(key)?.ipa || null,
      wikiFailed: wk.status === 'rejected',
      freeFailed: fd.status === 'rejected',
      allowUrl: (u) => { try { const x = new URL(u); return x.protocol === 'https:' && AUDIO_HOSTS.has(x.hostname); } catch { return false; } },
    });
    let result;
    if (entry.found) {
      result = { ok: true, status: 200, data: entry };
      if (!entry.partial) wordCache.set(key, result);
    } else {
      const suggestions = (await suggestFrom(key.slice(0, Math.max(2, key.length - 2)), 6)).filter((w) => w !== key);
      result = { ok: false, status: entry.upstreamDown ? 502 : 404, data: { ...entry, suggestions } };
    }
    return result;
  },

  suggest: (q) => suggestFrom(q.toLowerCase()),

  async videos(word) {
    const { map } = await withTimeout(loadDict(), 3000, { map: new Map() });
    const ipa = map.get(word.toLowerCase())?.ipa;
    // The Internet Archive's own caption search first, GDELT as a backup.
    const clips = getJson(archiveTvUrl(word), null, 3_000_000, 8000).then((d) => parseArchiveTv(d, word)).catch(() => [])
      .then((c) => (c.length ? c : getJson(gdeltUrl(word), null, 1_500_000, 5000).then((d) => parseGdeltClips(d, word)).catch(() => [])));
    const lessons = Promise.all(topicsFor(word, ipa ? [ipa] : []).map((t) =>
      getJson(sepiaUrl(t), null, 2_000_000).then((d) => parseSepia(d, t, PEERTUBE_HOSTS)).catch(() => []))).then((r) => {
      const seen = new Set();
      return r.flat().filter((v) => !seen.has(v.id) && seen.add(v.id)).slice(0, 6);
    });
    return { clips: await clips, lessons: await lessons, youtube: null };
  },

  /** Real sentences recorded by people (Tatoeba) containing any of these forms. */
  async sentences(forms, { phrase = false } = {}) {
    const key = `${phrase ? 'p' : 'w'}:${forms.join('|').toLowerCase()}`;
    if (!sentenceCache.has(key)) {
      sentenceCache.set(key, getJson(tatoebaWordsUrl(forms, 8, { phrase }), null, 2_000_000, 8000).then(parseTatoeba).catch(() => {
        sentenceCache.delete(key);
        return [];
      }));
    }
    return sentenceCache.get(key);
  },

  /** Written sentences (Tatoeba without recording, Wikipedia), read by the device's voice. */
  async moreSentences(forms, { phrase = false } = {}) {
    const key = `m${phrase ? 'p' : ''}:${forms.join('|').toLowerCase()}`;
    if (!sentenceCache.has(key)) {
      sentenceCache.set(key, Promise.all([
        getJson(tatoebaTextUrl(forms, 10, { phrase }), null, 2_000_000, 8000).then(parseTatoebaText).catch(() => []),
        // Wikipedia names things after idioms (a record, a game): words only.
        phrase ? [] : getJson(wikipediaUrl(forms), null, 1_500_000, 8000).then((d) => parseWikipedia(d, forms)).catch(() => []),
      ]).then(([t, w]) => mixSentences([t, w], forms, phrase ? 30 : 10, { filter: !phrase })));
    }
    return sentenceCache.get(key);
  },

  /** Recorded sentences containing a phrase: ids and text only (fast search). */
  async phraseSearch(phrases) {
    const key = `ps:${phrases.join('|').toLowerCase()}`;
    if (!sentenceCache.has(key)) {
      sentenceCache.set(key, getJson(tatoebaWordsUrl(phrases, 8, { phrase: true }), null, 2_000_000, 10000).then(parseTatoebaIds).catch(() => {
        sentenceCache.delete(key);
        return [];
      }));
    }
    return sentenceCache.get(key);
  },

  /** One sentence with its recording (or null). */
  async sentenceById(id) {
    const key = `id:${Number(id)}`;
    if (!sentenceCache.has(key)) {
      sentenceCache.set(key, getJson(tatoebaSentenceUrl(id), null, 500_000, 8000).then(parseTatoebaOne).catch(() => {
        sentenceCache.delete(key);
        return null;
      }));
    }
    return sentenceCache.get(key);
  },

  /** TV news clips (Internet Archive) where a phrase is said. */
  async tvClips(phrase) {
    const key = `tv:${phrase.toLowerCase()}`;
    if (!sentenceCache.has(key)) {
      sentenceCache.set(key, getJson(archiveTvUrl(phrase), null, 3_000_000, 8000).then((d) => parseArchiveTv(d, phrase)).catch(() => {
        sentenceCache.delete(key);
        return null;
      }));
    }
    return sentenceCache.get(key);
  },

  /** A human recording of exactly this sentence, or null. */
  async sentenceAudio(text) {
    const key = text.toLowerCase();
    if (!exactCache.has(key)) {
      exactCache.set(key, getJson(tatoebaExactUrl(text), null, 1_000_000, 5000).then((d) => findExact(d, text)).catch(() => {
        exactCache.delete(key);
        return null;
      }));
    }
    return exactCache.get(key);
  },

  /** Playable URLs for a Tatoeba recording. */
  sentenceSources: (s) => (s?.audio?.url && /^https:\/\/api\.tatoeba\.org\/v1\/audios\/\d+\/file$/.test(s.audio.url) ? [s.audio.url] : []),

  audioSources: (a) => (a.urls || []).filter((u) => {
    try { const x = new URL(u); return x.protocol === 'https:' && AUDIO_HOSTS.has(x.hostname); } catch { return false; }
  }),

  /** Photos for "What is this called?": [{ title, thumb, artist, license, filePage }]. */
  async photos(titles) {
    const list = [...new Set(titles.filter(validTitle))].slice(0, MAX_TITLES);
    if (!list.length) return [];
    const images = parsePageImages(await getJson(pageImagesUrl(list), null, 500_000, 8000), list);
    if (!images.size) return [];
    const infos = parseFileInfo(await getJson(fileInfoUrl([...images.values()].map((v) => v.file)), null, 1_000_000, 8000));
    return joinPhotos(list, images, infos);
  },

  imgSrc(url) {
    try { const x = new URL(url); return x.protocol === 'https:' && IMG_HOST(x.hostname) ? x.href : ''; } catch { return ''; }
  },
};
