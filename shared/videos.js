// Video search helpers shared by the server and the browser-only edition:
// TV news clips (Internet Archive's caption search, GDELT as backup) and
// PeerTube pronunciation lessons.
import { tipsFor } from './phonetics.js';

export const DEFAULT_PEERTUBE = ['https://tube-langues-vivantes.apps.education.fr'];

function clean(s, max = 300) {
  return typeof s === 'string' ? s.replace(/<[^>]*>/g, ' ').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

// Learners shouldn't land on graphic news. Skip clips whose caption mentions these.
const SENSITIVE = /\b(kill(ed|ing|s)?|murder\w*|shoot(ing|er)s?|shot dead|rape\w*|suicid\w*|terror\w*|massacre\w*|bomb(ing|ed)?|stab(bed|bing)|dead bod\w*|abuse\w*|assault\w*|gun(man|men|fire)?|war crime\w*|porn\w*|sex\w*)\b/i;

// ------------------------------------------------------------ TV news clips
const IA_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{4,150}$/;

export function parseGdeltClips(data, word, wrapThumb = (u) => u) {
  const wordRe = new RegExp(`\\b${word.replace(/[^a-zA-Z' -]/g, '').replace(/ /g, '\\s+')}\\b`, 'i');
  const seenShows = new Set();
  const out = [];
  for (const c of Array.isArray(data?.clips) ? data.clips : []) {
    const id = String(c?.ia_show_id || '');
    const m = String(c?.preview_url || '').match(/^https:\/\/archive\.org\/details\/([^#?]+)#start\/(\d{1,6})\/end\/(\d{1,6})$/);
    if (!m || m[1] !== id || !IA_ID.test(id)) continue;
    const snippet = clean(c.snippet);
    if (!wordRe.test(snippet) || SENSITIVE.test(snippet)) continue;
    if (seenShows.has(id)) continue; // one clip per broadcast: more variety of voices
    seenShows.add(id);
    const start = Number(m[2]);
    const end = Math.min(Number(m[3]), start + 60);
    const thumb = String(c.preview_thumb || '');
    out.push({
      source: 'tv',
      id,
      title: clean(c.show, 80) || 'Journal télévisé',
      author: clean(c.station, 40),
      date: /^\d{4}-\d{2}-\d{2}/.test(c.date || '') ? c.date.slice(0, 10) : '',
      snippet,
      seconds: end - start,
      embed: `https://archive.org/embed/${encodeURIComponent(id)}?start=${start}&end=${end}`,
      page: `https://archive.org/details/${encodeURIComponent(id)}#start/${start}/end/${end}`,
      thumb: /^https:\/\/archive\.org\/download\//.test(thumb) ? wrapThumb(thumb) : '',
    });
    if (out.length >= 6) break;
  }
  return out;
}

// The Internet Archive's own caption search (the one behind archive.org/details/tv).
// Primary source: GDELT's TV API has been unreliable.
export function archiveTvUrl(word, hits = 30) {
  const p = new URLSearchParams({ service_backend: 'tvs', user_query: `"${word.toLowerCase().replace(/"/g, '')}"`, hits_per_page: String(hits) });
  return `https://archive.org/services/search/beta/page_production/?${p}`;
}

/**
 * Caption excerpt centred on the match: about `span` words each side. The
 * search marks matched words with {{{…}}}; the first mark is the centre
 * (works for phrases and conjugated forms too).
 */
function excerptAround(text, wordRe, span = 14) {
  const marked = clean(String(text), 4000).split(' ');
  let i = marked.findIndex((w) => w.includes('{{{'));
  const words = marked.map((w) => w.replace(/\{\{\{|\}\}\}/g, ''));
  if (i < 0) i = words.findIndex((w) => wordRe.test(w.replace(/^[^\w']+|[^\w']+$/g, '')));
  if (i < 0) return '';
  const a = Math.max(0, i - span);
  const b = Math.min(words.length, i + span + 1);
  let out = words.slice(a, b).join(' ');
  if (a > 0) out = `… ${out}`;
  if (b < words.length) out = `${out} …`;
  return out.slice(0, 300);
}

export function parseArchiveTv(data, word, wrapThumb = (u) => u) {
  const w = word.replace(/[^a-zA-Z' -]/g, '');
  const wordRe = new RegExp(`^${w.replace(/ /g, '\\s+')}$`, 'i');
  const anyRe = new RegExp(`\\b${w.replace(/ /g, '\\s+')}\\b`, 'i');
  const hits = data?.response?.body?.hits?.hits;
  const seenShows = new Set();
  const out = [];
  for (const hit of Array.isArray(hits) ? hits : []) {
    const f = hit?.fields || {};
    const id = String(f.identifier || '');
    if (hit?.hit_type !== 'tv_clip' || !IA_ID.test(id) || seenShows.has(id)) continue;
    if (!(Array.isArray(f.language) ? f.language : []).includes('eng')) continue; // English broadcasts only
    const start = Number(f.start);
    if (!Number.isInteger(start) || start < 0 || start > 400000) continue;
    const raw = (Array.isArray(hit.highlight?.text) ? hit.highlight.text : []).join(' ');
    let snippet = excerptAround(raw, wordRe);
    // A single word must appear as such; a phrase may be conjugated (marked by the search).
    if (!snippet || (!w.includes(' ') && !anyRe.test(snippet)) || SENSITIVE.test(raw)) continue;
    snippet = snippet.charAt(0).toUpperCase() + snippet.slice(1);
    seenShows.add(id);
    const end = start + 60;
    const img = String(f.__img__ || '');
    const date = typeof f.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(f.date) ? f.date.slice(0, 10) : '';
    const title = clean(String(f.title || '').split(' : ')[0], 80);
    const creator = clean((Array.isArray(f.creator) ? f.creator[0] : f.creator) || '', 40);
    out.push({
      source: 'tv',
      id,
      title: title || 'Journal télévisé',
      author: creator,
      date,
      snippet,
      seconds: 60,
      embed: `https://archive.org/embed/${encodeURIComponent(id)}?start=${start}&end=${end}`,
      page: `https://archive.org/details/${encodeURIComponent(id)}/start/${start}/end/${end}`,
      thumb: /^\/download\/[A-Za-z0-9_.\/-]{1,300}\.jpg$/.test(img) ? wrapThumb(`https://archive.org${img}`) : '',
      // Some recent broadcasts have no frame grabs yet: the programme's own picture.
      thumb2: wrapThumb(`https://archive.org/services/img/${encodeURIComponent(id)}`),
    });
    if (out.length >= 6) break;
  }
  return out;
}

/** Search the Internet Archive's TV News Archive directly (fallback link). */
export const archiveTvSearchUrl = (word) => `https://archive.org/details/tv?q=${encodeURIComponent(`"${word.toLowerCase()}"`)}`;

export function gdeltUrl(word) {
  const q = new URLSearchParams({
    query: `"${word.toLowerCase()}" market:"National"`,
    mode: 'clipgallery', format: 'json', maxrecords: '40', sort: 'datedesc',
  });
  return `https://api.gdeltproject.org/api/v2/tv/tv?${q}`;
}

// --------------------------------------------------------- PeerTube lessons
// One search per difficult sound, shared by every word containing it.
const SOUND_QUERIES = [
  { sounds: ['θ', 'ð'], label: 'th', q: 'English pronunciation th', re: /\bth\b|θ|ð|"th"/i },
  { sounds: ['r'], label: 'r', q: 'English pronunciation r', re: /\/r\/|\br\b|\br sound/i },
  { sounds: ['h', 'h muet'], label: 'h', q: 'English pronunciation h', re: /\/h\/|\bh\b|silent h/i },
  { sounds: ['ɪ', 'iː'], label: 'ɪ / iː', q: 'English pronunciation short long vowels', re: /(?<![aeɔ])ɪ|iː|ship|sheep|short.{0,20}vowel|long.{0,20}vowel/i, not: /diphthong|diphtongue/i },
  { sounds: ['æ', 'ʌ', 'ɜː', 'ʊ'], label: 'voyelles', q: 'English pronunciation vowel sounds', re: /vowel|æ|ʌ|ɜ|(?<![aeoə])ʊ/i, not: /diphthong|diphtongue/i },
  { sounds: ['ə'], label: 'ə', q: 'English pronunciation schwa', re: /schwa|ə/i },
  { sounds: ['aɪ', 'eɪ', 'ɔɪ', 'aʊ', 'oʊ', 'əʊ'], label: 'diphtongues', q: 'English pronunciation diphthongs', re: /diphthong|diphtongue|aɪ|eɪ|aʊ|əʊ|oʊ|ɔɪ/i },
  { sounds: ['ŋ'], label: 'ŋ', q: 'English pronunciation ng', re: /ŋ|\bng\b|-ing\b/i },
  { sounds: ['w'], label: 'w', q: 'English pronunciation w', re: /\/w\/|\bw\b/i },
  { sounds: ['-ed'], label: '-ed', q: 'English pronunciation ed endings', re: /\bed\b|-ed\b/i },
  { sounds: ['accent'], label: 'accent tonique', q: 'English word stress', re: /stress|accent/i },
  { sounds: ['k muet', 'w muet', 'b muet', 'p muet', 't muet', 'l muet', 'gh'], label: 'lettres muettes', q: 'English silent letters', re: /silent/i },
];

const PT_ID = /^[A-Za-z0-9-]{8,40}$/;

/** hosts: Set of trusted PeerTube host names. */
export function parseSepia(data, topic, hosts, wrapThumb = (u) => u) {
  const out = [];
  for (const v of Array.isArray(data?.data) ? data.data : []) {
    if (!v || v.nsfw || v.isLive) continue;
    let embed;
    try { embed = new URL(String(v.embedUrl)); } catch { continue; }
    const m = embed.pathname.match(/^\/videos\/embed\/([A-Za-z0-9-]+)$/);
    if (embed.protocol !== 'https:' || !hosts.has(embed.hostname) || embed.port || !m || !PT_ID.test(m[1])) continue;
    const title = clean(v.name, 120);
    if (!/pronunc|prononc|phonetic|sound|son\b/i.test(title) || !topic.re.test(title) || topic.not?.test(title)) continue;
    const seconds = Number(v.duration) || 0;
    if (seconds > 20 * 60) continue;
    let thumb = '';
    try {
      const t = new URL(String(v.thumbnailUrl || v.previewUrl || ''));
      if (t.protocol === 'https:' && hosts.has(t.hostname)) thumb = wrapThumb(t.href);
    } catch { /* no thumbnail */ }
    out.push({
      source: 'peertube',
      topic: topic.label,
      id: m[1],
      title,
      author: clean(v.channel?.displayName || v.account?.displayName, 60),
      seconds,
      licence: /unknown|inconnu/i.test(v.licence?.label || '') ? '' : clean(v.licence?.label, 40),
      embed: `https://${embed.hostname}/videos/embed/${m[1]}?title=0&warningTitle=0&peertubeLink=0&p2p=0&autoplay=1`,
      page: `https://${embed.hostname}/w/${m[1]}`,
      thumb,
    });
    if (out.length >= 3) break;
  }
  return out;
}

export function sepiaUrl(topic) {
  const q = new URLSearchParams({ search: topic.q, count: '30', sort: '-match', nsfw: 'false' });
  return `https://sepiasearch.org/api/v1/search/videos?${q}`;
}

/** The (at most three) lesson topics matching the difficult sounds of a word. */
export function topicsFor(word, ipaList) {
  const sounds = tipsFor(word, ipaList).map((t) => t.sound);
  return SOUND_QUERIES.filter((t) => t.sounds.some((x) => sounds.includes(x))).slice(0, 3);
}
