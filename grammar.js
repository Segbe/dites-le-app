// Atelier · Grammaire: a complete grammar course in 15 parts and 207 short
// lessons (public/grammar.json, written in data/grammar). A lesson shows the
// idea, the rules with examples to hear and say, and the French trap; then a
// round of small games: choose, find the mistake, put in order, sort, rewrite.
// Across lessons: a timed sprint, a mistake hunt and a check-up that says
// what to study. Missed answers go to the reviews.
import { get } from './settings.js';
import { h, stepDone, placeUrl, live } from './dom.js';
import { shuffle } from './bank.js';
import { addReview, registerDeck } from './review.js';
import { stopAudio } from './audio.js';

const STORE = 'dl.grammar.v1';
export const LEVELS = { 1: 'Basics', 2: 'Everyday', 3: 'Advanced' };
const NAMES = { pick: 'Choose', fix: 'Find the mistake', order: 'Put in order', write: 'Rewrite', sort: 'Sort' };

// ------------------------------------------------------------ data
let data = null;
let loading = null;
const units = new Map();
const asked = new Map(); // how many times each question was asked since the app was opened
const exercises = new Map();
function load() {
  loading ||= fetch('grammar.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then((d) => {
    for (const u of d.units) { units.set(u.id, u); for (const e of u.ex) exercises.set(e.id, { ...e, unit: u.id }); }
    data = d;
    return d;
  }).catch((e) => { loading = null; throw e; });
  return loading;
}
function progress() {
  try { const p = JSON.parse(localStorage.getItem(STORE) || '{}'); return { stars: p.stars || {}, sprint: p.sprint || 0, sprints: p.sprints && typeof p.sprints === 'object' ? p.sprints : {} }; } catch { return { stars: {}, sprint: 0 }; }
}
/** The lessons of one part, with the learner's stars. */
export async function lessonsOf(part) {
  const d = await load();
  const p = progress();
  return d.units.filter((u) => u.part === part).map((u) => ({ id: u.id, title: u.title, level: u.level, stars: p.stars[u.id] || 0 }));
}
function saveProgress(p) { try { localStorage.setItem(STORE, JSON.stringify(p)); } catch { /* private mode */ } }

// --------------------------------------------------- pure helpers (tested)
export const starsFor = (ok, n) => { const r = n ? ok / n : 0; return r >= 1 ? 3 : r >= 0.8 ? 2 : r >= 0.6 ? 1 : 0; };
/** Same sentence, whatever the case, punctuation or short forms. */
export function same(a) {
  return a.toLowerCase().replace(/[’‘`]/g, "'")
    .replace(/\bcan't\b/g, 'can not').replace(/\bcannot\b/g, 'can not').replace(/\bwon't\b/g, 'will not')
    .replace(/n't\b/g, ' not').replace(/'ll\b/g, ' will').replace(/'re\b/g, ' are').replace(/'ve\b/g, ' have').replace(/\bi'm\b/g, 'i am')
    .replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
}
/** "It's" is "it is" or "it has", "I'd" is "I would" or "I had": what follows tells. */
export function forms(a) {
  const words = same(a).split(' ');
  let out = [[]];
  words.forEach((w, i) => {
    const next = words[i + 1] === 'not' ? words[i + 2] || '' : words[i + 1] || '';
    const done = /(ed|en|own|ought)$/.test(next) || /^(been|got|gone|had|done|made|seen|left|met|told|put|begun|lost|won)$/.test(next);
    const m = w.match(/^(it|he|she|that|there|who|what|where|here|how|everybody|someone|i|you|we|they)'(s|d)$/);
    let to = [w];
    if (m?.[2] === 's' && !/^(i|you|we|they)$/.test(m[1])) to = done ? ['is', 'has'].map((x) => `${m[1]} ${x}`) : [`${m[1]} is`];
    else if (m?.[2] === 'd') to = next === 'better' ? [`${m[1]} had`] : done ? ['would', 'had'].map((x) => `${m[1]} ${x}`) : [`${m[1]} would`];
    out = out.flatMap((o) => to.map((x) => [...o, x]));
  });
  return out.map((o) => o.join(' '));
}
export const isRight = (typed, answers) => { const t = new Set(forms(typed)); return answers.some((a) => forms(a).some((x) => t.has(x))); };
/** The next questions of a lesson: the ones asked least so far, in the order of the lesson. */
export function batch(ex, n, asked = new Map()) {
  const some = new Set([...ex].sort((a, b) => (asked.get(a.id) || 0) - (asked.get(b.id) || 0)).slice(0, n));
  return ex.filter((e) => some.has(e));
}
/** The full correct sentence of an exercise. */
export function solution(e) {
  const tidy = (s) => s.replace(/\s+/g, ' ').replace(/ ([.,!?;:])/g, '$1').replace(/(\w) '(m|s|re|ve|ll|d)\b/g, "$1'$2").trim();
  if (e.k === 'pick') return tidy(e.s.replace('___', e.a === '-' ? '' : e.a));
  if (e.k === 'fix') return tidy(e.pre + e.yes + e.post);
  if (e.k === 'sort') return '';
  return e.a[0];
}
/** Words of an "order" exercise; the final mark stays out of the puzzle. */
export function pieces(s) {
  const m = s.match(/^(.*?)([.!?]?)$/);
  return { words: m[1].split(' '), end: m[2] };
}

// ------------------------------------------------------------ bits of UI
export const stars = (n) => h('span', { class: 'gstars', role: 'img', 'aria-label': `${n} of 3 stars` }, [1, 2, 3].map((i) => h('span', { class: i <= n ? 'on' : '' }, '★')));
const rich = (s) => s.split(/\*([^*]+)\*/).map((p, i) => (i % 2 ? h('b', {}, p) : p));
const button = (cls, text, fn) => h('button', { type: 'button', class: cls, onclick: fn }, text);
const meta = (s) => /^In "|^In the US|is read|^"It's gotten|^British people|American would/.test(s);
const sayable = (s) => /^["“]?[A-Z]/.test(s) && /[.!?]["”]?$/.test(s) && s.split(' ').length > 2 && !s.includes('…') && !meta(s);
const spoken = (s) => s.replace(/["“”()]/g, '');
const say = (ctx, s) => (sayable(s) ? ctx.sayButton(spoken(s)) : meta(s) ? null : ctx.sayButton(spoken(s), { local: true, practice: false }));
const label = (o) => (o === '-' ? '∅ (nothing)' : o);

/**
 * One exercise. answer(ok) is called once. Returns { el, focus }.
 */
function exercise(e, answer) {
  if (e.k === 'pick') {
    const gap = h('span', { class: 'blank' }, '_____');
    let [a, b] = e.s.split('___');
    if (/^'(m|s|re|ve|ll|d)\b/.test(e.a)) a = a.trimEnd(); // I + 'm
    const opts = shuffle([e.a, ...e.w]).map((o) => {
      const btn = button('opt', label(o), () => {
        for (const x of opts) { x.disabled = true; if (x.dataset.v === e.a) x.classList.add('right'); }
        if (o !== e.a) btn.classList.add('wrong');
        gap.textContent = e.a === '-' ? '∅' : e.a;
        gap.classList.add('filled');
        answer(o === e.a);
      });
      btn.dataset.v = o;
      btn.lang = 'en';
      return btn;
    });
    return h('div', { class: 'gx' }, h('p', { class: 'qsentence', lang: 'en' }, a, gap, b), h('div', { class: 'opts' }, opts));
  }
  if (e.k === 'fix') {
    const words = [];
    const line = h('p', { class: 'gfix', lang: 'en' });
    const put = (text, wrong) => {
      for (const w of text.trim().split(/\s+/).filter(Boolean)) {
        const b = button('gw', w, () => {
          for (const x of words) { x.disabled = true; if (x.dataset.no) x.classList.add('bad'); }
          if (!wrong) b.classList.add('miss');
          const last = words.filter((x) => x.dataset.no).at(-1);
          if (e.yes) last.after(' ', h('ins', {}, e.yes));
          answer(wrong);
        });
        if (wrong) b.dataset.no = '1';
        words.push(b);
        line.append(b, ' ');
      }
    };
    const mark = e.post.match(/^[.,!?;:]+/)?.[0] || ''; // keep the comma on its word
    put(e.pre, false); put(e.no + mark, true); put(e.post.slice(mark.length), false);
    return h('div', { class: 'gx' }, h('p', { class: 'note' }, 'Tap the word that is wrong.'), line);
  }
  if (e.k === 'order') {
    const { words, end } = pieces(e.a[0]);
    const goal = e.a.map(same);
    const placed = [];
    const line = h('p', { class: 'gline', lang: 'en', 'aria-live': 'polite' });
    const check = button('primary', 'Check', () => {
      const ok = goal.includes(same(placed.map((p) => p.w).join(' ')));
      for (const t of tiles) t.b.disabled = true;
      check.hidden = true;
      line.classList.add(ok ? 'right' : 'wrong');
      answer(ok);
    });
    const paint = () => {
      line.replaceChildren(...placed.map((t) => t.b), h('span', { class: 'gend' }, end));
      bank.replaceChildren(...tiles.filter((t) => !placed.includes(t)).map((t) => t.b));
      check.disabled = placed.length !== tiles.length;
    };
    const mixed = () => { let m; let n = 0; do { m = shuffle([...words]); n++; } while (n < 9 && goal.includes(same(m.join(' ')))); return m; };
    const tiles = mixed().map((w) => {
      const t = { w };
      t.b = button('gtile', w, () => { const i = placed.indexOf(t); if (i >= 0) placed.splice(i, 1); else placed.push(t); paint(); t.b.focus({ preventScroll: true }); });
      return t;
    });
    const bank = h('div', { class: 'gbank' });
    paint();
    return h('div', { class: 'gx' }, h('p', { class: 'note' }, 'Tap the words in the right order. Tap again to take one back.'), line, bank, h('div', { class: 'row' }, check));
  }
  if (e.k === 'write') {
    const input = h('input', { type: 'text', class: 'dinput', lang: 'en', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Your sentence', placeholder: 'Type your sentence…' });
    const go = button('primary', 'Check', () => form.requestSubmit());
    const form = h('form', { class: 'gform' }, input, go);
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      if (input.disabled || !input.value.trim()) return;
      const ok = isRight(input.value, e.a);
      input.disabled = true; go.hidden = true;
      input.classList.add(ok ? 'right' : 'wrong');
      answer(ok);
    });
    return h('div', { class: 'gx' }, h('p', { class: 'note' }, e.ask), h('p', { class: 'qsentence', lang: 'en' }, e.s), form);
  }
  // sort: one card at a time, tap its column
  const cards = shuffle(e.groups.flatMap((g, i) => g.items.map((t) => ({ t, i }))));
  let n = 0;
  let miss = 0;
  const now = h('p', { class: 'gcard', lang: 'en', 'aria-live': 'polite' }, cards[0].t);
  const cols = e.groups.map((g, i) => {
    const list = h('ul', {});
    const b = button('gcol', null, () => {
      if (n >= cards.length) return;
      const c = cards[n];
      const ok = c.i === i;
      if (!ok) miss++;
      cols[c.i].list.append(h('li', { class: ok ? 'ok' : 'no' }, `${ok ? '✓' : '✗'} ${c.t}`));
      n++;
      if (n < cards.length) now.textContent = cards[n].t;
      else { now.hidden = true; for (const x of cols) x.b.disabled = true; answer(miss === 0); }
    });
    b.replaceChildren(h('strong', {}, g.label), list);
    return { b, list };
  });
  return h('div', { class: 'gx' }, h('p', { class: 'note' }, 'Where does it go? Tap the right column.'), now, h('div', { class: 'gcols' }, cols.map((c) => c.b)));
}

/** What to show after an answer. */
function explain(e, ctx) {
  const s = solution(e);
  const others = e.a instanceof Array ? e.a.slice(1) : [];
  return [
    s ? h('p', { class: 'gsol', lang: 'en' }, h('strong', {}, s), ' ', say(ctx, s)) : null,
    others.length ? h('p', { class: 'note' }, 'Also right: ', others.join(' · ')) : null,
    e.why ? h('p', { class: 'gwhy' }, e.why) : null,
  ];
}

// ------------------------------------------------------------- the workshop
export async function mountGrammar(root, ctx) {
  let timer = 0;
  let part = null;
  let level = 0; // 0: all
  let pauseSprint = null; // while the clock is running
  const quiet = () => { clearInterval(timer); pauseSprint = null; stopAudio(); };
  const show = (...kids) => { quiet(); root.replaceChildren(h('div', { class: 'vhead' }, ctx.header()), ...kids.flat().filter(Boolean)); };
  const top = () => window.scrollTo({ top: 0 });

  show(h('p', { class: 'note' }, 'Loading…'));
  try { await load(); } catch {
    show(h('p', {}, 'The lessons could not be loaded.'), h('div', { class: 'row' }, button('primary', 'Try again', () => mountGrammar(root, ctx))));
    return quiet;
  }

  // ---------------------------------------------------- map of the course
  function map() {
    placeUrl(root, '?m=atelier&s=grammar');
    const p = progress();
    const done = data.units.filter((u) => p.stars[u.id]).length;
    const next = data.units.find((u) => !p.stars[u.id]);
    part ||= next?.part || data.parts[0].id;
    const search = h('input', { type: 'search', class: 'gsearch', placeholder: 'Search: since, passive, much…', 'aria-label': 'Search a lesson' });
    const list = h('div', { class: 'glist' });
    const levels = h('nav', { class: 'glevels', 'aria-label': 'Level' });
    const chips = h('nav', { class: 'gparts', 'aria-label': 'Parts' });
    const tile = (u) => {
      const b = button('gunit', null, () => { lesson(u); top(); });
      b.replaceChildren(h('span', { class: 'gut' }, h('strong', {}, u.title), h('span', { class: `glv l${u.level}` }, LEVELS[u.level])), stars(p.stars[u.id] || 0));
      return b;
    };
    const fits = (u) => !level || u.level === level;
    const paint = () => {
      const q = search.value.trim().toLowerCase();
      levels.replaceChildren(...['All levels', ...Object.values(LEVELS)].map((t, i) => { const b = button('glevel', t, () => { level = i; paint(); }); b.setAttribute('aria-pressed', String(level === i)); return b; }));
      const x = data.parts.find((y) => y.id === part);
      chips.replaceChildren(...data.parts.map((y) => {
        const k = y.ids.filter((id) => p.stars[id]).length;
        const b = button('gpart', null, () => { part = y.id; search.value = ''; paint(); });
        b.setAttribute('aria-pressed', String(!q && y.id === part));
        b.replaceChildren(h('span', { class: 'gglyph', 'aria-hidden': 'true' }, y.glyph), h('span', {}, h('strong', {}, y.title), h('small', {}, `${k} / ${y.ids.length}`)));
        return b;
      }));
      if (q) {
        const found = data.units.filter((u) => [u.title, u.idea, ...u.rules.map((r) => `${r.text} ${r.ex}`)].join(' ').toLowerCase().replace(/\*/g, '').includes(q) && fits(u));
        list.replaceChildren(h('h2', {}, found.length ? `${found.length} lesson${found.length > 1 ? 's' : ''}` : 'No lesson found'), h('div', { class: 'gunits' }, found.map(tile)));
      } else list.replaceChildren(h('h2', {}, x.title), h('p', { class: 'note' }, x.desc), h('div', { class: 'gunits' }, x.ids.map((id) => units.get(id)).filter(fits).map(tile)));
    };
    search.addEventListener('input', paint);
    const game = (cls, title, desc, fn) => { const b = button(`choice ${cls}`, null, () => { fn(); top(); }); b.replaceChildren(h('strong', {}, title), h('span', {}, desc)); return b; };
    show(
      h('p', {}, `English grammar in ${data.count} short lessons and ${data.exercises} exercises. Read one minute, then play.`),
      h('div', { class: 'pbar' }, h('span', { class: 'pfill', 'data-pct': String(Math.round((done / data.count) * 100)) }), h('span', { class: 'plabel' }, `${done} / ${data.count} lessons`)),
      next ? h('div', { class: 'row' }, button('primary big', `${done ? 'Continue' : 'Start'}: ${next.title}`, () => { lesson(next); top(); })) : null,
      h('div', { class: 'choices ggames' },
        game('', 'Check-up', 'Two questions per part: find out what to study.', checkup),
        game('', 'Mistake hunt', live(() => `${get('round')} sentences, ${get('round')} mistakes French speakers make.`), () => hunt()),
        game('', live(() => `${long(get('sprint'))} sprint`), live(() => (record(progress(), get('sprint')) ? `Your record: ${record(progress(), get('sprint'))} right answers.` : 'As many right answers as you can.')), sprint)),
      search, levels, chips, list,
      h('p', { class: 'note acredits' }, 'Lessons, examples and exercises written for Dites-le. The programme covers the topics of two reference books, given as further reading in each lesson: R. Murphy, English Grammar in Use, 5th ed. (Cambridge University Press, 2019) and J. Eastwood, Oxford Guide to English Grammar (Oxford University Press, 1994). Dites-le is not affiliated with either publisher.'));
    paint();
    for (const el of root.querySelectorAll('.pfill')) el.style.width = `${el.dataset.pct}%`;
  }
  const hunt = () => round({ title: 'Mistake hunt', list: pickSome('fix', get('round')), again: hunt });
  const pickSome = (k, n) => shuffle([...exercises.values()].filter((e) => e.k === k)).slice(0, n);

  // -------------------------------------------------------------- lesson
  function lesson(u) {
    part = u.part;
    placeUrl(root, `?m=atelier&s=grammar&l=${u.id}`);
    const i = data.units.indexOf(u);
    const sibling = (v, text) => (v ? button('link-btn', text(v.title), () => { lesson(v); top(); }) : h('span', {}));
    const play = (n = get('round')) => {
      const list = batch(u.ex, n, asked);
      for (const e of list) asked.set(e.id, (asked.get(e.id) || 0) + 1);
      round({ title: u.title, unit: u, list, again: () => play(n) });
      top();
    };
    const examples = (ex) => h('div', { class: 'gexs' }, ex.split(' / ').map((s) => h('p', { class: 'gex', lang: 'en' }, h('span', {}, rich(s)), ' ', say(ctx, s.replace(/\*/g, '')))));
    const egu = u.egu.filter((x) => /^\d/.test(x));
    const app = u.egu.filter((x) => /^A/.test(x)).map((x) => x.slice(1));
    const refs = [
      egu.length ? `English Grammar in Use, unit${egu.length > 1 ? 's' : ''} ${egu.join(', ')}` : app.length ? `English Grammar in Use, appendix ${app.join(', ')}` : null,
      `Oxford Guide to English Grammar, chapter${u.og.length > 1 ? 's' : ''} ${u.og.join(', ')}`,
    ].filter(Boolean).join(' · ');
    const go = { 'irregular-patterns': ['?m=verbes', 'All the irregular verbs →'], 'phrasal-grammar': ['?m=atelier&s=phrasal', '100 phrasal verbs →'], particles: ['?m=atelier&s=phrasal', '100 phrasal verbs →'], 'question-tags': ['?m=atelier&s=intonation', 'The music of tags →'] }[u.id] || (u.part === 'quantity' ? ['?m=atelier&s=quantifiers', 'Every quantifier in one table →'] : null);
    show(
      h('div', { class: 'gtop' }, button('link-btn', '← All lessons', () => { map(); top(); }), stars(progress().stars[u.id] || 0)),
      h('article', { class: 'card glesson' },
        h('p', { class: 'fdeck' }, `${data.parts.find((x) => x.id === u.part).title} · ${LEVELS[u.level]}`),
        h('h2', {}, u.title),
        h('p', { class: 'gidea' }, u.idea),
        h('ol', { class: 'grules' }, u.rules.map((r) => h('li', {}, h('p', {}, r.text), examples(r.ex)))),
        u.traps.map((t) => h('div', { class: 'gtrap' },
          h('p', { class: 'tlabel' }, 'Le piège français'),
          h('p', { lang: 'en' }, h('s', {}, t.no)),
          h('p', { class: 'gyes', lang: 'en' }, h('strong', {}, t.yes)),
          h('p', { lang: 'fr' }, t.fr))),
        h('div', { class: 'row' }, button('primary big', live(() => `Play · ${Math.min(get('round'), u.ex.length)} questions`), () => play()), u.ex.length > get('round') ? button('ghost', `All ${u.ex.length}`, () => play(u.ex.length)) : null, go ? h('a', { href: go[0], class: 'link-btn' }, go[1]) : null),
        h('p', { class: 'note' }, `Further reading: ${refs}.`)),
      h('div', { class: 'cardnav' }, sibling(data.units[i - 1], (t) => `← ${t}`), sibling(data.units[i + 1], (t) => `${t} →`)));
  }

  // --------------------------------------------------------------- round
  /** Missed questions come back once at the end; only first tries score. */
  function round({ title, unit = null, list, again = null, onEnd = null, quit = null }) {
    const queue = list.map((e) => ({ e: exercises.get(e.id), first: true }));
    const total = queue.length;
    const missed = [];
    const right = [];
    let i = 0;
    let streak = 0;
    const leave = quit || (unit ? () => lesson(unit) : map);
    const step = () => {
      if (i >= queue.length) { end(); return; }
      const { e, first } = queue[i];
      const u = units.get(e.unit);
      const after = h('div', { class: 'gafter', 'aria-live': 'polite', hidden: true });
      const combo = h('span', { class: 'gcombo' }, streak > 1 ? `🔥 ${streak}` : '');
      const hint = h('details', { class: 'ghint' }, h('summary', {}, 'Hint'), h('p', {}, u.idea));
      const el = exercise(e, (ok) => {
        streak = ok ? streak + 1 : 0;
        combo.textContent = streak > 1 ? `🔥 ${streak}` : '';
        if (first) {
          if (ok) right.push(e);
          else { missed.push(e); addReview('grammar', e.id); if (!onEnd) queue.push({ e, first: false }); }
        }
        const next = button('primary', i + 1 < queue.length ? 'Next →' : 'Finish', () => { i++; step(); });
        after.replaceChildren(h('p', { class: ok ? 'good' : 'bad' }, ok ? ['Right!', 'Yes!', 'Exactly!', 'Well done!'][Math.floor(Math.random() * 4)] : first && !onEnd ? 'Not quite. It will come back.' : 'Not quite.'),
          ...explain(e, ctx).filter(Boolean), h('div', { class: 'row' }, next,
            unit ? null : button('link-btn', `Lesson: ${u.title}`, () => { lesson(u); top(); })));
        after.hidden = false;
        hint.hidden = true;
        next.focus({ preventScroll: true });
        after.scrollIntoView({ block: 'nearest' });
      });
      show(h('div', { class: 'gtop' }, button('link-btn', '← Stop', () => { leave(); top(); }), h('strong', {}, title), combo),
        h('div', { class: 'pbar' }, h('span', { class: 'pfill', 'data-pct': String(Math.round((i / queue.length) * 100)) }), h('span', { class: 'plabel' }, first ? `${i + 1} / ${total}` : 'Second chance')),
        h('section', { class: 'card quiz gquiz' }, h('p', { class: 'fdeck' }, NAMES[e.k]), el, onEnd ? null : hint, after));
      for (const f of root.querySelectorAll('.pfill')) f.style.width = `${f.dataset.pct}%`;
      if (i) top();
    };
    const end = () => {
      if (onEnd) { onEnd(right, missed); return; }
      const n = starsFor(right.length, total);
      if (unit) { const p = progress(); p.stars[unit.id] = Math.max(p.stars[unit.id] || 0, n); saveProgress(p); stepDone('grammar', 1, { score: right.length / total, level: unit.level }); }
      const nextU = unit ? data.units[data.units.indexOf(unit) + 1] : null;
      show(h('section', { class: 'card result gresult' },
        h('p', { class: 'note' }, title),
        h('div', { class: 'gbig' }, stars(n)),
        h('p', { class: 'big-score' }, `${right.length} / ${total}`),
        h('p', {}, n === 3 ? 'Perfect!' : n ? 'Good work. Play again for three stars.' : 'Read the lesson again, then have another go.'),
        missed.length ? h('p', { class: 'note' }, `${missed.length} answer${missed.length > 1 ? 's' : ''} added to your Révisions.`) : null,
        h('div', { class: 'row gmid' },
          nextU && n ? button('primary', `Next: ${nextU.title}`, () => { lesson(nextU); top(); }) : null,
          button(nextU && n ? 'ghost' : 'primary', 'Play again', () => { (again || (() => round({ title, unit, list })))(); top(); }),
          unit ? button('ghost', 'Lesson', () => { lesson(unit); top(); }) : null,
          button('ghost', 'All lessons', () => { map(); top(); }))));
      top();
    };
    step();
  }

  // ------------------------------------------------------------ check-up
  function checkup() {
    const list = data.parts.flatMap((p) => {
      const us = shuffle([...p.ids]).slice(0, 2);
      return us.map((id) => shuffle(units.get(id).ex.filter((e) => e.k === 'pick' || e.k === 'fix'))[0]);
    });
    round({
      title: 'Check-up', list, quit: map,
      onEnd: (right, missed) => {
        const weak = [...new Set(missed.map((e) => exercises.get(e.id).unit))].map((id) => units.get(id));
        show(h('section', { class: 'card result gresult' },
          h('p', { class: 'note' }, 'Check-up'),
          h('p', { class: 'big-score' }, `${right.length} / ${list.length}`),
          h('p', {}, weak.length ? 'Start with these lessons:' : 'Nothing missed: try the Advanced lessons.')),
        h('div', { class: 'gunits' }, weak.map((u) => { const b = button('gunit', null, () => { lesson(u); top(); }); b.replaceChildren(h('span', { class: 'gut' }, h('strong', {}, u.title), h('span', { class: `glv l${u.level}` }, LEVELS[u.level])), '→'); return b; })),
        h('div', { class: 'row' }, button('ghost', 'All lessons', () => { map(); top(); })));
        top();
      },
    });
  }

  // -------------------------------------------------------------- sprint
  /** One record for each length (one minute: the first one, `sprint`). */
  const record = (p, n) => (n === 60 ? p.sprint : p.sprints?.[n]) || 0;
  const long = (n) => (n < 60 ? `${n}-second` : `${n / 60}-minute`);
  function sprint() {
    const SPRINT = get('sprint');
    const list = shuffle([...exercises.values()].filter((e) => e.k === 'pick'));
    let i = 0;
    let ok = 0;
    let over = false;
    const missed = [];
    let end = Date.now() + SPRINT * 1000;
    let paused = false;
    const clock = h('strong', { class: 'gclock', role: 'timer' }, String(SPRINT));
    const score = h('span', {}, '0 right');
    const fill = h('span', { class: 'pfill' });
    const box = h('section', { class: 'card quiz gquiz' });
    show(h('div', { class: 'gtop' }, button('link-btn', '← Stop', () => { over = true; map(); top(); }), clock, score), h('div', { class: 'pbar' }, fill), box);
    const finish = () => {
      over = true;
      const p = progress();
      const was = record(p, SPRINT);
      const better = ok > was;
      if (better) { if (SPRINT === 60) p.sprint = ok; else p.sprints[SPRINT] = ok; saveProgress(p); }
      show(h('section', { class: 'card result gresult' }, h('p', { class: 'note' }, `${long(SPRINT)} sprint`), h('p', { class: 'big-score' }, String(ok)),
        h('p', {}, better ? 'New record!' : `Your record: ${was}.`),
        h('div', { class: 'row gmid' }, button('primary', 'Play again', sprint), button('ghost', 'All lessons', () => { map(); top(); }))),
      missed.length ? h('section', { class: 'card' }, h('h2', {}, 'To look at again'), missed.map((e) => h('div', { class: 'gmiss' }, explain(e, ctx)))) : null);
      top();
    };
    const step = () => {
      if (over || paused) return;
      const e = list[i++ % list.length];
      box.replaceChildren(exercise(e, (good) => {
        if (over) return;
        if (good) ok++; else { missed.push(e); addReview('grammar', e.id); }
        score.textContent = `${ok} right`;
        setTimeout(step, good ? 450 : 1300);
      }));
    };
    const tick = () => {
      const left = Math.max(0, end - Date.now());
      clock.textContent = String(Math.ceil(left / 1000));
      fill.style.width = `${(left / SPRINT) / 10}%`;
      if (!left) { clearInterval(timer); finish(); }
    };
    const run = () => { paused = false; step(); clearInterval(timer); timer = setInterval(tick, 200); };
    // Another module is open: the clock stops until the learner says go.
    pauseSprint = () => {
      if (over || paused) return;
      paused = true;
      clearInterval(timer);
      const left = Math.max(1000, end - Date.now());
      box.replaceChildren(h('h2', {}, 'Paused'), h('p', {}, `${Math.ceil(left / 1000)} seconds left.`), h('div', { class: 'row' }, button('primary big', 'Resume →', () => { end = Date.now() + left; run(); })));
    };
    run();
  }

  const want = units.get(new URLSearchParams(location.search).get('l'));
  if (want) lesson(want); else map();
  return { stop: quiet, pause: () => { stopAudio(); pauseSprint?.(); } };
}

registerDeck({
  id: 'grammar',
  title: 'Grammaire',
  load: async () => { await load(); return exercises; },
  flash: (e, ctx) => {
    const front = {
      pick: () => [h('p', { class: 'fq' }, 'What is missing?'), h('p', { class: 'qsentence', lang: 'en' }, e.s.replace('___', '_____')), h('p', { class: 'note', lang: 'en' }, [e.a, ...e.w].sort().map(label).join('  ·  '))],
      fix: () => [h('p', { class: 'fq' }, 'Where is the mistake?'), h('p', { class: 'qsentence', lang: 'en' }, e.pre + e.no + e.post)],
      order: () => [h('p', { class: 'fq' }, 'Put the words in order.'), h('p', { class: 'qsentence', lang: 'en' }, shuffle(pieces(e.a[0]).words).join(' / '))],
      write: () => [h('p', { class: 'fq' }, e.ask), h('p', { class: 'qsentence', lang: 'en' }, e.s)],
      sort: () => [h('p', { class: 'fq' }, `Sort: ${e.groups.map((g) => g.label).join(' or ')}?`), h('p', { class: 'qsentence', lang: 'en' }, e.groups.flatMap((g) => g.items).sort().join(' · '))],
    }[e.k]();
    const back = e.k === 'sort' ? e.groups.map((g) => h('p', { lang: 'en' }, h('strong', {}, `${g.label}: `), g.items.join(', '))) : explain(e, ctx);
    return { front, back: [...back, h('p', { class: 'note' }, units.get(e.unit).idea)] };
  },
});
