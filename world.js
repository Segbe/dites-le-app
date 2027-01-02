// Atelier · Le monde: four workshops on one engine.
//   geo      Geography and nature (countries, cities, seas, lakes, landforms)
//   anatomy  The body
//   illness  Illnesses
//   history  History and names
// Their data: public/{geo,anatomy,illness,history}.json, built from data/world
// by scripts/build-world.js. Each pack is a list to read (flag, map, photo,
// voice) and a game made from it: name what you see, find it on the map,
// capitals, translation, spelling, listening… Everything is made here, on the
// device; missed answers go to the reviews.
import { get } from './settings.js';
import { h, placeUrl, stepDone } from './dom.js';
import { shuffle, fold } from './bank.js';
import { freshFirst, markSeen } from './seen.js';
import { addReview, registerDeck } from './review.js';
import { withSayIt } from './sayit.js';
import { stopAudio } from './audio.js';
import { voiceOf } from './realvoice.js';
import { api } from './api.js';
import { loadMap, mapEl, figureEl, markTap, tiny } from './worldmap.js';

const STORE = 'dl.world.v1';
export const WORLD = {
  geo: { title: 'Geography & nature', look: 'Chercher : Spain, Londres, désert…', intro: 'Tous les pays et leurs capitales, les grandes villes, les mers, les lacs, les fleuves et la nature, sur la carte, en drapeaux et en photos.' },
  anatomy: { title: 'The body', look: 'Chercher : genou, lung…', intro: 'Du front au gros orteil, des os aux organes : touchez, nommez, écrivez.' },
  illness: { title: 'Illnesses', look: 'Chercher : rhume, sprain…', intro: 'Dire ce que l’on a, comprendre ce que l’on vous dit. Des mots pour parler, pas des conseils médicaux.' },
  history: { title: 'History & names', look: 'Chercher : Jules César, 1066…', intro: 'Jules César est Julius Caesar, Guillaume est William, et Jacques est… James. Les époques, les gens et les noms qui changent.' },
};
const packs = new Map(); // module → its data, once read
const waiting = new Map();
export function loadWorld(mod) {
  if (!waiting.has(mod)) {
    waiting.set(mod, Promise.all([fetch(`${mod}.json`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }), mod === 'geo' ? loadMap() : null])
      .then(([d]) => { d.byId = new Map(d.items.map((x) => [x.id, x])); for (const p of d.packs) p.items = p.ids.map((id) => d.byId.get(id)); packs.set(mod, d); return d; })
      .catch((e) => { waiting.delete(mod); throw e; }));
  }
  return waiting.get(mod);
}

// ------------------------------------------------------------ questions
const any = (l) => l[Math.floor(Math.random() * l.length)];
const bare = (en) => en.replace(/^(?:the|an?|to) (?=\S)/i, '');
const names = (x) => [x.en, ...(x.alt || [])];
/** Same word, whatever the capitals, the accents, the dashes and "the". */
export const same = (a, b) => { const k = (t) => fold(bare(t.trim())).replace(/&/g, 'and').replace(/\bst\.? /g, 'saint ').replace(/[^a-z0-9]+/g, ''); return k(a) === k(b); };
const clash = (x, y) => names(x).some((a) => names(y).some((b) => same(a, b))) || fold(x.fr) === fold(y.fr);

/** Every kind of question: its name on the button, and which items can have it. */
export const KINDS = {
  see: { name: 'Name it', can: (x) => Boolean(x.map || x.img || x.flag || x.spot) },
  find: { name: 'Find it', can: (x) => Boolean(x.map || x.spot) },
  flag: { name: 'Flags', can: (x) => Boolean(x.flag) },
  cap: { name: 'Capitals', can: (x) => Boolean(x.cap && !x.capDisputed) },
  nat: { name: 'Nationalities', can: (x) => Boolean(x.nat) },
  the: { name: '“The” or nothing?', can: (x) => Boolean(x.art) },
  def: { name: 'Definitions', can: (x) => Boolean(x.def) },
  gap: { name: 'Complete', can: (x) => Boolean(x.gap) },
  when: { name: 'When?', can: (x) => Number.isFinite(x.year) },
  first: { name: 'Which came first?', can: (x) => Number.isFinite(x.year) },
  fr: { name: 'Translate', can: (x) => fold(bare(x.en)) !== fold(x.fr.replace(/^(?:l[ea]s? |l’)/i, '')) },
  write: { name: 'Spell it', can: (x) => x.en.length < 34 && !/[,(]/.test(x.en) },
  hear: { name: 'Listen', can: (x) => Boolean(x.v) },
};
export const kindsOf = (items) => Object.keys(KINDS).filter((k) => items.filter(KINDS[k].can).length >= 4);
export const yearText = (y) => (y < 0 ? `${-y} BC` : String(y));

/** Three others that can't be right too; the closest first (same pack, then the module). */
function others(x, pack, all, text, n = 3) {
  const out = [];
  const used = new Set([fold(text(x))]);
  for (const pool of [pack, all]) {
    for (const y of shuffle([...pool])) {
      if (out.length === n) return out;
      const t = text(y);
      if (!t || y === x || used.has(fold(t)) || clash(x, y)) continue;
      used.add(fold(t));
      out.push(y);
    }
  }
  return out;
}
/** One question: { kind, item, ask, show, options, right } ; find and write have no options. */
export function makeQuestion(kind, x, pack, all = pack) {
  const pick = (text, ask, show) => ({ kind, item: x, ask, show, right: text(x), options: shuffle([x, ...others(x, pack, all, text)].map(text)) });
  const en = (y) => y.en;
  switch (kind) {
    case 'see': { const can = ['map', 'img', 'spot', 'flag'].filter((k) => x[k]); return pick(en, 'What is this called?', { type: any(can) }); }
    case 'flag': {
      if (Math.random() < 0.5) return pick(en, 'Which country has this flag?', { type: 'flag' });
      const list = shuffle([x, ...others(x, pack.filter(KINDS.flag.can), all.filter(KINDS.flag.can), en)]);
      return { kind, item: x, ask: `Which is the flag of ${x.en}?`, show: null, right: x.flag, options: list.map((y) => y.flag), flags: true };
    }
    case 'find': {
      const rest = others(x, pack.filter(KINDS.find.can).filter((y) => (x.spot ? y.spot?.[0] === x.spot[0] : true)), [], en, x.map?.k === 'land' ? pack.length : 5);
      return { kind, item: x, ask: `Touch ${x.spot ? `the ${bare(x.en)}` : x.en}`, show: null, right: x.id, among: [x, ...rest] };
    }
    case 'cap': return Math.random() < 0.6 ? pick((y) => y.cap && !y.capDisputed && y.cap, `What is the capital of ${x.en}?`, { type: 'flag' }) : { ...pick(en, `${x.cap} is the capital of…`, null) };
    case 'nat': return pick((y) => y.nat, `Someone from ${x.en} is…`, { type: 'flag' });
    case 'the': return { kind, item: x, ask: 'With “the”, or without?', show: { type: 'text', text: `I know ${'____'} ${bare(x.en)} well.` }, right: /^the /.test(x.en) ? 'the' : 'nothing', options: ['the', 'nothing'] };
    case 'def': return pick(en, 'What is it?', { type: 'text', text: `${x.def[0].toUpperCase()}${x.def.slice(1)}.`, img: false });
    case 'gap': return pick((y) => y.ex && bare(y.en), 'Which word is missing?', { type: 'text', text: x.gap });
    case 'when': { const y = Object.assign(pick(() => yearText(x.year), `${x.en[0].toUpperCase()}${x.en.slice(1)}: when?`, { type: 'text', text: `${x.def[0].toUpperCase()}${x.def.slice(1)}.` }), { options: shuffle([x.year, ...years(x.year)]).map(yearText) }); return y; }
    case 'first': {
      const y = any(all.filter((z) => KINDS.first.can(z) && Math.abs(z.year - x.year) > 10 && !clash(x, z)));
      const older = y.year < x.year ? y : x;
      return { kind, item: x, ask: 'Which came first?', show: null, right: older.en, options: shuffle([x.en, y.en]), after: [x, y] };
    }
    case 'fr': return pick(en, `How do you say « ${x.fr} »?`, null);
    case 'hear': return pick(Math.random() < 0.5 ? en : (y) => y.fr, 'What do you hear?', { type: 'hear' });
    default: return { kind: 'write', item: x, ask: `Write it in English: « ${x.fr} »`, show: x.flag ? { type: 'flag' } : x.img ? { type: 'img' } : x.spot ? { type: 'spot' } : null, right: x.en, hint: bare(x.en) };
  }
}
/** Three wrong years, near enough to make you think. */
function years(y) {
  const gap = Math.abs(y) < 500 ? 60 : y < 1700 ? 90 : 18;
  const out = new Set();
  for (let i = 0; out.size < 3 && i < 60; i++) {
    const z = y + Math.round((Math.random() * 2 - 1) * gap * 1.6);
    if (z !== 0 && z <= 2020 && Math.abs(z - y) >= gap / 4 && ![...out].some((o) => Math.abs(o - z) < gap / 5)) out.add(z);
  }
  return [...out];
}

// -------------------------------------------------------------- records
const progress = () => { try { return JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch { return {}; } };
function keep(mod, pack, kind, right, total) {
  const p = progress();
  const k = `${mod}/${pack}/${kind}`;
  const ten = Math.round((right / total) * 10);
  p.best ??= {};
  if ((p.best[k] ?? -1) < ten) p.best[k] = ten;
  try { localStorage.setItem(STORE, JSON.stringify(p)); } catch { /* private mode */ }
}
const starsFor = (mod, pack) => { const b = progress().best || {}; const l = Object.entries(b).filter(([k]) => k.startsWith(`${mod}/${pack}/`)).map(([, v]) => v); const m = Math.max(0, ...l); return m >= 9 ? 3 : m >= 7 ? 2 : m >= 5 ? 1 : 0; };
const starline = (n) => h('span', { class: 'gstars', 'aria-label': `${n} star${n === 1 ? '' : 's'} out of 3` }, '★'.repeat(n), h('i', {}, '★'.repeat(3 - n)));

// ------------------------------------------------------------- pictures
const btn = (cls, text, fn) => h('button', { type: 'button', class: cls, onclick: fn }, text);
const flag = (x, cls = 'wflag') => h('img', { src: `flags/${x.flag}.svg`, alt: '', class: cls, width: '120', height: '90', decoding: 'async' });
const photoPage = (i) => `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(i.file.replace(/ /g, '_'))}`;
function photo(x, { small = false, withMap = false } = {}) {
  const img = h('img', { src: api.picSrc(x.img.p), alt: '', class: small ? 'wthumb' : 'wphoto', width: '400', height: '300', loading: small ? 'lazy' : 'eager', decoding: 'async', referrerpolicy: 'no-referrer' });
  if (small) { img.addEventListener('error', () => img.remove(), { once: true }); return img; }
  const box = h('figure', { class: 'wframe photo' }, img, h('figcaption', { class: 'pcredit' }, `Photo: ${x.img.by} · `, h('a', { href: photoPage(x.img), rel: 'noopener noreferrer' }, x.img.lic), ' · Wikimedia Commons'));
  img.addEventListener('error', () => { box.replaceWith(x.map && !withMap ? mapEl({ on: x.map }) : h('p', { class: 'note' }, 'The photo needs an internet connection.')); }, { once: true });
  return box;
}
const spotEl = (d, x, more = {}) => figureEl(d.figs[x.spot[0]], { on: x.spot[1], ...more });
function picture(d, x, type) {
  if (type === 'map') return mapEl({ on: x.map });
  // A lake or a city is hard to name from its photo alone: the map helps.
  if (type === 'img') return x.map ? h('div', { class: 'wboth' }, photo(x, { withMap: true }), mapEl({ on: x.map })) : photo(x);
  if (type === 'flag') return h('div', { class: 'wframe flagbox' }, flag(x));
  if (type === 'spot') return spotEl(d, x);
  return null;
}
const listenTo = (ctx, text, label = 'Listen') => {
  const b = h('button', { type: 'button', class: 'form-btn', 'aria-label': `Listen: « ${text} »` }, h('span', { class: 'mini-ic', 'aria-hidden': 'true' }), label);
  b.addEventListener('click', () => ctx.playWord(text, b));
  return withSayIt(b, text, { mini: !label });
};
/** Everything we know about something, as short lines. */
const facts = (x) => [
  x.cap ? h('p', { class: 'wfact' }, h('small', {}, 'Capital'), h('span', { lang: 'en' }, x.cap), x.capDisputed ? h('em', {}, ' (statut disputé)') : x.capFr !== x.cap ? h('em', {}, ` ${x.capFr}`) : null) : null,
  x.nat ? h('p', { class: 'wfact' }, h('small', {}, 'Nationality'), h('span', { lang: 'en' }, x.nat), x.ppl ? h('em', { lang: 'en' }, ` ${x.ppl}`) : null) : null,
  x.in ? h('p', { class: 'wfact' }, h('small', {}, 'Country'), h('span', { lang: 'en' }, x.in)) : null,
  Number.isFinite(x.year) ? h('p', { class: 'wfact' }, h('small', {}, 'Year'), h('span', {}, yearText(x.year))) : null,
  x.def ? h('p', { class: 'wdef', lang: 'en' }, `${x.def[0].toUpperCase()}${x.def.slice(1)}.`) : null,
  x.alt?.length ? h('p', { class: 'note', lang: 'en' }, `Also: ${x.alt.join(', ')}`) : null,
  x.note ? h('p', { class: 'qnote', lang: 'fr' }, x.note) : null,
];
const sample = (x, ctx) => (x.ex ? h('p', { class: 'gex', lang: 'en' }, h('span', {}, x.ex), ' ', ctx.sayButton(x.ex)) : null);

// --------------------------------------------------------------- screens
export async function mountWorld(mod, root, ctx) {
  const M = WORLD[mod];
  const top = () => window.scrollTo({ top: 0 });
  const show = (...kids) => { stopAudio(); root.replaceChildren(h('div', { class: 'vhead' }, ctx.header()), ...kids.flat().filter(Boolean)); };
  const play = (...kids) => { stopAudio(); root.replaceChildren(...kids.flat().filter(Boolean)); };
  show(h('p', { class: 'note' }, 'Chargement…'));
  let d;
  try { d = await loadWorld(mod); } catch {
    show(h('p', {}, 'Cet atelier n’a pas pu être chargé.'), h('div', { class: 'row' }, btn('primary', 'Réessayer', () => mountWorld(mod, root, ctx))));
    return stopAudio;
  }
  // What a person says: needed by "Listen".
  await Promise.all(d.items.filter((x) => x.v === undefined).map(async (x) => { x.v = Boolean(await voiceOf(x.en).catch(() => null)); }));
  const all = { id: 'all', title: 'Everything', fr: 'Tout mélanger', icon: '🌀', items: d.items };
  const packOf = (id) => (id === 'all' ? all : d.packs.find((p) => p.id === id));

  /** A line of a list; touched, it opens: picture, facts, voice. */
  function row(x, open = false) {
    const body = h('div', { class: 'wbody' });
    const fill = () => {
      if (body.firstChild) return;
      body.append(...[x.img ? photo(x, { withMap: Boolean(x.map) }) : null, x.map ? mapEl({ on: x.map }) : null, x.spot ? spotEl(d, x) : null, h('div', { class: 'row' }, listenTo(ctx, x.en), x.cap && !x.capDisputed ? listenTo(ctx, x.cap, x.cap) : null, /^[a-z' -]+$/i.test(bare(x.en)) && ctx.canOpen(bare(x.en)) ? btn('link-btn', 'Dictionnaire →', () => ctx.openWord(bare(x.en))) : null), ...facts(x), sample(x, ctx)].filter(Boolean));
    };
    const el = h('details', { class: 'wrow', 'data-id': x.id },
      h('summary', {}, x.flag ? flag(x, 'wmini') : x.img ? photo(x, { small: true }) : null, h('span', { class: 'wname' }, h('strong', { lang: 'en' }, x.en), h('span', { class: 'fr' }, x.fr)), x.cap ? h('span', { class: 'wcap', lang: 'en' }, x.cap) : Number.isFinite(x.year) ? h('span', { class: 'wcap' }, yearText(x.year)) : null),
      body);
    el.addEventListener('toggle', () => { if (el.open) fill(); });
    if (open) { el.open = true; fill(); }
    return el;
  }

  function home() {
    placeUrl(root, `?m=atelier&s=${mod}`);
    const search = h('input', { type: 'search', class: 'gsearch', placeholder: M.look, 'aria-label': 'Chercher' });
    const list = h('div', { class: 'wlist' });
    const groups = h('div', {});
    const card = (p) => {
      const b = btn('wpack', null, () => { pack(p.id); top(); });
      b.replaceChildren(h('span', { class: 'wicon', 'aria-hidden': 'true' }, p.icon), h('span', { class: 'wname' }, h('strong', { lang: 'en' }, p.title), h('span', { class: 'fr' }, p.fr)), h('span', { class: 'wmeta' }, String(p.items.length), starline(starsFor(mod, p.id))));
      return b;
    };
    const order = [...new Set(d.packs.map((p) => p.group))];
    groups.append(...order.map((g) => h('section', {}, g ? h('h2', {}, g) : null, h('div', { class: 'wpacks' }, d.packs.filter((p) => p.group === g).map(card)))));
    search.addEventListener('input', () => {
      const q = fold(search.value.trim());
      groups.hidden = q.length > 1;
      const hit = q.length > 1 ? d.items.filter((x) => fold(`${names(x).join(' ')} ${x.fr} ${x.cap || ''} ${x.capFr || ''} ${x.nat || ''}`).includes(q)) : [];
      hit.sort((a, b) => Number(!fold(bare(a.en)).startsWith(q)) - Number(!fold(bare(b.en)).startsWith(q)));
      list.replaceChildren(...(q.length > 1 && !hit.length ? [h('p', { class: 'note' }, 'Rien trouvé.')] : hit.slice(0, 30).map((x) => row(x))));
    });
    const mix = btn('choice wmix', null, () => { game(all, 'mix'); top(); });
    mix.replaceChildren(h('strong', {}, 'Quick quiz'), h('span', {}, `${get('round')} questions from all ${d.items.length} names.`));
    show(h('p', {}, M.intro), h('div', { class: 'choices' }, mix), search, list, groups,
      d.credit ? h('p', { class: 'note acredits' }, d.credit) : null);
  }

  function pack(id, open = null) {
    const p = packOf(id);
    placeUrl(root, `?m=atelier&s=${mod}&l=${open ? `${id}.${open}` : id}`);
    const i = d.packs.indexOf(p);
    const next = d.packs[i + 1];
    const kinds = kindsOf(p.items);
    const onMap = p.items.filter((x) => x.map);
    const figs = [...new Set(p.items.filter((x) => x.spot).map((x) => x.spot[0]))];
    const rows = h('div', { class: 'wlist' }, p.items.map((x) => row(x, x.id === open)));
    const jump = (x) => { const el = rows.querySelector(`[data-id="${CSS.escape(x)}"]`); if (el) { el.open = true; el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } };
    const view = p.view || null;
    show(h('div', { class: 'gtop' }, btn('link-btn', `← ${M.title}`, () => { home(); top(); })),
      h('header', { class: 'whead' }, h('h2', { lang: 'en' }, `${p.icon} ${p.title}`), h('p', { class: 'note' }, `${p.fr} · ${p.items.length} noms`)),
      p.intro ? h('p', { class: 'qnote' }, p.intro) : null,
      h('div', { class: 'choices' }, Object.assign(btn('choice wmix', null, () => { game(p, 'mix'); top(); }), {})),
      h('div', { class: 'chips wkinds' }, kinds.map((k) => btn('', KINDS[k].name, () => { game(p, k); top(); }))),
      onMap.length ? mapOf(p, onMap, view, jump) : null,
      figs.map((f) => figureEl(d.figs[f], { spots: p.items.filter((x) => x.spot?.[0] === f).map((x) => x.spot[1]), tap: (s1) => jump(p.items.find((x) => x.spot?.[0] === f && x.spot[1] === s1).id) })),
      onMap.length || figs.length ? h('p', { class: 'note' }, 'Touchez pour voir le nom.') : null,
      rows,
      next ? h('div', { class: 'row' }, btn('primary', `${next.icon} ${next.title} →`, () => { pack(next.id); top(); })) : null);
    root.querySelector('.wmix').replaceChildren(h('strong', {}, 'Play'), h('span', {}, `${Math.min(get('round'), p.items.length * 3)} questions of every kind.`));
    if (open) rows.querySelector('[open]')?.scrollIntoView({ block: 'center' });
  }
  /** The map of a pack: countries to touch, or pins. */
  function mapOf(p, items, view, tap) {
    const land = items.filter((x) => x.map.k === 'land');
    const id = new Map(land.map((x) => [x.map.id, x.id]));
    const box = view || undefined;
    const pins = items.filter((x) => x.map.k !== 'land' || tiny(x.map, box || [-170, -56, 180, 76])).map((x) => ({ id: x.id, m: x.map }));
    return mapEl({ view: box, pins, lands: new Set(id.keys()), tap: (x) => tap(id.get(x) || x) });
  }

  // ------------------------------------------------------------- the game
  function game(p, kind) {
    const kinds = kind === 'mix' ? kindsOf(p.items) : [kind];
    const total = Math.min(get('round'), Math.max(p.items.length, kinds.length));
    const packFor = (x) => (p.id === 'all' ? d.packs.find((q) => q.ids.includes(x.id)) : p);
    const pool = freshFirst(p.items, mod, (x) => packFor(x).id); // what was never asked comes first
    const list = [];
    for (let i = 0, n = 0; list.length < total && n < 400; n++) {
      const x = pool[i++ % pool.length];
      const can = kinds.filter((k) => KINDS[k].can(x));
      if (can.length) list.push([x, kind === 'mix' ? any(can) : kind]);
    }
    const home2 = p.id === 'all' ? home : () => pack(p.id);
    const missed = [];
    let i = 0;

    function step() {
      if (i >= list.length) { end(); return; }
      const [x, k] = list[i];
      const here = packFor(x);
      const q = makeQuestion(k, x, here.items, d.items);
      const after = h('div', { class: 'gafter', 'aria-live': 'polite', hidden: true });
      let over = false;
      const finish = (ok, note = null) => {
        if (over) return;
        over = true;
        markSeen(mod, here.id, x.id);
        if (!ok) { missed.push(x); addReview(mod, x.id); }
        const next = btn('primary', i + 1 < list.length ? 'Next →' : 'Finish', () => { i++; step(); top(); });
        const more = q.after || [x];
        // The map, after a question without it: that is how places are learnt.
        const extra = q.show?.type !== 'map' && q.kind !== 'find' && x.map ? mapEl({ on: x.map }) : null;
        after.replaceChildren(h('p', { class: ok ? 'good' : 'bad' }, ok ? 'Right!' : 'Not quite.'), note || '',
          ...more.flatMap((y) => [h('p', { class: 'pname' }, h('strong', { lang: 'en' }, y.en), ' ', h('span', { class: 'fr' }, `(${y.fr})`), ' ', listenTo(ctx, y.en, '')), h('div', { class: 'wfacts' }, facts(y).filter(Boolean))]),
          sample(x, ctx) || '', extra || '', h('div', { class: 'row' }, next));
        after.hidden = false;
        if (get('autoplay') && x.v && q.kind !== 'hear') ctx.playWord(x.en);
        next.focus({ preventScroll: true });
        after.scrollIntoView({ block: 'nearest' });
      };
      let area;
      if (q.kind === 'find') {
        const el = x.spot
          ? figureEl(d.figs[x.spot[0]], { spots: shuffle([...q.among]).map((y) => y.spot[1]), tap: (s1) => { if (!over) { markTap(el, x.spot[1], s1); finish(s1 === x.spot[1]); } } })
          : mapOf(here, q.among, x.map.k === 'land' ? here.view : null, (id) => { if (!over) { markTap(el, x.map.k === 'land' ? x.map.id : x.id, x.map.k === 'land' ? d.byId.get(id)?.map.id : id); markTap(el, x.id, id); finish(id === x.id); } });
        area = el;
      } else if (q.kind === 'write') {
        const input = h('input', { type: 'text', class: 'winput', lang: 'en', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Your answer' });
        const hint = h('p', { class: 'note whint', lang: 'en' }, q.hint.replace(/[^\s'’.-]/g, (c, at, t) => (at === 0 || /[\s'’.-]/.test(t[at - 1]) ? c : '·')));
        const check = (given) => {
          if (over) return;
          input.disabled = true;
          const ok = names(x).some((a) => same(a, given));
          input.classList.add(ok ? 'right' : 'wrong');
          finish(ok, !ok && given ? h('p', { class: 'note' }, 'You wrote: ', h('span', { lang: 'en' }, given)) : null);
        };
        area = h('form', { class: 'wform', onsubmit: (e) => { e.preventDefault(); if (input.value.trim()) check(input.value); } }, input, hint, h('div', { class: 'row' }, h('button', { type: 'submit', class: 'primary' }, 'Check'), btn('link-btn', 'I don’t know', () => check(''))));
      } else {
        const opts = q.options.map((o) => {
          const b = btn(q.flags ? 'opt wopt' : 'opt', q.flags ? null : o, () => {
            for (const [y, v] of opts.map((z, n) => [z, q.options[n]])) { y.disabled = true; if (v === q.right) y.classList.add('right'); }
            if (o !== q.right) b.classList.add('wrong');
            finish(o === q.right);
          });
          if (q.flags) { b.append(flag({ flag: o })); b.setAttribute('aria-label', `Flag ${q.options.indexOf(o) + 1}`); } else b.lang = o === x.fr ? 'fr' : 'en';
          return b;
        });
        area = h('div', { class: `opts${q.flags ? ' wflags' : ''}` }, opts);
      }
      const shown = q.show?.type === 'text' ? h('p', { class: 'qsentence', lang: 'en' }, q.show.text)
        : q.show?.type === 'hear' ? h('div', { class: 'row gmid' }, listenTo(ctx, x.en, 'Listen')) : q.show ? picture(d, x, q.show.type) : null;
      const fill = h('span', { class: 'pfill' });
      // No title during a round: the picture and the answers fit on a phone.
      play(h('div', { class: 'gtop' }, btn('link-btn', '← Stop', () => { home2(); top(); }), h('strong', {}, p.title)),
        h('div', { class: 'pbar' }, fill, h('span', { class: 'plabel' }, `${i + 1} / ${list.length}`)),
        h('section', { class: 'card quiz gquiz wquiz' }, h('p', { class: 'wask', lang: 'en' }, q.ask), shown, area, after));
      fill.style.width = `${Math.round((i / list.length) * 100)}%`;
      if (q.kind === 'hear' && get('autoplay')) ctx.playWord(x.en);
      if (q.kind === 'write') area.querySelector('input').focus({ preventScroll: true });
    }
    function end() {
      const right = list.length - missed.length;
      keep(mod, p.id, kind, right, list.length);
      stepDone(mod, 1, { score: right / list.length });
      const odd = [...new Set(missed)];
      show(h('section', { class: 'card result gresult' },
        h('p', { class: 'note' }, `${M.title} · ${p.title}`),
        h('p', { class: 'big-score' }, `${right} / ${list.length}`),
        h('p', {}, odd.length ? `${odd.length} answer${odd.length > 1 ? 's' : ''} added to your Révisions.` : 'Perfect!'),
        h('div', { class: 'row gmid' }, btn('primary', 'Play again', () => { game(p, kind); top(); }), btn('ghost', p.id === 'all' ? M.title : p.title, () => { home2(); top(); }))),
      odd.length ? h('section', { class: 'card' }, h('h2', {}, 'To look at again'), h('div', { class: 'wlist' }, odd.map((x) => row(x)))) : null);
      top();
    }
    step();
  }

  const [l, item] = (new URLSearchParams(location.search).get('l') || '').split('.');
  if (packOf(l) && l !== 'all') pack(l, d.byId.has(item) ? item : null); else home();
  return stopAudio;
}

for (const [id, M] of Object.entries(WORLD)) {
  registerDeck({
    id,
    title: M.title,
    load: async () => (await loadWorld(id)).byId,
    flash: (x, ctx) => {
      const d = packs.get(id);
      const see = ['img', 'map', 'spot', 'flag'].find((k) => x[k]);
      return {
        front: [h('p', { class: 'fq' }, see ? 'What is this called?' : 'How do you say it in English?'), see ? picture(d, x, see) : null, h('p', { class: 'fr' }, x.fr)],
        back: [h('p', { class: 'fa', lang: 'en' }, x.en, ' ', listenTo(ctx, x.en, '')), ...facts(x), sample(x, ctx)],
      };
    },
  });
}
