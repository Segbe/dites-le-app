// Role-plays · Free talk: the learner says what they like, an AI answers in
// character. Three ways: online (relay/index.js on Cloudflare: nothing to
// install, after the learner agreed), the learner's own AI (ownai.js), or on
// the device (chat-worker.js, one download of about 760 MB, for full privacy).
// Without any, the written scene goes on by itself (freetalk-brain.js).
import { get, set } from './settings.js';
import { h, stepDone, WHOLE } from './dom.js';
import { sayButton, lineButton } from './sentences.js';
import { canRecognise, prepareRecognition, hearOnce } from './sayit.js';
import { stopAudio } from './audio.js';
import { scriptURL } from './trust.js';
import { starsOf } from './roleplay-judge.js';
import { online, relay } from './online.js';
import { mine as myAi, turn as askMine, label as myAiName, WORDS as AI_WORDS } from './ownai.js';
import { aiPanel } from './ownai-panel.js';
import { MAX_TURNS, DISTRESS, readTurn, reactionMessages, cleanReaction, plan, compose, fixMessages, cleanFix } from './freetalk-brain.js';

const READY_KEY = 'dl.chat.v1';
const SIZE = 'full';
export const MEGABYTES = 760;
const LIMIT = 'L’IA a assez parlé pour aujourd’hui, elle revient demain. La scène continue avec ses répliques écrites.';
const btn = (cls, t, fn) => h('button', { type: 'button', class: cls, onclick: fn }, t);

// ------------------------------------------------------------- the engine
let worker = null;
let loaded = false;
let nextId = 1;
let loadJob = null;
const jobs = new Map();
const onProgress = new Set();

// ------------------------------------------------------------- online
/** Which AI: 'net', 'phone', 'own', or null when never chosen (settings.js). */
const engineOf = () => (online() ? get('talk') : 'phone');
export const usesNet = () => engineOf() === 'net';
export const usesOwn = () => engineOf() === 'own' && Boolean(myAi());
export { myAiName };
/** A large AI leads the whole conversation (the small one only reacts). */
export const led = () => usesNet() || usesOwn();
/** Can a conversation start now, without a set-up card? */
export const ready = () => led() || (engineOf() === 'phone' && installed());

/** One turn, online: { reply, goals, check }. Throws 'daily limit', 'slow down', 'busy'… */
async function askOnline(scene, history, done) {
  const out = await relay('/talk', JSON.stringify({ scene: scene.id, talk: history.slice(-9), done: [...done].map((i) => i + 1) }), 15000);
  if (typeof out.reply !== 'string' || !out.reply) throw new Error('busy');
  const c = out.check || {};
  return { reply: out.reply, goals: (Array.isArray(out.goals) ? out.goals : []).map((n) => n - 1).filter((i) => i >= 0 && i < scene.turns.length), check: { kind: String(c.kind || 'none'), word: String(c.word || ''), better: String(c.better || ''), correction: String(c.correction || ''), why: String(c.why || '') } };
}

export const installed = () => { try { return localStorage.getItem(READY_KEY) === '1'; } catch { return false; } };
const setInstalled = (v) => { try { if (v) localStorage.setItem(READY_KEY, '1'); else localStorage.removeItem(READY_KEY); } catch { /* private mode */ } };

let gpu = null;
/** Can this device run it at a speaking pace? */
export function capable() {
  gpu ||= (async () => {
    if (!globalThis.Worker || !navigator.gpu) return false;
    try { return Boolean(await navigator.gpu.requestAdapter()); } catch { return false; }
  })();
  return gpu;
}

function drop(message) {
  worker?.terminate();
  worker = null;
  loaded = false;
  loadJob?.reject(new Error(message));
  loadJob = null;
  for (const j of jobs.values()) j.reject(new Error(message));
  jobs.clear();
}
/** Frees the memory (about 1 GB). The download stays. */
export const release = () => { if (worker && !loadJob) drop('released'); };

function engine() {
  if (worker) return worker;
  worker = new Worker(scriptURL('./chat-worker.js'), { type: 'module', name: 'free-talk' });
  worker.addEventListener('message', ({ data: m }) => {
    if (m.type === 'progress') for (const fn of onProgress) fn(m.loaded, m.total);
    else if (m.type === 'ready') { loaded = true; setInstalled(true); loadJob?.resolve(); loadJob = null; } else if (m.type === 'text') jobs.get(m.id)?.onText?.(m.text);
    else if (m.type === 'result') { jobs.get(m.id)?.resolve(m.text); jobs.delete(m.id); } else if (m.type === 'error') {
      if (m.id === undefined) { const j = loadJob; loadJob = null; j?.reject(new Error(m.message)); } else { jobs.get(m.id)?.reject(new Error(m.message)); jobs.delete(m.id); }
    }
  });
  worker.addEventListener('error', () => drop('worker'));
  return worker;
}
export function prepare(progress) {
  if (loaded) return Promise.resolve();
  if (progress) onProgress.add(progress);
  if (!loadJob) {
    loadJob = {};
    loadJob.promise = new Promise((resolve, reject) => { loadJob.resolve = resolve; loadJob.reject = reject; });
    engine().postMessage({ type: 'load', size: SIZE });
  }
  return loadJob.promise.finally(() => onProgress.delete(progress));
}
function ask(messages, { max, greedy, onText } = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    jobs.set(id, { resolve, reject, onText });
    engine().postMessage({ type: 'run', id, size: SIZE, messages, max, greedy });
  });
}
export async function uninstall() {
  drop('removed');
  setInstalled(false);
  try {
    const c = await caches.open('transformers-cache');
    for (const r of await c.keys()) if (r.url.includes('LFM2.5-1.2B')) await c.delete(r);
  } catch { /* nothing kept */ }
}

// -------------------------------------------------------------- the set-up
/** The card shown before the first use. done(): ready to talk. */
export function setupCard(done) {
  if (!engineOf()) return onlineCard(done);
  if (engineOf() === 'own') return ownCard(done);
  return installCard(done);
}
function onlineCard(done) {
  const box = h('section', { class: 'card ftsetup' });
  box.append(h('h2', {}, 'Parlez librement'),
    h('p', {}, 'Une IA joue l’autre personne. Vous dites ce que vous voulez, elle vous répond vraiment et corrige vos phrases. Rien à installer.'),
    h('ul', { class: 'ftfacts' },
      h('li', {}, 'Seul le texte de la conversation est envoyé, à un serveur de Cloudflare. Il n’est ni conservé, ni utilisé pour entraîner une IA.'),
      h('li', {}, 'Ne donnez pas vos vraies informations\u00a0: inventez un nom, une date, un numéro.'),
      h('li', {}, 'L’IA peut se tromper, et ne donne ni avis médical ni conseil financier.')),
    h('div', { class: 'row' }, btn('primary big', 'D’accord, commencer', () => { set('talk', 'net'); done(); })),
    btn('link-btn', `Je préfère tout garder sur mon appareil (${MEGABYTES} Mo)`, () => { set('talk', 'phone'); box.replaceWith(installCard(done)); }),
    btn('link-btn', 'Utiliser ma propre IA (ChatGPT, Claude, Gemini, Mistral…)', () => { set('talk', 'own'); if (usesOwn()) done(); else box.replaceWith(ownCard(done)); }));
  return box;
}
function ownCard(done) {
  const box = h('section', { class: 'card ftsetup' });
  box.append(h('h2', {}, 'Parlez librement, avec votre IA'), aiPanel(() => { if (box.isConnected) done(); }),
    btn('link-btn', 'Utiliser plutôt l’IA de Dites-le', () => box.replaceWith(onlineCard(done))));
  return box;
}
function installCard(done) {
  const box = h('section', { class: 'card ftsetup' });
  const other = () => (online() ? btn('link-btn', 'Utiliser plutôt l’IA en ligne, sans rien installer', () => { stopped = true; box.replaceWith(onlineCard(done)); }) : null);
  let stopped = false;
  const intro = [h('h2', {}, 'Parlez librement'), h('p', {}, 'Une petite IA joue l’autre personne. Vous dites ce que vous voulez, elle vous répond vraiment.')];
  box.append(...intro, h('p', { class: 'note' }, 'Vérification de votre appareil…'));
  capable().then((ok) => {
    if (!ok) {
      box.replaceChildren(...intro, h('p', {}, 'Cet appareil ne peut pas la faire tourner\u00a0: il faut une version récente de Chrome et une puce graphique compatible. Les scènes guidées marchent partout.'), ...[other()].filter(Boolean));
      return;
    }
    const bar = h('span', { class: 'dfill' });
    const state = h('p', { class: 'note', role: 'status' });
    const start = btn('primary big', installed() ? 'Ouvrir la conversation' : 'Installer', async () => {
      start.disabled = true;
      bar.parentElement.hidden = false;
      state.textContent = 'Préparation…';
      try {
        await prepare((l, t) => {
          if (t < 5e7) return; // small files first
          bar.style.width = `${Math.min(100, (l / t) * 100).toFixed(0)}%`;
          state.textContent = l < t ? `${Math.round(l / 1e6)} sur ${Math.round(t / 1e6)} Mo. Gardez l’app ouverte.` : 'Presque prêt…';
        });
        if (box.isConnected && !stopped) done();
      } catch (e) {
        start.disabled = false;
        start.textContent = 'Réessayer';
        bar.parentElement.hidden = true;
        state.textContent = /memory|alloc|lost|worker/i.test(e.message) ? 'Pas assez de mémoire libre sur l’appareil. Fermez d’autres applications, puis réessayez.' : 'Le téléchargement s’est arrêté. Ce qui est déjà arrivé est gardé en partie\u00a0: réessayez avec une bonne connexion.';
      }
    });
    box.replaceChildren(...[...intro,
      installed() ? null : h('ul', { class: 'ftfacts' }, h('li', {}, `Un seul téléchargement, environ ${MEGABYTES} Mo\u00a0: passez en Wi-Fi.`), h('li', {}, 'Tout se passe sur votre appareil\u00a0: vos paroles n’en sortent jamais. Gratuit, sans compte.'), h('li', {}, 'C’est une petite IA\u00a0: elle peut dire une bêtise. Les buts et les explications viennent de l’app.')),
      h('div', { class: 'dbar', hidden: true }, bar), state, h('div', { class: 'row' }, start), installed() ? null : other()].filter(Boolean));
    if (box.dataset.auto) start.click();
  });
  return box;
}

// --------------------------------------------------------- the conversation
/**
 * Fills box with a free conversation on a scene. ctx: the app's helpers;
 * onEnd(stars): the scene is over. Returns { stop }.
 */
export function freeTalk(box, scene, ctx, { onEnd, buttons }) {
  const lang = scene.c === 'AU' ? 'en-AU' : 'en-GB';
  const own = usesOwn();
  let net = led(); // until the day's allowance, or the learner's credit, is used up
  const lead = net;
  let why = LIMIT;
  const done = new Set();
  const history = [];
  const asked = [1]; // the scene's lines already said
  const notes = []; // corrections, for the recap
  let live = true;
  let busy = false;
  let rec = null;
  let turns = 0;
  let fixing = false;
  const log = h('div', { class: 'rplog' });
  const goals = h('ul', { class: 'ftgoals' }, scene.turns.map((t) => h('li', {}, h('span', { class: 'dtick', 'aria-hidden': 'true' }), h('span', {}, t.goal))));
  const count = h('span', {}, `0 / ${scene.turns.length}`);
  const sheet = h('details', { class: 'rpwords', open: true }, h('summary', {}, 'Vos buts, dans l’ordre que vous voulez · ', count), goals);
  const status = h('p', { class: 'note', role: 'status', 'aria-live': 'polite' });
  const field = h('input', { type: 'text', class: 'gsearch', lang: 'en', placeholder: 'Or type here…', 'aria-label': 'Your answer, in English', maxlength: '240', autocomplete: 'off', enterkeyhint: 'send' });
  const label = h('span', {}, 'Speak');
  const mic = h('button', { type: 'button', class: 'rpmic', hidden: !canRecognise() }, h('span', { class: 'si-ic', 'aria-hidden': 'true' }), label);
  const hint = btn('link-btn', 'Un indice', () => {
    const t = scene.turns.find((x, i) => !done.has(i) && asked[i]) || scene.turns.find((x, i) => !done.has(i));
    if (t) hints.replaceChildren(h('p', { class: 'note' }, t.goal), ...t.ok.map((a) => h('p', { lang: 'en' }, a, ' ', sayButton(a))));
  });
  const hints = h('div', { class: 'rphint fthint' });
  let last = null; // their last line
  const voice = (b, text) => { last = { b, text }; b.append(lineButton(text, lang)); };
  // Nobody can record what an AI has just made up: it is there to be read, unless the learner prefers a machine's voice.
  const aloud = get('robot') ? null : btn('link-btn', 'Entendre les réponses (voix de synthèse)', () => {
    set('robot', true);
    aloud.remove();
    if (!last) return;
    last.b.querySelector('.rpplay')?.remove();
    voice(last.b, last.text);
  });
  const dock = h('form', { class: 'card rpdock' }, h('div', { class: 'row' }, mic), h('div', { class: 'row ftrow' }, field, h('button', { type: 'submit', class: 'ghost' }, 'Send')), status, h('div', { class: 'row' }, hint, aloud), hints);
  box.replaceChildren(sheet, log, dock);
  const down = () => dock.scrollIntoView({ block: 'nearest' });

  const bubble = (me, text) => {
    const p = h('p', { lang: 'en' }, text);
    const b = h('div', { class: `rpb ${me ? 'you' : 'them'}` }, h('small', {}, me ? 'Vous' : scene.who), p);
    log.append(b);
    return { b, p };
  };
  const lock = (on, text = '') => { busy = on; mic.disabled = on; status.textContent = text; };

  const tip = (after, { why, better, ai }) => {
    const fixes = get('fixes');
    if (fixes === 'off') return;
    if (better) notes.push({ better, why });
    if (fixes === 'end') return;
    after.after(h('div', { class: 'fttip' }, why ? h('p', {}, why) : null, better ? h('p', {}, h('span', { class: 'note' }, ai === 'sound' ? '' : ai === 'net' ? 'Mieux\u00a0: ' : ai ? 'Suggestion\u00a0: ' : 'Par exemple\u00a0: '), h('b', { lang: 'en' }, better), ' ', sayButton(better, { local: true })) : null));
  };

  // Misheard: take the sentence back, put it right, send it again.
  let before = null;
  const back = (b, said) => {
    const at = before;
    b.append(btn('link-btn ftback', 'Mal entendu ? Corriger', () => {
      if (busy || !live || before !== at) return;
      stopAudio();
      while (log.children.length > at.shown) log.lastElementChild.remove();
      history.length = at.said;
      notes.length = at.notes;
      asked.splice(0, asked.length, ...at.asked);
      turns = at.turns;
      done.clear();
      for (const i of at.done) done.add(i);
      [...goals.children].forEach((li, i) => li.classList.toggle('done', done.has(i)));
      count.textContent = `${done.size} / ${scene.turns.length}`;
      field.value = said;
      field.focus();
      status.textContent = 'Fix the words, then tap Send.';
    }));
  };

  async function say(text, spoken = false) {
    const said = text.replace(/\s+/g, ' ').trim();
    if (!said || busy || !live) return;
    stopAudio();
    if (fixing) worker?.postMessage({ type: 'stop' }); // the reply comes first
    hints.replaceChildren();
    field.value = '';
    log.querySelector('.ftback')?.remove();
    before = { shown: log.children.length, said: history.length, notes: notes.length, asked: [...asked], turns, done: [...done] };
    const mine = bubble(true, said);
    if (spoken) back(mine.b, said);
    if (DISTRESS.test(said)) {
      live = false;
      dock.replaceWith(h('section', { class: 'card' }, h('p', {}, h('b', {}, 'On arrête le jeu un instant.')), h('p', {}, 'Si c’est vraiment ce que vous ressentez, vous comptez, et quelqu’un peut vous écouter tout de suite\u00a0: 3114 en France, 116 123 (Samaritans) au Royaume-Uni, 13 11 14 (Lifeline) en Australie. En danger immédiat, appelez les urgences.'), h('p', {}, 'Si c’était seulement une phrase d’exercice, tout va bien\u00a0: vous pouvez reprendre une scène.'), h('div', { class: 'row' }, buttons.menu())));
      return;
    }
    turns++;
    history.push({ me: true, text: said });
    const tick = (met) => {
      for (const i of met) { done.add(i); goals.children[i].classList.add('done'); }
      count.textContent = `${done.size} / ${scene.turns.length}`;
    };
    if (net && await sayOnline(said, mine, tick)) return;
    if (!live) return;
    log.querySelector('.rpb.wait')?.remove();
    const { met, slip } = readTurn(scene, done, said);
    tick(met);
    const p = plan(scene, done, asked, said, met.length);
    if (turns >= MAX_TURNS && p.n >= 0) Object.assign(p, { n: -1, line: scene.end, again: false });
    const over = p.n < 0;
    lock(true, p.react ? `${scene.who} is thinking…` : '');
    const theirs = bubble(false, '…');
    theirs.b.classList.add('wait');
    down();
    let reaction = '';
    if (p.react && !lead) {
      // Too long is worse than a plain answer: after 12 seconds the scene goes on.
      const late = new Promise((r) => { setTimeout(() => r(''), 12000); });
      try { reaction = cleanReaction(scene, said, await Promise.race([ask(reactionMessages(scene, history), { max: 32, greedy: true }), late])); } catch { /* the written line keeps the scene going */ }
    } else await new Promise((r) => { setTimeout(r, 350); });
    if (!live) return;
    const reply = compose(p, reaction, said);
    theirs.b.classList.remove('wait');
    theirs.p.textContent = reply;
    history.push({ me: false, text: reply });
    voice(theirs.b, reply);
    if (slip) tip(mine.b, { why: slip.why, better: slip.model });
    if (over) lock(true); else lock(false, net || !lead ? '' : why);
    down();
    if (!lead && !slip && said.split(' ').length > 2) {
      try {
        fixing = true;
        const mineNow = turns;
        const better = cleanFix(said, await ask(fixMessages(said), { max: 40, greedy: true }));
        if (mineNow === turns) fixing = false;
        if (better && live && /[.?!]$/.test(better)) { tip(mine.b, { better, ai: true }); down(); }
      } catch { /* no suggestion */ }
    }
    if (over && live) finish();
  }

  /** One turn led by the online AI; false when it can't: the written scene takes over for this turn. */
  async function sayOnline(said, mine, tick) {
    lock(true, `${scene.who} is thinking…`);
    const theirs = bubble(false, '…');
    theirs.b.classList.add('wait');
    down();
    let out;
    // What the scene's own rules already recognise: the AI won't ask for it again.
    const { met } = readTurn(scene, new Set(done), said);
    try {
      const settled = new Set([...done, ...met]);
      out = own ? await askMine(scene, history, settled, { check: get('fixes') !== 'off' }) : await askOnline(scene, history, settled);
    } catch (e) {
      if (e.message === 'daily limit') net = false;
      if (own && ['key', 'money', 'model'].includes(e.message)) { net = false; why = `Votre IA ne répond plus. ${AI_WORDS[e.message]} La scène continue avec ses répliques écrites.`; }
      return false;
    }
    if (!live) return true;
    tick([...met, ...out.goals]);
    const all = done.size === scene.turns.length;
    const over = all || turns >= MAX_TURNS + 4;
    const reply = over && !all ? scene.end : out.reply;
    theirs.b.classList.remove('wait');
    theirs.p.textContent = reply;
    history.push({ me: false, text: reply });
    voice(theirs.b, reply);
    const c = out.check;
    if (c.kind === 'sound') tip(mine.b, { why: `On a entendu « ${c.word} ». Vous vouliez dire « ${c.better} » ? Redites-le.`, better: c.correction, ai: 'sound' });
    else if (c.kind === 'habit') tip(mine.b, { why: c.why, better: c.correction });
    else if (c.kind === 'english' && cleanFix(said, c.correction)) tip(mine.b, { better: c.correction, why: c.why, ai: 'net' });
    lock(over);
    down();
    if (over) finish();
    return true;
  }

  function finish() {
    live = false;
    const stars = starsOf(done.size, scene.turns.length);
    stepDone('roleplay', WHOLE, { score: done.size / scene.turns.length, level: scene.level });
    onEnd(stars);
    dock.replaceWith(h('div', { class: 'card gresult' }, h('div', { class: 'gbig' }, buttons.stars(stars)), h('p', { class: 'big-score' }, `${done.size} / ${scene.turns.length}`), h('p', {}, done.size === scene.turns.length ? 'Tous vos buts sont atteints !' : 'La conversation s’arrête ici. Rejouez pour atteindre les autres buts.')),
      notes.length ? h('section', { class: 'card' }, h('h3', {}, 'À retenir'), notes.map((x) => h('div', { class: 'ftnote' }, h('p', { lang: 'en' }, x.better, ' ', sayButton(x.better, { local: true })), x.why ? h('p', { class: 'note' }, x.why) : null))) : get('fixes') === 'off' ? null : h('p', { class: 'note' }, 'Rien à corriger cette fois.'),
      h('div', { class: 'row gmid' }, buttons.again(), buttons.menu()));
    log.lastElementChild?.scrollIntoView({ block: 'nearest' });
  }

  mic.addEventListener('click', async () => {
    if (mic.dataset.state === 'on') { rec?.stop(); return; }
    if (mic.dataset.state || busy) return;
    stopAudio();
    const idle = (msg = '') => { mic.dataset.state = ''; label.textContent = 'Speak'; status.textContent = msg; };
    try {
      mic.dataset.state = 'load';
      label.textContent = 'Getting ready…';
      await prepareRecognition((f) => { if (mic.dataset.state === 'load') label.textContent = `Loading ${Math.round(f * 100)}%`; });
      if (!live || !mic.isConnected) return;
      mic.dataset.state = 'on';
      label.textContent = 'Listening… tap to stop';
      rec = hearOnce({ maxMs: 20000, talk: true, onLevel: (l) => mic.style.setProperty('--lv', l.toFixed(2)), onThinking: () => { mic.dataset.state = 'think'; label.textContent = 'Checking…'; } });
      const heard = await rec.done;
      rec = null;
      idle(heard ? '' : 'I didn’t hear anything. Try again?');
      if (heard) say(heard, true);
    } catch (e) {
      rec = null;
      idle(e?.name === 'AbortError' ? '' : e?.name === 'NotAllowedError' ? 'The microphone is blocked. You can type instead.' : 'Something went wrong. Try again, or type.');
    }
  });
  dock.addEventListener('submit', (e) => { e.preventDefault(); say(field.value); });

  // The other person opens the scene with its written line: no wait.
  history.push({ me: false, text: scene.turns[0].say });
  voice(bubble(false, scene.turns[0].say).b, scene.turns[0].say);
  return { stop: () => { live = false; rec?.stop(); worker?.postMessage({ type: 'stop' }); }, pause: () => { rec?.stop(); } };
}
