// Module "Expressions": 100 common English idioms in 10 themes, from the bank
// in data/idioms (checked against English Wiktionary and the Wiktionnaire).
//
//  • Apprendre: each idiom with its stressed syllables, its meaning, the
//    French equivalent, a word-for-word translation, an example, real people
//    saying it (Tatoeba recordings, literal uses filtered out) and TV clips.
//  • S'entraîner: (1) what does it mean? (2) which English idiom matches the
//    French one? (3) complete the idiom in a sentence. Progress stays on this
//    device.
import { h } from './dom.js';

const STORE = 'dl.idioms.v1';
let data = null;
let byId = null;
let ctx = null; // { playWord, speak, openWord, canOpen, tvBlock, humanSentences, sayButton }
let root = null;
const state = { view: 'learn', theme: null, practiceTheme: '', run: null };

// ---------------------------------------------------------------- helpers
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function loadProgress() {
  try { return JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch { return {}; }
}
function saveProgress(p) {
  try { localStorage.setItem(STORE, JSON.stringify(p)); } catch { /* private mode */ }
}
function setKnown(id, ok) {
  const p = loadProgress();
  p.known ??= {};
  if (ok) p.known[id] = 1; else delete p.known[id];
  saveProgress(p);
}
const isKnown = (id) => loadProgress().known?.[id] === 1;

/** The regular expression that finds the idiom in a sentence (all its forms). */
const idiomRe = (it) => new RegExp(`\\b((?:${it.match.join(')|(?:')}))\\b`, 'i');

/** Sentence with the idiom in bold. */
function marked(text, it) {
  return text.split(idiomRe(it)).map((part, i) => (i % 2 ? h('b', {}, part) : part));
}

/** "BURN the MIDnight OIL" → burn the midnight oil, stressed syllables in bold. */
function stressLine(say) {
  return h('span', { class: 'stress', lang: 'en' },
    say.split(/([A-Z][A-Z'’]*)/).filter(Boolean).map((part) => (/^[A-Z]/.test(part) ? h('b', {}, part.toLowerCase()) : part)));
}

/** What the device voice reads: the stressed form, in lower case ("pull your weight"). */
const spoken = (it) => it.say.toLowerCase();

function listenButton(it, label = 'Écouter') {
  const b = h('button', { type: 'button', class: 'form-btn', 'aria-label': `Écouter « ${spoken(it)} »` },
    h('span', { class: 'mini-ic', 'aria-hidden': 'true' }), label);
  b.addEventListener('click', () => ctx.speak(spoken(it), 'en-GB', b));
  return b;
}

const wikiUrl = (host, title) => `https://${host}/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;

// ------------------------------------------------------------------ views
function tabs() {
  const mk = (view, label) => {
    const b = h('button', { type: 'button', class: 'seg', 'aria-pressed': String(state.view === view) }, label);
    b.addEventListener('click', () => { state.view = view; state.run = null; render(); });
    return b;
  };
  return h('div', { class: 'segs', role: 'group', 'aria-label': 'Section' }, mk('learn', 'Apprendre'), mk('practice', 'S’entraîner'));
}

function themeChips(current, onPick, withAll = false) {
  const chips = data.themes.map((t, i) => {
    const b = h('button', { type: 'button', class: 'gchip', 'aria-pressed': String(current === t.id) },
      h('span', { class: 'gnum' }, String(i + 1)), t.title);
    b.addEventListener('click', () => onPick(t.id));
    return b;
  });
  if (withAll) {
    const all = h('button', { type: 'button', class: 'gchip', 'aria-pressed': String(current === '') }, 'Toutes les expressions');
    all.addEventListener('click', () => onPick(''));
    chips.unshift(all);
  }
  return h('div', { class: 'gchips' }, chips);
}

function idiomCard(it) {
  const known = isKnown(it.id);
  const knowBtn = h('button', { type: 'button', class: 'ghost small', 'aria-pressed': String(known) }, known ? '✓ Je la connais' : 'Je la connais');
  knowBtn.addEventListener('click', () => {
    const now = !isKnown(it.id);
    setKnown(it.id, now);
    knowBtn.setAttribute('aria-pressed', String(now));
    knowBtn.textContent = now ? '✓ Je la connais' : 'Je la connais';
    badge.hidden = !now;
  });
  const badge = h('span', { class: 'ok-badge', title: 'Expression connue', hidden: !known }, ' ✓');

  const links = [];
  if (ctx.canOpen(it.ew)) {
    const more = h('button', { type: 'button', class: 'link-btn' }, 'Ouvrir dans le dictionnaire →');
    more.addEventListener('click', () => ctx.openWord(it.ew));
    links.push(more);
  }
  links.push(h('a', { href: wikiUrl('en.wiktionary.org', it.ew), rel: 'noopener noreferrer' }, 'Wiktionary'));
  if (it.frw) links.push(h('a', { href: wikiUrl('fr.wiktionary.org', it.frw), rel: 'noopener noreferrer' }, 'Wiktionnaire'));

  const body = h('div', { class: 'vbody ibody' },
    h('div', { class: 'row ilisten' }, listenButton(it), stressLine(it.say)),
    h('p', { class: 'note' }, 'En gras : les syllabes accentuées, à dire plus fort et plus longues.'),
    h('dl', { class: 'idl' },
      h('dt', {}, 'Sens'), h('dd', {}, it.sens),
      h('dt', {}, 'En français'), h('dd', {}, h('strong', {}, it.equiv)),
      h('dt', {}, 'Mot à mot'), h('dd', {}, h('i', {}, it.lit)),
      it.reg !== 'courant' ? [h('dt', {}, 'Registre'), h('dd', {}, it.reg)] : null),
    h('div', { class: 'iex' },
      h('p', { class: 'en', lang: 'en' }, marked(it.ex.en, it), ' ', ctx.sayButton(it.ex.en)),
      h('p', { class: 'fr' }, it.ex.fr)),
    it.tip ? h('p', { class: 'itip' }, h('strong', {}, 'Prononciation : '), it.tip) : null,
    it.note ? h('p', { class: 'itip' }, h('strong', {}, 'À savoir : '), it.note) : null);
  const tvSlot = h('div', {});
  const tail = h('div', { class: 'itail' },
    h('h3', {}, 'À la télévision'),
    tvSlot,
    h('p', { class: 'row ilinks' }, links.map((l, i) => [i ? ' · ' : '', l]), ' ', knowBtn));
  body.append(tail);

  let loaded = false;
  const card = h('details', { class: 'vcard icard', id: `i-${it.id}` },
    h('summary', {},
      h('span', { class: 'ien', lang: 'en' }, it.en),
      h('span', { class: 'vfr' }, it.equiv, badge)),
    body);
  card.addEventListener('toggle', () => {
    if (card.open && !loaded) {
      loaded = true;
      body.insertBefore(ctx.humanSentences(it.search, {
        level: 'h3', limit: 4, phrase: true, match: it.match, avoid: it.avoid, what: 'cette expression',
      }), tail);
      tvSlot.replaceWith(ctx.tvBlock(it.search[0]));
    }
  });
  return card;
}

function learnView() {
  const t = data.themes.find((x) => x.id === state.theme) || data.themes[0];
  const n = data.themes.indexOf(t);
  const known = loadProgress().known || {};
  const done = t.ids.filter((id) => known[id]).length;
  return [
    themeChips(t.id, (id) => { state.theme = id; render(); }),
    h('section', { class: 'ghead card' },
      h('p', { class: 'gkicker' }, `Thème ${n + 1} sur ${data.themes.length} · ${t.ids.length} expressions${done ? ` · ${done} connue${done > 1 ? 's' : ''}` : ''}`),
      h('h2', {}, t.title),
      h('p', {}, t.desc)),
    h('div', { class: 'vlist' }, t.ids.map((id) => idiomCard(byId.get(id)))),
    h('div', { class: 'row gnav' },
      n > 0 ? h('button', { type: 'button', class: 'ghost', onclick: () => { state.theme = data.themes[n - 1].id; render(); scrollTop(); } }, '← Thème précédent') : null,
      n < data.themes.length - 1 ? h('button', { type: 'button', class: 'ghost', onclick: () => { state.theme = data.themes[n + 1].id; render(); scrollTop(); } }, 'Thème suivant →') : null),
  ];
}

// ---------------------------------------------------------------- practice
const MODES = {
  sens: { title: 'Le sens', desc: 'Une expression anglaise : choisissez ce qu’elle veut dire.' },
  equiv: { title: 'L’équivalent', desc: 'Une expression française : retrouvez l’expression anglaise.' },
  complete: { title: 'Complétez', desc: 'Une phrase où il manque un mot de l’expression : trouvez-le.' },
};

function pool() {
  return state.practiceTheme ? data.themes.find((t) => t.id === state.practiceTheme).ids.map((id) => byId.get(id)) : data.idioms;
}

/** Three wrong answers that differ from the right one (same theme first, then any). */
function distractors(it, field) {
  const right = field(it);
  const sameTheme = shuffle(data.idioms.filter((x) => x.theme === it.theme && x.id !== it.id));
  const others = shuffle(data.idioms.filter((x) => x.theme !== it.theme));
  const out = [];
  for (const x of [...sameTheme, ...others]) {
    const v = field(x);
    if (v && v.toLowerCase() !== right.toLowerCase() && !out.some((o) => o.toLowerCase() === v.toLowerCase())) out.push(v);
    if (out.length === 3) break;
  }
  return out;
}

/** The example with the key word hidden. */
function blanked(it) {
  const re = new RegExp(`\\b${esc(it.key)}\\b`, 'i');
  const parts = it.ex.en.split(re);
  return [parts[0], h('span', { class: 'blank', 'aria-label': 'mot manquant' }, '_____'), parts.slice(1).join(it.key)];
}

function makeQuestion(mode, it) {
  if (mode === 'sens') {
    return { it, right: it.sens, options: shuffle([it.sens, ...distractors(it, (x) => x.sens)]) };
  }
  if (mode === 'equiv') {
    return { it, right: it.en, options: shuffle([it.en, ...distractors(it, (x) => x.en)]) };
  }
  return { it, right: it.key, options: shuffle([it.key, ...distractors(it, (x) => x.key)]) };
}

function startRun(mode, items) {
  state.run = { mode, items: items.map((it) => makeQuestion(mode, it)), i: 0, score: 0, done: 0, wrong: [], answered: false };
  render();
}

function practiceSetup() {
  const items = pool();
  const n = Math.min(items.length, 10);
  return [
    h('p', { class: 'note' }, 'Choisissez un thème (ou toutes les expressions), puis un exercice de 10 questions.'),
    themeChips(state.practiceTheme, (id) => { state.practiceTheme = id; render(); }, true),
    h('div', { class: 'choices' }, Object.entries(MODES).map(([mode, m]) => {
      const b = h('button', { type: 'button', class: 'choice' }, h('strong', {}, m.title), h('span', {}, m.desc));
      b.addEventListener('click', () => startRun(mode, shuffle([...items]).slice(0, n)));
      return b;
    })),
  ];
}

function progressBar(run) {
  const pct = Math.round((run.done / run.items.length) * 100);
  return h('div', { class: 'pbar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(run.items.length), 'aria-valuenow': String(run.done) },
    h('span', { class: 'pfill', 'data-pct': String(pct) }),
    h('span', { class: 'plabel' }, `${run.done} / ${run.items.length} · ${run.score} juste${run.score > 1 ? 's' : ''}`));
}

function question(run) {
  const q = run.items[run.i];
  const it = q.it;
  let prompt;
  if (run.mode === 'sens') {
    prompt = [h('p', { class: 'note' }, 'Que veut dire cette expression ?'),
      h('p', { class: 'qbig', lang: 'en' }, it.en, ' ', listenButton(it, ''))];
  } else if (run.mode === 'equiv') {
    prompt = [h('p', { class: 'note' }, 'Quelle expression anglaise correspond à :'), h('p', { class: 'qbig' }, it.equiv)];
  } else {
    prompt = [h('p', { class: 'note' }, 'Complétez l’expression :'),
      h('p', { class: 'qsentence', lang: 'en' }, blanked(it)),
      h('p', { class: 'fr' }, it.ex.fr)];
  }
  const out = h('div', { class: 'feedback', 'aria-live': 'polite' });
  const buttons = q.options.map((opt) => {
    const b = h('button', { type: 'button', class: 'opt', lang: run.mode === 'sens' ? 'fr' : 'en' }, opt);
    b.addEventListener('click', () => {
      if (run.answered) return;
      run.answered = true;
      const ok = opt === q.right;
      run.done++;
      if (ok) run.score++; else run.wrong.push(it);
      if (ok) setKnown(it.id, true);
      for (const x of buttons) {
        x.disabled = true;
        if (x.textContent === q.right) x.classList.add('right');
        else if (x === b) x.classList.add('wrong');
      }
      out.replaceChildren(
        h('p', { class: ok ? 'good' : 'bad' }, ok ? 'Bravo !' : 'Pas tout à fait.'),
        h('p', { class: 'row' }, listenButton(it), stressLine(it.say)),
        h('p', {}, h('strong', {}, it.equiv), ' : ', it.sens),
        h('p', { class: 'en', lang: 'en' }, marked(it.ex.en, it), ' ', ctx.sayButton(it.ex.en)),
        nextButton(run));
      updateBar();
    });
    return b;
  });
  return h('section', { class: 'quiz card' }, prompt, h('div', { class: 'opts' }, buttons), out);
}

function nextButton(run) {
  const last = run.i >= run.items.length - 1;
  const b = h('button', { type: 'button', class: 'primary' }, last ? 'Voir le résultat' : 'Suivant →');
  b.addEventListener('click', () => { run.i++; run.answered = false; render(); root.querySelector('.opt')?.focus(); });
  return b;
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
  const again = h('button', { type: 'button', class: 'primary' }, 'Recommencer');
  again.addEventListener('click', () => startRun(run.mode, shuffle(run.items.map((q) => q.it))));
  const retry = run.wrong.length ? h('button', { type: 'button', class: 'ghost' }, `Revoir mes ${run.wrong.length} erreur${run.wrong.length > 1 ? 's' : ''}`) : null;
  retry?.addEventListener('click', () => startRun(run.mode, shuffle([...run.wrong])));
  const back = h('button', { type: 'button', class: 'ghost' }, 'Choisir un autre exercice');
  back.addEventListener('click', () => { state.run = null; render(); });
  const pct = Math.round((run.score / run.items.length) * 100);
  return h('section', { class: 'card result' },
    h('p', { class: 'big-score' }, `${run.score} / ${run.items.length}`),
    h('p', {}, pct === 100 ? 'Parfait !' : pct >= 70 ? 'Très bien, continuez !' : 'Continuez : relisez le thème dans « Apprendre ».'),
    run.wrong.length ? h('p', { class: 'note' }, 'À revoir : ', run.wrong.map((it, i) => [i ? ', ' : '', h('strong', { lang: 'en' }, it.en)])) : null,
    h('div', { class: 'row' }, again, retry, back));
}

function practiceView() {
  const run = state.run;
  if (!run) return practiceSetup();
  if (run.i >= run.items.length) return [results(run)];
  return [
    progressBar(run),
    question(run),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'link-btn', onclick: () => { state.run = null; render(); } }, '← Arrêter l’exercice')),
  ];
}

const scrollTop = () => root.scrollIntoView({ behavior: 'smooth', block: 'start' });

function render() {
  if (!root) return;
  const known = Object.keys(loadProgress().known || {}).filter((id) => byId.has(id)).length;
  const intro = h('div', { class: 'vhead' },
    h('h1', { class: 'vtitle' }, 'Expressions'),
    h('p', { class: 'note' }, `${data.count} expressions idiomatiques courantes, en ${data.themes.length} thèmes. Pour chacune : le sens, l’équivalent français, l’accent, et de vraies personnes qui la disent.${known ? ` Vous en connaissez ${known}.` : ''}`),
    tabs());
  root.replaceChildren(intro, ...(state.view === 'learn' ? learnView() : practiceView()));
  paintBars();
}

export async function mountIdioms(el, context) {
  root = el;
  ctx = context;
  if (!data) {
    root.replaceChildren(h('div', { class: 'skel big' }), h('div', { class: 'skel' }));
    try {
      const res = await fetch('idioms.json');
      if (!res.ok) throw new Error(String(res.status));
      data = await res.json();
      byId = new Map(data.idioms.map((it) => [it.id, it]));
      state.theme = data.themes[0].id;
    } catch {
      root.replaceChildren(h('p', { class: 'msg' }, 'Impossible de charger les expressions. Vérifiez votre connexion.'));
      return;
    }
  }
  render();
}
