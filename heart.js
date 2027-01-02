// Atelier · Le cœur: feelings and love as a way into everything else.
//   the pyramid      five vocabulary packs, one per level of needs (terms.js)
//   love lines       what a French love line becomes in real English (heart.json)
//   letters          love letters which teach science, money, history… and grammar
//   love, scenes     the other packs and the role-plays of the same theme
import { get } from './settings.js';
import { h, stepDone, placeUrl } from './dom.js';
import { shuffle } from './bank.js';
import { addReview, registerDeck } from './review.js';
import { sayButton } from './sentences.js';
import { canSpeak } from './audio.js';

const STORE = 'dl.heart.v1';
// From the top of the pyramid to its base.
const LEVELS = [['elan', 'S’accomplir', 'inspired, fulfilled, free'], ['estime', 'S’estimer', 'proud, confident, ashamed'], ['appartenance', 'Aimer, appartenir', 'lonely, touched, to miss'], ['securite', 'Se sentir en sécurité', 'safe, worried, relieved'], ['besoins', 'Le corps', 'starving, exhausted, cosy']];
let data = null;
let loading = null;
const json = (f) => fetch(f).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
function load() {
  loading ||= Promise.all([json('heart.json'), json('terms.json'), json('roleplay.json')]).then(([d, t, r]) => { data = { ...d, packs: t.packs, scenes: r.scenes.filter((s) => s.group === 'Le cœur') }; return data; }).catch((e) => { loading = null; throw e; });
  return loading;
}
const isObj = (v) => v && typeof v === 'object';
const progress = () => { try { const p = JSON.parse(localStorage.getItem(STORE) || '{}'); return { best: isObj(p.best) ? p.best : {} }; } catch { return { best: {} }; } };
const save = (id, n) => { const p = progress(); p.best[id] = Math.max(Number(p.best[id]) || 0, n); try { localStorage.setItem(STORE, JSON.stringify(p)); } catch { /* private mode */ } };
const btn = (cls, t, fn) => h('button', { type: 'button', class: cls, onclick: fn }, t);
const stars = (n) => h('span', { class: 'gstars', role: 'img', 'aria-label': `${n} étoiles sur 3` }, [1, 2, 3].map((i) => h('span', { class: i <= n ? 'on' : '' }, '★')));
const starsOf = (good, n) => (good >= n ? 3 : good >= n * 0.75 ? 2 : good >= n * 0.5 ? 1 : 0);
const open = (sub, id) => document.dispatchEvent(new CustomEvent('dl:lesson', { detail: { sub, id } }));
const lessonLink = (x) => btn('link-btn', `Grammar: ${x.lesson} →`, () => open('grammar', x.unit));

export async function mountHeart(root, ctx) {
  const top = () => window.scrollTo({ top: 0 });
  const show = (...kids) => { root.replaceChildren(h('div', { class: 'vhead' }, ctx.header()), ...kids.flat().filter(Boolean)); };
  const setUrl = (id) => placeUrl(root, `?m=atelier&s=heart${id ? `&l=${id}` : ''}`);
  const back = () => btn('link-btn', '← Le cœur', () => { menu(); top(); });
  show(h('p', { class: 'note' }, 'Chargement…'));
  try { await load(); } catch {
    show(h('p', {}, 'Ce module n’a pas pu être chargé.'), h('div', { class: 'row' }, btn('primary', 'Réessayer', () => mountHeart(root, ctx))));
    return;
  }
  const tile = (icon, title, sub, id, fn) => {
    const b = btn('rpcard', null, () => { fn(); top(); });
    b.append(h('span', { class: 'rpicon', 'aria-hidden': 'true' }, icon), h('span', {}, h('strong', {}, title), h('span', { class: 'glv' }, sub)), id ? stars(progress().best[id] || 0) : '');
    return b;
  };

  let part = 0; // the tab of the start page
  function menu() {
    setUrl(null);
    const packs = data.packs.filter((p) => p.group === 'Amour');
    const grid = (...x) => h('div', { class: 'rpgrid' }, ...x);
    const parts = [
      ['Ressentir', () => [h('p', { class: 'note' }, 'Que ressentez-vous ? Touchez un étage pour trouver le mot juste.'),
        h('div', { class: 'pyramid', role: 'group', 'aria-label': 'La pyramide des besoins' }, LEVELS.map(([id, t, ex], i) => {
          const b = btn(`pyr p${i + 1}`, null, () => open('terms', id));
          b.append(h('strong', {}, t), h('span', { lang: 'en' }, ex));
          return b;
        })),
        h('p', { class: 'note' }, 'D’après les besoins décrits par Abraham Maslow. L’ordre aide à retenir : dans la vie, tout se mélange, et la pyramide elle-même a été dessinée par d’autres que lui.')]],
      ['Déclarer', () => [h('p', { class: 'note' }, 'Vos plus belles phrases en français, et ce qu’un anglophone dirait vraiment.'), grid(data.themes.map((t) => tile(t.icon, t.title, `${t.items.length} phrases`, t.id, () => lines(t))))]],
      ['Lettres', () => [h('p', { class: 'note' }, 'Des lettres d’amour qui parlent aussi de la Lune, du pain ou du hors-jeu.'), grid(data.letters.map((a) => tile(a.icon, a.title, `${a.topic} · ${a.point}`, a.id, () => letter(a))))]],
      ['Mots', () => [h('p', { class: 'note' }, 'De la première rencontre à la rupture, sans oublier l’argot des applis.'), grid(packs.map((p) => tile(p.icon, p.title, `${p.terms.length} mots · ${p.say.length} phrases`, null, () => open('terms', p.id))))]],
      ['Jouer', () => [h('p', { class: 'note' }, 'On vous parle, vous répondez. Tous les personnages sont adultes.'), grid(data.scenes.map((s) => tile(s.icon, s.title, `Role-play · ${s.who}`, null, () => open('roleplay', s.id))))]],
    ];
    const body = h('div', { class: 'hpart' });
    const tabs = parts.map(([t, make], i) => btn('seg', t, () => { part = i; tabs.forEach((x, n) => x.setAttribute('aria-pressed', String(n === i))); body.replaceChildren(...make()); }));
    tabs[part].click();
    show(h('p', {}, 'On retient mieux ce qui nous touche. Dites ce que vous ressentez, séduisez, consolez. Et, l’air de rien, apprenez un peu de grammaire, de science et d’histoire.'),
      h('div', { class: 'segs htabs', role: 'group', 'aria-label': 'Le cœur' }, tabs), body,
      h('p', { class: 'note acredits' }, 'Textes et dialogues originaux. L’argot a été vérifié dans des dictionnaires, cités dans son thème. Un exercice de langue, pas des conseils de vie.'));
  }

  // -------------------------------------------------------- the love lines
  function lines(t) {
    setUrl(t.id);
    const go = () => btn('primary big', 'Play →', () => { game(t); top(); });
    show(h('div', { class: 'gtop' }, back(), stars(progress().best[t.id] || 0)),
      h('div', { class: 'ttitle' }, h('h2', {}, `${t.icon} ${t.title}`), go()),
      h('p', {}, t.intro),
      h('div', { class: 'tcards' }, t.items.map((x) => {
        const copy = navigator.clipboard ? btn('link-btn', 'Copy', async () => { try { await navigator.clipboard.writeText(x.en); copy.textContent = 'Copied ♥\uFE0E'; } catch { copy.textContent = 'Not copied'; } }) : null;
        return h('article', { class: 'tcard' },
          h('p', { class: 'tfr' }, x.fr), h('p', { class: 'ten', lang: 'en' }, x.en), h('div', { class: 'trow' }, sayButton(x.en), copy),
          h('p', { class: 'hno', lang: 'en' }, h('span', { 'aria-hidden': 'true' }, '✗ '), h('s', {}, x.trap)),
          h('p', { class: 'tnote' }, x.why), h('div', {}, lessonLink(x)));
      })),
      h('div', { class: 'row gmid' }, go()));
  }

  /** One question after the other, then the score. q: { ask, options, right, after } */
  function quiz(name, id, qs, again, extra = [], before = { good: 0, n: 0 }) {
    const box = h('section', { class: 'card quiz' });
    let i = 0;
    let good = 0;
    show(h('div', { class: 'gtop' }, btn('link-btn', '← Stop', () => { again.stop(); top(); }), h('strong', {}, name), h('span', {})), box);
    const step = () => {
      if (i >= qs.length) {
        good += before.good; // a letter: its gaps count too
        const all = qs.length + before.n;
        const n = starsOf(good, all);
        save(id, n);
        stepDone('heart', 1);
        box.replaceWith(h('div', { class: 'card gresult' }, h('div', { class: 'gbig' }, stars(n)), h('p', { class: 'big-score' }, `${good} / ${all}`), h('p', {}, n === 3 ? 'Sans faute !' : 'Encore un essai ?')), ...extra,
          h('div', { class: 'row gmid' }, btn('primary', 'Play again', () => { again.start(); top(); }), btn('ghost', 'Le cœur', () => { menu(); top(); })));
        top();
        return;
      }
      const q = qs[i];
      const after = h('div', { class: 'gafter', hidden: true, 'aria-live': 'polite' });
      const list = shuffle([...q.options]);
      const buttons = list.map((o) => {
        const b = btn('opt', o, () => {
          buttons.forEach((x, n) => { x.disabled = true; if (list[n] === q.right) x.classList.add('right'); });
          const ok = o === q.right;
          if (ok) good++; else { b.classList.add('wrong'); q.miss?.(); }
          after.replaceChildren(h('p', { class: ok ? 'good' : 'bad' }, ok ? 'Right!' : 'Not quite.'), ...q.after(), h('div', { class: 'row' }, btn('primary', i + 1 < qs.length ? 'Next →' : 'Finish', () => { i++; step(); })));
          after.hidden = false;
          after.querySelector('.primary').focus({ preventScroll: true });
          after.scrollIntoView({ block: 'nearest' });
        });
        b.lang = 'en';
        return b;
      });
      box.replaceChildren(h('p', { class: 'note' }, `${i + 1} / ${qs.length}`), ...q.ask, h('div', { class: 'opts' }, buttons), after);
    };
    step();
  }
  function game(t) {
    const list = shuffle([...t.items]).slice(0, get('round'));
    quiz(`${t.icon} ${t.title}`, t.id, list.map((x) => ({
      ask: [h('p', { class: 'fq' }, 'What would an English speaker say?'), h('p', { class: 'qsentence' }, x.fr)],
      // The right line, its word-for-word trap, and another line of the theme.
      options: [x.en, x.trap, shuffle(t.items.filter((o) => o.en !== x.en))[0].en],
      right: x.en,
      miss: () => addReview('heart', x.en),
      after: () => [h('p', { lang: 'en' }, h('b', {}, x.en), ' ', sayButton(x.en)), h('p', { class: 'note' }, x.why), lessonLink(x)],
    })), { start: () => game(t), stop: () => lines(t) });
  }

  // ----------------------------------------------------------- the letters
  function letter(a) {
    setUrl(a.id);
    let good = 0;
    let done = 0;
    const gaps = [];
    const card = h('article', { class: 'card letter' });
    const ask = h('div', { class: 'lask', 'aria-live': 'polite' });
    const whole = (p) => p.en.map((x) => (Array.isArray(x) ? x[0] : x)).join('');
    for (const p of a.text) {
      card.append(h('p', { class: 'ltext', lang: 'en' }, p.en.map((x) => {
        if (!Array.isArray(x)) return x;
        const el = h('span', { class: 'lgap' }, '\u00a0…\u00a0');
        gaps.push({ el, words: x });
        return el;
      })), h('details', { class: 'treal' }, h('summary', {}, 'En français'), h('p', { class: 'tfr' }, p.fr)));
    }
    const fill = () => {
      gaps.forEach((g, i) => g.el.classList.toggle('now', i === done));
      if (done >= gaps.length) { finished(); return; }
      const g = gaps[done];
      if (done) g.el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      const words = shuffle([...g.words]);
      ask.replaceChildren(h('p', { class: 'fq' }, `Gap ${done + 1} of ${gaps.length}: choose the right words.`), h('div', { class: 'gbank', lang: 'en' }, words.map((w) => btn('gtile', w, () => {
        const ok = w === g.words[0];
        if (ok) good++;
        g.el.textContent = g.words[0];
        g.el.classList.add(ok ? 'right' : 'wrong');
        if (!ok) g.el.title = `You chose: ${w}`;
        done++;
        fill();
      }))));
    };
    const finished = () => {
      ask.parentElement.classList.remove('ldock'); // the letter can be read in peace
      ask.replaceChildren(h('p', {}, h('b', {}, `${good} / ${gaps.length}`), good === gaps.length ? ' · Perfect grammar.' : ' · In red: the words to look at again.'),
        ...(canSpeak() ? a.text : []).map((p, i) => h('div', { class: 'trow' }, h('span', { class: 'note' }, a.text.length > 1 ? `Paragraph ${i + 1}` : 'The letter'), (() => { const b = h('button', { type: 'button', class: 'say', 'aria-label': `Listen to paragraph ${i + 1}` }, 'listen · device voice'); b.addEventListener('click', () => ctx.speak(whole(p), undefined, b)); return b; })())),
        h('div', { class: 'row' }, btn('primary', 'Did you understand? →', () => { questions(); top(); }), lessonLink(a)));
    };
    const questions = () => quiz(`${a.icon} ${a.title}`, a.id, a.ask.map((q) => ({ ask: [h('p', { class: 'qsentence', lang: 'en' }, q.q)], options: q.a, right: q.a[0], after: () => [] })), { start: () => letter(a), stop: () => letter(a) },
      [h('div', { class: 'card' }, h('p', {}, h('b', {}, 'L’air de rien, vous venez d’apprendre')), h('p', {}, a.learnt), h('p', {}, `Et en grammaire : ${a.point}. `, lessonLink(a)))], { good, n: gaps.length });
    show(h('div', { class: 'gtop' }, back(), stars(progress().best[a.id] || 0)),
      h('h2', {}, `${a.icon} ${a.title}`),
      h('p', { class: 'note' }, `${a.topic} · ${a.point}`),
      card, h('div', { class: 'card ldock' }, ask),
      h('details', { class: 'treal' }, h('summary', {}, 'Useful words'), h('ul', {}, a.words.map(([en, fr]) => h('li', {}, h('b', { lang: 'en' }, en), ` : ${fr}`)))));
    fill();
  }

  const want = new URLSearchParams(location.search).get('l');
  const t = data.themes.find((x) => x.id === want);
  const a = data.letters.find((x) => x.id === want);
  if (t) lines(t); else if (a) letter(a); else menu();
}

registerDeck({
  id: 'heart',
  title: 'Le cœur',
  load: async () => { const d = await load(); return new Map(d.themes.flatMap((t) => t.items.map((x) => [x.en, x]))); },
  flash: (x) => ({
    front: [h('p', { class: 'fq' }, '♥\uFE0E How do you say it?'), h('p', { class: 'qsentence' }, x.fr)],
    back: [h('p', { class: 'fa', lang: 'en' }, h('b', {}, x.en), ' ', sayButton(x.en)), h('p', { class: 'note' }, x.why)],
  }),
});
