// Module "Verbes irréguliers": the interactive version of the Irregular Verbs
// study pack (116 verbs, 9 sound groups, 5 examples each).
//
//  • Apprendre: the groups and verb cards, examples with their French
//    translation, and one tap to hear any form (human voice when one exists).
//  • S'entraîner: (1) type the past simple and past participle;
//    (2) translate the French sentences, say which form you used, and compare
//    with the model answer. Progress stays on this device.
import { get } from './settings.js';
import { h, live, stepDone } from './dom.js';
import { freshFirst, markSeen } from './seen.js';
import { sayButton, humanSentences, loadSentences } from './sentences.js';
import { watchCards } from './prefetch.js';
import { addReview, reviewToggle } from './review.js';
import { withSayIt } from './sayit.js';

const TAG = {
  B: { short: 'base', long: 'base form', cls: 't-b' },
  PS: { short: 'past', long: 'past simple', cls: 't-ps' },
  PP: { short: 'p. part.', long: 'past participle', cls: 't-pp' },
  E: { short: 'expr.', long: 'expression', cls: 't-e' },
};
const STORE = 'dl.verbs.v1';

let data = null;
let ctx = null; // { playWord(word, btn), speak(text), openWord(word) }
let root = null;
const state = { view: 'learn', group: 1, practiceGroup: 0, mode: 'forms', run: null, query: '' };
let stopWatch = () => {};
const sentOpts = { level: 'h3', limit: 5 };
const fold = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// ---------------------------------------------------------------- helpers
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

function loadProgress() {
  try { return JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch { return {}; }
}
function saveProgress(p) {
  try { localStorage.setItem(STORE, JSON.stringify(p)); } catch { /* private mode */ }
}
function recordForms(inf, ok) {
  const p = loadProgress();
  p.forms ??= {};
  p.forms[inf] = ok ? 1 : 0;
  saveProgress(p);
}

/** "was / were" → ['was','were'] · "read /red/" → ['read'] · "got (UK) / gotten (US)" → ['got','gotten'] */
export function variants(form) {
  return form
    .replace(/\s*\/[^/\s]+\/\s*/g, ' ') // IPA such as /red/
    .split(/\s*\/\s*/)
    .map((x) => x.replace(/\((UK|US)\)/g, '').trim().toLowerCase())
    .filter(Boolean);
}
/** Text shown for a form, keeping IPA and (UK)/(US) notes. */
const formLabel = (form) => form;

const norm = (s) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z' -]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Every answer token must be a valid form, and at least one is required. */
export function checkForm(answer, form) {
  const ok = variants(form);
  const tokens = norm(answer).split(/\s*(?:\bor\b|\bou\b|,|\/|\s)\s*/).filter(Boolean);
  return tokens.length > 0 && tokens.every((t) => ok.includes(t));
}

/** The starred verb forms of a model answer: "I *am* … *is*" → ['am','is']. */
export const starred = (en) => [...en.matchAll(/\*([^*]+)\*/g)].map((m) => norm(m[1]));

/** Does a free translation contain every starred verb form (as whole words)? */
export function usesForms(answer, en) {
  const a = ` ${norm(answer)} `;
  return starred(en).every((f) => a.includes(` ${f} `));
}

/** English sentence with the *starred* form highlighted (text nodes only). */
function sentence(en, cls) {
  return en.split(/\*([^*]+)\*/).map((part, i) => (i % 2 ? h('b', { class: `hl ${cls}` }, part) : part));
}
/** Group explanation with *word* in italics. */
const rich = (t) => t.split(/\*([^*]+)\*/).map((part, i) => (i % 2 ? h('i', {}, part) : part));

function pill(tag) {
  return h('span', { class: `pill ${TAG[tag].cls}`, title: TAG[tag].long }, TAG[tag].short);
}

function listenButton(word, label) {
  const b = h('button', { type: 'button', class: 'form-btn', 'aria-label': `Listen: « ${word} »` },
    h('span', { class: 'mini-ic', 'aria-hidden': 'true' }), label ?? word);
  b.addEventListener('click', () => ctx.playWord(word, b));
  return withSayIt(b, word, { mini: true });
}

/** Buttons for each variant of a form ("was / were" → 2 buttons). */
function formButtons(form) {
  const ipa = form.match(/\/[^/\s]+\//)?.[0];
  return h('span', { class: 'forms-of' },
    variants(form).map((w, i) => [i ? h('span', { class: 'sep' }, ' / ') : null, listenButton(w)]),
    ipa ? h('span', { class: 'ipa-note' }, ` ${ipa}`) : null,
    /\((UK|US)\)/.test(form) ? h('span', { class: 'ipa-note' }, ' ', form.match(/\((UK|US)\)/g).join(' ')) : null);
}

// ------------------------------------------------------------------ views
function tabs() {
  const mk = (view, label) => {
    const b = h('button', { type: 'button', class: 'seg', 'aria-pressed': String(state.view === view) }, label);
    b.addEventListener('click', () => { state.view = view; state.run = null; render(); });
    return b;
  };
  return h('div', { class: 'segs', role: 'group', 'aria-label': 'Section' }, mk('learn', 'Apprendre'), mk('practice', 'S’entraîner'));
}

function groupChips(current, onPick, withAll = false) {
  const chips = data.groups.map((g) => {
    const b = h('button', { type: 'button', class: 'gchip', 'aria-pressed': String(current === g.n) },
      h('span', { class: 'gnum' }, String(g.n)), g.title);
    b.addEventListener('click', () => onPick(g.n));
    return b;
  });
  if (withAll) {
    const all = h('button', { type: 'button', class: 'gchip', 'aria-pressed': String(current === 0) }, 'Tous les verbes');
    all.addEventListener('click', () => onPick(0));
    chips.unshift(all);
  }
  return h('div', { class: 'gchips' }, chips);
}

function verbCard(v, mastered) {
  const examples = h('ol', { class: 'vex' }, v.ex.map((e) => {
    const say = sayButton(e.en.replace(/\*/g, ''));
    return h('li', {}, pill(e.tag),
      h('span', { class: 'vex-t' }, h('span', { class: 'en', lang: 'en' }, sentence(e.en, TAG[e.tag].cls), ' ', say), h('span', { class: 'fr' }, e.fr)));
  }));
  const more = h('button', { type: 'button', class: 'link-btn' }, 'Prononciation détaillée et sens →');
  more.addEventListener('click', () => ctx.openWord(v.inf));
  const nav = h('div', { class: 'cardnav' });
  const body = h('div', { class: 'vbody' }, examples, h('div', { class: 'row' }, more, reviewToggle('verbs', v.inf)), nav);
  // Real recorded sentences with these forms, loaded the first time the card opens.
  let loaded = false;
  const forms = [...new Set([v.inf, ...variants(v.ps), ...variants(v.pp)])];
  const card = h('details', { class: 'vcard', id: `v-${v.inf}`, name: 'verb' },
    h('summary', {},
      h('span', { class: 'v3' },
        h('span', { class: 'vinf', lang: 'en' }, v.inf),
        h('span', { class: 'arrow', 'aria-hidden': 'true' }, '→'), h('span', { lang: 'en' }, formLabel(v.ps)),
        h('span', { class: 'arrow', 'aria-hidden': 'true' }, '→'), h('span', { lang: 'en' }, formLabel(v.pp))),
      h('span', { class: 'vfr' }, v.fr, mastered ? h('span', { class: 'ok-badge', title: 'Formes réussies à l’entraînement' }, ' ✓') : null)),
    h('div', { class: 'vlisten' }, h('span', { class: 'note' }, 'Listen: '),
      listenButton(v.inf), h('span', { class: 'arrow' }, '→'), formButtons(v.ps), h('span', { class: 'arrow' }, '→'), formButtons(v.pp)),
    body);
  card.addEventListener('toggle', () => {
    if (!card.open) return;
    requestAnimationFrame(() => { if (card.getBoundingClientRect().top < 0) card.scrollIntoView({ block: 'start' }); });
    if (!loaded) {
      loaded = true;
      body.insertBefore(humanSentences(forms, { ...sentOpts, card: `verbs|${v.inf}` }), more.parentNode);
    }
  });
  // Sentences and the recordings of the three forms, before the card opens.
  card.prefetch = () => Promise.all([loadSentences(forms, { ...sentOpts, card: `verbs|${v.inf}` }), ...[v.inf, ...variants(v.ps), ...variants(v.pp)].map((w) => ctx.prefetchWord?.(w))]);
  card.nav = nav;
  card.label = v.inf;
  return card;
}

function linkCards(cards, after) {
  cards.forEach((card, i) => {
    const btn = (target, label) => {
      const b = h('button', { type: 'button', class: 'ghost small' }, label);
      b.addEventListener('click', () => { target.open = true; target.querySelector('summary')?.focus({ preventScroll: true }); });
      return b;
    };
    const prev = cards[i - 1];
    const next = cards[i + 1];
    card.nav.replaceChildren(
      prev ? btn(prev, `← ${prev.label}`) : h('span'),
      next ? btn(next, `${next.label} →`) : after?.() || h('span'));
  });
}

function learnView() {
  const g = data.groups[state.group - 1];
  const progress = loadProgress().forms || {};
  const list = h('div', { class: 'vlist' });
  const count = h('p', { class: 'found', 'aria-live': 'polite' });
  const head = h('section', { class: 'ghead card' },
    h('p', { class: 'gkicker' }, `Famille ${g.n} sur ${data.groups.length} · ${g.verbs.length} verbes`),
    h('h2', {}, g.title),
    h('p', { class: 'gpattern', lang: 'en' }, g.pattern),
    h('p', {}, rich(g.desc)),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'primary', onclick: () => { state.view = 'practice'; state.practiceGroup = g.n; playForms(); scrollTop(); } }, 'Practise this family →')));
  const gnav = h('div', { class: 'row gnav' },
    state.group > 1 ? h('button', { type: 'button', class: 'ghost', onclick: () => { state.group--; render(); scrollTop(); } }, '← Famille précédente') : null,
    state.group < data.groups.length ? h('button', { type: 'button', class: 'ghost', onclick: () => { state.group++; render(); scrollTop(); } }, 'Famille suivante →') : null);
  const nextGroup = () => (state.group < data.groups.length
    ? h('button', { type: 'button', class: 'ghost small', onclick: () => { state.group++; render(); scrollTop(); } }, `Famille suivante : ${data.groups[state.group].title} →`)
    : null);
  const fill = () => {
    const q = fold(state.query.trim());
    const names = q
      ? data.groups.flatMap((x) => x.verbs).filter((name) => { const v = data.data[name]; return [v.inf, v.ps, v.pp, v.fr].some((t) => fold(t).includes(q)); })
      : g.verbs;
    const cards = names.map((name) => verbCard(data.data[name], progress[name] === 1));
    list.replaceChildren(...cards);
    linkCards(cards, q ? null : nextGroup);
    head.hidden = gnav.hidden = Boolean(q);
    count.textContent = q ? (names.length ? `${names.length} verbe${names.length > 1 ? 's' : ''} trouvé${names.length > 1 ? 's' : ''}` : 'Aucun verbe ne correspond.') : '';
    stopWatch();
    stopWatch = () => {};
    requestAnimationFrame(() => { if (cards[0]?.isConnected) { stopWatch(); stopWatch = watchCards(cards); } });
    if (cards.length === 1 && q) cards[0].open = true;
  };
  const input = h('input', { type: 'search', placeholder: 'Chercher un verbe (anglais ou français)…', 'aria-label': 'Chercher un verbe', value: state.query, enterkeyhint: 'search', autocomplete: 'off', spellcheck: 'false' });
  let timer;
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { state.query = input.value; fill(); }, 150); });
  fill();
  return [
    h('div', { class: 'finder' }, input),
    h('div', { class: 'stickybar' }, groupChips(state.group, (n) => { state.group = n; state.query = ''; render(); })),
    count, head, list, gnav,
  ];
}

// ---------------------------------------------------------------- practice
function practiceVerbs() {
  return state.practiceGroup ? data.groups[state.practiceGroup - 1].verbs : data.groups.flatMap((g) => g.verbs);
}

function startRun(mode, items) {
  state.mode = mode;
  state.run = { mode, items, i: 0, score: 0, done: 0, wrong: [], answered: false };
  openGroup(new URLSearchParams(location.search).get('l')) || render();
}
/** ?m=verbes&l=3: this family. */
export function openGroup(n) {
  if (!root || !data?.groups[n - 1]) return false;
  Object.assign(state, { view: 'learn', group: Number(n), run: null, query: '' });
  render();
  return true;
}

const groupOf = (inf) => data.groups.find((g) => g.verbs.includes(inf)).n;
/** The forms of the chosen family, those never asked first. */
const playForms = () => startRun('forms', freshFirst(practiceVerbs(), 'verbs', groupOf, (x) => x).slice(0, get('round') * 2));
function practiceSetup() {
  const verbs = practiceVerbs();
  const formsBtn = h('button', { type: 'button', class: 'choice' },
    h('strong', {}, 'The forms'), h('span', {}, live(() => `Write the past simple and the past participle of ${Math.min(verbs.length, get('round') * 2)} verbs.`)));
  formsBtn.addEventListener('click', playForms);
  const trBtn = h('button', { type: 'button', class: 'choice' },
    h('strong', {}, 'Translation'), h('span', {}, 'Translate ', live(() => String(get('round'))), ' sentences from French into English and say which verb form you used.'));
  trBtn.addEventListener('click', () => {
    const ex = verbs.flatMap((name) => data.data[name].ex.map((e) => ({ ...e, inf: name })));
    startRun('translate', shuffle(ex).slice(0, get('round')));
  });
  return [
    h('p', { class: 'note' }, 'Pick a family (or all verbs), then an exercise.'),
    h('div', { class: 'stickybar' }, groupChips(state.practiceGroup, (n) => { state.practiceGroup = n; render(); }, true)),
    h('div', { class: 'choices' }, formsBtn, trBtn),
  ];
}

function progressBar(run) {
  const pct = Math.round((run.done / run.items.length) * 100);
  return h('div', { class: 'pbar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(run.items.length), 'aria-valuenow': String(run.done) },
    h('span', { class: 'pfill', style: null, 'data-pct': String(pct) }),
    h('span', { class: 'plabel' }, `${run.done} / ${run.items.length} · ${run.score} right`));
}

function nextButton(run) {
  const last = run.i >= run.items.length - 1;
  const b = h('button', { type: 'button', class: 'primary' }, last ? 'See your score' : 'Next →');
  b.addEventListener('click', () => { run.i++; run.answered = false; render(); root.querySelector('input, textarea')?.focus(); });
  return b;
}

function formsQuestion(run) {
  const v = data.data[run.items[run.i]];
  const ps = h('input', { id: 'q-ps', type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', lang: 'en', placeholder: 'past simple' });
  const pp = h('input', { id: 'q-pp', type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', lang: 'en', placeholder: 'past participle' });
  const out = h('div', { class: 'feedback', 'aria-live': 'polite' });
  const check = h('button', { type: 'submit', class: 'primary' }, 'Check');
  const form = h('form', { class: 'quiz card', novalidate: true },
    h('p', { class: 'qfr' }, v.fr),
    h('p', { class: 'v3 big' }, h('span', { class: 'vinf', lang: 'en' }, v.inf), h('span', { class: 'arrow' }, '→'), ps, h('span', { class: 'arrow' }, '→'), pp),
    h('div', { class: 'row' }, check),
    out);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (run.answered) return;
    run.answered = true;
    const okPs = checkForm(ps.value, v.ps);
    const okPp = checkForm(pp.value, v.pp);
    ps.classList.add(okPs ? 'right' : 'wrong');
    pp.classList.add(okPp ? 'right' : 'wrong');
    ps.readOnly = pp.readOnly = true;
    const ok = okPs && okPp;
    run.done++;
    if (ok) run.score++; else { run.wrong.push(v.inf); addReview('verbs', v.inf); }
    recordForms(v.inf, ok);
    markSeen('verbs', groupOf(v.inf), v.inf);
    out.replaceChildren(
      h('p', { class: ok ? 'good' : 'bad' }, ok ? 'Well done!' : 'Not quite.'),
      h('p', { class: 'v3' }, listenButton(v.inf), h('span', { class: 'arrow' }, '→'), formButtons(v.ps), h('span', { class: 'arrow' }, '→'), formButtons(v.pp)),
      h('p', { class: 'note' }, `Family: ${data.groups.find((g) => g.verbs.includes(v.inf)).pattern}`),
      nextButton(run));
    check.remove();
    updateBar();
  });
  return form;
}

function translateQuestion(run) {
  const e = run.items[run.i];
  const v = data.data[e.inf];
  const answer = h('textarea', { id: 'q-en', rows: '3', lang: 'en', autocapitalize: 'sentences', spellcheck: 'false', placeholder: 'Your English translation…' });
  let picked = null;
  const tagBtns = Object.entries(TAG).map(([k, t]) => {
    const b = h('button', { type: 'button', class: `pill-btn ${t.cls}`, 'aria-pressed': 'false' }, t.long);
    b.addEventListener('click', () => {
      if (run.answered) return;
      picked = k;
      tagBtns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    });
    return b;
  });
  const out = h('div', { class: 'feedback', 'aria-live': 'polite' });
  const check = h('button', { type: 'submit', class: 'primary' }, 'Check');
  const form = h('form', { class: 'quiz card', novalidate: true },
    h('p', { class: 'qverb' }, 'Verb: ', h('strong', { lang: 'en' }, v.inf), ` (${v.fr})`),
    h('p', { class: 'qsentence' }, e.fr),
    h('label', { for: 'q-en', class: 'sr' }, 'English translation'),
    answer,
    h('p', { class: 'note' }, 'Which verb form did you use?'),
    h('div', { class: 'pill-row' }, tagBtns),
    h('div', { class: 'row' }, check),
    out);
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (run.answered) return;
    if (!answer.value.trim()) { answer.focus(); return; }
    run.answered = true;
    answer.readOnly = true;
    const formOk = usesForms(answer.value, e.en);
    const tagOk = picked === e.tag;
    const ok = formOk && tagOk;
    run.done++;
    markSeen('verbs', groupOf(e.inf), e.inf);
    if (ok) run.score++; else run.wrong.push(e);
    const say = sayButton(e.en.replace(/\*/g, ''));
    out.replaceChildren(
      h('p', { class: ok ? 'good' : 'bad' }, ok ? 'Well played!' : 'Review this one.'),
      h('ul', { class: 'checks' },
        h('li', { class: formOk ? 'good' : 'bad' }, formOk ? 'Right verb form: ' : 'Expected form: ', h('strong', { lang: 'en' }, starred(e.en).join(' … '))),
        h('li', { class: tagOk ? 'good' : 'bad' }, tagOk ? 'Right choice: ' : 'It was: ', pill(e.tag), ' ', TAG[e.tag].long)),
      h('p', { class: 'model' }, h('span', { class: 'note' }, 'Model translation: '), h('span', { lang: 'en' }, sentence(e.en, TAG[e.tag].cls)), ' ', say),
      h('p', { class: 'note' }, 'Other translations can be right too: only the verb form is checked.'),
      nextButton(run));
    check.remove();
    updateBar();
  });
  return form;
}

function updateBar() {
  const bar = root.querySelector('.pbar');
  if (bar && state.run) bar.replaceWith(progressBar(state.run));
  paintBars();
}
function paintBars() {
  for (const f of root.querySelectorAll('.pfill')) f.style.width = `${f.dataset.pct}%`;
}

function results(run) {
  if (!run.told) { run.told = true; stepDone('verbs', 1, { score: run.score / run.items.length }); }
  const again = h('button', { type: 'button', class: 'primary' }, 'Try again');
  again.addEventListener('click', () => {
    const items = run.mode === 'forms' ? shuffle([...run.items]) : shuffle([...run.items]);
    startRun(run.mode, items);
  });
  const retry = run.wrong.length ? h('button', { type: 'button', class: 'ghost' }, `Redo my ${run.wrong.length} mistake${run.wrong.length > 1 ? 's' : ''}`) : null;
  retry?.addEventListener('click', () => startRun(run.mode, shuffle([...run.wrong])));
  const back = h('button', { type: 'button', class: 'ghost' }, 'Choose another exercise');
  back.addEventListener('click', () => { state.run = null; render(); });
  const pct = Math.round((run.score / run.items.length) * 100);
  return h('section', { class: 'card result' },
    h('p', { class: 'big-score' }, `${run.score} / ${run.items.length}`),
    h('p', {}, pct === 100 ? 'Perfect!' : pct >= 70 ? 'Very good, keep going!' : 'Keep practising: look at the family again in the « Apprendre » tab.'),
    run.mode === 'forms' && run.wrong.length
      ? h('p', { class: 'note' }, 'To review: ', run.wrong.map((n, i) => [i ? ', ' : '', h('strong', { lang: 'en' }, n)]))
      : null,
    h('div', { class: 'row' }, again, retry, back));
}

function practiceView() {
  const run = state.run;
  if (!run) return practiceSetup();
  if (run.i >= run.items.length) return [results(run)];
  return [
    progressBar(run),
    run.mode === 'forms' ? formsQuestion(run) : translateQuestion(run),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'link-btn', onclick: () => { state.run = null; render(); } }, '← Stop the exercise')),
  ];
}

const scrollTop = () => root.scrollIntoView({ behavior: 'smooth', block: 'start' });

function render() {
  if (!root) return;
  const intro = h('div', { class: 'vhead' },
    h('h1', { class: 'vtitle' }, 'Verbes irréguliers'),
    h('p', { class: 'note' }, `${data.verbs} verbes rangés en ${data.groups.length} familles de sons, ${data.examples} exemples traduits.`),
    tabs());
  if (state.view !== 'learn') { stopWatch(); stopWatch = () => {}; }
  root.replaceChildren(intro, ...(state.view === 'learn' ? learnView() : practiceView()));
  paintBars();
}

export async function mountVerbs(el, context) {
  root = el;
  ctx = context;
  if (!data) {
    root.replaceChildren(h('div', { class: 'skel big' }), h('div', { class: 'skel' }));
    try {
      const res = await fetch('verbs.json');
      if (!res.ok) throw new Error(String(res.status));
      data = await res.json();
    } catch {
      root.replaceChildren(h('p', { class: 'msg' }, 'Impossible de charger les verbes. Vérifiez votre connexion.'));
      return;
    }
  }
  render();
}
