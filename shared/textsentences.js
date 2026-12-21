// Written example sentences, used when there aren't enough recorded ones
// (rare or technical words such as "Christology"). They are read by the
// device's voice, and the app labels them so. Mixed sources:
//  • Tatoeba sentences without a recording (CC BY 2.0 FR), often translated;
//  • English Wikipedia: sentences from article introductions (CC BY-SA 4.0).
// (Wiktionary quotations come with the dictionary entry, see enwiktionary.js.)
// Shared by the server and the browser-only editions.

const plain = (s) => String(s).toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9' -]+/g, ' ').replace(/\s+/g, ' ').trim();
const okForm = (f) => /^[a-z][a-z' -]{0,60}$/.test(f);
export const cleanForms = (forms) => [...new Set(forms.map(plain).filter(okForm))].slice(0, 4);

const clean = (s, max = 300) => (typeof s === 'string' ? s.replace(/<\/?[a-z][^>]{0,40}>/gi, '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Does the sentence contain one of the forms as a whole word? */
export function containsForm(text, forms) {
  const t = ` ${plain(text).replace(/-/g, ' ')} `;
  return forms.some((f) => t.includes(` ${f.replace(/-/g, ' ')} `));
}

// --------------------------------------------------------------- Tatoeba
export function tatoebaTextUrl(forms, limit = 10, { phrase = false } = {}) {
  const list = cleanForms(forms);
  const q = phrase ? list.map((f) => `"${f}"`).join(' | ') : list.map((f) => `=${f}`).join(' | ');
  const p = new URLSearchParams({ lang: 'eng', q, sort: 'words', limit: String(phrase ? 30 : limit) });
  p.set('showtrans:lang', 'fra');
  return `https://api.tatoeba.org/v1/sentences?${p}`;
}

export function parseTatoebaText(data) {
  const out = [];
  for (const s of Array.isArray(data?.data) ? data.data : []) {
    if (!Number.isInteger(s?.id) || s.lang !== 'eng' || s.is_unapproved) continue;
    const trans = (Array.isArray(s.translations) ? s.translations : []).filter((t) => t?.lang === 'fra' && !t.is_unapproved);
    const fr = (trans.find((t) => t.is_direct) || trans[0])?.text;
    const en = clean(s.text);
    if (en) out.push({ en, fr: clean(fr), source: 'Tatoeba', license: 'CC BY 2.0 FR', page: `https://tatoeba.org/fr/sentences/show/${s.id}` });
  }
  // Translated sentences first: more useful to a French speaker.
  return out.sort((a, b) => (b.fr ? 1 : 0) - (a.fr ? 1 : 0));
}

// ------------------------------------------------------------- Wikipedia
/** Introductions of the articles that use the word: one request. */
export function wikipediaUrl(forms, limit = 8) {
  const list = cleanForms(forms);
  const p = new URLSearchParams({
    action: 'query', generator: 'search', gsrsearch: list.map((f) => `"${f}"`).join(' OR '), gsrnamespace: '0', gsrlimit: String(limit),
    prop: 'extracts', exintro: '1', explaintext: '1', exlimit: String(limit), format: 'json', formatversion: '2', origin: '*',
  });
  return `https://en.wikipedia.org/w/api.php?${p}`;
}

/** Split an extract into sentences (keeps "e.g." and initials together). */
function splitSentences(text) {
  return String(text)
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+(?=["“(]?[A-Z])/)
    .map((s) => s.trim());
}

export function parseWikipedia(data, forms) {
  const list = cleanForms(forms);
  const pages = (Array.isArray(data?.query?.pages) ? data.query.pages : []).sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
  const out = [];
  for (const p of pages) {
    if (typeof p?.extract !== 'string' || typeof p.title !== 'string') continue;
    let taken = 0;
    for (const s of splitSentences(p.extract)) {
      if (taken >= 2) break;
      // Readable, self-contained sentences only.
      if (s.length < 30 || s.length > 220 || !/[.!?]$/.test(s)) continue;
      if (/[=|{}[\]<>\\]|\b(?:ISBN|doi)\b|[^\x00-\u024F\u2010-\u201F]/.test(s)) continue;
      if ((s.match(/[(),;]/g) || []).length > 4) continue;
      if (!containsForm(s, list)) continue;
      if (out.some((x) => x.en === s)) continue;
      out.push({ en: s, fr: '', source: 'Wikipédia', license: 'CC BY-SA 4.0', page: `https://en.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}` });
      taken++;
    }
  }
  return out;
}

/**
 * Merge sources, dropping duplicates and anything without the word. With
 * filter off (idioms: conjugated forms), the app does its own filtering.
 */
export function mixSentences(groups, forms, limit = 8, { filter = true } = {}) {
  const list = cleanForms(forms);
  const seen = new Set();
  const out = [];
  // Round-robin so one source doesn't fill the whole list.
  const queues = groups.map((g) => (Array.isArray(g) ? [...g] : []));
  while (out.length < limit && queues.some((q) => q.length)) {
    for (const q of queues) {
      const s = q.shift();
      if (!s || out.length >= limit) continue;
      const key = plain(s.en);
      if (!key || seen.has(key) || (filter && !containsForm(s.en, list))) continue;
      seen.add(key);
      out.push(s);
    }
  }
  return out;
}
