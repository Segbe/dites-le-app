// English Wiktionary: the most complete open source for English pronunciation,
// with each transcription and recording tagged by accent (RP = British,
// GA = American, …). Only the "Pronunciation" data of the English section is
// used. CC BY-SA 4.0.
import { findTemplates, splitTopLevel, toPlainText } from './wikitext.js';

export function enWiktionaryUrl(title) {
  const p = new URLSearchParams({
    action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main',
    titles: title, format: 'json', formatversion: '2', redirects: '1', origin: '*',
  });
  return `https://en.wiktionary.org/w/api.php?${p}`;
}

const ACCENTS = [
  [/^(UK|RP|British|Britain|England|English|SSB|SSBE|Received Pronunciation|General British|GB|Southern England|London|Estuary)$/i, 'uk'],
  [/^(US|GA|GenAm|General American|American|America|USA|Standard American)$/i, 'us'],
  [/^(CA|Canada|Canadian|CanE)$/i, 'ca'],
  [/^(AU|AusE|Australia|Australian|General Australian)$/i, 'au'],
  [/^(NZ|New Zealand)$/i, 'nz'],
  [/^(IE|Ireland|Irish|HE)$/i, 'ie'],
  [/^(Scotland|Scottish|SSE|SC)$/i, 'sc'],
];

/** "RP,AU" → 'uk' (first recognised accent). */
export function accentOf(value) {
  for (const part of String(value || '').split(/\s*[,;/]\s*|\s+and\s+/)) {
    const v = part.trim();
    for (const [re, code] of ACCENTS) if (re.test(v)) return code;
  }
  return '';
}

function params(inner) {
  const named = {};
  const pos = [];
  for (const p of splitTopLevel(inner).slice(1)) {
    const m = p.match(/^([\w-]+)\s*=\s*([\s\S]*)$/);
    if (m) named[m[1].toLowerCase()] = m[2].trim();
    else pos.push(p.trim());
  }
  return { named, pos };
}

/** English section only, up to the next language heading. */
function englishSection(text) {
  const start = text.search(/^==\s*English\s*==\s*$/m);
  if (start < 0) return '';
  const rest = text.slice(start).replace(/^==\s*English\s*==\s*$/m, '');
  const end = rest.search(/^==[^=].*==\s*$/m);
  return end >= 0 ? rest.slice(0, end) : rest;
}

/**
 * @returns {{ipa: {text:string, accent:string}[], audio: {file:string, accent:string}[]}}
 */
export function parseEnPronunciation(wikitext) {
  const body = englishSection(String(wikitext || ''));
  const ipa = [];
  const audio = [];
  for (const line of body.split('\n')) {
    if (!/^\*/.test(line)) continue;
    // Older style: "* {{a|UK}} {{IPA|en|/…/}}" (accent label before the template).
    let lineAccent = '';
    for (const t of findTemplates(line, ['a', 'accent', 'sense'])) {
      const { pos } = params(t);
      lineAccent = lineAccent || accentOf(pos.filter((x) => x !== 'en').join(','));
    }
    for (const t of findTemplates(line, ['ipa'])) {
      const { named, pos } = params(t);
      if (pos[0] !== 'en') continue;
      const accent = accentOf(named.a || named.aa || named.q || '') || lineAccent;
      for (const p of pos.slice(1)) {
        const m = p.match(/^\/([^/]{1,60})\/$/); // phonemic only; [phonetic] is too detailed
        if (m && !ipa.some((x) => x.text === m[1] && x.accent === accent)) ipa.push({ text: m[1], accent });
      }
    }
    for (const t of findTemplates(line, ['audio'])) {
      const { named, pos } = params(t);
      if (pos[0] !== 'en' || !pos[1]) continue;
      const file = pos[1].replace(/^(File|Image):/i, '').trim();
      const caption = toPlainText(pos[2] || '');
      const accent = accentOf(named.a || '') || accentOf((caption.match(/\(([^)]+)\)/) || [])[1]) || lineAccent
        || (/^en-(uk|gb)-/i.test(file) ? 'uk' : /^en-us-/i.test(file) ? 'us' : /^en-(au|ca|nz|ie)-/i.test(file) ? file.slice(3, 5).toLowerCase() : '');
      if (/\.(ogg|oga|opus|wav|mp3|flac|webm)$/i.test(file) && !audio.some((a) => a.file === file)) audio.push({ file, accent });
    }
  }
  return { ipa: ipa.slice(0, 12), audio: audio.slice(0, 12) };
}

const POS_FR = {
  Noun: 'Nom', 'Proper noun': 'Nom propre', Verb: 'Verbe', Adjective: 'Adjectif', Adverb: 'Adverbe',
  Pronoun: 'Pronom', Preposition: 'Préposition', Conjunction: 'Conjonction', Interjection: 'Interjection',
  Determiner: 'Déterminant', Article: 'Article', Numeral: 'Numéral', Phrase: 'Expression',
  'Prepositional phrase': 'Locution', Idiom: 'Expression', Prefix: 'Préfixe', Suffix: 'Suffixe', Contraction: 'Contraction',
};

/** English Wiktionary's own definition templates, reduced to plain text. */
function cleanDef(line) {
  let s = line;
  for (let i = 0; i < 6 && /\{\{/.test(s); i++) {
    const next = s.replace(/\{\{([^{}]*)\}\}/g, (_, inner) => {
      const p = splitTopLevel(inner).map((x) => x.trim());
      const name = p[0].toLowerCase();
      const pos = p.slice(1).filter((x) => !/^[\w-]+=/.test(x));
      if (['lb', 'lbl', 'label', 'context'].includes(name)) {
        const labels = pos.slice(1).filter((x) => x && x !== '_' && x !== 'and' && x !== 'or');
        return labels.length ? `(${labels.join(', ')}) ` : '';
      }
      if (['l', 'm', 'll', 'link', 'mention'].includes(name)) return pos[1] || '';
      if (['w', 'pedia', 'taxlink', 'vern', 'ngd', 'non-gloss definition', 'n-g', 'ng'].includes(name)) return pos[0] || '';
      if (['gloss', 'gl'].includes(name)) return pos[0] ? `(${pos[0]})` : '';
      if (['q', 'qualifier', 'i', 'qual'].includes(name)) return pos[0] ? `(${pos[0]})` : '';
      return '';
    });
    if (next === s) break;
    s = next;
  }
  return toPlainText(s).replace(/^[\s,;:.]+/, '').trim();
}

/** Definitions per part of speech, in the same shape as parseFreeDict's meanings. */
export function parseEnMeanings(wikitext) {
  const body = englishSection(String(wikitext || ''));
  const out = [];
  let cur = null;
  for (const line of body.split('\n')) {
    const hm = line.match(/^={3,5}\s*([^=]+?)\s*={3,5}\s*$/);
    if (hm) {
      cur = POS_FR[hm[1]] ? { pos: hm[1].toLowerCase(), posFr: POS_FR[hm[1]], defs: [] } : null;
      if (cur) out.push(cur);
      continue;
    }
    if (!cur || cur.defs.length >= 8) continue;
    const dm = line.match(/^#\s+(.+)$/);
    if (dm) {
      const text = cleanDef(dm[1]).slice(0, 600);
      if (text.length > 1) cur.defs.push({ text, example: '' });
      continue;
    }
    const em = line.match(/^#:\s*(.+)$/);
    const last = cur.defs.at(-1);
    if (em && last && !last.example) {
      const ux = em[1].match(/\{\{(?:ux|uxi|usex)\|en\|([^{}|]+)/);
      last.example = (ux ? toPlainText(ux[1]) : cleanDef(em[1])).slice(0, 300);
    }
  }
  return out.filter((m) => m.defs.length);
}

/** Query several titles at once (e.g. "christology" and "Christology"). */
export function enWiktionaryMultiUrl(titles) {
  const p = new URLSearchParams({
    action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main',
    titles: titles.join('|'), format: 'json', formatversion: '2', redirects: '1', origin: '*',
  });
  return `https://en.wiktionary.org/w/api.php?${p}`;
}

/** Candidate titles: as typed, lower case, then capitalised (Christology, English, Monday…). */
export function enTitles(word) {
  const lower = word.toLowerCase();
  const cap = lower[0].toUpperCase() + lower.slice(1);
  return [...new Set([word, lower, cap])];
}

/** Pick the best page (title order) with an English section and parse it. */
export function parseEnWiktionary(data, titles) {
  const pages = Array.isArray(data?.query?.pages) ? data.query.pages : [];
  const redirects = Array.isArray(data?.query?.redirects) ? data.query.redirects : [];
  const norm = Array.isArray(data?.query?.normalized) ? data.query.normalized : [];
  const resolve = (t) => {
    const n = norm.find((x) => x.from === t)?.to || t;
    return redirects.find((x) => x.from === n)?.to || n;
  };
  for (const t of titles) {
    const page = pages.find((p) => p.title === resolve(t));
    const content = page?.revisions?.[0]?.slots?.main?.content;
    if (typeof content !== 'string' || !/^==\s*English\s*==\s*$/m.test(content)) continue;
    const pron = parseEnPronunciation(content);
    const meanings = parseEnMeanings(content);
    if (pron.ipa.length || pron.audio.length || meanings.length) {
      return { title: page.title, ...pron, meanings, examples: parseEnExamples(content, page.title) };
    }
  }
  return null;
}

const QUOTE_TEMPLATES = ['quote-book', 'quote-journal', 'quote-text', 'quote-web', 'quote-av', 'quote-song', 'quote-newsgroup', 'quote-hansard', 'quote-video game', 'quote-us-patent'];

/**
 * Usage examples and quotations from the English section, for the sentence
 * list. Only short, plain sentences are kept.
 */
export function parseEnExamples(wikitext, title) {
  const body = englishSection(String(wikitext || ''));
  const page = `https://en.wiktionary.org/wiki/${encodeURIComponent(String(title || '').replace(/ /g, '_'))}`;
  const out = [];
  const add = (raw, credit) => {
    const en = toPlainText(String(raw).replace(/<br\s*\/?>/gi, ' ')).replace(/^["“]|["”]$/g, '').trim();
    if (en.length < 15 || en.length > 240 || /[{}|[\]=<>]/.test(en) || out.some((x) => x.en === en)) return;
    out.push({ en, fr: '', source: 'Wiktionary', license: 'CC BY-SA 4.0', page, credit: credit.slice(0, 80) });
  };
  let lastCredit = '';
  for (const line of body.split('\n')) {
    if (/^#:/.test(line)) {
      for (const t of findTemplates(line, ['ux', 'uxi', 'usex'])) {
        const { pos } = params(t);
        if (pos[0] === 'en' && pos[1]) add(pos[1], '');
      }
    } else if (/^#\*\s*\{\{/.test(line)) {
      lastCredit = '';
      for (const t of findTemplates(line, QUOTE_TEMPLATES)) {
        const { named } = params(t);
        const credit = [toPlainText(named.author || named.by || ''), (named.year || named.date || '').match(/\d{4}/)?.[0] || ''].filter(Boolean).join(', ');
        if (named.passage || named.text) add(named.passage || named.text, credit);
        else lastCredit = credit || ' ';
      }
    } else if (/^#\*:\s*\S/.test(line) && lastCredit) {
      add(line.replace(/^#\*:\s*/, ''), lastCredit.trim());
      lastCredit = '';
    }
    if (out.length >= 12) break;
  }
  return out;
}
