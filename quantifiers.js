// Atelier · Quantifiers: every, many, much, none of… and what follows each of
// them: a singular or a plural noun, "is" or "are" (public/quantifiers.json,
// written in data/quantifiers). A table to look things up, a game made from
// it, and the grammar lessons on the subject.
import { get } from './settings.js';
import { h, live, placeUrl, stepDone } from './dom.js';
import { freshFirst, markSeen } from './seen.js';
import { shuffle, fold } from './bank.js';
import { addReview, registerDeck } from './review.js';
import { stopAudio } from './audio.js';
import { lessonsOf, stars, LEVELS } from './grammar.js';

let data = null;
let loading = null;
const items = new Map();
function load() {
  loading ||= fetch('quantifiers.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then((d) => {
    for (const g of d.groups) for (const x of g.items) items.set(x.id, { ...x, group: g.id });
    data = d;
    return d;
  }).catch((e) => { loading = null; throw e; });
  return loading;
}

const FORM = { S: 'singular noun', P: 'plural noun', U: 'uncountable noun', '-': 'no noun' };
const VERB = { s: 'is', p: 'are', b: 'is / are', f: 'is (are in speech)' };

// ---------------------------------------------------- the game (pure, tested)
// [right alone, with an -s or its own plural]. The last ones have no plural.
const NOUNS = {
  people: [['child', 'children'], ['person', 'people'], ['woman', 'women'], ['man', 'men'], ['student', 'students']],
  things: [['key', 'keys'], ['box', 'boxes'], ['knife', 'knives'], ['ticket', 'tickets'], ['photo', 'photos'], ['chair', 'chairs']],
  mass: [['luggage', 'luggages'], ['furniture', 'furnitures'], ['information', 'informations'], ['equipment', 'equipments'], ['homework', 'homeworks']],
};
const OTHER = { is: 'are', are: 'is', was: 'were', were: 'was', has: 'have', have: 'has' };
const swap = (v) => { const o = OTHER[v.toLowerCase()]; return v[0] === v[0].toUpperCase() ? o[0].toUpperCase() + o.slice(1) : o; };
/** Offered as wrong answers: each one goes with a single kind of noun. */
const PLAIN = ['every', 'each', 'another', 'several', 'many', 'a-few', 'both', 'much', 'a-little', 'too-much'];
const any = (l) => l[Math.floor(Math.random() * l.length)];
const upper = (s) => s[0].toUpperCase() + s.slice(1);

/** Every question the table can give: [{ item, use }] */
export const askable = (d, group = null) => d.groups.filter((g) => !group || g.id === group).flatMap((g) => g.items.flatMap((x) => x.uses.filter((u) => u.frame).map((use) => ({ item: { ...x, group: g.id }, use }))));

/** One question: { ask, text, right, options, full } */
export function question({ item, use }, d, kind) {
  const noun = any(use.form === 'U' ? NOUNS.mass : use.frame.includes('{people}') ? NOUNS.people : use.frame.includes('{things}') ? NOUNS.things : [...NOUNS.people, ...NOUNS.things]);
  const yes = use.form === 'P' ? 1 : 0;
  const verb = use.frame.match(/\[(\w+)\]/)?.[1] || '';
  const say = (n, v) => use.frame.replace(/\{\w+\}/, noun[n]).replace(/\[\w+\]/, v);
  const full = say(yes, verb);
  if (kind === 'which') {
    const at = item.en.split(', ').map((q) => [q, full.toLowerCase().indexOf(q.toLowerCase())]).find(([q, i]) => i >= 0 && !/\w/.test(full[i - 1] || '') && !/\w/.test(full[i + q.length] || ''));
    if (at && use.form !== '-') {
      const [q, i] = at;
      const cap = (s) => (i === 0 ? upper(s) : s);
      const others = d.groups.flatMap((g) => g.items).filter((x) => PLAIN.includes(x.id) && !x.uses.some((u) => u.form === use.form));
      const wrong = shuffle(others).slice(0, 2).map((x) => cap(x.en));
      return { ask: 'Which one fits?', text: [full.slice(0, i), full.slice(i + q.length)], right: cap(q), options: shuffle([cap(q), ...wrong]), full };
    }
  }
  const wrong = [];
  if (use.form !== '-') {
    if (verb) wrong.push(say(1 - yes, verb));
    // "Half the key is missing", "The other key is here" are right too: not offered as mistakes.
    if (!((item.group === 'mix' || item.id === 'other') && use.form === 'P') || !verb) wrong.push(say(1 - yes, verb && swap(verb)));
  }
  if (verb) wrong.push(say(yes, swap(verb)));
  return { ask: 'Which sentence is right?', text: null, right: full, options: shuffle([full, ...shuffle(wrong).slice(0, 2)]), full };
}

// ------------------------------------------------------------- bits of UI
const btn = (cls, text, fn) => h('button', { type: 'button', class: cls, onclick: fn }, text);
/** *noun in bold*, _verb in colour_ */
const rich = (s) => s.split(/(\*[^*]+\*|_[^_]+_)/).map((p) => (/^\*/.test(p) ? h('b', {}, p.slice(1, -1)) : /^_/.test(p) ? h('span', { class: 'qv' }, p.slice(1, -1)) : p));
const bare = (s) => s.replace(/ \(_[^_]+_\)/g, '').replace(/[*_]/g, '');
const pill = (u) => h('span', { class: `qpill q${u.form === '-' ? 'n' : u.form}` }, u.form === '-' ? '' : FORM[u.form], u.form !== '-' && u.verb !== '-' ? ' + ' : '', u.verb === '-' ? '' : h('b', {}, VERB[u.verb]));
const uses = (x, ctx) => [
  x.uses.map((u) => h('div', { class: 'quse' }, pill(u), h('p', { class: 'gex', lang: 'en' }, h('span', {}, rich(u.ex)), ' ', ctx.sayButton(bare(u.ex))))),
  h('p', { class: 'qnote', lang: 'fr' }, x.note),
];

export async function mountQuantifiers(root, ctx) {
  const top = () => window.scrollTo({ top: 0 });
  const show = (...kids) => { stopAudio(); root.replaceChildren(h('div', { class: 'vhead' }, ctx.header()), ...kids.flat().filter(Boolean)); };
  show(h('p', { class: 'note' }, 'Chargement…'));
  try { await load(); } catch {
    show(h('p', {}, 'Le tableau n’a pas pu être chargé.'), h('div', { class: 'row' }, btn('primary', 'Réessayer', () => mountQuantifiers(root, ctx))));
    return stopAudio;
  }
  let group = null;

  // ------------------------------------------------------------ the table
  function table(open = null) {
    placeUrl(root, `?m=atelier&s=quantifiers${open ? `&l=${open}` : ''}`);
    const search = h('input', { type: 'search', class: 'gsearch', placeholder: 'Chercher : many, plusieurs, 20%…', 'aria-label': 'Chercher un quantifieur' });
    const chips = h('nav', { class: 'gparts qparts', 'aria-label': 'Familles' });
    const list = h('div', { class: 'qlist' });
    const row = (x) => h('details', { class: 'qrow', open: x.id === open, 'data-id': x.id },
      h('summary', {}, h('span', { class: 'qname' }, h('strong', { lang: 'en' }, x.en), h('span', { class: 'note' }, x.fr)), h('span', { class: 'qpills' }, x.uses.map(pill))),
      h('div', { class: 'qbody' }, uses(x, ctx)));
    const paint = () => {
      const q = fold(search.value.trim());
      chips.replaceChildren(...[{ id: null, title: 'All', items: [...items.values()] }, ...data.groups].map((g) => {
        const b = btn('gpart', null, () => { group = g.id; search.value = ''; paint(); });
        b.setAttribute('aria-pressed', String(!q && group === g.id));
        b.replaceChildren(h('span', {}, h('strong', {}, g.title), h('small', {}, String(g.items.length))));
        return b;
      }));
      const found = data.groups.map((g) => ({ ...g, items: q ? g.items.filter((x) => fold(`${x.en} ${x.fr}`).includes(q)) : g.items })).filter((g) => g.items.length && (q || !group || g.id === group));
      list.replaceChildren(...(found.length ? found.map((g) => h('section', { class: 'qgroup' }, h('h2', { lang: 'en' }, g.title), h('p', { class: 'note' }, g.fr), g.items.map(row))) : [h('p', { class: 'note' }, 'Aucun quantifieur trouvé.')]));
    };
    search.addEventListener('input', paint);
    const lessons = h('div', { class: 'gunits' });
    const play = btn('choice', null, () => { game(); top(); });
    play.replaceChildren(h('strong', {}, 'One or many?'), h('span', {}, live(() => `${get('round')} questions: choose the right noun and the right verb.`)));
    show(
      h('p', {}, 'Après chaque mot de quantité, deux questions : le nom est-il au singulier ou au pluriel ? Et le verbe, is ou are ?'),
      h('div', { class: 'choices' }, play),
      search, chips, list,
      h('h2', {}, 'Les leçons'), lessons);
    paint();
    lessonsOf('quantity').then((l) => lessons.replaceChildren(...l.map((u) => {
      const b = btn('gunit', null, () => document.dispatchEvent(new CustomEvent('dl:lesson', { detail: { sub: 'grammar', id: u.id } })));
      b.replaceChildren(h('span', { class: 'gut' }, h('strong', {}, u.title), h('span', { class: `glv l${u.level}` }, LEVELS[u.level])), stars(u.stars));
      return b;
    }))).catch(() => lessons.replaceChildren(h('p', { class: 'note' }, 'Les leçons n’ont pas pu être chargées.')));
    if (open) list.querySelector('[open]')?.scrollIntoView({ block: 'center' });
  }

  // ------------------------------------------------------------- the game
  function game() {
    const seen = new Set();
    const list = freshFirst(askable(data, group), 'quantifiers', (x) => x.item.group, (x) => x.item.id).filter(({ item }) => !seen.has(item.id) && seen.add(item.id)).slice(0, get('round'));
    const missed = [];
    let i = 0;
    const step = () => {
      if (i >= list.length) { end(); return; }
      const { item, use } = list[i];
      const q = question(list[i], data, i % 3 === 2 ? 'which' : 'sentence');
      const after = h('div', { class: 'gafter', 'aria-live': 'polite', hidden: true });
      const gap = h('span', { class: 'blank' }, '_____');
      const opts = q.options.map((o) => {
        const b = btn('opt', o, () => {
          const ok = o === q.right;
          for (const x of opts) { x.disabled = true; if (x.textContent === q.right) x.classList.add('right'); }
          if (!ok) { b.classList.add('wrong'); missed.push(item); addReview('quantifiers', item.id); }
          markSeen('quantifiers', item.group, item.id);
          gap.textContent = q.right;
          gap.classList.add('filled');
          const next = btn('primary', i + 1 < list.length ? 'Next →' : 'Finish', () => { i++; step(); top(); });
          after.replaceChildren(h('p', { class: ok ? 'good' : 'bad' }, ok ? 'Right!' : 'Not quite.'),
            h('p', { class: 'gsol', lang: 'en' }, h('strong', {}, q.full)),
            h('p', { class: 'gex', lang: 'en' }, h('span', {}, rich(use.ex)), ' ', ctx.sayButton(bare(use.ex))), // one that a person says
            h('p', { class: 'qrule' }, h('strong', { lang: 'en' }, item.en), ' ', pill(use)),
            h('p', { class: 'qnote', lang: 'fr' }, item.note),
            h('div', { class: 'row' }, next));
          after.hidden = false;
          next.focus({ preventScroll: true });
          after.scrollIntoView({ block: 'nearest' });
        });
        b.lang = 'en';
        return b;
      });
      const fill = h('span', { class: 'pfill' });
      show(h('div', { class: 'gtop' }, btn('link-btn', '← Stop', () => { table(); top(); }), h('strong', {}, 'One or many?')),
        h('div', { class: 'pbar' }, fill, h('span', { class: 'plabel' }, `${i + 1} / ${list.length}`)),
        h('section', { class: 'card quiz gquiz' }, h('p', { class: 'fdeck' }, q.ask),
          q.text ? h('p', { class: 'qsentence', lang: 'en' }, q.text[0], gap, q.text[1]) : null,
          h('div', { class: 'opts' }, opts), after));
      fill.style.width = `${Math.round((i / list.length) * 100)}%`;
    };
    const end = () => {
      const right = list.length - missed.length;
      stepDone('quantifiers', 1, { score: right / list.length });
      show(h('section', { class: 'card result gresult' },
        h('p', { class: 'note' }, 'One or many?'),
        h('p', { class: 'big-score' }, `${right} / ${list.length}`),
        h('p', {}, missed.length ? `${missed.length} answer${missed.length > 1 ? 's' : ''} added to your Révisions.` : 'Perfect!'),
        h('div', { class: 'row gmid' }, btn('primary', 'Play again', () => { game(); top(); }), btn('ghost', 'The table', () => { table(); top(); }))),
      missed.length ? h('section', { class: 'card' }, h('h2', {}, 'To look at again'), missed.map((x) => h('div', { class: 'gmiss' }, h('p', { lang: 'en' }, h('strong', {}, x.en)), uses(x, ctx)))) : null);
      top();
    };
    step();
  }

  const want = new URLSearchParams(location.search).get('l');
  // &l=play.one: that family, ready to play (the daily path).
  if (data.groups.some((g) => want === `play.${g.id}`)) group = want.slice(5);
  table(items.has(want) ? want : null);
  return stopAudio;
}

registerDeck({
  id: 'quantifiers',
  title: 'Quantifiers',
  load: async () => { await load(); return items; },
  flash: (x, ctx) => ({
    front: [h('p', { class: 'fq' }, 'Singular or plural after this word? And the verb?'), h('p', { class: 'qbig', lang: 'en' }, x.en), h('p', { class: 'fr' }, x.fr)],
    back: uses(x, ctx),
  }),
});
