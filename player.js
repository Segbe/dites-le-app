// The podcast player: one place at the bottom of the app, outside every module.
// A frame that is moved or removed starts again, so this one never is: the
// sound goes on while the learner looks up a word or changes module. Elsewhere
// than on the podcast page it folds into a thin bar (the frame keeps its size,
// only hidden); a tap opens it again to pause.
import { h } from './dom.js';

let dock = null; // { el, box, bar, prev, next, id }
let queue = null; // what comes before and after: { id, items: [{ id, src, title, show }] }
let home = false; // on the podcast page

const nav = () => document.querySelector('.modules');
/** Above the tabs on a phone, in the corner elsewhere; the page keeps room for it. */
function place() {
  const root = document.documentElement.style;
  if (!dock) { root.removeProperty('--dock'); return; }
  const n = nav();
  dock.el.style.bottom = `${n && getComputedStyle(n).position === 'fixed' ? n.offsetHeight : 16}px`;
  root.setProperty('--dock', `${dock.el.offsetHeight + 8}px`);
}
function fold(yes) {
  if (!dock) return;
  dock.el.classList.toggle('folded', yes);
  dock.box.inert = yes;
  dock.bar.setAttribute('aria-expanded', String(!yes));
  place();
}
export function closePlayer() {
  if (!dock) return;
  dock.el.remove();
  dock = null;
  queue = null;
  place();
  document.dispatchEvent(new CustomEvent('dl:player'));
}
/** What is in the player: the id given to openPlayer, or null. */
export const playing = () => dock?.id || null;

const at = () => (queue && dock ? queue.items.findIndex((x) => x.id === dock.id) : -1);
/** One step in the list. The new episode is there at once; Apple's player waits for a tap on ▶. */
function step(n) {
  const item = queue?.items[at() + n];
  if (item && at() >= 0) load(item);
}
function steps() {
  if (!dock) return;
  const i = at();
  const alone = i < 0 || queue.items.length < 2;
  for (const [b, n, name] of [[dock.prev, -1, 'Épisode précédent'], [dock.next, 1, 'Épisode suivant']]) {
    const to = i < 0 ? null : queue.items[i + n];
    b.hidden = alone;
    b.disabled = !to;
    b.title = to ? `${name} : ${to.title}` : name;
    b.setAttribute('aria-label', b.title);
  }
}
/** The list being played has changed (an episode added, moved, taken out). */
export function updateQueue(id, items) {
  if (queue?.id !== id) return;
  queue = { id, items };
  steps();
}
/** list: { id, items }, to go to the previous and next episodes from the player. */
export function openPlayer(item, list = null) {
  if (list || dock?.id !== item.id) queue = list;
  if (dock?.id === item.id) { steps(); fold(false); return; }
  load(item);
}
function load({ id, src, title, show }) {
  if (!dock) {
    const el = h('section', { class: 'pdock', 'aria-label': 'Podcast en cours' });
    const bar = h('button', { type: 'button', class: 'pbar', 'aria-controls': 'pdock-box' });
    bar.addEventListener('click', () => fold(!el.classList.contains('folded')));
    const box = h('div', { class: 'pbox', id: 'pdock-box' });
    const prev = h('button', { type: 'button', class: 'pstep prev', onclick: () => step(-1) }, '⏮\uFE0E');
    const next = h('button', { type: 'button', class: 'pstep next', onclick: () => step(1) }, '⏭\uFE0E');
    el.append(h('div', { class: 'phead' }, bar, prev, next, h('button', { type: 'button', class: 'pclose', 'aria-label': 'Arrêter et fermer le podcast', onclick: closePlayer }, '✕')), box);
    document.body.append(el);
    dock = { el, bar, box, prev, next };
  }
  dock.id = id;
  dock.bar.replaceChildren(h('span', { class: 'pchev', 'aria-hidden': 'true' }), h('span', { class: 'ptxt' }, h('b', { lang: 'en' }, title), h('span', {}, show)));
  dock.box.replaceChildren(h('iframe', {
    src, title: `${title} : lecteur Apple Podcasts`,
    allow: 'autoplay; encrypted-media; clipboard-write',
    // The player plays, and nothing else: a tap on its picture or its title
    // can't open another page (no popups, no top navigation).
    sandbox: 'allow-scripts allow-same-origin',
    referrerpolicy: 'no-referrer',
  }));
  steps();
  fold(false);
  document.dispatchEvent(new CustomEvent('dl:player'));
}
/** The screen changed: open on the podcast page, a thin bar elsewhere. */
export function playerFor(onPodcasts) {
  if (home === onPodcasts) { if (!onPodcasts) fold(true); return; }
  home = onPodcasts;
  fold(!onPodcasts);
}
globalThis.window?.addEventListener('resize', place);
