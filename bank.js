// A word bank page with two sections, shared by Expressions, Phrasal verbs
// and Faux amis:
//  • Apprendre: themes (sticky chips), a search box, one folded card per item
//    (one open at a time, ← → inside the card, media loaded ahead while you
//    scroll), "Je la connais" and "+ À réviser".
//  • S'entraîner: short games on one theme or all, what has never been asked
//    first; missed answers go to the reviews (review.js). "A bit of
//    everything" mixes the kinds.
//  • &l=travail in the address opens that theme (the daily path).
// Each bank gives its own content through a config object (see idioms.js).
import { get } from './settings.js';
import { h, live, stepDone } from './dom.js';
import { watchCards } from './prefetch.js';
import { addReview, registerDeck, reviewToggle } from './review.js';
import { voicesOf } from './realvoice.js';
import { freshFirst, markSeen } from './seen.js';
import * as play from './bankplay.js';

export const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const fold = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, "'");
export const wikiUrl = (host, title) => `https://${host}/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;

/** A regular expression from the bank's "match" sources (any of them). */
export const matcher = (sources) => new RegExp(`\\b((?:${sources.join(')|(?:')}))\\b`, 'i');

/** Text with the parts matched by re in bold. */
export function marked(text, re) {
  return text.split(re).map((part, i) => (i % 2 ? h('b', {}, part) : part)).filter((p) => p !== undefined);
}

/** "BURN the MIDnight OIL": stressed syllables in bold. */
export function stressLine(say) {
  return h('span', { class: 'stress', lang: 'en' },
    say.split(/([A-Z][A-Z'’]*)/).filter(Boolean).map((part) => (/^[A-Z]/.test(part) ? h('b', {}, part.toLowerCase()) : part)));
}

/** The sentence with one word or group hidden. */
export function blanked(sentence, re) {
  const m = sentence.match(re);
  if (!m) return [sentence];
  return [sentence.slice(0, m.index), h('span', { class: 'blank', 'aria-label': 'missing word' }, '_____'), sentence.slice(m.index + m[0].length)];
}

/** A big "Listen" for a question, started by itself if the learner likes that. */
function hearIt(text, ctx) {
  const b = h('button', { type: 'button', class: 'form-btn big-play' }, h('span', { class: 'mini-ic', 'aria-hidden': 'true' }), 'Listen');
  b.addEventListener('click', () => ctx.playSentence(text, b));
  if (get('autoplay')) setTimeout(() => { if (b.isConnected) b.click(); }, 150);
  return h('div', { class: 'row' }, b);
}
const ask = (t) => h('p', { class: 'note' }, t);
/** Marks the examples a person has recorded (it.v): only these are asked by ear. */
export const withVoices = (list) => Promise.all(list.map(async (it) => { it.v = Boolean(await voicesOf(it.ex.en).catch(() => null)); }));
/** Exercises every bank can have: key is the word to write, fr(it) its French side. */
export const commonModes = ({ key, fr }) => ({
  listen: {
    group: 'Listen and speak', title: 'By ear', desc: 'A person says a sentence: what was in it?', usable: (it) => it.v,
    prompt: (it, ctx) => [ask('Listen. Which one do you hear?'), hearIt(it.ex.en, ctx)],
    right: (it) => it.en, field: (x) => x.en,
  },
  say: {
    group: 'Listen and speak', title: 'Say it', desc: 'From the French, say the sentence out loud.', kind: 'say', text: (it) => it.ex.en, usable: (it) => it.ex.en.split(' ').length < 13,
    prompt: (it) => [ask('Say it in English:'), h('p', { class: 'qsentence' }, it.ex.fr), h('p', { class: 'note', lang: 'en' }, `Use: ${it.en}`)],
  },
  order: {
    group: 'Build it', title: 'Put it in order', desc: 'Rebuild the sentence, word by word.', kind: 'order', text: (it) => it.ex.en, usable: (it) => play.canOrder(it.ex.en),
    prompt: (it) => [ask('Say it in English: tap the words in order.'), h('p', { class: 'qsentence' }, it.ex.fr)],
  },
  write: {
    group: 'Build it', title: 'Write it', desc: 'The missing word, without any choices.', kind: 'write', answers: (it) => [key(it)], usable: (it) => Boolean(key(it)) && new RegExp(`\\b${esc(key(it))}\\b`, 'i').test(it.ex.en),
    prompt: (it) => [ask('Write the missing word:'), h('p', { class: 'qsentence', lang: 'en' }, blanked(it.ex.en, new RegExp(`\\b${esc(key(it))}\\b`, 'i'))), h('p', { class: 'fr' }, it.ex.fr)],
  },
  pairs: {
    group: 'Build it', title: 'Pairs', desc: 'Five in English, five in French: who goes with whom?', kind: 'pairs', solo: true, label: (it) => [it.en, fr(it)],
    prompt: () => [ask('Tap one on each side.')],
  },
});

/**
 * cfg: {
 *   id, url, list ('idioms' | 'items'), store, title, intro(data, known),
 *   word: { one, many, known, knownMany }, accent (CSS class),
 *   summary(it) → [english, french], body(it, ctx) → nodes,
 *   media(it) → { forms, opts, tv } | null, links(it, ctx) → nodes,
 *   search(it) → strings,
 *   modes: { key: { title, desc, group, prompt(it, ctx), right(it), field(x) or options(it, list), lang, usable(it), solo } },
 *     solo: not in the mix; kind: 'order' | 'write' | 'say' | 'pairs' (bankplay.js), else four answers, with
 *     text(it) for order and say, answers(it) for write, label(it) for pairs,
 *   prepare(list): once, before the first use (optional),
 *   feedback(it, ctx) → nodes, flash(it, ctx) → { front, back }
 * }
 */
export function createBank(cfg) {
  let data = null;
  let byId = null;
  let ctx = null;
  let root = null;
  let loading = null;
  const state = { view: 'learn', theme: null, practiceTheme: '', run: null, query: '' };
  let stopWatch = () => {};
  const W = cfg.word;

  // ---------------------------------------------------------- data
  function fetchData() {
    loading ??= fetch(cfg.url).then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    }).then((d) => {
      data = d;
      data.list = d[cfg.list];
      byId = new Map(data.list.map((it) => [it.id, it]));
      state.theme ??= data.themes[0].id;
      return cfg.prepare?.(data.list);
    }).then(() => {
      // Cards marked as known before the record of what was met existed.
      const known = loadProgress().known || {};
      for (const t of data.themes) markSeen(cfg.id, t.id, ...t.ids.filter((id) => known[id]));
      return byId;
    }).catch((e) => { loading = null; throw e; });
    return loading;
  }
  registerDeck({ id: cfg.id, title: cfg.title, load: fetchData, flash: (it, c) => cfg.flash(it, c) });

  // ------------------------------------------------------ progress
  const loadProgress = () => { try { return JSON.parse(localStorage.getItem(cfg.store) || '{}') || {}; } catch { return {}; } };
  const saveProgress = (p) => { try { localStorage.setItem(cfg.store, JSON.stringify(p)); } catch { /* private mode */ } };
  function setKnown(id, ok) {
    const p = loadProgress();
    p.known ??= {};
    if (ok) p.known[id] = 1; else delete p.known[id];
    saveProgress(p);
  }
  const isKnown = (id) => loadProgress().known?.[id] === 1;
  const knownCount = () => Object.keys(loadProgress().known || {}).filter((id) => byId?.has(id)).length;

  // -------------------------------------------------------- views
  function tabs() {
    const mk = (view, label) => {
      const b = h('button', { type: 'button', class: 'seg', 'aria-pressed': String(state.view === view) }, label);
      b.addEventListener('click', () => { state.view = view; state.run = null; render(); });
      return b;
    };
    return h('div', { class: 'segs', role: 'group', 'aria-label': 'Section' }, mk('learn', 'Apprendre'), mk('practice', 'S’entraîner'));
  }

  function themeChips(current, onPick, withAll = false, withAllLabel = '') {
    const chips = data.themes.map((t, i) => {
      const b = h('button', { type: 'button', class: 'gchip', 'aria-pressed': String(current === t.id) },
        h('span', { class: 'gnum' }, String(i + 1)), t.title);
      b.addEventListener('click', () => onPick(t.id));
      return b;
    });
    if (withAll) {
      const all = h('button', { type: 'button', class: 'gchip', 'aria-pressed': String(current === '') }, withAllLabel || `Tou${W.fem ? 'tes' : 's'} les ${W.many}`);
      all.addEventListener('click', () => onPick(''));
      chips.unshift(all);
    }
    return h('div', { class: 'gchips' }, chips);
  }

  function itemCard(it) {
    const known = isKnown(it.id);
    const knownLabel = (k) => (k ? `✓ Je ${W.fem ? 'la' : 'le'} connais` : `Je ${W.fem ? 'la' : 'le'} connais`);
    const knowBtn = h('button', { type: 'button', class: 'ghost small', 'aria-pressed': String(known) }, knownLabel(known));
    const badge = h('span', { class: 'ok-badge', title: W.known, hidden: !known }, ' ✓');
    knowBtn.addEventListener('click', () => {
      const now = !isKnown(it.id);
      setKnown(it.id, now);
      knowBtn.setAttribute('aria-pressed', String(now));
      knowBtn.textContent = knownLabel(now);
      badge.hidden = !now;
    });

    const media = cfg.media?.(it) || null;
    if (media?.forms) media.opts = { ...media.opts, card: `${cfg.id}|${it.id}` };
    const body = h('div', { class: 'vbody ibody' }, cfg.body(it, ctx));
    const tvSlot = h('div', {});
    const links = cfg.links(it, ctx);
    const tail = h('div', { class: 'itail' },
      media?.tv ? [h('h3', {}, 'À la télévision'), tvSlot] : null,
      h('p', { class: 'row ilinks' }, links.map((l, i) => [i ? ' · ' : '', l])),
      h('div', { class: 'row' }, knowBtn, reviewToggle(cfg.id, it.id)));
    body.append(tail);
    const nav = h('div', { class: 'cardnav' });
    body.append(nav);
    const [en, fr] = cfg.summary(it);
    const card = h('details', { class: 'vcard icard', id: `${cfg.id}-${it.id}`, name: cfg.id },
      h('summary', {}, h('span', { class: 'ien', lang: 'en' }, en), h('span', { class: 'vfr' }, fr, badge)),
      body);
    let loaded = false;
    card.addEventListener('toggle', () => {
      if (!card.open) return;
      requestAnimationFrame(() => { if (card.getBoundingClientRect().top < 0) card.scrollIntoView({ block: 'start' }); });
      if (!loaded && media) {
        loaded = true;
        if (media.forms) body.insertBefore(ctx.humanSentences(media.forms, media.opts), tail);
        if (media.tv) tvSlot.replaceWith(ctx.tvBlock(media.tv));
      }
    });
    if (media) {
      card.prefetch = () => Promise.all([
        media.forms ? ctx.loadSentences(media.forms, media.opts) : null,
        media.tv ? ctx.prefetchTv(media.tv) : null,
        // The example sentence's recording, so "Listen" answers at once.
        it.ex?.en ? ctx.findRecording?.(it.ex.en) : null,
        cfg.listenWord ? ctx.prefetchWord?.(cfg.listenWord(it)) : null]);
    }
    card.nav = nav;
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
        prev ? btn(prev, `← ${prev.querySelector('.ien').textContent}`) : h('span'),
        next ? btn(next, `${next.querySelector('.ien').textContent} →`) : after?.() || h('span'));
    });
  }

  const scrollTop = () => root.scrollIntoView({ behavior: 'smooth', block: 'start' });

  function learnView() {
    const t = data.themes.find((x) => x.id === state.theme) || data.themes[0];
    const n = data.themes.indexOf(t);
    const known = loadProgress().known || {};
    const done = t.ids.filter((id) => known[id]).length;
    const list = h('div', { class: 'vlist' });
    const count = h('p', { class: 'found', 'aria-live': 'polite' });
    const head = h('section', { class: 'ghead card' },
      h('p', { class: 'gkicker' }, `Thème ${n + 1} sur ${data.themes.length} · ${t.ids.length} ${W.many}${done ? ` · ${done} ${done > 1 ? W.knownMany : W.known}` : ''}`),
      h('h2', {}, t.title),
      h('p', {}, t.desc),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'primary', onclick: () => { state.view = 'practice'; state.practiceTheme = t.id; startMix(); scrollTop(); } }, 'Play this theme →')));
    const go = (k) => { state.theme = data.themes[k].id; render(); scrollTop(); };
    const gnav = h('div', { class: 'row gnav' },
      n > 0 ? h('button', { type: 'button', class: 'ghost', onclick: () => go(n - 1) }, '← Thème précédent') : null,
      n < data.themes.length - 1 ? h('button', { type: 'button', class: 'ghost', onclick: () => go(n + 1) }, 'Thème suivant →') : null);
    const nextTheme = () => (n < data.themes.length - 1
      ? h('button', { type: 'button', class: 'ghost small', onclick: () => go(n + 1) }, `Thème suivant : ${data.themes[n + 1].title} →`)
      : null);

    const fill = () => {
      const q = fold(state.query.trim());
      const items = q ? data.list.filter((it) => cfg.search(it).some((s) => fold(s).includes(q))) : t.ids.map((id) => byId.get(id));
      const cards = items.map(itemCard);
      list.replaceChildren(...cards);
      linkCards(cards, q ? null : nextTheme);
      head.hidden = gnav.hidden = Boolean(q);
      count.textContent = q ? (items.length ? `${items.length} ${items.length > 1 ? W.many : W.one}` : `Aucun résultat.`) : '';
      stopWatch();
      stopWatch = () => {};
      requestAnimationFrame(() => { if (cards[0]?.isConnected) { stopWatch(); stopWatch = watchCards(cards); } });
      if (cards.length === 1 && q) cards[0].open = true;
    };
    const input = h('input', { type: 'search', placeholder: cfg.placeholder, 'aria-label': cfg.placeholder, value: state.query, enterkeyhint: 'search', autocomplete: 'off', spellcheck: 'false' });
    let timer;
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { state.query = input.value; fill(); }, 150); });
    fill();
    return [
      h('div', { class: 'finder' }, input),
      h('div', { class: 'stickybar' }, themeChips(t.id, (id) => { state.theme = id; state.query = ''; render(); })),
      count, head, list, gnav,
    ];
  }

  // ------------------------------------------------------- practice
  const pool = () => (state.practiceTheme ? data.themes.find((t) => t.id === state.practiceTheme).ids.map((id) => byId.get(id)) : data.list);

  /** Three wrong answers different from the right one (same theme first). */
  function distractors(it, field, right) {
    const same = shuffle(data.list.filter((x) => x.theme === it.theme && x.id !== it.id));
    const others = shuffle(data.list.filter((x) => x.theme !== it.theme));
    const out = [];
    for (const x of [...same, ...others]) {
      const v = field(x, it);
      if (v && v.toLowerCase() !== right.toLowerCase() && !out.some((o) => o.toLowerCase() === v.toLowerCase())) out.push(v);
      if (out.length === 3) break;
    }
    return out;
  }

  const usable = (mode, it) => !cfg.modes[mode].usable || cfg.modes[mode].usable(it);
  function makeQuestion(mode, it) {
    const m = cfg.modes[mode];
    if (m.kind) return { mode, it };
    const right = m.right(it);
    const wrong = m.options ? m.options(it, data.list) : distractors(it, m.field, right);
    return { mode, it, right, options: shuffle([right, ...wrong]) };
  }

  const PAIRS = 5; // found together on one screen
  /** Start a round: questions ready, one after the other. */
  function run(mode, items, questions) {
    state.run = { mode, source: items, items: questions, i: 0, score: 0, done: 0, wrong: [], answered: false, theme: state.practiceTheme };
    render();
  }
  function startRun(mode, items) {
    if (mode === 'mix') { startMix(items); return; }
    const ok = items.filter((it) => usable(mode, it));
    if (!ok.length || (cfg.modes[mode].kind === 'pairs' && ok.length < 2)) { startMix(items); return; }
    if (cfg.modes[mode].kind === 'pairs') {
      const groups = [];
      for (let i = 0; i + 1 < ok.length; i += PAIRS) groups.push({ mode, group: ok.slice(i, i + PAIRS) });
      run(mode, items, groups);
    } else run(mode, items, ok.map((it) => makeQuestion(mode, it)));
  }
  /** Every kind of question in turn, no kind twice in a row when it can be helped. */
  function startMix(items = fresh().slice(0, get('round'))) {
    const kinds = Object.keys(cfg.modes).filter((k) => !cfg.modes[k].solo);
    const used = Object.fromEntries(kinds.map((k) => [k, 0]));
    let before = '';
    run('mix', items, items.map((it) => {
      const can = shuffle(kinds.filter((k) => usable(k, it))).sort((a, b) => (used[a] + (a === before ? 1 : 0)) - (used[b] + (b === before ? 1 : 0)));
      before = can[0];
      used[before]++;
      return makeQuestion(before, it);
    }));
  }
  /** What has never been asked comes first. */
  const fresh = () => freshFirst(pool(), cfg.id, (it) => it.theme);

  function practiceSetup() {
    const choice = (cls, title, desc, fn) => h('button', { type: 'button', class: `choice ${cls}`, onclick: fn }, h('strong', {}, title), h('span', {}, desc));
    const groups = [...new Set(Object.values(cfg.modes).map((m) => m.group || ''))];
    return [
      h('p', { class: 'note' }, 'Pick a theme (or all of them), then an exercise of ', live(() => String(get('round'))), ' questions. Your mistakes go to your reviews.'),
      h('div', { class: 'stickybar' }, themeChips(state.practiceTheme, (id) => { state.practiceTheme = id; render(); }, true, 'All themes')),
      h('div', { class: 'choices' }, choice('wmix', 'A bit of everything', 'Every kind of question, what you have never seen first.', () => startMix())),
      groups.map((g) => [g ? h('h3', {}, g) : null, h('div', { class: 'choices bkmodes' }, Object.entries(cfg.modes).filter(([, m]) => (m.group || '') === g).map(([mode, m]) => choice('', m.title, m.desc, () => startRun(mode, fresh().filter((it) => usable(mode, it)).slice(0, get('round'))))))]),
    ].flat(Infinity).filter(Boolean);
  }

  function progressBar(run) {
    const pct = Math.round((run.done / run.items.length) * 100);
    return h('div', { class: 'pbar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(run.items.length), 'aria-valuenow': String(run.done) },
      h('span', { class: 'pfill', 'data-pct': String(pct) }),
      h('span', { class: 'plabel' }, `${run.done} / ${run.items.length} · ${run.score} right`));
  }

  /** The answer to one item: counted, kept, sent to the reviews when missed. */
  function note(run, it, ok) {
    markSeen(cfg.id, it.theme, it.id);
    if (ok) setKnown(it.id, true); else { run.wrong.push(it); addReview(cfg.id, it.id); }
  }
  function question(run) {
    const q = run.items[run.i];
    const it = q.it;
    const m = cfg.modes[q.mode];
    const out = h('div', { class: 'feedback', 'aria-live': 'polite' });
    const close = (ok, ...more) => {
      run.done++;
      if (ok) run.score++;
      out.replaceChildren(h('p', { class: ok ? 'good' : 'bad' }, ok ? 'Well done!' : q.group ? 'Look at these again: they are in your reviews.' : 'Not quite. This card goes to your reviews.'),
        ...more.flat(Infinity).filter(Boolean), nextButton(run));
      const bar = root.querySelector('.pbar');
      if (bar) bar.replaceWith(progressBar(run));
      paintBars();
      out.querySelector('.primary:last-child')?.focus({ preventScroll: true });
      out.scrollIntoView({ block: 'nearest' });
    };
    const finish = (ok, extra = null) => {
      if (run.answered) return;
      run.answered = true;
      note(run, it, ok);
      close(ok, extra, cfg.feedback(it, ctx));
    };
    let area;
    if (q.group) {
      area = play.pairs(q.group, m.label, (x, ok) => note(run, x, ok), (ok) => { if (!run.answered) { run.answered = true; close(ok); } });
    } else if (m.kind === 'order') area = play.order(m.text(it), finish);
    else if (m.kind === 'write') area = play.write(m.answers(it), finish);
    else if (m.kind === 'say') area = play.speak(m.text(it), finish);
    else {
      const buttons = q.options.map((opt) => {
        const b = h('button', { type: 'button', class: 'opt', lang: m.lang || 'en' }, opt);
        b.addEventListener('click', () => {
          for (const x of buttons) {
            x.disabled = true;
            if (x.textContent === q.right) x.classList.add('right');
            else if (x === b) x.classList.add('wrong');
          }
          finish(opt === q.right);
        });
        return b;
      });
      area = h('div', { class: `opts${m.two ? ' two' : ''}` }, buttons);
    }
    return h('section', { class: 'quiz card' }, m.prompt(it, ctx), area, out);
  }

  function nextButton(run) {
    const last = run.i >= run.items.length - 1;
    const b = h('button', { type: 'button', class: 'primary' }, last ? 'See your score' : 'Next →');
    b.addEventListener('click', () => { run.i++; run.answered = false; render(); root.querySelector('.opt, .winput')?.focus({ preventScroll: true }); });
    return b;
  }

  function paintBars() {
    for (const f of root.querySelectorAll('.pfill')) f.style.width = `${f.dataset.pct}%`;
  }

  function results(run) {
    if (!run.told) { run.told = true; stepDone(cfg.id, 1, { score: run.score / run.items.length }); }
    const again = h('button', { type: 'button', class: run.wrong.length ? 'primary' : 'ghost' }, 'Try again');
    again.addEventListener('click', () => startRun(run.mode, shuffle([...run.source])));
    const more = h('button', { type: 'button', class: run.wrong.length ? 'ghost' : 'primary' }, 'New questions →');
    more.addEventListener('click', () => { state.practiceTheme = run.theme; startRun(run.mode, fresh().slice(0, get('round'))); scrollTop(); });
    const retry = run.wrong.length ? h('button', { type: 'button', class: 'ghost' }, `Redo my ${run.wrong.length} mistake${run.wrong.length > 1 ? 's' : ''}`) : null;
    retry?.addEventListener('click', () => startRun(run.mode, shuffle([...run.wrong])));
    const back = h('button', { type: 'button', class: 'ghost' }, 'Choose another exercise');
    back.addEventListener('click', () => { state.run = null; render(); });
    const pct = Math.round((run.score / run.items.length) * 100);
    return h('section', { class: 'card result' },
      h('p', { class: 'big-score' }, `${run.score} / ${run.items.length}`),
      h('p', {}, pct === 100 ? 'Perfect!' : pct >= 70 ? 'Very good, keep going!' : 'Keep going: read the theme again in the « Apprendre » tab.'),
      run.wrong.length ? h('p', { class: 'note' }, 'To review: ', run.wrong.map((it, i) => [i ? ', ' : '', h('strong', { lang: 'en' }, cfg.summary(it)[0])])) : null,
      h('div', { class: 'row' }, more, again, retry, back));
  }

  function practiceView() {
    const run = state.run;
    if (!run) return practiceSetup();
    if (run.i >= run.items.length) return [results(run)];
    return [
      progressBar(run),
      question(run),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'link-btn', onclick: () => { state.run = null; render(); } }, '← Stop the exercise')),
    ];
  }

  function render() {
    if (!root) return;
    const intro = h('div', { class: `vhead ${cfg.accent || ''}` },
      ctx?.header ? ctx.header() : h('h1', { class: 'vtitle' }, cfg.title),
      h('p', { class: 'note' }, cfg.intro(data, knownCount())),
      tabs());
    if (state.view !== 'learn') { stopWatch(); stopWatch = () => {}; }
    root.replaceChildren(intro, ...(state.view === 'learn' ? learnView() : practiceView()));
    paintBars();
  }

  return {
    id: cfg.id,
    count: () => data?.list.length ?? null,
    load: fetchData,
    async mount(el, context) {
      root = el;
      ctx = context;
      if (!data) {
        root.replaceChildren(h('div', { class: 'skel big' }), h('div', { class: 'skel' }));
        try { await fetchData(); } catch {
          root.replaceChildren(h('p', { class: 'msg' }, 'Impossible de charger les données. Vérifiez votre connexion.'));
          return;
        }
      }
      if (root !== el) return;
      const want = new URLSearchParams(location.search).get('l');
      if (data.themes.some((t) => t.id === want)) Object.assign(state, { view: 'learn', theme: want, run: null, query: '' });
      render();
    },
    /** Already on the page: show this theme. */
    open(id) { if (!root || !data?.themes.some((t) => t.id === id)) return false; Object.assign(state, { view: 'learn', theme: id, run: null, query: '' }); render(); return true; },
    unmount() { stopWatch(); stopWatch = () => {}; root = null; },
  };
}
