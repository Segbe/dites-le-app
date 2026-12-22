// Which sound went wrong? Pure functions, no DOM.
//
// The recogniser only gives back words. When it writes "sink" for "think",
// comparing how the two words are pronounced (CMUdict) shows that "th" became
// "s". Only clear, known mix-ups are reported: if the word heard is too far
// from the target, nothing is said rather than guess.
//
// A pronunciation is a string with one character per sound (CODES).
export const CODES = {
  AA: 'a', AE: 'A', AH: 'u', AO: 'o', AW: 'w', AY: 'y', EH: 'e', ER: 'R', EY: 'E', IH: 'i', IY: 'I', OW: 'O', OY: 'Y', UH: 'h', UW: 'U',
  B: 'b', CH: 'C', D: 'd', DH: 'D', F: 'f', G: 'g', HH: 'H', JH: 'J', K: 'k', L: 'l', M: 'm', N: 'n', NG: 'N', P: 'p', R: 'r', S: 's',
  SH: 'S', T: 't', TH: 'T', V: 'v', W: 'W', Y: 'j', Z: 'z', ZH: 'Z',
};
const SCHWA = '@'; // AH without stress
const VOWELS = new Set('aAuowyeREiIOYhU@');
const isV = (c) => VOWELS.has(c);
export const encode = (arpa) => arpa.split(' ').map((x) => (x === 'AH0' ? SCHWA : CODES[x.replace(/\d/, '')])).join('');

// right sound → what is heard instead → [lesson, French name of what was heard]
const SUB = {
  T: { s: ['th', '« s »'], f: ['th', '« f »'], t: ['th', '« t »'], z: ['th', '« z »'] },
  D: { z: ['dh', '« z »'], d: ['dh', '« d »'], v: ['dh', '« v »'], s: ['dh', '« s »'] },
  r: { W: ['r', '« w »'], l: ['r', '« l »'] },
  N: { n: ['ng', '« n »'] },
  C: { S: ['ch', '« ch » français'] },
  J: { Z: ['j', '« j » français'], C: ['j', '« tch »'], j: ['j', '« y »'] },
  W: { v: ['w', '« v »'] },
  i: { I: ['i', '« i » long'] }, I: { i: ['i', '« i » court'] },
  h: { U: ['u', '« ou » long'] }, U: { h: ['u', '« ou » court'] },
  A: { u: ['ae', 'le son de cup'], e: ['ae', '« è »'], a: ['ae', '« a » fermé'] },
  u: { A: ['uh', 'le son de cat'], a: ['uh', '« o »'], o: ['uh', '« o »'], e: ['uh', '« è »'], h: ['uh', '« ou »'] },
  R: { e: ['er', '« è »'], u: ['er', 'le son de cup'], o: ['er', '« o »'], A: ['er', '« a »'], a: ['er', '« o »'] },
  O: { o: ['ou', '« o » immobile'], a: ['ou', '« o » immobile'], u: ['ou', '« o » bref'] },
  E: { e: ['ei', '« è » bref'], I: ['ei', '« i »'] },
};
const DEVOICE = { d: 't', b: 'p', g: 'k', v: 'f', z: 's', J: 'C' };
const VOICE = { p: 'b', t: 'd', k: 'g' };
const LETTER = { d: 'd', b: 'b', g: 'g', v: 'v', z: 'z', J: 'dj', t: 't', p: 'p', k: 'k', f: 'f', s: 's', C: 'tch', l: 'l', n: 'n', m: 'm', T: 'th', D: 'th', S: 'ch', N: 'ng', r: 'r', Z: 'j' };

/** Cheapest way to turn a into b: list of [i, from, to] ('' = missing/added). */
export function edits(a, b) {
  const cost = (x, y) => {
    if (x === y) return 0;
    if ((x === SCHWA && isV(y)) || (y === SCHWA && isV(x))) return 0.2; // weak vowels vary freely
    if ((x === 'a' && y === 'o') || (x === 'o' && y === 'a')) return 0.2; // cot / caught: accents differ
    if (x === 's' && y === 'z') return 0.2; // this / these: the vowel is the point
    if (SUB[x]?.[y] || DEVOICE[x] === y || VOICE[x] === y) return 0.7;
    return isV(x) === isV(y) ? 1 : 1.8;
  };
  const n = a.length;
  const m = b.length;
  const d = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i ? (j ? 0 : i) : j)));
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost(a[i - 1], b[j - 1]));
  const out = [];
  let i = n;
  let j = m;
  while (i || j) {
    if (i && j && Math.abs(d[i][j] - d[i - 1][j - 1] - cost(a[i - 1], b[j - 1])) < 1e-9) {
      if (cost(a[i - 1], b[j - 1]) > 0.2) out.push([i - 1, a[i - 1], b[j - 1]]);
      i--; j--;
    } else if (i && Math.abs(d[i][j] - d[i - 1][j] - 1) < 1e-9) { out.push([i - 1, a[i - 1], '']); i--; } else { out.push([i, '', b[j - 1]]); j--; }
  }
  return out.reverse();
}

/** British style: r only before a vowel, so "or" and "aw" compare fairly. */
const soft = (p) => p.replace(/([aAuowyeREiIOYhU@])r(?![aAuowyeREiIOYhU@])/g, '$1');

/** The mix-ups between a word and what was heard: [{ sound, heard }]. */
export function confusions(a, b) {
  if (!a || !b || a === b) return [];
  if (b === 'D@' || b === '@') return []; // "the", "a": the recogniser filling in
  a = soft(a);
  b = soft(b);
  if (a === b) return [];
  const all = edits(a, b);
  // Too different: another word altogether, not a sound to blame.
  if (all.length > 2) return [];
  let known = 0;
  const out = [];
  const add = (sound, heard) => { if (!out.some((x) => x.sound === sound)) out.push({ sound, heard }); };
  for (const [i, x, y] of all) {
    const before = out.length;
    const last = i >= a.length - 1;
    if (x && y) {
      if (last && DEVOICE[x] === y) add('finals', `« ${LETTER[y]} »`);
      else if (!last && i === 0 && VOICE[x] === y) add('ptk', `« ${LETTER[y]} »`);
      else if (SUB[x]?.[y]) add(...SUB[x][y]);
      else if (x === 'l' && last) add('l', LETTER[y] ? `« ${LETTER[y]} »` : 'autre chose');
    } else if (x) {
      if (x === 'H') add('h', 'rien du tout');
      else if (x === 'l' && !isV(a[i + 1] || '')) add('l', 'rien du tout');
      else if (last && 'tdsz'.includes(x)) add('endings', 'le mot sans sa fin');
      else if (last && !isV(x) && LETTER[x]) add('finals', 'le mot sans sa fin');
    } else if (y === 'H' && i === 0) add('h', 'un « h » en trop');
    else if ((y === 'k' || y === 'g') && a[i - 1] === 'N') add('ng', `« ng » + « ${y} »`);
    if (out.length > before) known++;
  }
  // Two differences in a short word: only when both are typical mix-ups.
  return all.length > Math.max(1, a.length / 2) && known < all.length ? [] : out;
}

/** Lessons whose sound is in this word (what a well-said word is evidence of). */
export function soundsIn(p) {
  const s = new Set();
  const has = (c) => p.includes(c);
  if (has('T')) s.add('th');
  if (has('D')) s.add('dh');
  if (has('H')) s.add('h');
  if (/r[aAuowyeREiIOYhU@]/.test(p)) s.add('r');
  if (has('N')) s.add('ng');
  if (has('C')) s.add('ch');
  if (has('J')) s.add('j');
  if (has('W')) s.add('w');
  if (/l($|[^aAuowyeREiIOYhU@])/.test(p)) s.add('l');
  if (/^[ptk][^s]/.test(p)) s.add('ptk');
  if (/[dbgvzJ]$/.test(p)) s.add('finals');
  if (has('i') || has('I')) s.add('i');
  if (has('h') || has('U')) s.add('u');
  if (has('A')) s.add('ae');
  if (has('u')) s.add('uh');
  if (has('R')) s.add('er');
  if (has('O')) s.add('ou');
  if (has('E')) s.add('ei');
  return [...s];
}

/**
 * words: scoreSpeech(...).words; pron(word) → coded pronunciation or undefined.
 * → { wrong: [{ sound, word, heard, as }], right: [sound, …] }
 */
export function diagnose(words, pron) {
  const wrong = [];
  const right = new Set();
  for (const x of words) {
    const a = pron(x.w);
    if (!a || !x.heard) continue;
    if (x.credit >= 1) { for (const s of soundsIn(a)) right.add(s); continue; }
    if (x.heard.includes(' ')) continue;
    const b = pron(x.heard);
    if (a === b) { for (const s of soundsIn(a)) right.add(s); continue; }
    for (const c of confusions(a, b)) wrong.push({ sound: c.sound, word: x.w, heard: x.heard, as: c.heard });
  }
  for (const w of wrong) right.delete(w.sound);
  return { wrong, right: [...right] };
}

// ------------------------------------------------------------ mastery
/** One more observation (0–1) of weight w; starts undecided. */
export function learn(rec, value, w) {
  const m = Number.isFinite(rec?.m) ? rec.m : 0.5;
  return { m: Math.round((m + (value - m) * w) * 1000) / 1000, n: Math.min(999, (rec?.n || 0) + 1) };
}
/** 'new' | 'weak' | 'mid' | 'good' from the ear and the mouth. */
export function level(rec) {
  const parts = [rec?.ear, rec?.say].filter((x) => x && x.n >= 2);
  if (!parts.length) return 'new';
  const m = Math.min(...parts.map((x) => x.m));
  return m < 0.5 ? 'weak' : m < 0.78 || parts.length < 2 ? 'mid' : 'good';
}
/** Weakest practised sounds first (never the solid ones). */
export function weakest(map, ids) {
  const low = (r) => Math.min(...[r?.ear, r?.say].filter((x) => x && x.n >= 2).map((x) => x.m));
  return ids.filter((id) => ['weak', 'mid'].includes(level(map[id]))).sort((a, b) => low(map[a]) - low(map[b]));
}
