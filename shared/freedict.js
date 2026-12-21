// Free Dictionary API (github.com/meetDeveloper/freeDictionaryAPI): English
// definitions and examples from English Wiktionary, plus recorded audio
// (human recordings sourced from Wikimedia Commons).

const POS_FR = {
  noun: 'Nom', verb: 'Verbe', adjective: 'Adjectif', adverb: 'Adverbe', pronoun: 'Pronom',
  preposition: 'Préposition', conjunction: 'Conjonction', interjection: 'Interjection',
  determiner: 'Déterminant', article: 'Article', exclamation: 'Interjection', numeral: 'Numéral',
};

const AUDIO_HOSTS = new Set(['api.dictionaryapi.dev', 'upload.wikimedia.org']);

function str(v, max = 600) {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function accentFromUrl(url) {
  const m = url.match(/-(us|uk|au|ca|ie|nz|sa|in)\.(mp3|ogg|wav)$/i);
  return m ? m[1].toLowerCase() : '';
}

export function parseFreeDict(data) {
  if (!Array.isArray(data)) return null;
  const ipa = [];
  const audio = [];
  const byPos = new Map();
  for (const entry of data.slice(0, 6)) {
    for (const ph of Array.isArray(entry?.phonetics) ? entry.phonetics : []) {
      const text = str(ph?.text, 60).replace(/^[/[]|[/\]]$/g, '');
      const url = str(ph?.audio, 400);
      const sourceUrl = str(ph?.sourceUrl, 400);
      const license = str(ph?.license?.name, 40);
      const accent = url ? accentFromUrl(url) : '';
      if (text && !ipa.some((x) => x.text === text)) ipa.push({ text, accent });
      if (url) {
        try {
          const u = new URL(url, 'https://api.dictionaryapi.dev');
          if (u.protocol === 'https:' && AUDIO_HOSTS.has(u.hostname) && !audio.some((a) => a.url === u.href)) {
            const src = /^https:\/\/commons\.wikimedia\.org\//.test(sourceUrl) ? sourceUrl : '';
            audio.push({ url: u.href, accent, ipa: text, page: src, license });
          }
        } catch { /* ignore bad url */ }
      }
    }
    for (const m of Array.isArray(entry?.meanings) ? entry.meanings : []) {
      const pos = str(m?.partOfSpeech, 40).toLowerCase();
      if (!pos) continue;
      if (!byPos.has(pos)) byPos.set(pos, { pos, posFr: POS_FR[pos] || pos, defs: [] });
      const bucket = byPos.get(pos);
      for (const d of Array.isArray(m?.definitions) ? m.definitions : []) {
        if (bucket.defs.length >= 8) break;
        const text = str(d?.definition);
        if (text) bucket.defs.push({ text, example: str(d?.example, 300) });
      }
    }
  }
  return { ipa, audio, meanings: [...byPos.values()].filter((b) => b.defs.length) };
}

export const freeDictUrl = (word) => `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word.toLowerCase())}`;
