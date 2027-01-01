// Module "Atelier" (?m=atelier): fourteen workshops in one place.
//   ?m=atelier                 the hub (tiles, progress, cards to review)
//   ?m=atelier&s=sounds        Les sons (20 lessons and the sound map; &l=th opens one)
//   ?m=atelier&s=roleplay      Role-plays (spoken conversations)
//   ?m=atelier&s=heart         Le cœur (feelings, love, dating)
//   ?m=atelier&s=podcasts      Podcasts, mostly the BBC's (Apple's player)
//   ?m=atelier&s=terms         Mots de la vie (health, pay and money words)
//   ?m=atelier&s=grammar       Grammaire (207 lessons and games)
//   ?m=atelier&s=quantifiers   Quantifiers (every, many, none of…: singular or plural?)
//   ?m=atelier&s=fauxamis      Faux amis
//   ?m=atelier&s=pictures      What is this called? (picture naming game)
//   ?m=atelier&s=phrasal       Phrasal verbs
//   ?m=atelier&s=parler        Le parler naturel (connected speech, dictation)
//   ?m=atelier&s=intonation    Intonation (tags, stress, tones)
//   ?m=atelier&s=shadowing     Shadowing (listen, record, compare)
//   ?m=atelier&s=revisions     Révisions (spaced repetition of every module)
import { h, parkFrames, unparkFrames } from './dom.js';
import { stopListening } from './sayit.js';
import { fauxamisBank } from './fauxamis.js';
import { phrasalBank } from './phrasal.js';
import { idiomsBank } from './idioms.js';
import { mountSpeech } from './speech.js';
import { mountIntonation } from './intonation.js';
import { mountShadowing } from './shadowing.js';
import { mountSounds } from './sounds.js';
import { mountRoleplay } from './roleplay.js';
import { mountTerms } from './terms.js';
import { mountHeart } from './heart.js';
import { mountPodcasts } from './podcasts.js';
import { mountGrammar } from './grammar.js';
import { mountQuantifiers } from './quantifiers.js';
import { mountPictures } from './pictures.js';
import { mountReview, reviewCounts, onReviewChange, registerDeck } from './review.js';
import { withSayIt } from './sayit.js';

export const SUBS = [
  { id: 'sounds', title: 'Les sons', glyph: 'θ', desc: 'Th, h, ship ou sheep… Voir la bouche, entendre la différence, le dire. Et votre carte des sons.', mount: mountSounds, stat: '20 sons' },
  { id: 'roleplay', title: 'Role-plays', glyph: '…', desc: 'Au café, chez le médecin, à la banque, face à votre patron : on vous parle, vous répondez à voix haute.', mount: mountRoleplay, stat: '51 scènes' },
  { id: 'heart', title: 'Le cœur', glyph: '♥\uFE0E', desc: 'Dire ce que vous ressentez, séduire, consoler. Et apprendre la grammaire, la Lune ou le hors-jeu dans des lettres d’amour.', mount: mountHeart, stat: '103 déclarations · 18 lettres' },
  { id: 'podcasts', title: 'Podcasts', glyph: '▶\uFE0E', desc: 'La BBC et quelques autres voix : des émissions choisies par niveau, à écouter ici.', mount: mountPodcasts, stat: '53 émissions' },
  { id: 'terms', title: 'Mots de la vie', glyph: '“”', desc: 'Santé, salaire, argent, émotions : les mots, les expressions et les phrases du quotidien, au Royaume-Uni et en Australie.', mount: mountTerms, stat: '794 mots · 286 phrases' },
  { id: 'grammar', title: 'Grammaire', glyph: 'if', desc: 'Toute la grammaire anglaise en leçons d’une minute et en jeux, avec les pièges français.', mount: mountGrammar, stat: '207 leçons · 2 558 exercices' },
  { id: 'quantifiers', title: 'Quantifiers', glyph: '+s', desc: 'Every, many, much, none of… Après chaque mot de quantité : nom au singulier ou au pluriel ? is ou are ?', mount: mountQuantifiers, stat: '65 quantifieurs · un jeu' },
  { id: 'fauxamis', title: 'Faux amis', glyph: '≠', desc: 'Actually n’est pas « actuellement ». Les pièges qui trompent les francophones.', bank: fauxamisBank, store: 'dl.fauxamis.v1', unit: 'mots' },
  { id: 'pictures', title: 'What is this called?', glyph: '?', desc: 'A picture, a few seconds: name it! Drawings, silhouettes and real photos, by theme or by level.', mount: mountPictures, stat: '2,201 pictures · 25 themes' },
  { id: 'phrasal', title: 'Phrasal verbs', glyph: 'up', desc: 'Get up, look after, run out of : le verbe et sa particule, avec de vraies voix.', bank: phrasalBank, store: 'dl.phrasal.v1', unit: 'verbes' },
  { id: 'parler', title: 'Le parler naturel', glyph: '∿', desc: '« Whaddaya mean? » Contractions, liaisons, sons avalés, et une dictée.', mount: mountSpeech, stat: '7 phénomènes · dictée' },
  { id: 'intonation', title: 'Intonation', glyph: '↗\uFE0E↘\uFE0E', desc: 'Question tags, mot accentué, voix qui monte ou descend.', mount: mountIntonation, stat: 'Tags · accent · mélodie' },
  { id: 'shadowing', title: 'Shadowing', glyph: '≈', desc: 'Écoutez une vraie voix, répétez, enregistrez-vous et comparez.', mount: mountShadowing, stat: '8 thèmes' },
  { id: 'revisions', title: 'Révisions', glyph: '↻\uFE0E', desc: 'Vos erreurs reviennent au bon moment, jusqu’à ce qu’elles soient acquises.', mount: mountReview },
];
const byId = new Map(SUBS.map((s) => [s.id, s]));
export const isSub = (s) => byId.has(s);

function knownOf(store) {
  try { return Object.keys(JSON.parse(localStorage.getItem(store) || '{}').known || {}).length; } catch { return 0; }
}

/** Quick links: the hub, and every workshop (the current one starts again). */
function subnav(sub, go) {
  const due = reviewCounts().due;
  const nav = h('nav', { class: 'asubnav', 'aria-label': 'Ateliers' },
      h('a', { href: '?m=atelier', class: 'ahome', onclick: (e) => { e.preventDefault(); go(null); } }, '← Atelier'),
      SUBS.map((s) => h('a', {
        href: `?m=atelier&s=${s.id}`, class: `apill a-${s.id}`, 'aria-current': s.id === sub.id ? 'page' : null,
        onclick: (e) => { e.preventDefault(); go(s.id, { fresh: s.id === sub.id }); },
      }, s.title, s.id === 'revisions' && due ? h('span', { class: 'abadge' }, String(due)) : null)));
  // The current one in sight, wherever it is in the row.
  requestAnimationFrame(() => { const b = nav.querySelector('[aria-current]')?.previousElementSibling; if (b) nav.scrollLeft = b.offsetLeft + b.offsetWidth - 60; }); // from its neighbour: the current one is pinned (style.css)
  return nav;
}
/** Header of a workshop: quick links and title. */
function header(sub, go) {
  return h('div', { class: 'ahead' },
    subnav(sub, go),
    h('h1', { class: `vtitle atitle a-${sub.id}` }, h('span', { class: 'aglyph', 'aria-hidden': 'true' }, sub.glyph), sub.title));
}

function hub(root, go) {
  const { due, total, learned } = reviewCounts();
  const tile = (s) => {
    let stat = null;
    if (s.bank) {
      stat = h('span', { class: 'astat' }, '…');
      s.bank.load().then(() => { const n = s.bank.count(); const k = knownOf(s.store); stat.textContent = k ? `${k} / ${n} connus` : `${n} ${s.unit}`; }).catch(() => { stat.textContent = ''; });
    } else if (s.stat) {
      stat = h('span', { class: 'astat' }, s.stat);
    } else if (s.id === 'revisions') {
      stat = h('span', { class: 'astat' }, due ? `${due} à revoir aujourd’hui` : total ? `${total} cartes · ${learned} acquises` : 'Boîte vide');
    }
    const a = h('a', { href: `?m=atelier&s=${s.id}`, class: `atile a-${s.id}${s.id === 'revisions' && due ? ' hot' : ''}` },
      h('span', { class: 'aglyph', 'aria-hidden': 'true' }, s.glyph),
      h('strong', {}, s.title),
      h('span', { class: 'adesc' }, s.desc),
      stat);
    a.addEventListener('click', (e) => { e.preventDefault(); go(s.id); });
    return a;
  };
  root.replaceChildren(
    h('section', { class: 'ahero' },
      h('p', { class: 'akicker' }, 'Atelier'),
      h('h1', {}, 'Aller plus loin que le mot.'),
      h('p', {}, 'Quatorze ateliers pour comprendre l’anglais tel qu’on le parle et le dire avec naturel. Chacun avec de vraies voix, des exercices, et des révisions qui reviennent au bon moment.'),
      due ? h('a', { href: '?m=atelier&s=revisions', class: 'acta', onclick: (e) => { e.preventDefault(); go('revisions'); } }, `↻ ${due} carte${due > 1 ? 's' : ''} à revoir aujourd’hui`) : null),
    h('div', { class: 'agrid' }, SUBS.map(tile)),
    h('p', { class: 'note acredits' }, 'Faux amis et phrasal verbs vérifiés dans le Wiktionary ; phrases et voix de Tatoeba ; extraits télévisés de l’Internet Archive. Vos progrès restent sur cet appareil.'));
}

// Every open workshop keeps its own box: switching to another one, or to
// another module, only parks it. id → { el, url, ctl }
const panes = new Map();
let front = null;
// These start pages show numbers that change elsewhere: drawn again each time.
const STALE = { revisions: (el) => !el.querySelector('.flash'), sounds: (el) => !!el.querySelector('.slegend') };

/** The address where a workshop was left (null: not open). */
export const paneUrl = (id) => panes.get(id)?.url || null;
/** The front workshop moved (a lesson opened…): remember its address. */
export function noteUrl(url) { if (front) front.url = url; }
/** Out of sight: sounds off, clocks stopped. */
export function parkAtelier() {
  if (!front) return;
  stopListening();
  front.ctl?.pause?.();
  parkFrames(front.el);
}

/**
 * Show the hub (sub = null) or one workshop, as it was left when its address
 * is the same; fresh: start it again; open: asked for by name, so a finished
 * round doesn't count. base: the app's shared helpers (speak, playWord,
 * openWord, sayButton…); nav(sub, options) changes the address.
 * Returns true when the workshop was already there.
 */
export function mountAtelier(root, sub, base, nav, { fresh = false, open = false } = {}) {
  const s = byId.get(sub);
  const id = s ? s.id : 'hub';
  const old = panes.get(id);
  if (front && front !== old) { parkAtelier(); front.el.hidden = true; }
  const keep = s && old && !fresh && old.url === location.search && !STALE[id]?.(old.el) && !(open && old.el.querySelector('.gresult, .presult') && !old.el.querySelector('.gresult .primary.big'));
  if (keep) {
    front = old;
    old.el.hidden = false;
    unparkFrames(old.el);
    // The "cards due" badge may have changed meanwhile.
    old.el.querySelector('.asubnav')?.replaceWith(subnav(s, nav));
    return true;
  }
  if (old) { old.ctl?.stop?.(); s?.bank?.unmount(); old.el.remove(); }
  const pane = { el: h('div', { class: 'verbs atelier' }), url: location.search, ctl: null };
  panes.set(id, pane);
  front = pane;
  root.append(pane.el);
  if (!s) { hub(pane.el, nav); return false; }
  const ctx = { ...base, header: () => header(s, nav), done: () => {} };
  Promise.resolve(s.bank ? s.bank.mount(pane.el, ctx) : s.mount(pane.el, ctx)).then((ctl) => {
    pane.ctl = typeof ctl === 'function' ? { stop: ctl, pause: ctl } : ctl;
    if (panes.get(id) !== pane) { pane.ctl?.stop?.(); return; }
    // Left before it was ready: start again next time.
    if (pane.el.closest('[hidden]')) { pane.ctl?.stop?.(); panes.delete(id); pane.el.remove(); if (front === pane) front = null; }
  });
  return false;
}

// The idioms are reviewed from the Atelier too (their deck is registered by
// idioms.js); the irregular verbs register theirs here.
let verbsData = null;
registerDeck({
  id: 'verbs',
  title: 'Verbes irréguliers',
  load: async () => {
    if (!verbsData) {
      const r = await fetch('verbs.json');
      if (!r.ok) throw new Error(String(r.status));
      verbsData = (await r.json()).data;
    }
    return new Map(Object.entries(verbsData));
  },
  flash: (v, ctx) => {
    const say = (text) => {
      const b = h('button', { type: 'button', class: 'form-btn', 'aria-label': `Listen: « ${text} »` }, h('span', { class: 'mini-ic', 'aria-hidden': 'true' }));
      b.addEventListener('click', () => ctx.playWord(text.split(' / ')[0], b));
      return withSayIt(b, text.split(' / ')[0], { mini: true });
    };
    return {
      front: [h('p', { class: 'fq' }, 'Past simple and past participle?'), h('p', { class: 'qbig', lang: 'en' }, v.inf, ' ', say(v.inf)), h('p', { class: 'fr' }, v.fr)],
      back: [h('p', { class: 'fa vforms', lang: 'en' }, v.inf, ' – ', h('strong', {}, v.ps), ' ', say(v.ps), ' – ', h('strong', {}, v.pp), ' ', say(v.pp))],
    };
  },
});

/** Live badge for the nav tab: cards due today. */
export function watchDue(el) {
  const paint = () => { const n = reviewCounts().due; el.textContent = n ? String(n) : ''; el.hidden = !n; };
  paint();
  onReviewChange(paint);
}
