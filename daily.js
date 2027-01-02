// "Aujourd'hui": ten to twenty minutes a day, on the home page. Cards due, then
// steps that change every day so that, in the long run, one goes through every
// workshop (tour.js chooses them), at the learner's level (level.js); the last
// one is always aloud. A day counts when its steps are done.
// The workshops announce finished work with a "dl:step" event.
import { get, set, chosen } from './settings.js';
import { h } from './dom.js';
import { reviewCounts, today } from './review.js';
import { sayButton } from './sentences.js';
import { canRecognise } from './sayit.js';
import { loadMap, loadSounds, weakest } from './soundmap.js';
import { PARTS, PART_NAMES, MODS, PHRASES, partOf, progress, percent, pickParts, pickStep, daysLeft, howLong } from './tour.js';
import { SKILLS, NAMES, SENTENCE, readLevel, levelOf, choose, common, adapt, pickScene } from './level.js';
import { backupCard, backupDue, saveCopy, snoozeBackup, protect } from './backup.js';

const STORE = 'dl.daily.v1';

// ---------------------------------------------------------- pure (tested)
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
const planOk = (x) => Array.isArray(x?.s) && x.s.length > 0 && x.s.every((e) => PARTS.includes(e?.p) && (e.m === PHRASES || MODS[e.m]?.part === e.p) && typeof e.u === 'string');
/** Today's record; a new day starts from zero but keeps the past days and whose turn it is. */
export function forDay(p, day, due) {
  const days = Array.isArray(p?.days) ? p.days.filter(Number.isInteger) : [];
  const kept = { lv: readLevel(p?.lv), turn: obj(p?.turn), last: obj(p?.last), skip: obj(p?.skip), days };
  if (p && p.day === day) return { ...kept, ...(planOk(p.plan) ? { plan: p.plan } : {}), day, goal: Number.isInteger(p.goal) ? p.goal : 0, done: { ...(p.done || {}) } };
  return { ...kept, day, goal: Math.min(get('dayCards'), due), done: {} };
}
/** The steps of the day: 'review', then parts of the tour. */
export const stepsOf = (p) => ['review', ...(p.plan?.s || []).map((x) => x.p)];
const stepIn = (p, part) => p.plan?.s.find((x) => x.p === part);
/** Sentences are counted one by one; anything else is done once. */
const need = (p, step) => (step === 'review' ? p.goal : stepIn(p, step)?.m === PHRASES ? get('daySay') : 1);
export const isDone = (p, step) => (Number(p.done[step]) || 0) >= need(p, step);
export const allDone = (p) => Boolean(p.plan) && stepsOf(p).every((s) => isDone(p, s));
/** Days in a row, up to today (or yesterday, if today isn't finished yet). */
export function streak(days, day) {
  const set = new Set(days);
  let d = set.has(day) ? day : day - 1;
  let n = 0;
  while (set.has(d)) { n++; d--; }
  return n;
}
/** The day's sentences, going round the whole list before repeating. */
export function pickDaily(list, day, n = get('daySay')) {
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

/** The home page is shown again: today's numbers may have changed. */
export const refreshDaily = () => repaint();

let nav = () => {};
let repaint = () => {};
let bank = null; // daily.json: sentences, scenes and the tour
let banking = null;
function loadBank() {
  banking ||= fetch('daily.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then((d) => { bank = d; return d; }).catch((e) => { banking = null; throw e; });
  return banking;
}
const stored = (k, f) => { try { const x = JSON.parse(localStorage.getItem(k) || '{}')?.[f]; return x && typeof x === 'object' ? x : {}; } catch { return {}; } };
// ------------------------------------------------------------ today's plan
const SKILL_OF = { grammar: 'grammar', pictures: 'pictures', words: 'pictures', explore: 'pictures', say: 'say' };
const levels = (p) => Object.fromEntries(PARTS.map((x) => [x, levelOf(p.lv, SKILL_OF[x])]));
const pick = (p, pr, part) => pickStep(part, { pr, lv: levels(p), day: p.day, stars: stored('dl.grammar.v1', 'stars'), past: { last: p.last, shop: p.last.shop, skip: p.skip }, no: p.plan?.no || [] });
/** Plan the day, or bring it up to date: another pace, another level. Returns the tour so far. */
function plan(p) {
  if (!bank) return null;
  const pr = progress(bank.tour);
  const count = Math.min(PARTS.length, get('dayLen') - 1 + (p.plan?.x || 0));
  p.plan ||= { s: [], no: [], x: 0 };
  const known = (e) => e.m === PHRASES || bank.tour[e.m]?.some((u) => u[0] === e.u);
  const now = levels(p);
  // Another level: another lesson or scene; a theme stays, at the new level.
  p.plan.s = p.plan.s.map((e) => (known(e) && (p.done[e.p] || e.l === now[e.p]) ? e : known(e) && !unitOf(e)?.[2] ? { ...e, l: now[e.p] } : pick(p, pr, e.p)));
  // Fewer steps: those not done go, the last ones first, never the one aloud.
  for (let i = p.plan.s.length - 1; i >= 0 && p.plan.s.length > count; i--) if (p.plan.s[i].p !== 'say' && !p.done[p.plan.s[i].p]) p.plan.s.splice(i, 1);
  if (p.plan.s.length < count) {
    const have = p.plan.s.map((e) => e.p);
    const more = [...pickParts(pr, PARTS.length, p.turn).filter((x) => x !== 'say')].sort((a, b) => (p.turn[a] || 0) - (p.turn[b] || 0));
    // What is left of each part decides who is in; all five when there is room.
    const wanted = have.length ? more : pickParts(pr, count, p.turn);
    for (const x of ['say', ...wanted, ...more]) if (p.plan.s.length < count && !have.includes(x)) { have.push(x); p.plan.s.push(pick(p, pr, x)); }
    p.plan.s.sort((a, b) => PARTS.indexOf(a.p) - PARTS.indexOf(b.p));
  }
  return pr;
}
const unitOf = (e) => bank?.tour[e.m]?.find((u) => u[0] === e.u);
/** « Autre chose »: another workshop of the same kind, or another theme. */
function swapStep(part) {
  const p = load();
  const pr = plan(p);
  const at = p.plan?.s.findIndex((e) => e.p === part);
  if (!pr || at < 0) return;
  const old = p.plan.s[at];
  p.plan.no = [...(p.plan.no || []), `${old.m}/${old.u}`].slice(-60);
  if (old.m !== PHRASES) p.skip[old.m] = p.day;
  delete p.done[part]; // two sentences said don't make a role-play
  p.plan.s[at] = pick(p, pr, part);
  save(p);
  sayOpen = false;
  repaint();
  document.querySelector(`.dswap[data-p="${part}"]`)?.focus({ preventScroll: true });
}
function oneMore() {
  const p = load();
  if (!plan(p)) return;
  p.plan.x = Math.max(0, p.plan.s.length + 2 - get('dayLen'));
  plan(p);
  save(p);
  repaint();
  const s = stepsOf(p).find((x) => !isDone(p, x));
  if (s) open(s);
}

/** The weakest sounds take turns, one a day; { sound, list } or null. */
async function soundOfDay() {
  const map = loadMap().s;
  const ids = weakest(map, Object.keys(map)).slice(0, 3);
  if (!ids.length) return null;
  const s = (await loadSounds()).byId.get(ids[today() % ids.length]);
  return s ? { title: s.title, list: s.say } : null;
}
const lvl = (p, s) => NAMES[levelOf(p.lv, s)];
const SAY = { 1: 'Une phrase à dire', 3: 'Trois phrases à dire', 5: 'Cinq phrases à dire', 10: 'Dix phrases à dire' };
/** [title, line below] of a step. */
function textOf(p, step) {
  if (step === 'review') return p.goal ? [`Revoir ${p.goal} carte${p.goal > 1 ? 's' : ''}`, 'Vos erreurs, au bon moment'] : ['Révisions', 'Rien à revoir aujourd’hui'];
  const e = stepIn(p, step);
  if (!e || e.m === PHRASES) return [SAY[get('daySay')], `${lvl(p, 'say')} · écoutez, puis à vous`];
  const u = unitOf(e);
  return [u?.[1] || MODS[e.m].title, [MODS[e.m].title, e.m === 'podcasts' ? 'deux minutes ou plus' : e.m === 'pictures' ? NAMES[e.l] : NAMES[u?.[2]]].filter(Boolean).join(' · ')];
}
const SKILL = { grammar: 'Grammaire', pictures: 'Vocabulaire', say: 'Parler' };

/** Move a skill up or down after a result; the news for the learner, or ''. */
function learnFrom(p, skill, { score, level }, weight) {
  if (!skill) return '';
  const x = adapt(p.lv, skill, score, level, weight);
  p.lv = x.lv;
  if (!x.change) return '';
  const name = NAMES[levelOf(p.lv, skill)];
  return x.change > 0 ? `${SKILL[skill]} : vous passez au niveau ${name} ↑ ` : `${SKILL[skill]} : on consolide au niveau ${name}. `;
}

/** Count work done; tell the learner what comes next. step: 'review', a part or a workshop. */
async function mark(step, n = 1, result = {}, weight = undefined) {
  const part = step === 'review' ? step : partOf(step);
  if (!part) return;
  await loadBank().catch(() => null);
  const p = load();
  plan(p);
  const mine = stepsOf(p).includes(part);
  const before = mine && isDone(p, part);
  const full = allDone(p);
  p.done[part] = Math.min(99, (Number(p.done[part]) || 0) + n);
  if (part !== 'review') {
    p.turn[part] = p.day;
    p.last[part] = MODS[step] ? step : PHRASES;
    if (MODS[step]) { delete p.skip[step]; if (part === 'say') p.last.shop = step; }
  }
  const news = learnFrom(p, SKILL_OF[part], result, weight);
  if (allDone(p) && !p.days.includes(p.day)) p.days = [...p.days, p.day].slice(-400);
  save(p);
  protect();
  repaint();
  const fresh = mine && !before && isDone(p, part) && !full;
  if (fresh || news) toast(p, news, fresh);
}

function toast(p, news = '', fresh = true) {
  document.querySelector('.daytoast')?.remove();
  const next = fresh ? stepsOf(p).find((s) => !isDone(p, s)) : null;
  const n = streak(p.days, p.day);
  const close = h('button', { type: 'button', class: 'dtx', 'aria-label': 'Fermer' }, '×');
  const text = !fresh ? h('span', {}, h('b', {}, news)) : next ? h('span', {}, h('b', {}, news || 'Étape faite ✓ '), `Suite : ${textOf(p, next)[0]}`) : h('span', {}, h('b', {}, 'Journée complète ! '), news, n > 1 ? `🔥 ${n} jours de suite` : 'À demain ?');
  const el = h('div', { class: 'daytoast', role: 'status' }, text, next ? h('button', { type: 'button', class: 'dtgo', onclick: () => { el.remove(); open(next); } }, 'Continuer →') : null, close);
  close.addEventListener('click', () => el.remove());
  document.body.append(el);
  setTimeout(() => el.remove(), 12000);
}

let sayOpen = false;
const go = (url) => document.dispatchEvent(new CustomEvent('dl:lesson', { detail: { url } }));
function open(step) {
  if (step === 'review') { nav('revisions'); return; }
  const p = load();
  plan(p);
  save(p);
  const e = stepIn(p, step);
  if (e && e.m !== PHRASES) { go(MODS[e.m].url(e.u, e.l)); return; }
  sayOpen = true;
  nav(null);
  repaint();
  document.querySelector('.dsay')?.scrollIntoView({ block: 'center' });
}

/** The day's sentences, at the level; one of them works on the learner's weakest sound. */
function sayPanel(level) {
  const box = h('div', { class: 'dsay' }, h('p', { class: 'note' }, 'Chargement…'));
  Promise.all([soundOfDay().catch(() => null), loadBank()]).then(([sod, d]) => {
    const list = pickDaily(d.say[level], today()).map((s) => ({ s, level }));
    if (sod && list.length > 1) list[list.length - 1] = { s: pickDaily(sod.list, today(), 1)[0], why: `Pour vous : ${sod.title.charAt(0).toLowerCase()}${sod.title.slice(1)}` };
    const spoken = new Set();
    const scene = pickScene(d.scenes, stored('dl.roleplay.v1', 'best'), level, today());
    box.replaceChildren(...list.map((x) => {
      const did = h('button', { type: 'button', class: 'link-btn', hidden: canRecognise() }, 'Je l’ai dite ✓');
      const row = h('div', { class: 'dsent' }, h('span', { class: 'dtick', 'aria-hidden': 'true' }), h('div', {}, x.why ? h('p', { class: 'note dwhy' }, x.why) : null, h('p', { lang: 'en' }, x.s), h('div', { class: 'row' }, sayButton(x.s), did)));
      // The first try is the one that says something about the level.
      const ok = (e) => {
        if (spoken.has(x.s)) return;
        spoken.add(x.s);
        row.classList.add('done');
        did.hidden = true;
        const score = e?.detail?.score;
        mark('say', 1, x.level && Number.isFinite(score) ? { score: score / 100, level: x.level } : {}, SENTENCE);
      };
      row.addEventListener('dl:said', ok);
      row.addEventListener('dl:sayfail', () => { if (!spoken.has(x.s)) did.hidden = false; });
      did.addEventListener('click', () => ok());
      return row;
    }), h('div', { class: 'dalt' }, h('span', { class: 'note' }, 'Ou une conversation : '), h('button', { type: 'button', class: 'link-btn', onclick: () => document.dispatchEvent(new CustomEvent('dl:lesson', { detail: { sub: 'roleplay', id: scene[0] } })) }, `${scene[2]} ${scene[1]} →`)));
  }).catch(() => { box.replaceChildren(h('p', { class: 'note' }, 'Les phrases n’ont pas pu être chargées. Réessayez plus tard.')); });
  return box;
}

/** Choose a level; let it follow the results or not. */
let levelOpen = false;
function levelPanel(p, change) {
  const same = common(p.lv);
  const auto = h('input', { type: 'checkbox', id: 'lvauto' });
  auto.checked = p.lv.auto;
  auto.addEventListener('change', () => change((lv) => ({ ...lv, set: true, auto: auto.checked })));
  return h('div', { class: 'dlevel' },
    p.lv.set ? null : h('p', { class: 'dlq' }, 'Quel est votre niveau ?'),
    h('div', { class: 'segs', role: 'group', 'aria-label': 'Niveau' }, [1, 2, 3].map((n) => {
      const b = h('button', { type: 'button', class: 'seg', 'data-n': String(n), onclick: () => change((lv) => choose(lv, n)) }, NAMES[n]);
      b.setAttribute('aria-pressed', String(p.lv.set && same === n));
      return b;
    })),
    h('label', { class: 'dlauto' }, auto, h('span', {}, h('strong', {}, 'S’adapte à mes résultats'), h('small', {}, p.lv.auto ? 'Trois bonnes séances : on monte. Trois difficiles : on simplifie.' : 'Le niveau reste celui que vous avez choisi.'))),
    p.lv.set ? h('p', { class: 'note' }, SKILLS.map((s) => `${SKILL[s]} : ${lvl(p, s)}`).join(' · ')) : null);
}

/** The tour: what is done of each workshop, the pace, the time it will take. */
let tourOpen = false;
function tourPanel(p, pr, repaintAll) {
  const n = get('dayLen');
  const time = howLong(daysLeft(pr, n - 1));
  const row = ([id, m]) => {
    const pc = percent(m.share);
    const b = h('button', { type: 'button', class: 'trow', onclick: () => {
      const u = m.units.some(([, x]) => x < 1) ? pickStep(MODS[id].part, { pr: { ...pr, mods: { [id]: m } }, lv: levels(p), day: p.day, stars: stored('dl.grammar.v1', 'stars'), past: { last: { say: PHRASES } } }) : null;
      go(u ? MODS[id].url(u.u, u.l) : MODS[id].url('', ''));
    } }, h('span', { class: 'tname' }, MODS[id].title), h('span', { class: 'tbar', 'aria-hidden': 'true' }, h('span')), h('span', { class: 'tpc' }, pc === 100 ? '✓' : `${pc} %`));
    b.querySelector('.tbar span').style.width = `${pc}%`;
    return b;
  };
  return h('div', { class: 'dtour' },
    h('p', {}, 'Chaque jour, le parcours prend ce que vous avez le moins vu. Peu à peu, vous aurez tout fait.'),
    h('div', { class: 'segs', role: 'group', 'aria-label': 'Étapes par jour' }, [4, 5, 6].map((k) => {
      const b = h('button', { type: 'button', class: 'seg', 'data-k': String(k), onclick: () => { set('dayLen', k); repaintAll(); document.querySelector(`.dtour [data-k="${k}"]`)?.focus({ preventScroll: true }); } }, `${MINUTES[k]} min`);
      b.setAttribute('aria-pressed', String(k === n));
      return b;
    })),
    h('p', { class: 'note' }, time ? `${n} étapes par jour : le tour entier en ${time} environ.` : 'Vous avez tout fait ! Le parcours repart pour un tour.'),
    PARTS.map((part) => h('div', { class: 'tpart' }, h('h3', {}, PART_NAMES[part]), Object.entries(pr.mods).filter(([id]) => MODS[id].part === part).map(row))));
}
const MINUTES = { 4: 10, 5: 15, 6: 20 };
const COUNT = { 4: 'Quatre', 5: 'Cinq', 6: 'Six' };

/** The home page block: today's path, then (elsewhere on the page) the backup card. */
export function dailyCard() {
  const el = h('section', { class: 'card daycard' });
  if (sayOpen && isDone(load(), 'say')) sayOpen = false; // said: folded when one comes back
  const bar = h('span', { class: 'dfill' });
  const headline = h('div', { class: 'dhead' });
  const level = h('div', {});
  const steps = h('ol', { class: 'dsteps' });
  const foot = h('div', {});
  let panel = null;
  let panelLevel = 0;
  let panelSay = 0;
  const change = (fn) => {
    const p = load();
    const focus = document.activeElement?.dataset?.n || document.activeElement?.id;
    const first = !p.lv.set;
    p.lv = fn(p.lv);
    if (first) levelOpen = true;
    save(p);
    paint();
    (level.querySelector(`[data-n="${focus}"]`) || level.querySelector('#lvauto'))?.focus({ preventScroll: true });
  };
  const paint = () => {
    const p = load();
    const pr = plan(p);
    save(p);
    const all = stepsOf(p);
    const k = all.filter((s) => isDone(p, s)).length;
    const n = streak(p.days, p.day);
    const next = all.find((s) => !isDone(p, s));
    const full = p.days.includes(p.day) || (pr && !next);
    const week = Array.from({ length: 7 }, (_, i) => p.day - 6 + i);
    headline.replaceChildren(
      h('div', {}, h('h2', {}, full ? 'Bravo, journée complète !' : ['round', 'daySay', 'dayCards'].some(chosen) ? 'Aujourd’hui' : `Aujourd’hui · ${MINUTES[get('dayLen')]} minutes`),
        h('p', {}, n ? `🔥 ${n} jour${n > 1 ? 's' : ''} de suite` : `${COUNT[get('dayLen')]} petites étapes. Commencez votre série !`)),
      h('div', { class: 'dweek', role: 'img', 'aria-label': `${week.filter((d) => p.days.includes(d)).length} jours complets sur les 7 derniers` },
        week.map((d) => h('span', { class: `${p.days.includes(d) ? 'on' : ''}${d === p.day ? ' now' : ''}` }, 'JVSDLMM'[((d % 7) + 7) % 7]))));
    const same = common(p.lv);
    const shown = levelOpen || !p.lv.set;
    const lb = h('button', { type: 'button', class: 'dlbtn', 'aria-expanded': String(shown), onclick: () => { levelOpen = !levelOpen; paint(); level.querySelector('.dlbtn')?.focus({ preventScroll: true }); } },
      h('span', {}, 'Niveau : ', h('b', {}, same ? NAMES[same] : 'sur mesure'), p.lv.auto ? ' · s’adapte' : ''), h('span', { 'aria-hidden': 'true' }, shown ? '▴' : '▾'));
    level.replaceChildren(...[p.lv.set ? lb : null, shown ? levelPanel(p, change) : null].filter(Boolean));
    bar.style.width = `${(100 * k) / Math.max(all.length, get('dayLen'))}%`;
    steps.replaceChildren(...all.map((s) => {
      const [title, sub] = textOf(p, s);
      const e = stepIn(p, s);
      const ok = isDone(p, s);
      const c = Number(p.done[s]) || 0;
      const aloud = e?.m === PHRASES;
      const part = !ok && c ? ` · ${c} / ${need(p, s)}` : '';
      const fresh = !ok && e && pr?.mods[e.m]?.done === 0;
      const b = h('button', { type: 'button', class: `dstep${ok ? ' done' : ''}${s === next ? ' next' : ''}` },
        h('span', { class: 'dtick', 'aria-hidden': 'true' }), h('span', { class: 'dtext' }, h('strong', {}, title), h('small', {}, fresh ? h('b', { class: 'dnew' }, 'Nouveau') : null, sub + part)), h('span', { class: 'sr' }, ok ? 'fait' : 'à faire'), h('span', { class: 'dgo', 'aria-hidden': 'true' }, ok ? '' : s === next ? 'Commencer' : '→'));
      b.addEventListener('click', () => { if (aloud) { sayOpen = !sayOpen; paint(); } else open(s); });
      const li = h('li', {}, h('div', { class: 'dline' }, b, e && !ok ? h('button', { type: 'button', class: 'dswap', 'data-p': s, title: 'Autre chose', 'aria-label': `Autre chose que « ${title} »`, onclick: () => swapStep(s) }, '↻') : null));
      if (aloud) { const l = levelOf(p.lv, 'say'); if (sayOpen) { if (!panel || (panelLevel !== l && !c) || panelSay !== get('daySay')) { panel = sayPanel(l); panelLevel = l; panelSay = get('daySay'); } li.append(panel); } else panel = null; b.setAttribute('aria-expanded', String(sayOpen)); }
      return li;
    }));
    const more = pr && !next ? h('div', { class: 'dmore' }, h('button', { type: 'button', class: 'primary', onclick: () => { if (all.length <= PARTS.length) oneMore(); else { tourOpen = true; paint(); } } }, 'Encore une étape →')) : null;
    const tb = pr ? h('button', { type: 'button', class: 'dlbtn dtbtn', 'aria-expanded': String(tourOpen), onclick: () => { tourOpen = !tourOpen; paint(); foot.querySelector('.dtbtn')?.focus({ preventScroll: true }); } },
      h('span', {}, 'Votre tour complet : ', h('b', {}, `${percent(pr.share)} %`)), h('span', { 'aria-hidden': 'true' }, tourOpen ? '▴' : '▾')) : null;
    foot.replaceChildren(...[more, tb, tb && tourOpen ? tourPanel(p, pr, paint) : null].filter(Boolean), ...(backupDue() ? [h('div', { class: 'dremind' }, h('p', {}, 'Vos progrès n’ont pas de copie récente. Un petit fichier suffit pour ne rien perdre.'),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'ghost small', onclick: () => { saveCopy(); paint(); } }, 'Enregistrer une copie'),
        h('button', { type: 'button', class: 'link-btn', onclick: () => { snoozeBackup(); paint(); } }, 'Plus tard')))] : []));
  };
  repaint = () => { if (el.isConnected) paint(); };
  el.append(headline, h('div', { class: 'dbar' }, bar), level, steps, foot);
  paint();
  if (!bank) loadBank().then(() => repaint()).catch(() => { /* only the cards to review */ });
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

/** The settings page sends here to choose a level. */
export function openLevel() {
  levelOpen = true;
  nav(null);
  repaint();
  document.querySelector('.dlevel')?.scrollIntoView({ block: 'center' });
}

/** app.js gives the way to a workshop (nav('grammar')) or home (nav(null)). */
export function initDaily(goTo) {
  nav = goTo;
  document.addEventListener('dl:step', (e) => mark(e.detail?.step, e.detail?.n || 1, e.detail || {}));
  document.addEventListener('dl:copied', () => repaint());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) repaint(); });
}
