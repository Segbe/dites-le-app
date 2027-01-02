// Atelier · Intonation: the music of English sentences.
//  • Question tags: "It's cold, isn't it?"; pick the right tag.
//  • L'accent de phrase: the same sentence means something else depending on
//    the stressed word; find the meaning, or tap the word to stress.
//  • Monter ou descendre: does the voice go up or down at the end?
import { get } from './settings.js';
import { h, live, stepDone, WHOLE } from './dom.js';
import { freshFirst, markSeen } from './seen.js';
import { addReview, registerDeck } from './review.js';
import { shuffle } from './bank.js';
import { withSayIt } from './sayit.js';

let data = null;
let loading = null;
const state = { view: 'tags', run: null };

function load() {
  loading ??= fetch('intonation.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
    .then((d) => { data = d; return deckItems(); })
    .catch((e) => { loading = null; throw e; });
  return loading;
}

const TONE = {
  up: { arrow: '↗', label: 'It goes up' },
  down: { arrow: '↘', label: 'It goes down' },
  updown: { arrow: '↗↘', label: 'Up, then down' },
};

const VIEWS = {
  tags: {
    title: 'Question tags',
    lead: 'À la fin d’une phrase, l’anglais ajoute une petite question : « isn’t it? », « don’t you? ». C’est notre « n’est-ce pas ? », mais il change à chaque phrase.',
    rules: [
      ['Même auxiliaire', 'On reprend l’auxiliaire ou le modal : is → isn’t, can → can’t, have → haven’t.'],
      ['Sans auxiliaire', 'Au présent ou au passé simple, on utilise do, does ou did : « You like it, don’t you? »'],
      ['Positif ↔ négatif', 'Phrase affirmative, tag négatif ; phrase négative (never, nobody compris), tag affirmatif.'],
      ['La voix', '↘ si vous attendez un « oui » ; ↗ si vous posez une vraie question.'],
    ],
  },
  stress: {
    title: 'L’accent de phrase',
    lead: 'En anglais, on souligne un mot avec la voix, là où le français change souvent la phrase (« c’est moi qui… »). Le mot accentué change le sens.',
    rules: [
      ['Plus fort, plus long, plus haut', 'Le mot important se détache ; les autres s’effacent.'],
      ['Pour corriger', '« Not RED, BLUE. » : on accentue ce qui contredit.'],
    ],
  },
  tones: {
    title: 'Monter ou descendre',
    lead: 'La fin de la phrase monte ou descend. Ce n’est pas qu’une affaire de point d’interrogation : une question peut descendre.',
    rules: [
      ['↗ Oui ou non ?', '« Are you ready? » : la voix monte.'],
      ['↘ Où, quand, pourquoi…', '« Where do you live? » : la voix descend.'],
      ['↗↘ Un choix, une liste', 'La voix monte sur chaque élément et descend sur le dernier.'],
    ],
  },
};

function rulesCard(v) {
  return h('section', { class: 'card rules' },
    h('p', {}, v.lead),
    h('dl', { class: 'rgrid' }, v.rules.map(([a, b]) => [h('dt', {}, a), h('dd', {}, b)])));
}

// --------------------------------------------------------------- quizzes
/** The same tag with the other polarity: "isn't it" ↔ "is it" (the classic mistake). */
export function flipTag(tag) {
  const [aux, pron] = tag.split(' ');
  if (aux.endsWith("n't")) {
    const base = { wo: 'will', ca: 'can', sha: 'shall', are: pron === 'I' ? 'am' : 'are' }[aux.slice(0, -3)] || aux.slice(0, -3);
    return `${base} ${pron}`;
  }
  const neg = { will: "won't", can: "can't", shall: "shan't", am: "aren't" }[aux] || `${aux}n't`;
  return `${neg} ${pron}`;
}

/** The card of a question. */
const idOf = (q) => q.item?.id || `${q.g.id}-${q.x.i}`;
function tagQuestions() {
  const all = [...new Set(data.tags.map((t) => t.tag))];
  return freshFirst(data.tags, 'intonation', 'tags').slice(0, get('round')).map((t) => {
    // Wrong answers: the opposite polarity, then the same pronoun, then any.
    const pron = t.tag.split(' ')[1];
    const pool = [flipTag(t.tag), ...shuffle(all.filter((x) => x.split(' ')[1] === pron)), ...shuffle(all)];
    const wrong = [...new Set(pool)].filter((x) => x !== t.tag).slice(0, 3);
    return { kind: 'tag', item: t, right: t.tag, options: shuffle([t.tag, ...wrong]) };
  });
}

function stressQuestions() {
  const out = [];
  for (const g of data.stress) {
    for (const x of g.items) {
      out.push(Math.random() < 0.5
        ? { kind: 'meaning', g, x, right: x.meaning, options: shuffle([x.meaning, ...shuffle(g.items.filter((y) => y !== x)).slice(0, 3).map((y) => y.meaning)]) }
        : { kind: 'word', g, x, right: String(x.i) });
    }
  }
  return freshFirst(out, 'intonation', 'stress', idOf).slice(0, get('round'));
}

function toneQuestions() {
  return freshFirst(data.tones, 'intonation', 'tones').slice(0, get('round')).map((t) => ({ kind: 'tone', item: t, right: t.tone, options: ['up', 'down', 'updown'] }));
}

const plain = (w) => w.replace(/[.,?!]/g, '');
/** The sentence with one word stressed (capitals, bold). */
function stressed(g, i) {
  return h('p', { class: 'qsentence stressed', lang: 'en' }, g.words.map((w, k) => [k ? ' ' : '', k === i ? h('b', {}, w.toUpperCase()) : w]));
}

function listen(ctx, text) {
  const b = h('button', { type: 'button', class: 'form-btn', 'aria-label': `Listen: « ${text} »` }, h('span', { class: 'mini-ic', 'aria-hidden': 'true' }), 'Listen');
  b.addEventListener('click', () => ctx.playSentence(text, b));
  return withSayIt(b, text);
}

function questionView(ctx, render) {
  const run = state.run;
  const q = run.qs[run.i];
  const out = h('div', { class: 'feedback', 'aria-live': 'polite' });
  const answer = (given, buttons, chosen) => {
    if (run.answered) return;
    run.answered = true;
    const ok = given === q.right;
    run.done++;
    markSeen('intonation', state.view, idOf(q));
    if (ok) run.score++; else addReview('intonation', idOf(q));
    for (const b of buttons) {
      b.disabled = true;
      if (b.dataset.v === q.right) b.classList.add('right');
      else if (b === chosen) b.classList.add('wrong');
    }
    const nextB = h('button', { type: 'button', class: 'primary' }, run.i >= run.qs.length - 1 ? 'See your score' : 'Next →');
    nextB.addEventListener('click', () => { run.i++; run.answered = false; render(); });
    out.replaceChildren(h('p', { class: ok ? 'good' : 'bad' }, ok ? 'Well done!' : 'Not quite.'), ...explain(q, ctx), nextB);
    nextB.focus({ preventScroll: true });
  };
  let prompt;
  let choices;
  if (q.kind === 'tag') {
    const [a, b] = q.item.s.split('___');
    prompt = [h('p', { class: 'note' }, 'Which tag ends the sentence?'), h('p', { class: 'qsentence', lang: 'en' }, a, h('span', { class: 'blank' }, '_____'), b)];
    const buttons = q.options.map((o) => h('button', { type: 'button', class: 'opt', lang: 'en', 'data-v': o }, o));
    buttons.forEach((b) => b.addEventListener('click', () => answer(b.dataset.v, buttons, b)));
    choices = h('div', { class: 'opts two' }, buttons);
  } else if (q.kind === 'meaning') {
    prompt = [h('p', { class: 'note' }, 'With this word stressed, what do you mean?'), stressed(q.g, q.x.i)];
    const buttons = q.options.map((o) => h('button', { type: 'button', class: 'opt', 'data-v': o }, o));
    buttons.forEach((b) => b.addEventListener('click', () => answer(b.dataset.v, buttons, b)));
    choices = h('div', { class: 'opts' }, buttons);
  } else if (q.kind === 'word') {
    prompt = [h('p', { class: 'note' }, 'You mean:'), h('p', { class: 'qbig' }, `« ${q.x.meaning} »`), h('p', { class: 'note' }, 'Tap the word to stress.')];
    const buttons = q.g.words.map((w, i) => h('button', { type: 'button', class: 'wordbtn', lang: 'en', 'data-v': String(i) }, plain(w)));
    buttons.forEach((b) => b.addEventListener('click', () => answer(b.dataset.v, buttons, b)));
    choices = h('div', { class: 'wordrow' }, buttons);
  } else {
    prompt = [h('p', { class: 'note' }, 'At the end of this sentence, the voice…'), h('p', { class: 'qbig', lang: 'en' }, q.item.en)];
    const buttons = q.options.map((o) => h('button', { type: 'button', class: 'opt tone', 'data-v': o }, h('span', { class: 'arrow' }, TONE[o].arrow), TONE[o].label));
    buttons.forEach((b) => b.addEventListener('click', () => answer(b.dataset.v, buttons, b)));
    choices = h('div', { class: 'opts tones3' }, buttons);
  }
  const pct = Math.round((run.done / run.qs.length) * 100);
  return [
    h('div', { class: 'pbar' }, h('span', { class: 'pfill', 'data-pct': String(pct) }), h('span', { class: 'plabel' }, `${run.done} / ${run.qs.length} · ${run.score} right`)),
    h('section', { class: 'card quiz' }, prompt, choices, out),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'link-btn', onclick: () => { state.run = null; render(); } }, '← Stop')),
  ];
}

function explain(q, ctx) {
  if (q.kind === 'tag') return [h('p', { class: 'en', lang: 'en' }, h('strong', {}, q.item.full), ' ', listen(ctx, q.item.full)), h('p', {}, q.item.note)];
  if (q.kind === 'tone') return [h('p', { class: 'en', lang: 'en' }, h('span', { class: 'arrow big' }, TONE[q.item.tone].arrow), ' ', q.item.en, ' ', listen(ctx, q.item.en)), h('p', {}, q.item.note)];
  return [stressed(q.g, q.x.i), h('p', {}, h('strong', {}, q.x.meaning))];
}

function results(render) {
  const run = state.run;
  if (!run.told) { run.told = true; stepDone('intonation', WHOLE); }
  const again = h('button', { type: 'button', class: 'primary' }, 'Try again');
  again.addEventListener('click', () => { start(); render(); });
  return [h('section', { class: 'card result' },
    h('p', { class: 'big-score' }, `${run.score} / ${run.qs.length}`),
    h('p', {}, run.score === run.qs.length ? 'Perfect!' : 'The questions you missed go to your reviews.'),
    h('div', { class: 'row' }, again, h('button', { type: 'button', class: 'ghost', onclick: () => { state.run = null; render(); } }, 'Back')))];
}

function start() {
  const qs = state.view === 'tags' ? tagQuestions() : state.view === 'stress' ? stressQuestions() : toneQuestions();
  state.run = { qs, i: 0, score: 0, done: 0, answered: false };
}

/** Examples to read before the quiz. */
function examples(ctx) {
  if (state.view === 'tags') {
    return h('ul', { class: 'exlist' }, data.tags.slice(0, 6).map((t) => h('li', { lang: 'en' }, t.full, ' ', listen(ctx, t.full))));
  }
  if (state.view === 'stress') {
    const g = data.stress[0];
    return h('ul', { class: 'exlist stresslist' }, g.items.map((x) => h('li', {}, stressed(g, x.i), h('span', { class: 'fr' }, x.meaning))));
  }
  return h('ul', { class: 'exlist' }, data.tones.slice(0, 8).map((t) => h('li', { lang: 'en' }, h('span', { class: 'arrow' }, TONE[t.tone].arrow), ' ', t.en, ' ', listen(ctx, t.en))));
}

export async function mountIntonation(root, ctx) {
  root.replaceChildren(h('div', { class: 'skel big' }));
  try { await load(); } catch {
    root.replaceChildren(h('p', { class: 'msg' }, 'Impossible de charger les exercices. Vérifiez votre connexion.'));
    return;
  }
  const want = new URLSearchParams(location.search).get('l');
  if (Object.hasOwn(VIEWS, want)) Object.assign(state, { view: want, run: null });
  const render = () => {
    const tabs = h('div', { class: 'segs', role: 'group', 'aria-label': 'Partie' }, Object.entries(VIEWS).map(([k, v]) => {
      const b = h('button', { type: 'button', class: 'seg', 'aria-pressed': String(state.view === k) }, v.title);
      b.addEventListener('click', () => { state.view = k; state.run = null; render(); });
      return b;
    }));
    const head = h('div', { class: 'vhead' }, ctx.header(), h('p', { class: 'note' }, 'La musique de la phrase : les petites questions de fin, le mot qu’on souligne, la voix qui monte ou descend.'), tabs);
    let body;
    if (!state.run) {
      const go = h('button', { type: 'button', class: 'primary big' }, 'Practise (', live(() => String(get('round'))), ' questions)');
      go.addEventListener('click', () => { start(); render(); });
      body = [rulesCard(VIEWS[state.view]), h('section', { class: 'card' }, h('h2', {}, 'Examples'), examples(ctx)), h('div', { class: 'row' }, go)];
    } else if (state.run.i >= state.run.qs.length) body = results(render);
    else body = questionView(ctx, render);
    root.replaceChildren(head, ...body);
    for (const el of root.querySelectorAll('.pfill')) el.style.width = `${el.dataset.pct}%`;
  };
  render();
}

// Reviews: every tag, tone and stressed meaning is a card.
function deckItems() {
  const m = new Map();
  for (const t of data.tags) m.set(t.id, { kind: 'tag', t });
  for (const t of data.tones) m.set(t.id, { kind: 'tone', t });
  for (const g of data.stress) for (const x of g.items) m.set(`${g.id}-${x.i}`, { kind: 'stress', g, x });
  return m;
}
registerDeck({
  id: 'intonation',
  title: 'Intonation',
  load,
  flash: (it, ctx) => {
    if (it.kind === 'tag') {
      const [a, b] = it.t.s.split('___');
      return { front: [h('p', { class: 'fq' }, 'Which tag?'), h('p', { class: 'qsentence', lang: 'en' }, a, h('span', { class: 'blank' }, '_____'), b)],
        back: [h('p', { class: 'fa', lang: 'en' }, it.t.full, ' ', listen(ctx, it.t.full)), h('p', {}, it.t.note)] };
    }
    if (it.kind === 'tone') {
      return { front: [h('p', { class: 'fq' }, 'Does the voice go up or down?'), h('p', { class: 'qbig', lang: 'en' }, it.t.en)],
        back: [h('p', { class: 'fa' }, h('span', { class: 'arrow big' }, TONE[it.t.tone].arrow), ' ', TONE[it.t.tone].label), h('p', {}, it.t.note)] };
    }
    return { front: [h('p', { class: 'fq' }, 'What does it mean?'), stressed(it.g, it.x.i)], back: [h('p', { class: 'fa' }, it.x.meaning)] };
  },
});
