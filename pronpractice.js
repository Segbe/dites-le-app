// Pronunciation exercises (module "Prononciation", ?ex=…), for the sounds and
// habits that trip up French speakers. Words are played with a human
// recording; the next question's word is fetched while you answer the current one.
//  • paires: hear one word of a minimal pair (ship / sheep), pick it.
//  • accent: tap the stressed syllable (PHOtograph, phoTOgrapher).
//  • muettes: tap the silent letter (Knife, isLand).
import { get } from './settings.js';
import { h, live, stepDone, WHOLE } from './dom.js';
import { freshFirst, markSeen } from './seen.js';
import { withSayIt } from './sayit.js';
import { phraseButton } from './sentences.js';
import { api } from './api.js';

const STORE = 'dl.pron.v1';

// Minimal pairs: two words that differ by one sound.
export const PAIRS = [
  { sound: 'ɪ / iː', tip: '« i » court et relâché (ship), presque « é », contre « i » long et tendu (sheep), en souriant.',
    pairs: [['ship', 'sheep'], ['live', 'leave'], ['sit', 'seat'], ['fill', 'feel'], ['bit', 'beat'], ['still', 'steal']] },
  { sound: 'ʊ / uː', tip: '« ou » court et relâché (full) contre « ou » long, lèvres arrondies (fool).',
    pairs: [['full', 'fool'], ['pull', 'pool']] },
  { sound: 'æ / ʌ', tip: '« a » très ouvert, entre « a » et « è » (cat), contre un « a » bref et central, presque « eu » (cut).',
    pairs: [['cat', 'cut'], ['hat', 'hut'], ['bag', 'bug'], ['ran', 'run'], ['cap', 'cup'], ['match', 'much']] },
  { sound: 'æ / e', tip: '« a » très ouvert (bad) contre « è » (bed) : ouvrez plus la bouche pour /æ/.',
    pairs: [['bad', 'bed'], ['man', 'men'], ['sad', 'said'], ['pan', 'pen'], ['sat', 'set']] },
  { sound: 'θ / s', tip: '« th » sourd : la langue entre les dents (think), pas derrière (sink).',
    pairs: [['think', 'sink'], ['thick', 'sick'], ['thing', 'sing'], ['mouth', 'mouse'], ['path', 'pass']] },
  { sound: 'θ / f', tip: '« th » : la langue entre les dents (three), pas la lèvre sur les dents (free).',
    pairs: [['three', 'free'], ['thought', 'fought'], ['thin', 'fin'], ['death', 'deaf']] },
  { sound: 'ð / d', tip: '« th » sonore : la langue entre les dents qui vibre (then), pas un « d » (den).',
    pairs: [['then', 'den'], ['they', 'day'], ['breathe', 'breeze']] },
  { sound: 'h / sans h', tip: 'Le h anglais se souffle, comme de la buée sur une vitre (hair). Sans lui : air.',
    pairs: [['hair', 'air'], ['hand', 'and'], ['heat', 'eat'], ['hill', 'ill'], ['hate', 'eight'], ['hear', 'ear']] },
  { sound: 'r / l', tip: 'Le « r » anglais : la langue recourbée ne touche rien (right). Le « l » : la langue touche le palais (light).',
    pairs: [['right', 'light'], ['rice', 'lice'], ['fry', 'fly'], ['rock', 'lock'], ['road', 'load']] },
  { sound: 'v / w', tip: '« v » : dents sur la lèvre (vest). « w » : lèvres arrondies comme pour « ou » (west).',
    pairs: [['vest', 'west'], ['vine', 'wine'], ['verse', 'worse']] },
  { sound: 'ɜː / ɔː', tip: 'La voyelle de « bird » (lèvres détendues, « eu » long) contre celle de « board » (lèvres arrondies, « o » long).',
    pairs: [['work', 'walk'], ['word', 'ward'], ['bird', 'board'], ['shirt', 'short'], ['firm', 'form']] },
  { sound: 'ɒ / əʊ', tip: '« o » court et ouvert (not) contre la diphtongue « eu-ou » (note).',
    pairs: [['cot', 'coat'], ['not', 'note'], ['got', 'goat'], ['rod', 'road']] },
  { sound: 'consonne finale', tip: 'Une consonne finale sonore (bad) allonge la voyelle d’avant ; une sourde (bat) la raccourcit.',
    pairs: [['bat', 'bad'], ['cap', 'cab'], ['back', 'bag'], ['rope', 'robe']] },
];

// Word stress: syllables, index of the stressed one.
export const STRESS = [
  { w: 'photograph', syl: ['pho', 'to', 'graph'], i: 0 },
  { w: 'photographer', syl: ['pho', 'to', 'gra', 'pher'], i: 1 },
  { w: 'photographic', syl: ['pho', 'to', 'gra', 'phic'], i: 2 },
  { w: 'hotel', syl: ['ho', 'tel'], i: 1 },
  { w: 'comfortable', syl: ['com', 'for', 'ta', 'ble'], i: 0 },
  { w: 'vegetable', syl: ['ve', 'ge', 'ta', 'ble'], i: 0 },
  { w: 'develop', syl: ['de', 've', 'lop'], i: 1 },
  { w: 'economy', syl: ['e', 'co', 'no', 'my'], i: 1 },
  { w: 'economic', syl: ['e', 'co', 'no', 'mic'], i: 2 },
  { w: 'information', syl: ['in', 'for', 'ma', 'tion'], i: 2 },
  { w: 'computer', syl: ['com', 'pu', 'ter'], i: 1 },
  { w: 'chocolate', syl: ['cho', 'co', 'late'], i: 0 },
  { w: 'interesting', syl: ['in', 'te', 'res', 'ting'], i: 0 },
  { w: 'banana', syl: ['ba', 'na', 'na'], i: 1 },
  { w: 'tomato', syl: ['to', 'ma', 'to'], i: 1 },
  { w: 'museum', syl: ['mu', 'se', 'um'], i: 1 },
  { w: 'event', syl: ['e', 'vent'], i: 1 },
  { w: 'police', syl: ['po', 'lice'], i: 1 },
  { w: 'business', syl: ['busi', 'ness'], i: 0 },
  { w: 'record', label: 'a record (un enregistrement)', syl: ['re', 'cord'], i: 0 },
  { w: 'record', label: 'to record (enregistrer)', syl: ['re', 'cord'], i: 1, say: 'to record' },
  { w: 'present', label: 'a present (un cadeau)', syl: ['pre', 'sent'], i: 0 },
  { w: 'present', label: 'to present (présenter)', syl: ['pre', 'sent'], i: 1, say: 'to present' },
  { w: 'desert', label: 'a desert (un désert)', syl: ['de', 'sert'], i: 0 },
  { w: 'horizon', syl: ['ho', 'ri', 'zon'], i: 1 },
  { w: 'university', syl: ['u', 'ni', 'ver', 'si', 'ty'], i: 2 },
  { w: 'calendar', syl: ['ca', 'len', 'dar'], i: 0 },
  { w: 'character', syl: ['cha', 'rac', 'ter'], i: 0 },
  { w: 'environment', syl: ['en', 'vi', 'ron', 'ment'], i: 1 },
  { w: 'family', syl: ['fa', 'mi', 'ly'], i: 0 },
  { w: 'important', syl: ['im', 'por', 'tant'], i: 1 },
  { w: 'beautiful', syl: ['beau', 'ti', 'ful'], i: 0 },
  { w: 'together', syl: ['to', 'ge', 'ther'], i: 1 },
  { w: 'understand', syl: ['un', 'der', 'stand'], i: 2 },
  { w: 'international', syl: ['in', 'ter', 'na', 'tio', 'nal'], i: 2 },
  { w: 'potato', syl: ['po', 'ta', 'to'], i: 1 },
  { w: 'restaurant', syl: ['res', 'tau', 'rant'], i: 0 },
  { w: 'difficult', syl: ['dif', 'fi', 'cult'], i: 0 },
  { w: 'technology', syl: ['tech', 'no', 'lo', 'gy'], i: 1 },
  { w: 'politics', syl: ['po', 'li', 'tics'], i: 0 },
  { w: 'political', syl: ['po', 'li', 'ti', 'cal'], i: 1 },
  { w: 'category', syl: ['ca', 'te', 'go', 'ry'], i: 0 },
  { w: 'success', syl: ['suc', 'cess'], i: 1 },
];

// Silent letters: the word and the position(s) of the silent letter(s).
export const SILENT = [
  ['knife', [0]], ['knee', [0]], ['know', [0]], ['knock', [0]], ['write', [0]], ['wrong', [0]], ['wrist', [0]],
  ['island', [1]], ['listen', [3]], ['castle', [3]], ['whistle', [4]], ['fasten', [3]], ['Christmas', [5]],
  ['half', [2]], ['walk', [2]], ['talk', [2]], ['calm', [2]], ['salmon', [2]], ['could', [3]], ['should', [4]], ['would', [3]],
  ['climb', [4]], ['comb', [3]], ['thumb', [4]], ['doubt', [3]], ['debt', [2]],
  ['hour', [0]], ['honest', [0]], ['receipt', [5]], ['psychology', [0]], ['sign', [2]], ['foreign', [5]],
  ['autumn', [5]], ['column', [5]], ['answer', [3]], ['sword', [1]], ['handsome', [3]], ['muscle', [3]],
  ['scissors', [1]], ['guitar', [1]], ['build', [1]], ['guest', [1]], ['Wednesday', [2]], ['knight', [0, 3, 4]],
];

/** How many questions each exercise has. */
export const sizeOf = (kind) => (kind === 'paires' ? PAIRS.reduce((n, g) => n + g.pairs.length, 0) : kind === 'accent' ? STRESS.length : SILENT.length);
export const KINDS = {
  paires: { title: 'Listen and choose', desc: 'Ship or sheep? Think or sink? Hear the difference between two almost identical words.' },
  accent: { title: 'Where is the stress?', desc: 'PHOtograph, phoTOgrapher: tap the stressed syllable.' },
  muettes: { title: 'Silent letters', desc: 'Knife, island, Wednesday: tap the letter you don’t say.' },
};

const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

function loadBest() { try { return JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch { return {}; } }
function saveBest(kind, score) {
  try { const b = loadBest(); b[kind] = Math.max(b[kind] || 0, score); localStorage.setItem(STORE, JSON.stringify(b)); } catch { /* private mode */ }
}

// ------------------------------------------------------------------ audio
/** Fetch a word (and start loading its recording) before it is needed. */
function prefetchWord(word) {
  api.word(word).then((r) => {
    const a = r.ok ? r.data?.audio?.[0] : null;
    const url = a ? api.audioSources(a)[0] : null;
    if (url) { const el = new Audio(); el.preload = 'auto'; el.src = url; }
  }).catch(() => {});
}

/** Phonetic transcription of a word, if the dictionary has one. */
async function ipaOf(word) {
  try {
    const r = await api.word(word);
    const p = r.ok ? (r.data.ipa.find((x) => x.accent === 'uk') || r.data.ipa[0]) : null;
    return p ? `/${p.text}/` : '';
  } catch { return ''; }
}

// ---------------------------------------------------------------- questions
/** What identifies a question in the record of what was met (seen.js). */
const idOf = (q) => q.pair?.join('/') || q.label || q.w;
function makeRun(kind) {
  if (kind === 'paires') {
    const all = PAIRS.flatMap((g) => g.pairs.map((p) => ({ g, p })));
    return freshFirst(all, 'pron', kind, ({ p }) => p.join('/')).slice(0, get('round')).map(({ g, p }) => ({ g, pair: p, target: p[Math.round(Math.random())] }));
  }
  if (kind === 'accent') return freshFirst(STRESS, 'pron', kind, idOf).slice(0, get('round'));
  return freshFirst(SILENT, 'pron', kind, ([w]) => w).slice(0, get('round')).map(([w, idx]) => ({ w, idx }));
}

const wordOf = (kind, q) => (kind === 'paires' ? q.target : q.w);

let ctx = null; // { playWord(word, btn), openWord(word) }

function listen(word, label, { practice = true } = {}) {
  const b = h('button', { type: 'button', class: 'form-btn', 'aria-label': `Listen: « ${word} »` }, h('span', { class: 'mini-ic', 'aria-hidden': 'true' }), label);
  b.addEventListener('click', () => ctx.playWord(word, b));
  // "Say it" too, except on the question itself (its score would give the answer away).
  return practice ? withSayIt(b, word) : b;
}

function wordLink(word) {
  const b = h('button', { type: 'button', class: 'link-btn' }, `« ${word} » dans le dictionnaire →`);
  b.addEventListener('click', () => ctx.openWord(word));
  return b;
}

function question(kind, run, done) {
  const q = run.items[run.i];
  const out = h('div', { class: 'feedback', 'aria-live': 'polite' });
  const card = h('section', { class: 'quiz card' });
  const finish = (ok, extra) => {
    run.done++;
    markSeen('pron', kind, idOf(q));
    if (ok) run.score++; else run.wrong.push(q);
    const last = run.i >= run.items.length - 1;
    const next = h('button', { type: 'button', class: 'primary' }, last ? 'See your score' : 'Next →');
    next.addEventListener('click', () => { run.i++; done(); });
    out.replaceChildren(h('p', { class: ok ? 'good' : 'bad' }, ok ? 'Well done!' : 'Not quite.'), ...extra.filter(Boolean), next);
    card.parentElement?.querySelector('.pbar')?.replaceWith(progressBar(run));
    next.focus({ preventScroll: true });
  };

  if (kind === 'paires') {
    const play = listen(q.target, 'Listen', { practice: false });
    play.classList.add('big-play');
    const opts = shuffle([...q.pair]).map((w) => {
      const b = h('button', { type: 'button', class: 'opt pairopt', lang: 'en' }, w);
      b.addEventListener('click', async () => {
        if (run.answered) return;
        run.answered = true;
        for (const x of card.querySelectorAll('.pairopt')) {
          x.disabled = true;
          if (x.textContent === q.target) x.classList.add('right'); else if (x === b) x.classList.add('wrong');
        }
        const rows = q.pair.map((w2) => {
          const ipa = h('span', { class: 'ipa-note' });
          ipaOf(w2).then((t) => { ipa.textContent = t; });
          return h('p', { class: 'row pairrow' }, listen(w2, w2), ipa, w2 === q.target ? h('span', { class: 'note' }, '← the word you heard') : null);
        });
        finish(w === q.target, [...rows, h('p', { class: 'itip' }, h('strong', {}, `${q.g.sound} : `), q.g.tip)]);
      });
      return b;
    });
    card.append(h('p', { class: 'note' }, 'Listen, then pick the word you heard. Play it as many times as you like.'),
      h('div', { class: 'row' }, play), h('div', { class: 'opts two' }, opts), out);
    // Play the word right away (browsers allow it once the page has been used).
    if (get('autoplay')) setTimeout(() => play.click(), 150);
  } else if (kind === 'accent') {
    const sylBtns = q.syl.map((s, i) => {
      const b = h('button', { type: 'button', class: 'syl', lang: 'en' }, s);
      b.addEventListener('click', () => {
        if (run.answered) return;
        run.answered = true;
        sylBtns.forEach((x, j) => { x.disabled = true; if (j === q.i) x.classList.add('right'); else if (x === b) x.classList.add('wrong'); });
        const shown = q.syl.map((s2, j) => (j === q.i ? s2.toUpperCase() : s2)).join('·');
        finish(i === q.i, [
          // Verbs: heard in a sentence, since "record" alone is the noun.
          h('p', { class: 'row' }, q.say ? phraseButton(q.say) : listen(q.w, 'Listen'), h('span', { class: 'stress', lang: 'en' }, shown)),
          q.i === q.syl.length - 1 ? null : h('p', { class: 'itip' }, 'En français, l’accent tombe sur la dernière syllabe ; en anglais, il est souvent ailleurs, et la voyelle non accentuée s’affaiblit en /ə/.'),
          q.label ? h('p', { class: 'itip' }, 'Même orthographe, accent différent : sur la 1re syllabe pour le nom, la 2e pour le verbe.') : null,
          q.say ? null : wordLink(q.w),
        ]);
      });
      return b;
    });
    card.append(h('p', { class: 'note' }, 'Tap the stressed syllable (the strongest one).'),
      h('p', { class: 'qbig', lang: 'en' }, q.label || q.w),
      h('div', { class: 'syls' }, sylBtns), out);
  } else {
    const letters = [...q.w].map((ch, i) => {
      const b = h('button', { type: 'button', class: 'syl letter', lang: 'en' }, ch);
      b.addEventListener('click', () => {
        if (run.answered) return;
        run.answered = true;
        letters.forEach((x, j) => { x.disabled = true; if (q.idx.includes(j)) x.classList.add('right', 'mute'); else if (x === b) x.classList.add('wrong'); });
        finish(q.idx.includes(i), [
          h('p', { class: 'row' }, listen(q.w, 'Listen')),
          q.idx.length > 1 ? h('p', { class: 'itip' }, `Ici, ${q.idx.length} lettres sont muettes.`) : null,
          wordLink(q.w),
        ]);
      });
      return b;
    });
    card.append(h('p', { class: 'note' }, 'Tap the letter you don’t pronounce.'),
      h('div', { class: 'syls letters' }, letters), out);
  }
  // Fetch the next word while this one is answered.
  const nextQ = run.items[run.i + 1];
  if (nextQ && !nextQ.say) prefetchWord(wordOf(kind, nextQ));
  return card;
}

function progressBar(run) {
  const pct = Math.round((run.done / run.items.length) * 100);
  const fill = h('span', { class: 'pfill' });
  fill.style.width = `${pct}%`;
  return h('div', { class: 'pbar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(run.items.length), 'aria-valuenow': String(run.done) },
    fill, h('span', { class: 'plabel' }, `${run.done} / ${run.items.length} · ${run.score} right`));
}

/** The exercises menu (pronunciation home page). */
export function pronMenu(onPick) {
  const best = loadBest();
  return h('section', { class: 'pmenu' },
    h('h2', {}, 'Pronunciation practice'),
    h('p', { class: 'note' }, 'Three exercises of ', live(() => String(get('round'))), ' questions on the traps French speakers fall into, with real voices.'),
    h('a', { href: '?m=atelier&s=sounds', class: 'slink' }, h('span', { class: 'ssym', 'aria-hidden': 'true' }, 'θ'), h('span', {}, h('strong', {}, 'Les sons, un par un'), h('span', {}, '20 leçons : voir la bouche, entendre, dire. Et votre carte des sons.')), h('span', { 'aria-hidden': 'true' }, '→')),
    h('div', { class: 'choices' }, Object.entries(KINDS).map(([k, m]) => {
      const b = h('button', { type: 'button', class: 'choice' }, h('strong', {}, m.title), h('span', {}, m.desc),
        best[k] ? h('span', { class: 'note' }, `Best score: ${best[k]} / 10`) : null);
      b.addEventListener('click', () => onPick(k));
      return b;
    })));
}

/** Run an exercise inside `root`. */
export function mountPronPractice(root, kind, context) {
  ctx = context;
  if (!KINDS[kind]) kind = 'paires';
  const run = { items: makeRun(kind), i: 0, score: 0, done: 0, wrong: [], answered: false };
  prefetchWord(wordOf(kind, run.items[0]));
  const head = () => h('div', { class: 'vhead' },
    h('button', { type: 'button', class: 'link-btn', onclick: () => context.back() }, '← All exercises'),
    h('h1', { class: 'vtitle small' }, KINDS[kind].title));
  const render = () => {
    run.answered = false;
    if (run.i >= run.items.length) {
      saveBest(kind, run.score);
      stepDone('pron', WHOLE);
      const again = h('button', { type: 'button', class: 'primary' }, 'Try again');
      again.addEventListener('click', () => mountPronPractice(root, kind, context));
      const other = h('button', { type: 'button', class: 'ghost', onclick: () => context.back() }, 'Another exercise');
      const wrongWords = run.wrong.map((q) => (kind === 'paires' ? q.pair.join(' / ') : q.label || q.w));
      root.replaceChildren(head(), h('section', { class: 'card result' },
        h('p', { class: 'big-score' }, `${run.score} / ${run.items.length}`),
        h('p', {}, run.score === 10 ? 'Perfect!' : run.score >= 7 ? 'Very good, keep going!' : 'Keep going: your ear improves the more you listen.'),
        wrongWords.length ? h('p', { class: 'note' }, 'To review: ', wrongWords.map((w, i) => [i ? ', ' : '', h('strong', { lang: 'en' }, w)])) : null,
        h('div', { class: 'row' }, again, other)));
      return;
    }
    root.replaceChildren(head(), progressBar(run), question(kind, run, render));
  };
  render();
}
