// The mini quiz at the end of a word's page: a few questions made on the spot
// from what the page shows, an explanation after each, then where to go on
// (links.json, made by scripts/build-links.js). Nothing is stored or sent.
import { h } from './dom.js';
import { api } from './api.js';
import { english, sameFile, fold } from './french.js';
import { loadSentences, sayButton } from './sentences.js';
import { sayIt, canRecognise } from './sayit.js';
import { shuffle, esc } from './bank.js';

const CHOICES = 4;
const WELL = 75; // out of 100: « Great », said well enough to count
const VOWELS = /(aɪ|eɪ|ɔɪ|aʊ|oʊ|əʊ|ɪə|eə|ʊə|ɑː|ɔː|ɜː|iː|uː|[aeiouæɑɒɔəɛɜɪʊʌɝɚɐy])/g;
const ORDER = ['1st', '2nd', '3rd', '4th', '5th', '6th'];
const ORDRE = ['première', 'deuxième', 'troisième', 'quatrième', 'cinquième', 'sixième'];

/** Syllables of a transcription, and the stressed one (1 = the first; 0: none marked). */
export function stressOf(ipa) {
  const at = ipa.indexOf('ˈ');
  const all = [...ipa.matchAll(VOWELS)];
  return { total: all.length, stressed: at < 0 || all.length < 2 ? 0 : Math.min(all.length, all.filter((m) => m.index < at).length + 1) };
}

/** The sentence with the word hidden, or null if it isn't there exactly once. */
export function gapOf(sentence, word) {
  const parts = sentence.split(new RegExp(`\\b${esc(word)}\\b`, 'i'));
  return parts.length === 2 ? parts : null;
}

/**
 * Where to go on. links: [[address, workshop, title]…] for this word;
 * lesson: { id, sound } of its hardest sound, or null; missed: kinds of
 * questions missed. The first is the best one.
 */
export function advice({ word, links = [], lesson = null, missed = [] }) {
  const stress = { url: '?ex=accent', what: 'Prononciation', title: 'Where is the stress?', why: 'Pour entendre où tombe l’accent, sur d’autres mots.' };
  const silent = { url: '?ex=muettes', what: 'Prononciation', title: 'Silent letters', why: 'Pour repérer les lettres qu’on écrit sans les dire.' };
  const sound = lesson && { url: `?m=atelier&s=sounds&l=${lesson.id}`, what: 'Les sons', title: `Le son ${lesson.sound}`, why: `Il est dans « ${word} », et il piège les francophones.` };
  const topics = links.map(([url, what, title]) => ({ url, what, title, why: `On y travaille « ${word} ».` }));
  const heard = missed.includes('stress') ? [stress, sound] : missed.includes('syllables') ? [silent, sound] : missed.includes('say') ? [sound, stress] : [];
  const list = [...heard, ...topics, sound, { url: '?ex=paires', what: 'Prononciation', title: 'Listen and choose', why: 'Dix mots presque identiques à distinguer.' }].filter(Boolean);
  return list.filter((x, i) => list.findIndex((y) => y.url === x.url) === i).slice(0, 3);
}

let links = null;
function linksOf(word, also) {
  links ??= fetch('links.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).catch(() => { links = null; return { to: [], w: {} }; });
  return links.then((d) => [word, ...also].map((x) => x.toLowerCase()).flatMap((x) => (Object.hasOwn(d.w, x) ? d.w[x] : [])).filter((x, i, l) => l.indexOf(x) === i).map((i) => d.to[i]));
}

/** Words written a bit like this one, the same part of speech if possible, another meaning: [{ w, f: [French words] }]. */
async function alike(word, pos, n) {
  const low = word.toLowerCase();
  const mine = (await english(low))?.f || [];
  const taken = new Set(mine.flatMap(([, l]) => l).map(fold));
  // The everyday ones first (the box's own suggestions), then any other of the same file.
  const usual = (await Promise.all([low.slice(0, 3), low.slice(0, 2), low[0]].map((p) => api.suggest(p).catch(() => [])))).flat();
  const rest = (await sameFile(low)).filter((w) => Math.abs(w.length - low.length) < 4).sort((a, b) => a.length - b.length);
  const out = [];
  const words = [...new Set([...usual, ...rest])];
  for (const [w, same] of [...words.map((x) => [x, true]), ...words.map((x) => [x, false])]) {
    if (out.length >= n) break;
    if (!/^[a-z]{3,}$/.test(w) || w.startsWith(low.slice(0, 5)) || low.startsWith(w)) continue; // vegetables, vegetal
    const f = (await english(w).catch(() => null))?.f?.find(([p]) => !same || p === pos)?.[1];
    if (!f || out.some((x) => x.w === w) || f.some((x) => taken.has(fold(x)))) continue;
    for (const x of f) taken.add(fold(x));
    out.push({ w, f });
  }
  return out;
}
const listen = (word, playWord) => {
  const b = h('button', { type: 'button', class: 'form-btn', 'aria-label': `Listen: « ${word} »` }, h('span', { class: 'mini-ic', 'aria-hidden': 'true' }), 'Listen');
  b.addEventListener('click', () => playWord(word, b));
  return b;
};
const enw = (w) => h('b', { lang: 'en' }, w);

/** The questions this word allows: { kind, ask, body, options: [text], right, why: nodes }. */
async function questions({ word, ipa, playWord, also = [] }) {
  const own = await english(word).catch(() => null);
  const base = own?.f ? word : also[0]; // « walked »: the meaning of « walk »
  const known = own?.f ? own : base ? await english(base).catch(() => null) : null;
  const pos = known?.f?.[0][0];
  const near = pos ? await alike(base, pos, CHOICES - 1).catch(() => []) : [];
  const out = [];
  if (near.length === CHOICES - 1) {
    const fr = (f) => f.slice(0, 2).join(', ');
    const right = fr(known.f[0][1]);
    out.push({ kind: 'meaning', ask: ['What does ', enw(word), ' mean?'], lang: 'fr', options: [right, ...near.map((x) => fr(x.f))], right, why: [enw(word), ` : ${known.f.map(([, l]) => l.slice(0, 3).join(', ')).join(' ; ')}.`] });
  }
  const s = ipa ? stressOf(ipa) : { total: 0 };
  if (s.stressed && s.total <= ORDER.length) {
    out.push({ kind: 'stress', ask: ['Listen. Where is the stress in ', enw(word), '?'], body: [listen(word, playWord)], lang: 'en',
      options: ORDER.slice(0, s.total).map((x) => `${x} syllable`), right: `${ORDER[s.stressed - 1]} syllable`, keep: true,
      why: [h('span', { class: 'ipa' }, `/${ipa}/`), ` : ${s.total} syllabes, et la ${ORDRE[s.stressed - 1]} est plus forte, plus longue et plus aiguë. Le signe ˈ est juste devant.`] });
  } else if (s.total === 1 && (word.match(/[aeiouy]+/gi) || []).length > 1) { // « walked », « clothes »
    out.push({ kind: 'syllables', ask: ['Listen. How many syllables are there in ', enw(word), '?'], body: [listen(word, playWord)], lang: 'en', options: ['1', '2', '3'], right: '1', keep: true,
      why: [h('span', { class: 'ipa' }, `/${ipa}/`), ' : une seule syllabe, même si l’écriture en montre plus. N’ajoutez pas de voyelle à la fin.'] });
  }
  if (near.length === CHOICES - 1 && base === word) {
    const { human } = await loadSentences([word]).catch(() => ({ human: [] }));
    const it = shuffle(human.filter((x) => x.fr && gapOf(x.en, word) && x.en.split(' ').length > 3))[0];
    if (it) {
      const [a, b] = gapOf(it.en, word);
      // « Vegetables are… »: the first letter would give it away, or look wrong.
      const cap = (w) => (a.trim() ? w : w[0].toUpperCase() + w.slice(1));
      out.push({ kind: 'gap', ask: ['Complete the sentence.'], body: [h('p', { class: 'qsentence', lang: 'en' }, a, h('span', { class: 'blank', 'aria-label': 'missing word' }, '_____'), b), h('p', { class: 'note' }, it.fr)],
        lang: 'en', options: [word, ...near.map((x) => x.w)].map(cap), right: cap(word), why: [h('span', { lang: 'en' }, a, h('b', {}, cap(word)), b), ' ', sayButton(it.en)] });
    }
  }
  if (out.length && canRecognise()) out.push({ kind: 'say', ask: ['Your turn: say ', enw(word), '.'], say: true });
  return out;
}

/**
 * The quiz of a word, or null when there isn't enough to ask.
 * ctx: { ipa, lesson, also: [other spellings or the base form], playWord, go(url) }
 */
export async function wordQuiz(word, ctx) {
  const [qs, places] = await Promise.all([questions({ word, ...ctx }), linksOf(word, ctx.also || [])]);
  if (qs.filter((q) => !q.say).length < 2) return null;
  const box = h('section', { class: 'card quiz wquiz' });
  const title = () => h('h2', {}, 'Mini quiz');
  let i = 0;
  let good = 0;
  let asked = 0;
  let missed = [];
  const next = (label, main = true) => h('button', { type: 'button', class: main ? 'primary' : 'ghost', onclick: () => { i++; if (i < qs.length) step(true); else finish(); } }, label);

  function step(move = false) {
    const q = qs[i];
    const after = h('div', { class: 'gafter', hidden: true, 'aria-live': 'polite' });
    const end = (ok, ...more) => {
      asked++;
      if (ok) good++; else missed.push(q.kind);
      after.replaceChildren(h('p', { class: ok ? 'good' : 'bad' }, ok ? 'Right!' : 'Not quite.'), ...more, h('div', { class: 'row' }, next(i + 1 < qs.length ? 'Next →' : 'Finish')));
      after.hidden = false;
      after.querySelector('.primary').focus({ preventScroll: true });
      after.scrollIntoView({ block: 'nearest' });
    };
    const head = [title(), h('p', { class: 'note' }, `${i + 1} / ${qs.length}`), h('p', { class: 'fq' }, q.ask)];
    if (q.say) {
      const mic = sayIt(word);
      mic.classList.add('big');
      const row = h('div', { class: 'row' }, listen(word, ctx.playWord), mic, next('Skip', false));
      let done = false;
      mic.addEventListener('dl:said', (e) => {
        if (done) return;
        done = true;
        const ok = e.detail.score >= WELL;
        row.lastChild.remove();
        end(ok, h('p', {}, ok ? 'Un anglophone vous comprendrait.' : 'Réécoutez, puis redites-le autant de fois que vous voulez.'));
      });
      box.replaceChildren(...head, row, after);
    } else {
      const order = q.keep ? q.options : shuffle([...q.options]);
      const buttons = order.map((o) => {
        const b = h('button', { type: 'button', class: 'opt', lang: q.lang }, o);
        b.addEventListener('click', () => {
          buttons.forEach((x, n) => { x.disabled = true; if (order[n] === q.right) x.classList.add('right'); });
          if (o !== q.right) b.classList.add('wrong');
          end(o === q.right, h('p', {}, q.why));
        });
        return b;
      });
      box.replaceChildren(...head, ...(q.body ? [h('div', { class: 'wqbody' }, q.body)] : []), h('div', { class: 'opts' }, buttons), after);
    }
    if (move) box.scrollIntoView({ block: 'nearest' });
  }

  const said = { meaning: 'le sens', stress: 'l’accent du mot', syllables: 'le nombre de syllabes', gap: 'son emploi dans une phrase', say: 'la prononciation' };
  function finish() {
    const [best, ...others] = advice({ word, links: places, lesson: ctx.lesson, missed });
    const open = (x, cls, ...kids) => h('button', { type: 'button', class: cls, onclick: () => ctx.go(x.url) }, ...kids);
    box.replaceChildren(title(),
      h('p', { class: 'big-score' }, `${good} / ${asked}`),
      h('p', {}, missed.length ? ['À revoir : ', missed.map((k) => said[k]).join(', '), '.'] : ['Parfait, vous connaissez ', enw(word), '.']),
      h('h3', {}, 'Et maintenant ?'),
      open(best, 'wqnext', h('small', {}, best.what), h('strong', {}, `${best.title} →`), h('span', {}, best.why)),
      others.length ? h('div', { class: 'wqmore' }, others.map((x) => open(x, 'ghost', `${x.title} →`))) : '',
      h('button', { type: 'button', class: 'link-btn', onclick: () => { i = 0; good = 0; asked = 0; missed = []; step(true); } }, 'Play again'));
    box.scrollIntoView({ block: 'nearest' });
  }
  step();
  return box;
}
