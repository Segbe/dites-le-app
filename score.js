// How close is what the learner said (as heard by the speech recogniser) to
// the target word or sentence? Pure functions, no DOM: used by "Say it"
// (sayit.js), the dictation (speech.js) and the tests.
//
// The recogniser writes what it understood, so a word said well comes back
// spelt right. The comparison is fair to spoken English:
//  • "I'm" = "I am", "gonna" = "going to", "can't" = "cannot";
//  • "6" = "six", "10%" = "ten percent";
//  • homophones count as right: "our" for "hour", "too" for "two";
//  • a near miss gets part of the credit: "sheep" for "ship", "sink" for "think".

const LONG = [
  [/\bgonna\b/g, 'going to'], [/\bwanna\b/g, 'want to'], [/\bgotta\b/g, 'got to'], [/\bkinda\b/g, 'kind of'],
  [/\boutta\b/g, 'out of'], [/\blemme\b/g, 'let me'], [/\bgimme\b/g, 'give me'], [/\bdunno\b/g, "don't know"],
  [/\bwhatcha\b/g, 'what are you'], [/\bd'you\b/g, 'do you'], [/\bya\b/g, 'you'], [/\bok\b/g, 'okay'],
  [/\bcan't\b/g, 'cannot'], [/\bwon't\b/g, 'will not'], [/\bshan't\b/g, 'shall not'], [/\blet's\b/g, 'let us'],
  [/n't\b/g, ' not'], [/'m\b/g, ' am'], [/'re\b/g, ' are'], [/'ve\b/g, ' have'], [/'ll\b/g, ' will'], [/'d\b/g, ' would'],
  [/\b(it|that|what|where|there|he|she|who|here|how)'s\b/g, '$1 is'], [/\bcan not\b/g, 'cannot'], [/\bi have got to\b/g, 'i got to'],
];

const UNITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
/** 0–999,999 in words ("21" → "twenty one"); other numbers stay as digits. */
export function numberWords(n) {
  if (!Number.isInteger(n) || n < 0 || n > 999999) return String(n);
  if (n < 20) return UNITS[n];
  if (n < 100) return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${UNITS[n % 10]}` : ''}`;
  if (n < 1000) return `${UNITS[Math.floor(n / 100)]} hundred${n % 100 ? ` ${numberWords(n % 100)}` : ''}`;
  // 1990 → "nineteen ninety", 2005 → "two thousand five"
  if (n >= 1100 && n < 2000 && n % 100) return `${numberWords(Math.floor(n / 100))} ${numberWords(n % 100)}`;
  return `${numberWords(Math.floor(n / 1000))} thousand${n % 1000 ? ` ${numberWords(n % 1000)}` : ''}`;
}

/** Words in a comparable form: lower case, no punctuation, contractions and digits spelt out. */
export function norm(s) {
  let t = ` ${String(s).toLowerCase().replace(/[’‘`]/g, "'")
    .replace(/(\d),(\d{3})/g, '$1$2').replace(/(\d)\s?k\b/g, '$1000')
    .replace(/£\s?(\d+)/g, '$1 pounds').replace(/\$\s?(\d+)/g, '$1 dollars').replace(/€\s?(\d+)/g, '$1 euros')
    .replace(/(\d+)\s?%/g, '$1 percent')
    .replace(/(\d+)(st|nd|rd|th)\b/g, '$1')
    .replace(/\d+/g, (d) => ` ${numberWords(Number(d))} `)
    .replace(/[^a-z' ]+/g, ' ')} `;
  for (const [re, by] of LONG) t = t.replace(re, by);
  return t.replace(/'/g, '').split(/\s+/).filter(Boolean);
}

// Words that sound the same: hearing one for the other is not a mistake.
const HOMOPHONES = [
  'to too two', 'there their theyre', 'for four fore', 'right write rite', 'hear here', 'see sea', 'know no',
  'new knew', 'by buy bye', 'one won', 'eight ate', 'our hour', 'which witch', 'weather whether', 'wear where',
  'i eye', 'be bee', 'meet meat', 'week weak', 'son sun', 'flour flower', 'through threw', 'whole hole',
  'piece peace', 'mail male', 'sale sail', 'tale tail', 'wait weight', 'way weigh', 'pair pear', 'plane plain',
  'road rode', 'red read', 'blue blew', 'knight night', 'knot not', 'knows nose', 'its its', 'wood would',
  'allowed aloud', 'aisle isle', 'bear bare', 'brake break', 'cell sell', 'dear deer', 'fair fare', 'flu flew',
  'grown groan', 'heal heel', 'higher hire', 'hole whole', 'main mane', 'pause paws', 'rain reign', 'sight site',
  'some sum', 'stair stare', 'steal steel', 'tea tee', 'toe tow', 'whine wine', 'won one', 'yolk yoke',
  'okay ok', 'mr mister', 'mrs missus', 'colour color', 'favourite favorite', 'centre center', 'grey gray',
  'theatre theater', 'travelling traveling', 'realise realize', 'organise organize', 'practise practice',
];
const SAME = new Map();
for (const group of HOMOPHONES) {
  const ws = group.split(' ');
  for (const w of ws) SAME.set(w, new Set([...(SAME.get(w) || []), ...ws]));
}
const sounds = (a, b) => a === b || Boolean(SAME.get(a)?.has(b));

function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return d[a.length][b.length];
}

/** Spelling folded towards sound, so that near misses compare fairly. */
const soundKey = (w) => w.replace(/^kn/, 'n').replace(/^wr/, 'r').replace(/ph/g, 'f').replace(/ck/g, 'k')
  .replace(/ee|ea|ie/g, 'i').replace(/oo|ou/g, 'u').replace(/([a-z])\1/g, '$1').replace(/e$/, '');

/** 0..1: how close two words are (1 = same word or homophone). */
export function wordCredit(target, heard) {
  if (sounds(target, heard)) return 1;
  const a = soundKey(target);
  const b = soundKey(heard);
  const close = 1 - lev(a, b) / Math.max(a.length, b.length, 1);
  // A different word is never full marks: at most 0.7, nothing below 0.35 closeness.
  return close < 0.35 ? 0 : Math.round(close * 0.7 * 100) / 100;
}

/** Credit for a target word heard as k words in a row (spelling glued, a bit less than a clean word). */
function joined(word, hw, j, k) {
  if (word.length < 5) return 0;
  return Math.round(wordCredit(word, hw.slice(j, j + k).join('')) * 0.9 * 100) / 100;
}

/**
 * Align the heard words with the target words (weighted edit distance) and
 * score them. Returns { score 0–100, words: [{ w, heard, credit }], extra }.
 */
export function scoreSpeech(target, heardText) {
  const t = norm(target);
  const hw = norm(heardText);
  if (!t.length) return { score: 0, words: [], extra: hw.length };
  // cost[i][j]: best cost aligning t[i..] with hw[j..]
  const n = t.length;
  const m = hw.length;
  const cost = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  const MISS = 1;
  const EXTRA = 0.35;
  for (let i = n; i >= 0; i--) {
    for (let j = m; j >= 0; j--) {
      if (i === n && j === m) continue;
      let best = Infinity;
      if (i < n) best = Math.min(best, MISS + cost[i + 1][j]);
      if (j < m) best = Math.min(best, EXTRA + cost[i][j + 1]);
      if (i < n && j < m) best = Math.min(best, 1 - wordCredit(t[i], hw[j]) + cost[i + 1][j + 1]);
      // One long word heard as two or three: "comfortable" → "come for table".
      for (let k = 2; k <= 3 && i < n && j + k <= m; k++) best = Math.min(best, 1 - joined(t[i], hw, j, k) + cost[i + 1][j + k]);
      cost[i][j] = best;
    }
  }
  // Walk the cheapest path again to say what happened to each target word.
  const words = [];
  let extra = 0;
  const eq = (x, y) => Math.abs(x - y) < 1e-9;
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    const here = cost[i][j];
    if (i < n && j < m && eq(here, 1 - wordCredit(t[i], hw[j]) + cost[i + 1][j + 1])) {
      words.push({ w: t[i], heard: hw[j], credit: wordCredit(t[i], hw[j]) });
      i += 1; j += 1;
      continue;
    }
    const k = [2, 3].find((x) => i < n && j + x <= m && eq(here, 1 - joined(t[i], hw, j, x) + cost[i + 1][j + x]));
    if (k) {
      words.push({ w: t[i], heard: hw.slice(j, j + k).join(' '), credit: joined(t[i], hw, j, k) });
      i += 1; j += k;
    } else if (i < n && eq(here, MISS + cost[i + 1][j])) {
      words.push({ w: t[i], heard: null, credit: 0 });
      i += 1;
    } else {
      extra += 1;
      j += 1;
    }
  }
  const got = words.reduce((s, x) => s + x.credit, 0);
  // Extra words cost a little: "the the cat" for "the cat" is not perfect.
  const raw = (got - extra * 0.25) / n;
  return { score: Math.max(0, Math.min(100, Math.round(raw * 100))), words, extra };
}

/** The short word shown in the button. */
export function verdict(score) {
  if (score >= 90) return 'Excellent';
  if (score >= 75) return 'Great';
  if (score >= 60) return 'Good';
  if (score >= 40) return 'Almost';
  return 'Retry';
}
