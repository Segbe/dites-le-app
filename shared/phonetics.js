// Pure pronunciation helpers shared by the server and the browser-only edition.

// ------------------------------------------------------------ ARPAbet → IPA
const ARPA = {
  AA: 'ɑ', AE: 'æ', AO: 'ɔ', AW: 'aʊ', AY: 'aɪ', EH: 'ɛ', EY: 'eɪ', IH: 'ɪ', IY: 'i',
  OW: 'oʊ', OY: 'ɔɪ', UH: 'ʊ', UW: 'u', B: 'b', CH: 'tʃ', D: 'd', DH: 'ð', F: 'f', G: 'ɡ',
  HH: 'h', JH: 'dʒ', K: 'k', L: 'l', M: 'm', N: 'n', NG: 'ŋ', P: 'p', R: 'ɹ', S: 's',
  SH: 'ʃ', T: 't', TH: 'θ', V: 'v', W: 'w', Y: 'j', Z: 'z', ZH: 'ʒ',
};
const ONSETS = new Set(['pl', 'pɹ', 'bl', 'bɹ', 'tɹ', 'dɹ', 'kl', 'kɹ', 'ɡl', 'ɡɹ', 'fl', 'fɹ', 'θɹ', 'ʃɹ',
  'sp', 'st', 'sk', 'sm', 'sn', 'sl', 'sw', 'tw', 'kw', 'dw', 'pj', 'bj', 'kj', 'fj', 'mj', 'hj', 'vj',
  'spɹ', 'stɹ', 'skɹ', 'spl', 'skw', 'skj']);

/** Convert a CMUdict ARPAbet string ("K AH1 M F") to IPA with stress marks. */
export function arpaToIpa(arpa) {
  if (!arpa) return null;
  const phones = arpa.split(' ').map((p) => {
    const m = p.match(/^([A-Z]+)([012])?$/);
    if (!m) return { s: '', v: false };
    const [, base, stress] = m;
    let s = ARPA[base] || '';
    if (base === 'AH') s = stress === '0' ? 'ə' : 'ʌ';
    if (base === 'ER') s = stress === '0' ? 'ɚ' : 'ɝ';
    return { s, v: stress !== undefined, stress };
  });
  const marks = new Array(phones.length).fill('');
  const vowels = phones.filter((p) => p.v).length;
  phones.forEach((p, i) => {
    if (!p.v || vowels < 2 || (p.stress !== '1' && p.stress !== '2')) return;
    const mark = p.stress === '1' ? 'ˈ' : 'ˌ';
    let j = i;
    while (j > 0 && !phones[j - 1].v) j--; // start of preceding consonant run
    if (j === 0) { marks[0] = mark; return; }
    // maximal legal onset
    let k = i;
    for (let n = Math.min(3, i - j); n >= 1; n--) {
      const cluster = phones.slice(i - n, i).map((x) => x.s).join('');
      if (n === 1 || ONSETS.has(cluster)) { k = i - n; break; }
    }
    marks[k] = mark;
  });
  return phones.map((p, i) => marks[i] + p.s).join('');
}

// ----------------------------------------------------- tips for French speakers
const VOWEL_RE = /(aɪ|eɪ|ɔɪ|aʊ|oʊ|əʊ|ɪə|eə|ʊə|ɑː|ɔː|ɜː|iː|uː|[aeiouæɑɒɔəɛɜɪʊʌɝɚɐy])/g;

/** Index (1-based) of the stressed syllable and the syllable count. */
export function stressInfo(ipa) {
  const clean = ipa.replace(/[/[\]\\]/g, '');
  const nuclei = [...clean.matchAll(VOWEL_RE)];
  const total = nuclei.length;
  const at = clean.indexOf('ˈ');
  if (total < 2 || at < 0) return { total, stressed: 0 };
  const stressed = nuclei.filter((m) => m.index < at).length + 1;
  return { total, stressed: Math.min(stressed, total) };
}

const ORD = ['', '1re', '2e', '3e', '4e', '5e', '6e', '7e'];

/**
 * Returns short, concrete tips in French, ordered by how hard the sound
 * typically is for French speakers.
 */
export function tipsFor(word, ipaList) {
  const w = word.toLowerCase();
  const ipa = (ipaList.find(Boolean) || '').replace(/[/[\]\\]/g, '');
  const all = ipaList.join(' ');
  const tips = [];
  const add = (sound, text) => { if (!tips.some((t) => t.sound === sound)) tips.push({ sound, text }); };

  if (all) {
    if (all.includes('θ')) add('θ', 'Le « th » sourd (think) : bout de la langue entre les dents, soufflez. Ni « s », ni « f ».');
    if (all.includes('ð')) add('ð', 'Le « th » sonore (the) : langue entre les dents et faites vibrer la gorge. Ni « z », ni « d ».');
    const startsH = /^h/.test(w);
    const ipaStartsH = /^[ˈˌ]?h/.test(ipa);
    if (startsH && !ipaStartsH && ipa) add('h muet', 'Exception : ici le « h » ne se prononce pas (comme hour, honest).');
    else if (all.includes('h')) add('h', 'Le « h » se prononce : un souffle léger, comme pour faire de la buée sur une vitre.');
    if (/[ɹrɚɝ]/.test(all)) add('r', 'Le « r » anglais : langue recourbée en arrière qui ne touche rien. Pas de « r » de gorge.');
    const noDiph = all.replace(/aɪ|eɪ|ɔɪ|ɪə/g, '');
    if (noDiph.includes('ɪ')) add('ɪ', '« i » court et relâché (ship) : plus ouvert que le « i » français, presque « é ».');
    if (/iː|i(?!ː)/.test(noDiph.replace(/ɪ/g, ''))) add('iː', '« i » long et tendu (sheep) : souriez et tenez le son.');
    if (all.includes('æ')) add('æ', 'Le son « æ » (cat) : entre « a » et « è », bouche grande ouverte.');
    if (all.includes('ʌ')) add('ʌ', 'Le son « ʌ » (cup) : un « a » court et sec au milieu de la bouche, pas « eu ».');
    if (/ɜ|ɝ/.test(all)) add('ɜː', 'Le son de bird : un « eu » long, langue au centre, lèvres non arrondies.');
    if (all.includes('ə')) add('ə', 'Voyelle neutre « ə » (schwa) : très faible et rapide. Ne lisez pas la lettre telle qu’elle est écrite.');
    if (/ʊ(?!ə)/.test(all.replace(/aʊ|oʊ|əʊ/g, ''))) add('ʊ', '« ou » court et relâché (book), lèvres peu arrondies.');
    const diph = all.match(/aɪ|eɪ|ɔɪ|aʊ|oʊ|əʊ/);
    if (diph) add(diph[0], `Diphtongue « ${diph[0]} » : glissez d’une voyelle à l’autre sans vous arrêter, ce n’est pas une voyelle pure comme en français.`);
    if (all.includes('ŋ')) add('ŋ', 'Le son « ng » (sing) : nasal, au fond de la bouche, sans « g » final audible.');
    if (all.includes('w')) add('w', 'Le « w » : lèvres arrondies comme pour « ou », puis glissez vers la voyelle.');
    if (/tʃ/.test(all)) add('tʃ', '« ch » anglais = « tch » (church).');
    if (/dʒ/.test(all)) add('dʒ', '« j » anglais = « dj » (jam).');
    if (/[bdɡkptfvszθðʃʒmnlŋ]$/.test(ipa.replace(/[ːˈˌ.]/g, ''))) {
      add('finale', 'Prononcez bien la consonne finale : le français a tendance à l’avaler.');
    }
    const { total, stressed } = stressInfo(ipa);
    if (total >= 2 && stressed) {
      add('accent', `Accent tonique sur la ${ORD[stressed] || stressed + 'e'} syllabe (sur ${total}) : plus fort, plus long, plus aigu. En anglais l’accent ne tombe pas forcément à la fin.`);
    }
  }

  // Spelling traps (silent letters, -ed endings).
  if (/^kn/.test(w)) add('k muet', 'Le « k » de « kn » est muet (know, knife).');
  if (/^wr/.test(w)) add('w muet', 'Le « w » de « wr » est muet (write).');
  if (/mb$/.test(w)) add('b muet', 'Le « b » final après « m » est muet (climb, lamb).');
  if (/^ps/.test(w) && ipa && !/^[ˈˌ]?p/.test(ipa)) add('p muet', 'Le « p » initial est muet (psychology).');
  if (/stle$|sten$/.test(w)) add('t muet', 'Le « t » est muet (castle, listen).');
  if (/[aeiou]l[km]/.test(w) && ipa && !/l[km]/.test(ipa)) add('l muet', 'Le « l » est muet ici (walk, calm).');
  if (/gh/.test(w) && ipa && !/ɡ/.test(ipa)) add('gh', ipa.includes('f') ? '« gh » se prononce « f » ici (laugh, enough).' : 'Le « gh » est muet ici (night, though).');
  if (/[^e]ed$/.test(w) && ipa) {
    if (/[td]ɪd$|[td]əd$/.test(ipa)) add('-ed', 'La terminaison « -ed » forme une syllabe « id » après t ou d.');
    else if (/[^ɪə][td]$/.test(ipa)) add('-ed', 'La terminaison « -ed » ne forme pas de syllabe : juste « t » ou « d ».');
  }
  return tips.slice(0, 7);
}
