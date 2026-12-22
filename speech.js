// Atelier · Le parler naturel: how English really sounds in a sentence
// (weak forms, contractions, linking, assimilation, elision, informal forms).
//  • Comprendre: each sentence as written, then as heard, and why.
//  • Dictée: listen, type what you hear, see word by word what you got.
//    "I'm" and "I am", "gonna" and "going to" both count as right.
import { h } from './dom.js';
import { watchCards } from './prefetch.js';
import { addReview, registerDeck, reviewToggle } from './review.js';
import { shuffle } from './bank.js';

let data = null;
let loading = null;
let byId = null;
const state = { view: 'learn', cat: null, run: null, dictCat: '' };

function load() {
  loading ??= fetch('speech.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
    .then((d) => { data = d; byId = new Map(d.items.map((x) => [x.id, x])); state.cat ??= d.cats[0].id; return byId; })
    .catch((e) => { loading = null; throw e; });
  return loading;
}

// --------------------------------------------------- answer checking
const LONG = [
  [/\bgonna\b/g, 'going to'], [/\bwanna\b/g, 'want to'], [/\bgotta\b/g, 'got to'], [/\bkinda\b/g, 'kind of'],
  [/\boutta\b/g, 'out of'], [/\blemme\b/g, 'let me'], [/\bgimme\b/g, 'give me'], [/\bdunno\b/g, "don't know"],
  [/\bwhatcha\b/g, 'what are you'], [/\bd'you\b/g, 'do you'], [/\bya\b/g, 'you'],
  [/\bcan't\b/g, 'cannot'], [/\bwon't\b/g, 'will not'], [/\bshan't\b/g, 'shall not'], [/\blet's\b/g, 'let us'],
  [/n't\b/g, ' not'], [/'m\b/g, ' am'], [/'re\b/g, ' are'], [/'ve\b/g, ' have'], [/'ll\b/g, ' will'], [/'d\b/g, ' would'],
  [/\b(it|that|what|where|there|he|she|who|here|how)'s\b/g, '$1 is'], [/\bcan not\b/g, 'cannot'], [/\bi have got to\b/g, 'i got to'],
];
/** Words in a comparable form: lower case, no punctuation, contractions spelt out. */
export function norm(s) {
  let t = ` ${String(s).toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9' ]+/g, ' ')} `;
  for (const [re, by] of LONG) t = t.replace(re, by);
  return t.replace(/'/g, '').split(/\s+/).filter(Boolean);
}

/** Which expected words were typed (longest common subsequence). */
export function diff(expected, typed) {
  const a = norm(expected);
  const b = norm(typed);
  const L = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ok = new Array(a.length).fill(false);
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) { ok[i] = true; i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
  }
  return { words: a, ok, extra: b.length - L[0][0], right: L[0][0] === a.length && b.length === a.length };
}

// ---------------------------------------------------------------- views
const catOf = (id) => data.cats.find((c) => c.id === id);

function heardLine(it) {
  return h('p', { class: 'heard', lang: 'en' }, h('span', { class: 'hlabel' }, 'on entend'), h('span', { class: 'hbubble' }, it.heard));
}

function sentenceCard(it, ctx) {
  const card = h('article', { class: 'card spcard' },
    h('p', { class: 'spwritten', lang: 'en' }, it.en, ' ', ctx.sayButton(it.en)),
    heardLine(it),
    h('p', { class: 'spnote' }, it.note),
    h('div', { class: 'row' }, reviewToggle('speech', it.id)));
  card.prefetch = () => ctx.findRecording(it.en);
  return card;
}

let stopWatch = () => {};
function learnView(ctx, render) {
  const c = catOf(state.cat) || data.cats[0];
  const n = data.cats.indexOf(c);
  const chips = h('div', { class: 'gchips' }, data.cats.map((x, i) => {
    const b = h('button', { type: 'button', class: 'gchip', 'aria-pressed': String(x.id === c.id) }, h('span', { class: 'gnum' }, String(i + 1)), x.title);
    b.addEventListener('click', () => { state.cat = x.id; render(); });
    return b;
  }));
  const cards = c.ids.map((id) => sentenceCard(byId.get(id), ctx));
  requestAnimationFrame(() => { stopWatch(); stopWatch = watchCards(cards, 4); });
  const next = n < data.cats.length - 1 ? h('button', { type: 'button', class: 'ghost', onclick: () => { state.cat = data.cats[n + 1].id; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); } }, `${data.cats[n + 1].title} →`) : null;
  const dictate = h('button', { type: 'button', class: 'primary', onclick: () => { state.view = 'dict'; state.dictCat = c.id; startDictation(c.ids); render(); } }, 'Faire la dictée de ce thème');
  return [
    h('div', { class: 'stickybar' }, chips),
    h('section', { class: 'ghead card' }, h('p', { class: 'gkicker' }, `${n + 1} / ${data.cats.length} · ${c.ids.length} phrases`), h('h2', {}, c.title), h('p', {}, c.desc)),
    h('div', { class: 'splist' }, cards),
    h('div', { class: 'row gnav' }, dictate, next),
  ];
}

function startDictation(ids) {
  state.run = { items: shuffle([...ids]).slice(0, 10).map((id) => byId.get(id)), i: 0, score: 0, wrong: [], checked: false, plays: 0 };
}

function dictSetup(render) {
  const all = h('button', { type: 'button', class: 'gchip', 'aria-pressed': String(state.dictCat === '') }, 'Tout mélanger');
  all.addEventListener('click', () => { state.dictCat = ''; render(); });
  const chips = h('div', { class: 'gchips' }, all, data.cats.map((x) => {
    const b = h('button', { type: 'button', class: 'gchip', 'aria-pressed': String(state.dictCat === x.id) }, x.title);
    b.addEventListener('click', () => { state.dictCat = x.id; render(); });
    return b;
  }));
  const ids = state.dictCat ? catOf(state.dictCat).ids : data.items.map((x) => x.id);
  const go = h('button', { type: 'button', class: 'primary big' }, `Commencer la dictée (${Math.min(10, ids.length)} phrases)`);
  go.addEventListener('click', () => { startDictation(ids); render(); });
  return [
    h('section', { class: 'card dhow' },
      h('h2', {}, 'Dictée'),
      h('p', {}, 'Écoutez une phrase, autant de fois que vous voulez, puis écrivez-la. Les formes courtes comptent : « I’m » ou « I am », « gonna » ou « going to ».'),
      h('p', { class: 'note' }, 'Voix humaine quand Tatoeba a enregistré la phrase, sinon la voix de votre appareil (elle enchaîne moins les mots).')),
    h('div', { class: 'stickybar' }, chips),
    h('div', { class: 'row' }, go),
  ];
}

function dictQuestion(ctx, render) {
  const run = state.run;
  const it = run.items[run.i];
  const play = h('button', { type: 'button', class: 'play bigplay' }, h('span', { class: 'ic', 'aria-hidden': 'true' }), 'Écouter');
  const voice = h('p', { class: 'note' });
  play.addEventListener('click', async () => {
    run.plays++;
    const rec = await ctx.playSentence(it.en, play);
    voice.textContent = rec ? `Voix humaine : ${rec.audio.author || 'anonyme'} (${rec.audio.license}), Tatoeba` : 'Voix de synthèse de l’appareil';
    play.lastChild.textContent = 'Réécouter';
  });
  const input = h('input', { type: 'text', class: 'dinput', lang: 'en', placeholder: 'Écrivez ce que vous entendez…', 'aria-label': 'Ce que vous entendez', autocomplete: 'off', autocapitalize: 'sentences', spellcheck: 'false', enterkeyhint: 'done' });
  const out = h('div', { class: 'feedback', 'aria-live': 'polite' });
  const check = h('button', { type: 'button', class: 'primary' }, 'Vérifier');
  const reveal = h('button', { type: 'button', class: 'link-btn' }, 'Je ne sais pas');
  const finish = (given) => {
    if (run.checked) return;
    run.checked = true;
    input.readOnly = true;
    check.hidden = reveal.hidden = true;
    const d = diff(it.en, given);
    if (d.right) run.score++; else { run.wrong.push(it); addReview('speech', it.id); }
    const nextB = h('button', { type: 'button', class: 'primary' }, run.i >= run.items.length - 1 ? 'Voir le résultat' : 'Suivant →');
    nextB.addEventListener('click', () => { run.i++; run.checked = false; run.plays = 0; render(); });
    out.replaceChildren(
      h('p', { class: d.right ? 'good' : 'bad' }, d.right ? 'Parfait !' : given.trim() ? `${d.ok.filter(Boolean).length} mot${d.ok.filter(Boolean).length > 1 ? 's' : ''} sur ${d.words.length}.` : 'La voici :'),
      h('p', { class: 'dwords', lang: 'en' }, d.words.map((w, i) => h('span', { class: d.ok[i] ? 'w ok' : 'w miss' }, w))),
      h('p', { class: 'spwritten', lang: 'en' }, it.en),
      heardLine(it),
      h('p', { class: 'spnote' }, it.note),
      nextB);
    nextB.focus();
  };
  check.addEventListener('click', () => finish(input.value));
  reveal.addEventListener('click', () => finish(''));
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); finish(input.value); } });
  const pct = Math.round((run.i / run.items.length) * 100);
  const bar = h('div', { class: 'pbar' }, h('span', { class: 'pfill', 'data-pct': String(pct) }), h('span', { class: 'plabel' }, `${run.i + 1} / ${run.items.length} · ${run.score} juste${run.score > 1 ? 's' : ''}`));
  // Look up the next recording while this one is being typed.
  const nx = run.items[run.i + 1];
  if (nx) ctx.findRecording(nx.en);
  return [bar,
    h('section', { class: 'card quiz dict' },
      h('p', { class: 'gkicker' }, catOf(it.cat).title),
      h('div', { class: 'row' }, play), voice,
      input,
      h('div', { class: 'row' }, check, reveal),
      out),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'link-btn', onclick: () => { state.run = null; render(); } }, '← Arrêter la dictée'))];
}

function dictResults(render) {
  const run = state.run;
  const again = h('button', { type: 'button', class: 'primary' }, 'Une autre dictée');
  again.addEventListener('click', () => { state.run = null; render(); });
  return [h('section', { class: 'card result' },
    h('p', { class: 'big-score' }, `${run.score} / ${run.items.length}`),
    h('p', {}, run.score === run.items.length ? 'Une oreille d’anglophone !' : 'Les phrases manquées rejoignent vos révisions.'),
    run.wrong.length ? h('ul', { class: 'dmiss', lang: 'en' }, run.wrong.map((x) => h('li', {}, x.en))) : null,
    h('div', { class: 'row' }, again))];
}

export async function mountSpeech(root, ctx) {
  root.replaceChildren(h('div', { class: 'skel big' }));
  try { await load(); } catch {
    root.replaceChildren(h('p', { class: 'msg' }, 'Impossible de charger les phrases. Vérifiez votre connexion.'));
    return;
  }
  const render = () => {
    stopWatch(); stopWatch = () => {};
    const tabs = h('div', { class: 'segs', role: 'group', 'aria-label': 'Section' },
      ['learn', 'Comprendre', 'dict', 'Dictée'].reduce((acc, v, i, a) => {
        if (i % 2) return acc;
        const b = h('button', { type: 'button', class: 'seg', 'aria-pressed': String(state.view === v) }, a[i + 1]);
        b.addEventListener('click', () => { state.view = v; state.run = null; render(); });
        return [...acc, b];
      }, []));
    const head = h('div', { class: 'vhead' }, ctx.header(), h('p', { class: 'note' }, `${data.count} phrases du quotidien, en ${data.cats.length} phénomènes. À l’oral, les mots se lient, se réduisent et disparaissent : apprenez à les reconnaître.`), tabs);
    let body;
    if (state.view === 'learn') body = learnView(ctx, render);
    else if (!state.run) body = dictSetup(render);
    else if (state.run.i >= state.run.items.length) body = dictResults(render);
    else body = dictQuestion(ctx, render);
    root.replaceChildren(head, ...body);
    for (const el of root.querySelectorAll('.pfill')) el.style.width = `${el.dataset.pct}%`;
    if (state.view === 'dict' && state.run && state.run.i < state.run.items.length) root.querySelector('.bigplay')?.focus({ preventScroll: true });
  };
  render();
  return () => { stopWatch(); stopWatch = () => {}; };
}

registerDeck({
  id: 'speech',
  title: 'Le parler naturel',
  load,
  flash: (it, ctx) => {
    const play = h('button', { type: 'button', class: 'play' }, h('span', { class: 'ic', 'aria-hidden': 'true' }), 'Écouter');
    play.addEventListener('click', () => ctx.playSentence(it.en, play));
    return {
      front: [h('p', { class: 'fq' }, 'Qu’entendez-vous ?'), h('div', { class: 'row' }, play)],
      back: [h('p', { class: 'spwritten', lang: 'en' }, it.en), heardLine(it), h('p', { class: 'spnote' }, it.note)],
    };
  },
});
