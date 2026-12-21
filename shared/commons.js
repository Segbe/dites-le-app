// Wikimedia Commons audio files (human recordings, e.g. "En-us-house.ogg" or
// Lingua Libre's "LL-Q1860 (eng)-Speaker-house.wav").
import { md5 } from './md5.js';

const SAFE_NAME = /^[^#<>[\]|{}/\\:\u0000-\u001f]{1,200}\.(ogg|oga|opus|wav|mp3|flac|webm)$/i;

/**
 * Build candidate URLs for a Commons file. The MP3 transcode comes first
 * because Safari/iOS cannot play Ogg; the original file is the fallback.
 */
export function commonsAudioUrls(file) {
  let name = String(file).trim().replace(/^(Fichier|File):/i, '').replace(/ /g, '_');
  if (!name) return null;
  name = name[0].toUpperCase() + name.slice(1);
  if (!SAFE_NAME.test(name)) return null;
  const h = md5(name);
  const enc = encodeURIComponent(name);
  const dir = `${h[0]}/${h.slice(0, 2)}`;
  const base = 'https://upload.wikimedia.org/wikipedia/commons';
  const urls = [];
  if (!/\.mp3$/i.test(name)) urls.push(`${base}/transcoded/${dir}/${enc}/${enc}.mp3`);
  urls.push(`${base}/${dir}/${enc}`);
  return urls;
}

/** Human-friendly accent label (in French) from a Commons file name. */
export function accentFromFile(file, region = '') {
  const f = file.toLowerCase();
  if (/^ll-q1860/.test(f)) {
    const speaker = file.split('-').slice(2, -1).join('-').trim();
    return { accent: region ? regionCode(region) : '', label: region || 'Lingua Libre', speaker };
  }
  const m = f.match(/^en-(us|uk|gb|au|ca|nz|ie|za|in|sc)-/);
  if (m) {
    const code = m[1] === 'gb' ? 'uk' : m[1];
    return { accent: code, label: ACCENT_FR[code] || code.toUpperCase() };
  }
  return { accent: regionCode(region), label: region || 'Anglais' };
}

export const ACCENT_FR = {
  us: 'États-Unis', uk: 'Royaume-Uni', au: 'Australie', ca: 'Canada', nz: 'Nouvelle-Zélande',
  ie: 'Irlande', za: 'Afrique du Sud', in: 'Inde', sc: 'Écosse',
};

function regionCode(region) {
  const r = region.toLowerCase();
  if (/états-unis|etats-unis|américain|us\b|californie|new york|texas/.test(r)) return 'us';
  if (/royaume-uni|angleterre|londres|britannique|uk\b|rp/.test(r)) return 'uk';
  if (/australie/.test(r)) return 'au';
  if (/canada/.test(r)) return 'ca';
  if (/irlande/.test(r)) return 'ie';
  if (/écosse/.test(r)) return 'sc';
  return '';
}
