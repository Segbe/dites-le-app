// "Le tour complet": every lesson, theme, scene and list of the app, and what
// the learner has done of each. The daily path (daily.js) picks its steps here,
// so that in the long run one meets everything.
//   PARTS    the five kinds of steps of a day
//   MODS     the workshops: which part they belong to, how to open one of
//            their units, how to know what is done
//   units    daily.json → tour: { geo: [[id, title, level, number of items]…] }
// A unit of n items is worth one round per ten items; a lesson or a scene, one.
// Pure functions, no DOM (tested).
import { seenIn } from './seen.js';
import { pickLesson } from './level.js';

export const PARTS = ['grammar', 'pictures', 'words', 'explore', 'say'];
export const PART_NAMES = { grammar: 'Grammaire', pictures: 'Images', words: 'Mots et expressions', explore: 'Découvrir', say: 'Écouter et parler' };
const PER_ROUND = 10;

const store = (k, f) => { try { const x = JSON.parse(localStorage.getItem(k) || '{}')?.[f]; return x && typeof x === 'object' ? x : {}; } catch { return {}; } };
/** Done as soon as a result is kept for it, whatever the result. */
const kept = (k, f) => () => { const x = store(k, f); return (u) => (Object.hasOwn(x, u[0]) ? 1 : 0); };
/** Done when every item has been asked. */
const seen = (mod) => () => (u) => Math.min(1, seenIn(mod, u[0]).length / u[3]);
const sub = (s) => (u) => `?m=atelier&s=${s}&l=${u}`;

/** In each part, the order in which they are first met. */
export const MODS = {
  grammar: { part: 'grammar', title: 'Grammaire', url: sub('grammar'), done: kept('dl.grammar.v1', 'stars') },
  verbs: { part: 'grammar', title: 'Verbes irréguliers', url: (u) => `?m=verbes&l=${u}`, done: seen('verbs') },
  quantifiers: { part: 'grammar', title: 'Quantifiers', url: (u) => `?m=atelier&s=quantifiers&l=play.${u}`, done: seen('quantifiers') },
  pictures: { part: 'pictures', title: 'What is this called?', url: (u, level) => `?m=atelier&s=pictures&l=${u}.${level}`, done: seen('pictures') },
  idioms: { part: 'words', title: 'Expressions', url: (u) => `?m=expressions&l=${u}`, done: seen('idioms') },
  terms: { part: 'words', title: 'Mots de la vie', url: sub('terms'), done: seen('terms') },
  phrasal: { part: 'words', title: 'Phrasal verbs', url: sub('phrasal'), done: seen('phrasal') },
  fauxamis: { part: 'words', title: 'Faux amis', url: sub('fauxamis'), done: seen('fauxamis') },
  anatomy: { part: 'words', title: 'The body', url: sub('anatomy'), done: seen('anatomy') },
  illness: { part: 'words', title: 'Illnesses', url: sub('illness'), done: seen('illness') },
  geo: { part: 'explore', title: 'Geography & nature', url: sub('geo'), done: seen('geo') },
  heart: { part: 'explore', title: 'Le cœur', url: sub('heart'), done: kept('dl.heart.v1', 'best') },
  films: { part: 'explore', title: 'Film lines', url: sub('films'), done: seen('films') },
  history: { part: 'explore', title: 'History & names', url: sub('history'), done: seen('history') },
  podcasts: { part: 'explore', title: 'Podcasts', url: sub('podcasts'), done: seen('podcasts') },
  roleplay: { part: 'say', title: 'Role-plays', url: sub('roleplay'), done: kept('dl.roleplay.v1', 'best') },
  sounds: { part: 'say', title: 'Les sons', url: sub('sounds'), done: () => { const s = store('dl.sounds.v1', 's'); return (u) => (s[u[0]]?.stars ? 1 : 0); } },
  parler: { part: 'say', title: 'Le parler naturel', url: sub('parler'), done: seen('parler') },
  pron: { part: 'say', title: 'Prononciation', url: (u) => `?ex=${u}`, done: seen('pron') },
  intonation: { part: 'say', title: 'Intonation', url: sub('intonation'), done: seen('intonation') },
  shadowing: { part: 'say', title: 'Shadowing', url: sub('shadowing'), done: seen('shadowing') },
};
export const PHRASES = 'phrases'; // the sentences of the day, on the home page itself
/** The part a finished piece of work counts for ('geo' → 'explore'). */
export const partOf = (step) => MODS[step]?.part || (PARTS.includes(step) ? step : null);

const roundsOf = (u) => Math.max(1, Math.ceil(u[3] / PER_ROUND));
/** What is done: { mods: { geo: { done, total (in rounds), share, units: [[unit, 0 to 1]] } }, done, total, share } */
export function progress(tour, mods = MODS) {
  const out = { mods: {}, done: 0, total: 0, share: 0 };
  for (const [id, m] of Object.entries(mods)) {
    const list = tour[id];
    if (!list?.length) continue;
    const f = m.done();
    const units = list.map((u) => [u, f(u)]);
    const total = list.reduce((n, u) => n + roundsOf(u), 0);
    const done = units.reduce((n, [u, x]) => n + roundsOf(u) * x, 0);
    out.mods[id] = { units, total, done, share: done / total };
    out.done += done;
    out.total += total;
  }
  out.share = out.total ? out.done / out.total : 0;
  return out;
}
/** Rounded so that it only says 100 % when everything is done, and 0 when nothing is. */
export const percent = (share) => (share >= 1 ? 100 : share <= 0 ? 0 : Math.min(99, Math.max(1, Math.round(share * 100))));
/** Rounds left in a part. */
const left = (pr, part, mods) => Object.entries(pr.mods).filter(([id]) => mods[id].part === part).reduce((n, [, m]) => n + m.total - m.done, 0);

/**
 * The workshop of a part: each once first, then the least advanced. avoid: the
 * last one done, then those swapped lately, left aside while there are others.
 */
export function pickMod(pr, part, avoid = [], mods = MODS) {
  const mine = Object.keys(pr.mods).filter((id) => mods[id].part === part);
  const open = mine.filter((id) => pr.mods[id].share < 1);
  const list = open.length ? open : mine; // all done: round again
  const from = [avoid, avoid.slice(0, 1), []].map((no) => list.filter((id) => !no.includes(id))).find((l) => l.length) || [];
  const never = from.find((id) => pr.mods[id].done === 0);
  // (done + ½) ÷ total: big and small workshops reach the end together.
  return never || [...from].sort((a, b) => (pr.mods[a].done + 0.5) / pr.mods[a].total - (pr.mods[b].done + 0.5) / pr.mods[b].total)[0] || null;
}
/** A unit of it: one already begun, then the learner's level, the easier ones, the harder ones. */
export function pickUnit(units, level, day, no = []) {
  const all = units.filter(([u]) => !no.includes(u[0]));
  const open = all.filter(([, x]) => x < 1);
  if (!open.length) { const l = all.length ? all : units; return l[day % l.length][0]; }
  const far = (u) => (!u[2] || u[2] === level ? 0 : u[2] < level ? 1 + level - u[2] : 10 + u[2] - level);
  return [...open].sort(([a, x], [b, y]) => (y > 0) - (x > 0) || far(a) - far(b))[0][0];
}
/**
 * The steps of a day after the cards to review: n of them, the last one aloud.
 * The parts left aside the longest come first. turn: { part: day it was last done }.
 */
export function pickParts(pr, n, turn = {}, mods = MODS) {
  const others = PARTS.filter((p) => p !== 'say');
  const open = others.filter((p) => left(pr, p, mods) > 0);
  const list = open.length >= n - 1 ? open : others;
  const chosen = [...list].sort((a, b) => (turn[a] || 0) - (turn[b] || 0) || others.indexOf(a) - others.indexOf(b)).slice(0, n - 1);
  return [...others.filter((p) => chosen.includes(p)), 'say'];
}
/**
 * One step: { p: part, m: workshop, u: unit, l: level }.
 *   lv      level in each part: { grammar, pictures, words, explore, say }
 *   past    { last: { part: workshop }, shop: last workshop aloud, skip: { workshop: day } }
 *   no      what was swapped today: ['geo/lakes', 'phrases/']
 */
export function pickStep(part, { pr, lv, day, stars = {}, past = {}, no = [] }, mods = MODS) {
  const swapped = no.map((x) => x.split('/'));
  const late = Object.entries(past.skip || {}).filter(([, d]) => day - d < FORGET).map(([m]) => m);
  const today = swapped.map(([m]) => m).reverse();
  const l = lv[part];
  // Aloud: the sentences of the day, every other time a workshop.
  if (part === 'say' && !today.includes(PHRASES) && past.last?.say && past.last.say !== PHRASES) return { p: part, m: PHRASES, u: '', l };
  const shops = Object.keys(pr.mods).filter((id) => mods[id].part === part);
  // Everything was swapped once: start again, except the one on screen.
  const avoid = [...new Set(shops.every((m) => today.includes(m)) ? today.slice(0, 1) : [...today, part === 'say' ? past.shop : past.last?.[part], ...late])].filter(Boolean);
  const m = part === 'say' && !past.last?.say && !today.length ? PHRASES : pickMod(pr, part, avoid, mods);
  if (!m || m === PHRASES) return { p: part, m: PHRASES, u: '', l };
  const out = swapped.filter(([x]) => x === m).map(([, u]) => u);
  const u = m === 'grammar' && !out.length ? pickLesson(pr.mods.grammar.units.map(([x]) => x), stars, l, day)[0] : pickUnit(pr.mods[m].units, l, day, out)[0];
  return { p: part, m, u, l };
}
const FORGET = 10; // days during which a swapped workshop is not proposed first

/** Days to the end at n steps a day, aloud every other time; 0 when it's over. */
export function daysLeft(pr, n, mods = MODS) {
  const others = PARTS.filter((p) => p !== 'say').map((p) => left(pr, p, mods));
  const sum = others.reduce((a, b) => a + b, 0);
  // No part goes faster than one step a day.
  return Math.ceil(Math.max(sum / (n - 1), ...others, left(pr, 'say', mods) * 2));
}
export function howLong(days) {
  if (days <= 0) return '';
  if (days < 14) return `${days} jour${days > 1 ? 's' : ''}`;
  if (days < 60) return `${Math.round(days / 7)} semaines`;
  if (days < 700) return `${Math.round(days / 30)} mois`;
  return `${Math.round(days / 365)} ans`;
}
