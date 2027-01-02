// Atelier · Film lines: a famous line in French, to put into English. Pick the
// real one, put its words back in order, write it, or find the film. Data:
// data/films/lines.txt (one short line per film, with its title and year);
// no picture and no sound comes from the films.
import { get } from './settings.js';
import { h, placeUrl, stepDone } from './dom.js';
import { shuffle, fold } from './bank.js';
import { freshFirst, markSeen } from './seen.js';
import { addReview, registerDeck } from './review.js';
import { stopAudio } from './audio.js';

const STORE = 'dl.films.v1';
let data = null;
let loading = null;
function load() {
  loading ||= fetch('films.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then((d) => {
    d.byId = new Map(d.items.map((x) => [x.id, x]));
    for (const p of d.packs) p.items = p.ids.map((id) => d.byId.get(id));
    data = d;
    return d;
  }).catch((e) => { loading = null; throw e; });
  return loading;
}

// ---------------------------------------------------- the game (pure, tested)
const SPOKEN = [["gonna", 'going to'], ["talkin'", 'talking'], ["ya", 'you'], ["i'm", 'i am'], ["you're", 'you are'], ["he's", 'he is'], ["she's", 'she is'], ["it's", 'it is'], ["that's", 'that is'], ["there's", 'there is'], ["nobody's", 'nobody is'], ["here's", 'here is'], ["we're", 'we are'], ["i'll", 'i will'], ["that'll", 'that will'], ["can't", 'cannot'], ["don't", 'do not'], ["mustn't", 'must not'], ["hadn't", 'had not'], ["isn't", 'is not'], ["aren't", 'are not'], ["you've", 'you have'], ["we've", 'we have'], ["won't", 'will not']];
/** The same words, said in full or in short, whatever the punctuation. */
export const plain = (t) => {
  let s = ` ${fold(t).replace(/[^a-z' ]+/g, ' ').replace(/\s+/g, ' ').trim()} `;
  for (const [a, b] of SPOKEN) s = s.replaceAll(` ${a} `, ` ${b} `);
  return s.replace(/can not/g, 'cannot').replace(/'/g, '').trim();
};
export const isRight = (x, given) => [x.en, ...(x.ok || [])].some((a) => plain(a) === plain(given));
/** How close a try is: the share of the right words said in the right order. */
export function closeness(x, given) {
  const b = plain(given).split(' ');
  return Math.max(...[x.en, ...(x.ok || [])].map((r) => {
    const a = plain(r).split(' ');
    const m = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) m[i][j] = a[i - 1] === b[j - 1] ? m[i - 1][j - 1] + 1 : Math.max(m[i - 1][j], m[i][j - 1]);
    return m[a.length][b.length] / Math.max(a.length, b.length);
  }));
}
export const wordsOf = (x) => x.en.split(/\s+/);
export const MODES = { pick: 'Pick the real line', build: 'Put the words in order', write: 'Translate it yourself', film: 'Which film?' };
/** What a line can be asked: three words are too few to put in order. */
export const modesOf = (x) => Object.keys(MODES).filter((m) => (m === 'build' ? wordsOf(x).length > 3 : true));

// --------------------------------------------------------------- records
const best = () => { try { return JSON.parse(localStorage.getItem(STORE) || '{}')?.best || {}; } catch { return {}; } };
function keep(key, ten) {
  const b = best();
  if ((b[key] ?? -1) >= ten) return;
  b[key] = ten;
  try { localStorage.setItem(STORE, JSON.stringify({ best: b })); } catch { /* private mode */ }
}

// -------------------------------------------------------------- bits of UI
const btn = (cls, text, fn) => h('button', { type: 'button', class: cls, onclick: fn }, text);
const filmLine = (x) => h('p', { class: 'ffilm' }, h('cite', {}, x.film), ` · ${x.year}`, x.filmFr ? h('span', { class: 'fr' }, ` · ${x.filmFr}`) : null);
const answer = (x, ctx) => [
  h('p', { class: 'fline', lang: 'en' }, h('strong', {}, x.en), ' ', ctx.sayButton(x.en)),
  x.ours ? h('p', { class: 'note' }, 'Traduction : la nôtre.') : null,
  filmLine(x),
  x.ok ? h('p', { class: 'note', lang: 'en' }, `Also right: ${x.ok.join(' · ')}`) : null,
  h('p', { class: 'qnote', lang: 'fr' }, x.note),
];

export async function mountFilms(root, ctx) {
  const top = () => window.scrollTo({ top: 0 });
  const show = (...kids) => { stopAudio(); root.replaceChildren(h('div', { class: 'vhead' }, ctx.header()), ...kids.flat().filter(Boolean)); };
  const play = (...kids) => { stopAudio(); root.replaceChildren(...kids.flat().filter(Boolean)); };
  show(h('p', { class: 'note' }, 'Chargement…'));
  try { await load(); } catch {
    show(h('p', {}, 'Les répliques n’ont pas pu être chargées.'), h('div', { class: 'row' }, btn('primary', 'Réessayer', () => mountFilms(root, ctx))));
    return stopAudio;
  }
  function home() {
    placeUrl(root, '?m=atelier&s=films');
    const b = best();
    const big = btn('choice wmix', null, () => { game(data.items, 'mix', 'all'); top(); });
    big.replaceChildren(h('strong', {}, 'Lights, camera…'), h('span', {}, `${get('round')} lines from all ${data.count} films.`));
    show(h('p', {}, 'Une réplique en français : retrouvez-la en anglais. Ce n’est jamais du mot à mot, et c’est justement là qu’on apprend.'),
      h('div', { class: 'choices' }, big),
      h('div', { class: 'chips wkinds' }, Object.entries(MODES).map(([m, t]) => btn('', t, () => { game(data.items, m, 'all'); top(); }))),
      h('div', { class: 'wpacks' }, data.packs.map((p) => {
        const c = btn('wpack', null, () => { pack(p); top(); });
        c.replaceChildren(h('span', { class: 'wicon', 'aria-hidden': 'true' }, p.icon), h('span', { class: 'wname' }, h('strong', {}, p.fr), h('span', { class: 'fr', lang: 'en' }, p.title)), h('span', { class: 'wmeta' }, String(p.items.length), b[p.id] != null ? h('small', {}, ` · ${b[p.id]}/10`) : null));
        return c;
      })),
      h('p', { class: 'note acredits' }, 'De courtes citations, une par film, avec son titre et son année, pour étudier la traduction. Ni image ni son des films : les voix sont celles de volontaires, quand l’un d’eux a dit la même phrase.'));
  }
  function pack(p) {
    placeUrl(root, `?m=atelier&s=films&l=${p.id}`);
    const next = data.packs[data.packs.indexOf(p) + 1];
    const big = btn('choice wmix', null, () => { game(p.items, 'mix', p.id); top(); });
    big.replaceChildren(h('strong', {}, 'Play'), h('span', {}, `${Math.min(get('round'), p.items.length)} lines, every kind of question.`));
    show(h('div', { class: 'gtop' }, btn('link-btn', '← Film lines', () => { home(); top(); })),
      h('header', { class: 'whead' }, h('h2', {}, `${p.icon} ${p.fr}`), h('p', { class: 'note' }, 'Traduisez dans votre tête, puis touchez pour voir.')),
      h('div', { class: 'choices' }, big),
      h('div', { class: 'wlist' }, p.items.map((x) => {
        const body = h('div', { class: 'wbody' });
        const el = h('details', { class: 'wrow' }, h('summary', {}, h('span', { class: 'wname' }, h('strong', { lang: 'fr' }, `« ${x.fr} »`), h('span', { class: 'fr' }, `${x.film} · ${x.year}`))), body);
        el.addEventListener('toggle', () => { if (el.open && !body.firstChild) body.append(...answer(x, ctx).filter(Boolean)); });
        return el;
      })),
      next ? h('div', { class: 'row' }, btn('primary', `${next.icon} ${next.fr} →`, () => { pack(next); top(); })) : null);
  }

  function game(items, mode, key) {
    const back = () => { const p = data.packs.find((q) => q.id === key); if (p) pack(p); else home(); top(); };
    const packOf = (x) => data.packs.find((q) => q.ids.includes(x.id)).id;
    const list = freshFirst(items.filter((x) => mode === 'mix' || modesOf(x).includes(mode)), 'films', packOf).slice(0, get('round'));
    const missed = [];
    let i = 0;
    function step() {
      if (i >= list.length) { end(); return; }
      const x = list[i];
      const can = mode === 'mix' ? modesOf(x) : [mode];
      const m = can[Math.floor(Math.random() * can.length)];
      const after = h('div', { class: 'gafter', 'aria-live': 'polite', hidden: true });
      let over = false;
      const finish = (ok, note = null, close = false) => {
        if (over) return;
        over = true;
        markSeen('films', packOf(x), x.id);
        if (!ok) { missed.push(x); addReview('films', x.id); }
        const next = btn('primary', i + 1 < list.length ? 'Next →' : 'Finish', () => { i++; step(); top(); });
        after.replaceChildren(...[h('p', { class: ok ? 'good' : 'bad' }, ok ? 'Right!' : close ? 'So close!' : 'Not quite.'), note, ...answer(x, ctx), h('div', { class: 'row' }, next)].filter(Boolean));
        after.hidden = false;
        next.focus({ preventScroll: true });
        after.scrollIntoView({ block: 'nearest' });
      };
      let area;
      if (m === 'pick' || m === 'film') {
        const right = m === 'pick' ? x.en : x.film;
        const wrong = m === 'pick' ? x.no : shuffle(data.items.filter((y) => y !== x && Boolean(y.ours) === Boolean(x.ours))).slice(0, 3).map((y) => y.film);
        const opts = shuffle([right, ...wrong]).map((o) => {
          const b = btn('opt', o, () => { for (const y of opts) { y.disabled = true; if (y.textContent === right) y.classList.add('right'); } if (o !== right) b.classList.add('wrong'); finish(o === right); });
          b.lang = 'en';
          return b;
        });
        area = h('div', { class: 'opts' }, opts);
      } else if (m === 'build') {
        const words = wordsOf(x);
        const line = h('div', { class: 'ftiles fdone', 'aria-label': 'Your line', lang: 'en' });
        const bank = h('div', { class: 'ftiles', lang: 'en' });
        const check = btn('primary', 'Check', () => {
          const said = [...line.children].map((b) => b.textContent).join(' ');
          for (const b of [...line.children, ...bank.children]) b.disabled = true;
          check.disabled = true;
          const ok = isRight(x, said);
          line.classList.add(ok ? 'right' : 'wrong');
          finish(ok, null, closeness(x, said) > 0.75);
        });
        const paint = () => { check.disabled = line.children.length !== words.length; };
        const mixed = shuffle([...words]);
        if (mixed.join(' ') === x.en) mixed.reverse();
        bank.append(...mixed.map((w) => btn('ftile', w, (e) => { (e.currentTarget.parentNode === bank ? line : bank).append(e.currentTarget); paint(); })));
        paint();
        area = h('div', { class: 'fbuild' }, line, bank, h('div', { class: 'row' }, check, btn('link-btn', 'I don’t know', () => finish(false))));
      } else {
        const input = h('textarea', { class: 'winput', rows: '2', lang: 'en', autocomplete: 'off', autocapitalize: 'sentences', spellcheck: 'false', 'aria-label': 'Your translation' });
        const check = (given) => {
          if (over) return;
          input.disabled = true;
          const ok = Boolean(given) && isRight(x, given);
          const near = given ? closeness(x, given) : 0;
          input.classList.add(ok ? 'right' : 'wrong');
          finish(ok, given && !ok ? h('p', { class: 'note' }, near > 0.5 ? 'Il y a souvent plusieurs bonnes traductions : comparez la vôtre avec celle du film.' : 'Comparez avec celle du film :') : null, near > 0.75);
        };
        area = h('form', { class: 'wform', onsubmit: (e) => { e.preventDefault(); if (input.value.trim()) check(input.value); } }, input, h('div', { class: 'row' }, h('button', { type: 'submit', class: 'primary' }, 'Check'), btn('link-btn', 'I don’t know', () => check(''))));
      }
      const fill = h('span', { class: 'pfill' });
      play(h('div', { class: 'gtop' }, btn('link-btn', '← Stop', back), h('strong', {}, 'Film lines')),
        h('div', { class: 'pbar' }, fill, h('span', { class: 'plabel' }, `${i + 1} / ${list.length}`)),
        h('section', { class: 'card quiz gquiz' }, h('p', { class: 'wask', lang: 'en' }, m === 'film' ? 'Which film is it from?' : m === 'pick' ? 'In English, please:' : m === 'build' ? 'Put the line back together:' : 'Your translation:'),
          h('blockquote', { class: 'fquote', lang: 'fr' }, `« ${x.fr} »`), m === 'film' || m === 'pick' ? null : filmLine(x), area, after));
      fill.style.width = `${Math.round((i / list.length) * 100)}%`;
    }
    function end() {
      const right = list.length - missed.length;
      keep(key, Math.round((right / list.length) * 10));
      stepDone('films', 1, { score: right / list.length });
      show(h('section', { class: 'card result gresult' }, h('p', { class: 'note' }, 'Film lines'), h('p', { class: 'big-score' }, `${right} / ${list.length}`),
        h('p', {}, missed.length ? `${missed.length} line${missed.length > 1 ? 's' : ''} added to your Révisions.` : 'And the Oscar goes to… you!'),
        h('div', { class: 'row gmid' }, btn('primary', 'Play again', () => { game(items, mode, key); top(); }), btn('ghost', 'Film lines', back))),
      missed.length ? h('section', { class: 'card' }, h('h2', {}, 'To look at again'), missed.map((x) => h('div', { class: 'gmiss' }, h('p', { lang: 'fr' }, `« ${x.fr} »`), ...answer(x, ctx).filter(Boolean)))) : null);
      top();
    }
    step();
  }
  const p = data.packs.find((q) => q.id === new URLSearchParams(location.search).get('l'));
  if (p) pack(p); else home();
  return stopAudio;
}

registerDeck({
  id: 'films',
  title: 'Film lines',
  load: async () => (await load()).byId,
  flash: (x, ctx) => ({
    front: [h('p', { class: 'fq' }, 'How does the film say it in English?'), h('blockquote', { class: 'fquote', lang: 'fr' }, `« ${x.fr} »`), filmLine(x)],
    back: answer(x, ctx).filter(Boolean),
  }),
});
