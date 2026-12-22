// "Révisions": spaced repetition for everything the learner gets wrong or
// marks "à réviser", whatever the module (expressions, phrasal verbs, faux
// amis, irregular verbs).
//
// Leitner boxes: a new card is in box 0 (due today). "Je savais" moves it up
// one box, "À revoir" sends it back to box 0. The next review comes after
// 0, 1, 3, 7, 16 then 35 days; after box 5 the card counts as learned.
// Everything stays on this device (localStorage).
import { h } from './dom.js';

const STORE = 'dl.review.v1';
const WAIT = [0, 1, 3, 7, 16, 35];
const MAX_SESSION = 20;

// ------------------------------------------------------------ storage
const today = () => {
  const d = new Date();
  return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 864e5);
};
function load() {
  try {
    const p = JSON.parse(localStorage.getItem(STORE) || '{}');
    return p && typeof p.items === 'object' && p.items ? p : { items: {} };
  } catch { return { items: {} }; }
}
function save(p) {
  try { localStorage.setItem(STORE, JSON.stringify(p)); } catch { /* private mode */ }
  for (const fn of listeners) fn();
}
const listeners = new Set();
/** Called whenever the review list changes (badges). */
export const onReviewChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

const keyOf = (deck, id) => `${deck}:${id}`;

/** Add a card (or send it back to the first box): due today. */
export function addReview(deck, id) {
  const p = load();
  p.items[keyOf(deck, id)] = { b: 0, d: today() };
  save(p);
}
export function removeReview(deck, id) {
  const p = load();
  delete p.items[keyOf(deck, id)];
  save(p);
}
export const inReview = (deck, id) => Boolean(load().items[keyOf(deck, id)]);

function grade(key, ok) {
  const p = load();
  const c = p.items[key];
  if (!c) return;
  c.b = ok ? Math.min(c.b + 1, WAIT.length - 1) : 0;
  c.d = today() + WAIT[c.b];
  save(p);
}

/** { due, total, learned } for the badges and the hub. */
export function reviewCounts() {
  const t = today();
  const all = Object.values(load().items);
  return {
    due: all.filter((c) => c.d <= t).length,
    total: all.length,
    learned: all.filter((c) => c.b >= WAIT.length - 1).length,
  };
}

// --------------------------------------------------------------- decks
// Each module registers the cards it can show:
//   { id, title, load: () => Promise<Map(id → item)>, flash(item, ctx) → { front, back, word } }
const decks = new Map();
export const registerDeck = (deck) => { decks.set(deck.id, deck); };

/** A toggle button "À réviser" for one item, used inside the cards. */
export function reviewToggle(deck, id) {
  const label = () => (inReview(deck, id) ? '✓ Dans mes révisions' : '+ À réviser');
  const b = h('button', { type: 'button', class: 'ghost small rv', 'aria-pressed': String(inReview(deck, id)) }, label());
  b.addEventListener('click', () => {
    if (inReview(deck, id)) removeReview(deck, id); else addReview(deck, id);
    b.setAttribute('aria-pressed', String(inReview(deck, id)));
    b.textContent = label();
  });
  return b;
}

// ------------------------------------------------------------------ UI
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

async function dueCards() {
  const t = today();
  const entries = Object.entries(load().items).filter(([, c]) => c.d <= t);
  const byDeck = new Map();
  for (const [key] of entries) {
    const [deck, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
    if (!decks.has(deck)) continue;
    if (!byDeck.has(deck)) byDeck.set(deck, []);
    byDeck.get(deck).push({ key, deck, id });
  }
  const out = [];
  for (const [deck, list] of byDeck) {
    const items = await decks.get(deck).load().catch(() => null);
    if (!items) continue;
    for (const c of list) {
      const it = items.get(c.id);
      if (it) out.push({ ...c, it });
      else grade(c.key, true); // the item no longer exists: let it go
    }
  }
  // Oldest boxes first, then mixed.
  return shuffle(out).slice(0, MAX_SESSION);
}

function nextDueText() {
  const t = today();
  const later = Object.values(load().items).map((c) => c.d).filter((d) => d > t).sort((a, b) => a - b)[0];
  if (later == null) return '';
  const n = later - t;
  return n === 1 ? 'Prochaines cartes : demain.' : `Prochaines cartes dans ${n} jours.`;
}

/** Box ladder: how many cards in each box. */
function ladder() {
  const counts = WAIT.map(() => 0);
  for (const c of Object.values(load().items)) counts[c.b]++;
  const names = ['Nouvelles', '1 jour', '3 jours', '1 semaine', '2 semaines', 'Acquises'];
  return h('ol', { class: 'ladder', 'aria-label': 'Cartes par étape' },
    counts.map((n, i) => h('li', { class: `step s${i}` }, h('b', {}, String(n)), h('span', {}, names[i]))));
}

export function mountReview(root, ctx) {
  let session = null;
  const top = () => (ctx.header ? h('div', { class: 'vhead' }, ctx.header()) : null);

  const render = async () => {
    if (!session) {
      const { due, total } = reviewCounts();
      const start = h('button', { type: 'button', class: 'primary big' }, due ? `Réviser ${Math.min(due, MAX_SESSION)} carte${due > 1 ? 's' : ''}` : 'Rien à réviser aujourd’hui');
      start.disabled = !due;
      start.addEventListener('click', async () => {
        start.disabled = true;
        const cards = await dueCards();
        session = { cards, i: 0, flipped: false, ok: 0 };
        render();
      });
      root.replaceChildren(top(), 
        h('section', { class: 'card rvhome' },
          h('p', { class: 'rvbig' }, h('b', {}, String(due)), due > 1 ? ' cartes à revoir aujourd’hui' : ' carte à revoir aujourd’hui'),
          total ? ladder() : null,
          h('div', { class: 'row' }, start),
          h('p', { class: 'note' }, total
            ? `${total} carte${total > 1 ? 's' : ''} en tout. ${nextDueText()}`
            : 'Votre boîte est vide. Les réponses manquées dans les exercices y arrivent toutes seules ; vous pouvez aussi toucher « + À réviser » sur une fiche.')),
        h('section', { class: 'card rvhow' },
          h('h2', {}, 'Comment ça marche'),
          h('p', {}, 'Chaque carte revient de moins en moins souvent quand vous la savez : le lendemain, puis 3 jours plus tard, une semaine, deux semaines, un mois. Si vous l’avez oubliée, elle repart au début.'),
          h('p', { class: 'note' }, 'Tout reste sur cet appareil.')));
      return;
    }
    const s = session;
    if (s.i >= s.cards.length) {
      const again = h('button', { type: 'button', class: 'primary' }, 'Terminé');
      again.addEventListener('click', () => { session = null; render(); });
      root.replaceChildren(top(), h('section', { class: 'card result' },
        h('p', { class: 'big-score' }, `${s.ok} / ${s.cards.length}`),
        h('p', {}, s.ok === s.cards.length ? 'Tout juste : bravo !' : 'Les cartes manquées reviendront demain.'),
        h('p', { class: 'note' }, nextDueText()),
        h('div', { class: 'row' }, again)));
      ctx.done?.();
      return;
    }
    const c = s.cards[s.i];
    const deck = decks.get(c.deck);
    const f = deck.flash(c.it, ctx);
    const back = h('div', { class: 'fback', hidden: true }, f.back);
    const reveal = h('button', { type: 'button', class: 'primary' }, 'Voir la réponse');
    const knew = h('button', { type: 'button', class: 'primary good' }, '✓ Je savais');
    const forgot = h('button', { type: 'button', class: 'ghost' }, '↺ À revoir');
    const answer = h('div', { class: 'row fbtns', hidden: true }, forgot, knew);
    reveal.addEventListener('click', () => { back.hidden = false; answer.hidden = false; reveal.hidden = true; knew.focus(); });
    const next = (ok) => { grade(c.key, ok); if (ok) s.ok++; s.i++; render(); };
    knew.addEventListener('click', () => next(true));
    forgot.addEventListener('click', () => next(false));
    const pct = Math.round((s.i / s.cards.length) * 100);
    root.replaceChildren(top(), 
      h('div', { class: 'pbar' }, h('span', { class: 'pfill', 'data-pct': String(pct) }), h('span', { class: 'plabel' }, `${s.i + 1} / ${s.cards.length}`)),
      h('section', { class: `card flash deck-${c.deck}` },
        h('p', { class: 'fdeck' }, deck.title),
        h('div', { class: 'ffront' }, f.front),
        back,
        h('div', { class: 'row' }, reveal),
        answer),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'link-btn', onclick: () => { session = null; render(); } }, '← Arrêter')));
    for (const el of root.querySelectorAll('.pfill')) el.style.width = `${el.dataset.pct}%`;
    reveal.focus({ preventScroll: true });
  };
  render();
}
