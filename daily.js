// "Aujourd'hui": about ten minutes a day, on the home page. Four steps, chosen
// from what this device already knows: cards due, a grammar lesson, a round of
// pictures, three sentences to say. A day counts when the four are done.
// The workshops announce finished work with a "dl:step" event.
import { h } from './dom.js';
import { reviewCounts, today } from './review.js';
import { sayButton } from './sentences.js';
import { canRecognise } from './sayit.js';
import { loadMap, loadSounds, weakest } from './soundmap.js';
import { backupCard, backupDue, saveCopy, snoozeBackup, protect } from './backup.js';

const STORE = 'dl.daily.v1';
const SAY = 3;
const MAX_REVIEW = 10;
export const STEPS = ['review', 'grammar', 'pictures', 'say'];

// ---------------------------------------------------------- pure (tested)
/** Today's record; a new day starts from zero but keeps the past days. */
export function forDay(p, day, due) {
  const days = Array.isArray(p?.days) ? p.days.filter(Number.isInteger) : [];
  if (p && p.day === day) return { day, goal: Number.isInteger(p.goal) ? p.goal : 0, done: { ...(p.done || {}) }, days };
  return { day, goal: Math.min(MAX_REVIEW, due), done: {}, days };
}
export function isDone(p, step) {
  const n = Number(p.done[step]) || 0;
  return n >= (step === 'review' ? p.goal : step === 'say' ? SAY : 1);
}
export const allDone = (p) => STEPS.every((s) => isDone(p, s));
/** Days in a row, up to today (or yesterday, if today isn't finished yet). */
export function streak(days, day) {
  const set = new Set(days);
  let d = set.has(day) ? day : day - 1;
  let n = 0;
  while (set.has(d)) { n++; d--; }
  return n;
}
/** Three sentences a day, going round the whole list before repeating. */
export function pickDaily(list, day, n = SAY) {
  const step = [37, 41, 43].find((s) => list.length % s) || 1;
  return Array.from({ length: Math.min(n, list.length) }, (_, i) => list[((day * n + i) * step) % list.length]);
}

// ---------------------------------------------------------------- storage
function load() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch { /* start again */ }
  return forDay(p, today(), reviewCounts().due);
}
const save = (p) => { try { localStorage.setItem(STORE, JSON.stringify(p)); } catch { /* private mode */ } };

let nav = () => {};
let repaint = () => {};
let sentences = null;
/** The weakest sounds take turns, one a day; { sound, list } or null. */
async function soundOfDay() {
  const map = loadMap().s;
  const ids = weakest(map, Object.keys(map)).slice(0, 3);
  if (!ids.length) return null;
  const s = (await loadSounds()).byId.get(ids[today() % ids.length]);
  return s ? { title: s.title, list: s.say } : null;
}
async function getSentences() {
  if (!sentences) {
    const get = (f) => fetch(f).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
    const [speech, grammar] = await Promise.all([get('speech.json'), get('grammar.json')]);
    sentences = [...speech.items.map((x) => x.en), ...grammar.units.flatMap((u) => u.ex).filter((e) => e.k === 'order').map((e) => e.a[0])];
  }
  return sentences;
}

const TEXT = {
  review: (p) => (p.goal ? [`Revoir ${p.goal} carte${p.goal > 1 ? 's' : ''}`, 'Vos erreurs, au bon moment'] : ['Révisions', 'Rien à revoir aujourd’hui']),
  grammar: () => ['Une leçon de grammaire', 'Une minute à lire, puis un jeu'],
  pictures: () => ['Dix images à nommer', 'What is this called?'],
  say: () => ['Trois phrases à dire', 'Écoutez, puis à vous'],
};
const SUB = { review: 'revisions', grammar: 'grammar', pictures: 'pictures' };

/** Count work done; tell the learner what comes next. */
function mark(step, n = 1) {
  if (!STEPS.includes(step)) return;
  const p = load();
  const before = isDone(p, step);
  const full = allDone(p);
  p.done[step] = Math.min(99, (Number(p.done[step]) || 0) + n);
  if (allDone(p) && !p.days.includes(p.day)) p.days = [...p.days, p.day].slice(-400);
  save(p);
  protect();
  repaint();
  if (!before && isDone(p, step) && !full) toast(p);
}

function toast(p) {
  document.querySelector('.daytoast')?.remove();
  const next = STEPS.find((s) => !isDone(p, s));
  const n = streak(p.days, p.day);
  const close = h('button', { type: 'button', class: 'dtx', 'aria-label': 'Fermer' }, '×');
  const text = next ? h('span', {}, h('b', {}, 'Étape faite ✓ '), `Suite : ${TEXT[next](p)[0].toLowerCase()}`) : h('span', {}, h('b', {}, 'Journée complète ! '), n > 1 ? `🔥 ${n} jours de suite` : 'À demain ?');
  const el = h('div', { class: 'daytoast', role: 'status' }, text, next ? h('button', { type: 'button', class: 'dtgo', onclick: () => { el.remove(); open(next); } }, 'Continuer →') : null, close);
  close.addEventListener('click', () => el.remove());
  document.body.append(el);
  setTimeout(() => el.remove(), 12000);
}

let sayOpen = false;
function open(step) {
  if (step === 'say') {
    sayOpen = true;
    nav(null);
    document.querySelector('.dsay')?.scrollIntoView({ block: 'center' });
  } else { nav(SUB[step]); }
}

/** The three sentences, inside the card. */
function sayPanel() {
  const box = h('div', { class: 'dsay' }, h('p', { class: 'note' }, 'Chargement…'));
  Promise.all([soundOfDay().catch(() => null), getSentences()]).then(([sod, all]) => {
    const list = sod ? sod.list : all;
    const spoken = new Set();
    box.replaceChildren(sod ? h('p', { class: 'note' }, `Choisies pour vous : ${sod.title.charAt(0).toLowerCase()}${sod.title.slice(1)}.`) : '', ...pickDaily(list, today()).map((s) => {
      const tick = h('span', { class: 'dtick', 'aria-hidden': 'true' });
      const did = h('button', { type: 'button', class: 'link-btn', hidden: canRecognise() }, 'Je l’ai dite ✓');
      const row = h('div', { class: 'dsent' }, tick, h('div', {}, h('p', { lang: 'en' }, s), h('div', { class: 'row' }, sayButton(s), did)));
      const ok = () => {
        if (spoken.has(s)) return;
        spoken.add(s);
        row.classList.add('done');
        did.hidden = true;
        if (!isDone(load(), 'say')) mark('say');
      };
      row.addEventListener('dl:said', ok);
      row.addEventListener('dl:sayfail', () => { if (!spoken.has(s)) did.hidden = false; });
      did.addEventListener('click', ok);
      return row;
    }));
  }).catch(() => { sentences = null; box.replaceChildren(h('p', { class: 'note' }, 'Les phrases n’ont pas pu être chargées. Réessayez plus tard.')); });
  return box;
}

/** The home page block: today's path, then (elsewhere on the page) the backup card. */
export function dailyCard() {
  const el = h('section', { class: 'card daycard' });
  const bar = h('span', { class: 'dfill' });
  const headline = h('div', { class: 'dhead' });
  const steps = h('ol', { class: 'dsteps' });
  const foot = h('div', {});
  let panel = null;
  const paint = () => {
    const p = load();
    save(p);
    const k = STEPS.filter((s) => isDone(p, s)).length;
    const n = streak(p.days, p.day);
    const next = STEPS.find((s) => !isDone(p, s));
    const week = Array.from({ length: 7 }, (_, i) => p.day - 6 + i);
    headline.replaceChildren(
      h('div', {}, h('h2', {}, next ? 'Aujourd’hui · 10 minutes' : 'Bravo, journée complète !'),
        h('p', {}, n ? `🔥 ${n} jour${n > 1 ? 's' : ''} de suite` : 'Quatre petites étapes. Commencez votre série !')),
      h('div', { class: 'dweek', role: 'img', 'aria-label': `${week.filter((d) => p.days.includes(d)).length} jours complets sur les 7 derniers` },
        week.map((d) => h('span', { class: `${p.days.includes(d) ? 'on' : ''}${d === p.day ? ' now' : ''}` }, 'JVSDLMM'[((d % 7) + 7) % 7]))));
    bar.style.width = `${k * 25}%`;
    steps.replaceChildren(...STEPS.map((s) => {
      const [title, sub] = TEXT[s](p);
      const ok = isDone(p, s);
      const c = Number(p.done[s]) || 0;
      const part = !ok && c && s !== 'grammar' && s !== 'pictures' ? ` · ${c} / ${s === 'say' ? SAY : p.goal}` : '';
      const b = h('button', { type: 'button', class: `dstep${ok ? ' done' : ''}${s === next ? ' next' : ''}` },
        h('span', { class: 'dtick', 'aria-hidden': 'true' }), h('span', {}, h('strong', {}, title), h('small', {}, sub + part)), h('span', { class: 'sr' }, ok ? 'fait' : 'à faire'), h('span', { class: 'dgo', 'aria-hidden': 'true' }, ok ? '' : s === next ? 'Commencer' : '→'));
      b.addEventListener('click', () => { if (s === 'say') { sayOpen = !sayOpen; paint(); } else open(s); });
      const li = h('li', {}, b);
      if (s === 'say') { if (sayOpen) { panel ||= sayPanel(); li.append(panel); } else panel = null; b.setAttribute('aria-expanded', String(sayOpen)); }
      return li;
    }));
    foot.replaceChildren(...(backupDue() ? [h('div', { class: 'dremind' }, h('p', {}, 'Vos progrès n’ont pas de copie récente. Un petit fichier suffit pour ne rien perdre.'),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'ghost small', onclick: () => { saveCopy(); paint(); } }, 'Enregistrer une copie'),
        h('button', { type: 'button', class: 'link-btn', onclick: () => { snoozeBackup(); paint(); } }, 'Plus tard')))] : []));
  };
  repaint = () => { if (el.isConnected) paint(); };
  el.append(headline, h('div', { class: 'dbar' }, bar), steps, foot);
  paint();
  return el;
}

let notice = '';
/** The "Vos progrès" card; after a restore the page starts again with the merged data. */
export function progressCard() {
  const { el, say } = backupCard((text) => { try { sessionStorage.setItem('dl.notice', text); } catch { /* fine */ } location.reload(); });
  try { notice ||= sessionStorage.getItem('dl.notice') || ''; sessionStorage.removeItem('dl.notice'); } catch { /* fine */ }
  if (notice) {
    say(notice);
    notice = '';
    requestAnimationFrame(() => el.scrollIntoView({ block: 'center' }));
  }
  return el;
}

/** app.js gives the way to a workshop (nav('grammar')) or home (nav(null)). */
export function initDaily(goTo) {
  nav = goTo;
  document.addEventListener('dl:step', (e) => mark(e.detail?.step, e.detail?.n || 1));
  document.addEventListener('dl:copied', () => repaint());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) repaint(); });
}
