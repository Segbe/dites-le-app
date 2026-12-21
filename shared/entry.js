// Builds one dictionary entry from the parsed sources. Shared by the server
// and the browser-only edition, so both show exactly the same thing.
import { commonsAudioUrls, accentFromFile, ACCENT_FR } from './commons.js';
import { tipsFor } from './phonetics.js';

const ACCENT_ORDER = { uk: 0, us: 1, au: 2, ca: 3, ie: 4, nz: 5 };

/**
 * @param {object} o
 * @param {string} o.word
 * @param {object|null} o.wiki   parsed Wiktionnaire result (with .title)
 * @param {object|null} o.free   parsed Free Dictionary result
 * @param {string|null} o.cmu    offline IPA (US) if known
 * @param {boolean} o.wikiFailed / o.freeFailed  source unreachable
 * @param {(url:string)=>boolean} [o.allowUrl]  extra filter for audio URLs
 * Audio entries keep `urls` (candidate files, MP3 first); the caller turns
 * them into what its client needs.
 */
export function buildEntry({ word, wiki, free, cmu, wikiFailed = false, freeFailed = false, allowUrl = () => true }) {
  const ipa = [];
  const pushIpa = (text, accent, source) => {
    const t = String(text).replace(/^[\\/[]|[\\/\]]$/g, '').trim();
    if (!t || ipa.some((x) => x.text === t)) return;
    ipa.push({ text: t, accent: accent || '', label: accent ? ACCENT_FR[accent] || '' : '', source });
  };
  for (const p of free?.ipa || []) pushIpa(p.text, p.accent, 'Wiktionary');
  for (const p of wiki?.ipa || []) pushIpa(p.text, accentFromFile('', p.label).accent, 'Wiktionnaire');
  if (cmu && !ipa.length) pushIpa(cmu, 'us', 'CMUdict');

  const audio = [];
  const seen = new Set();
  for (const a of wiki?.audio || []) {
    const urls = commonsAudioUrls(a.file);
    if (!urls || seen.has(urls.at(-1))) continue;
    seen.add(urls.at(-1));
    const info = accentFromFile(a.file, a.region);
    const page = `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(a.file.trim().replace(/ /g, '_'))}`;
    audio.push({ ...info, source: a.file.startsWith('LL-') ? 'Lingua Libre' : 'Wikimedia Commons', urls, page, license: '' });
  }
  for (const a of free?.audio || []) {
    if (seen.has(a.url)) continue;
    seen.add(a.url);
    audio.push({ accent: a.accent, label: ACCENT_FR[a.accent] || 'Anglais', source: 'Wikimedia Commons', urls: [a.url], page: a.page, license: a.license });
  }
  const audioOut = audio
    .filter((a) => a.urls.every(allowUrl))
    .sort((a, b) => (ACCENT_ORDER[a.accent] ?? 9) - (ACCENT_ORDER[b.accent] ?? 9))
    .slice(0, 8)
    .map((a) => ({ label: a.label, accent: a.accent, speaker: a.speaker || '', source: a.source, page: a.page || '', license: a.license || '', urls: a.urls }));

  const fr = wiki?.senses || [];
  const en = free?.meanings || [];
  if (!fr.length && !en.length && !ipa.length && !audioOut.length) {
    return { found: false, upstreamDown: wikiFailed && freeFailed, word };
  }
  return {
    found: true,
    partial: wikiFailed || freeFailed,
    word: wiki?.title || word,
    ipa: ipa.slice(0, 6),
    audio: audioOut,
    tips: tipsFor(word, ipa.map((x) => x.text)),
    fr,
    en,
    sources: [
      ...(wiki ? [{ name: 'Wiktionnaire', url: `https://fr.wiktionary.org/wiki/${encodeURIComponent(wiki.title)}`, license: 'CC BY-SA 4.0' }] : []),
      ...(free ? [{ name: 'Wiktionary (Free Dictionary API)', url: `https://en.wiktionary.org/wiki/${encodeURIComponent(word.toLowerCase())}`, license: 'CC BY-SA 4.0' }] : []),
      ...(ipa.some((x) => x.source === 'CMUdict') ? [{ name: 'CMU Pronouncing Dictionary', url: 'https://github.com/cmusphinx/cmudict', license: 'BSD' }] : []),
    ],
  };
}

/** Wiktionnaire titles are case-sensitive: try the word as typed, then lower case. */
export const titleCandidates = (word) => (word.toLowerCase() !== word ? [word, word.toLowerCase()] : [word]);
