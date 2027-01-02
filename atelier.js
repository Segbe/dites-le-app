// Module "Atelier" (?m=atelier): the workshops, in five families.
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
//   ?m=atelier&s=geo           Geography & nature (maps, flags, photos)
//   ?m=atelier&s=anatomy       The body
//   ?m=atelier&s=illness       Illnesses
//   ?m=atelier&s=history       History & names
//   ?m=atelier&s=films         Film lines to translate
//   ?m=atelier&s=revisions     Révisions (spaced repetition of every module)
import { h, parkFrames, unparkFrames } from './dom.js';
import { fold } from './bank.js';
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
import { mountWorld } from './world.js';
import { mountFilms } from './films.js';
import { mountReview, reviewCounts, onReviewChange, registerDeck } from './review.js';
import { withSayIt } from './sayit.js';

export const SUBS = [
  { family: 'parler', id: 'sounds', title: 'Les sons', glyph: 'θ', desc: 'Th, h, ship ou sheep… Voir la bouche, entendre la différence, le dire. Et votre carte des sons.', mount: mountSounds, stat: '20 sons' },
  { family: 'parler', id: 'roleplay', title: 'Role-plays', glyph: '…', desc: 'Au café, chez le médecin, à la banque, face à votre patron : on vous parle, vous répondez à voix haute.', mount: mountRoleplay, stat: '51 scènes' },
  { family: 'parler', id: 'parler', title: 'Le parler naturel', glyph: '∿', desc: '« Whaddaya mean? » Contractions, liaisons, sons avalés, et une dictée.', mount: mountSpeech, stat: '7 phénomènes · dictée' },
  { family: 'parler', id: 'intonation', title: 'Intonation', glyph: '↗\uFE0E↘\uFE0E', desc: 'Question tags, mot accentué, voix qui monte ou descend.', mount: mountIntonation, stat: 'Tags · accent · mélodie' },
  { family: 'parler', id: 'shadowing', title: 'Shadowing', glyph: '≈', desc: 'Écoutez une vraie voix, répétez, enregistrez-vous et comparez.', mount: mountShadowing, stat: '8 thèmes' },
  { family: 'parler', id: 'podcasts', title: 'Podcasts', glyph: '▶\uFE0E', desc: 'La BBC et quelques autres voix : des émissions choisies par niveau, à écouter ici.', mount: mountPodcasts, stat: '53 émissions' },
  { family: 'mots', id: 'terms', title: 'Mots de la vie', glyph: '“”', desc: 'Santé, salaire, argent, émotions : les mots, les expressions et les phrases du quotidien, au Royaume-Uni et en Australie.', mount: mountTerms, stat: '794 mots · 286 phrases' },
  { family: 'mots', id: 'pictures', title: 'What is this called?', glyph: '?', desc: 'A picture, a few seconds: name it! Drawings, silhouettes and real photos, by theme or by level.', mount: mountPictures, stat: '2,201 pictures · 25 themes' },
  { family: 'mots', id: 'fauxamis', title: 'Faux amis', glyph: '≠', desc: 'Actually n’est pas « actuellement ». Les pièges qui trompent les francophones.', bank: fauxamisBank, store: 'dl.fauxamis.v1', unit: 'mots' },
  { family: 'mots', id: 'phrasal', title: 'Phrasal verbs', glyph: 'up', desc: 'Get up, look after, run out of : le verbe et sa particule, avec de vraies voix.', bank: phrasalBank, store: 'dl.phrasal.v1', unit: 'verbes' },
  { family: 'grammaire', id: 'grammar', title: 'Grammaire', glyph: 'if', desc: 'Toute la grammaire anglaise en leçons d’une minute et en jeux, avec les pièges français.', mount: mountGrammar, stat: '207 leçons · 2 558 exercices' },
  { family: 'grammaire', id: 'quantifiers', title: 'Quantifiers', glyph: '+s', desc: 'Every, many, much, none of… Après chaque mot de quantité : nom au singulier ou au pluriel ? is ou are ?', mount: mountQuantifiers, stat: '65 quantifieurs · un jeu' },
  { family: 'monde', id: 'geo', title: 'Geography & nature', short: 'Geography', glyph: '◍', desc: 'Tous les pays, les capitales, les villes, les mers, les lacs, les montagnes : sur la carte, en drapeaux et en photos.', mount: (...a) => mountWorld('geo', ...a), stat: '952 noms · cartes' },
  { family: 'monde', id: 'history', title: 'History & names', short: 'History', glyph: '⌛\uFE0E', desc: 'Jules César est Julius Caesar, et Jacques, James. Les époques, les dates et les noms qui changent.', mount: (...a) => mountWorld('history', ...a), stat: '145 noms' },
  { family: 'monde', id: 'anatomy', title: 'The body', glyph: '☺\uFE0E', desc: 'Du front aux orteils, du squelette aux organes : touchez, nommez, écrivez.', mount: (...a) => mountWorld('anatomy', ...a), stat: '127 mots · dessins' },
  { family: 'monde', id: 'illness', title: 'Illnesses', glyph: '+', desc: 'Rhume, entorse, migraine : dire ce que l’on a, et comprendre ce que l’on vous dit.', mount: (...a) => mountWorld('illness', ...a), stat: '96 mots' },
  { family: 'plaisir', id: 'heart', title: 'Le cœur', glyph: '♥\uFE0E', desc: 'Dire ce que vous ressentez, séduire, consoler. Et apprendre la grammaire, la Lune ou le hors-jeu dans des lettres d’amour.', mount: mountHeart, stat: '103 déclarations · 18 lettres' },
  { family: 'plaisir', id: 'films', title: 'Film lines', glyph: '“!', desc: '« Je reviendrai. » Les répliques cultes, du français vers l’anglais.', mount: mountFilms, stat: '73 répliques' },
  { id: 'revisions', title: 'Révisions', glyph: '↻\uFE0E', desc: 'Vos erreurs reviennent au bon moment, jusqu’à ce qu’elles soient acquises.', mount: mountReview },
];
/** Families, in order: the hub shows them one after the other, the quick links only the current one. */
export const FAMILIES = [['parler', 'Parler et écouter'], ['mots', 'Les mots'], ['grammaire', 'La grammaire'], ['monde', 'Le monde'], ['plaisir', 'Pour le plaisir']];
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
      SUBS.filter((s) => s.family === sub.family || s.id === sub.id || (s.id === 'revisions' && due)).map((s) => h('a', {
        href: `?m=atelier&s=${s.id}`, class: `apill a-${s.id}`, 'aria-current': s.id === sub.id ? 'page' : null,
        onclick: (e) => { e.preventDefault(); go(s.id, { fresh: s.id === sub.id }); },
      }, s.short || s.title, s.id === 'revisions' && due ? h('span', { class: 'abadge' }, String(due)) : null)));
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

/** Words people would type to find a workshop. */
const WORDS = {
  geo: 'géographie pays capitales villes mers lacs océans fleuves rivières montagnes déserts îles drapeaux carte nature météo monde', history: 'histoire prénoms noms dates rois guerre antiquité', anatomy: 'anatomie corps os squelette organes muscles main visage',
  illness: 'maladies santé médecin grippe blessures symptômes', films: 'cinéma répliques traduire', terms: 'vocabulaire argot slang santé argent salaire', pictures: 'images photos vocabulaire', heart: 'amour sentiments rencontre lettres', podcasts: 'écouter bbc radio',
  sounds: 'prononcer prononciation phonétique', roleplay: 'dialogue conversation parler', grammar: 'temps verbes exercices leçons', quantifiers: 'singulier pluriel many much', phrasal: 'verbes particules', fauxamis: 'pièges traduction', parler: 'contractions dictée', intonation: 'mélodie accent', shadowing: 'répéter imiter',
};
/** The workshop opened last, to go on with it. */
function lastSub() {
  const l = [...panes.entries()].filter(([id]) => byId.has(id) && id !== 'revisions');
  return l.length ? byId.get(l.reduce((a, b) => (b[1].seen > a[1].seen ? b : a))[0]) : null;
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
    }
    const a = h('a', { href: `?m=atelier&s=${s.id}`, 'data-sub': s.id, class: `atile a-${s.id}` },
      h('span', { class: 'aglyph', 'aria-hidden': 'true' }, s.glyph),
      h('strong', {}, s.title),
      h('span', { class: 'adesc' }, s.desc),
      stat);
    a.addEventListener('click', (e) => { e.preventDefault(); go(s.id); });
    return a;
  };
  const last = lastSub();
  const box = h('input', { type: 'search', class: 'gsearch', placeholder: 'Chercher un atelier : lacs, grippe, prononcer…', 'aria-label': 'Chercher un atelier' });
  const families = FAMILIES.map(([id, name]) => h('section', { class: 'afamily', 'data-family': id }, h('h2', {}, name), h('div', { class: 'agrid' }, SUBS.filter((s) => s.family === id).map(tile))));
  const none = h('p', { class: 'note', hidden: true }, 'Aucun atelier à ce nom.');
  box.addEventListener('input', () => {
    const q = fold(box.value.trim());
    for (const f of families) {
      for (const a of f.querySelectorAll('.atile')) { const s = byId.get(a.dataset.sub); a.hidden = Boolean(q) && !fold(`${s.title} ${s.desc} ${WORDS[s.id] || ''}`).includes(q); }
      f.hidden = !f.querySelector('.atile:not([hidden])');
    }
    none.hidden = families.some((f) => !f.hidden);
  });
  root.replaceChildren(
    h('section', { class: 'ahero' },
      h('h1', {}, 'Atelier'),
      h('p', {}, `${SUBS.length - 1} ateliers, de vraies voix, et des révisions qui reviennent au bon moment.`),
      h('div', { class: 'aquick' },
        h('a', { href: '?m=atelier&s=revisions', class: `acta${due ? ' hot' : ''}`, onclick: (e) => { e.preventDefault(); go('revisions'); } }, due ? `↻ ${due} carte${due > 1 ? 's' : ''} à revoir aujourd’hui` : total ? `↻ Révisions · ${learned} acquise${learned > 1 ? 's' : ''} sur ${total}` : '↻ Révisions'),
        last ? h('a', { href: `?m=atelier&s=${last.id}`, class: 'acta', onclick: (e) => { e.preventDefault(); go(last.id); } }, `Reprendre : ${last.short || last.title} →`) : null)),
    box, none, ...families,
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
    old.seen = performance.now();
    old.el.hidden = false;
    unparkFrames(old.el);
    // The "cards due" badge may have changed meanwhile.
    old.el.querySelector('.asubnav')?.replaceWith(subnav(s, nav));
    return true;
  }
  if (old) { old.ctl?.stop?.(); s?.bank?.unmount(); old.el.remove(); }
  const pane = { el: h('div', { class: 'verbs atelier' }), url: location.search, ctl: null, seen: performance.now() };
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
