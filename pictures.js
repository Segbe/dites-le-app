// Atelier · What is this called? A picture appears; you have a few seconds
// to name it, then the game moves on by itself. 424 pictures (Microsoft
// Fluent Emoji, MIT) in four levels, from "apple" to "shuttlecock".
//  • Tap mode: pick the name among four (same kind of thing, never two
//    names that could both be right).
//  • Say mode: just say it; speech recognition runs on the device.
// After each picture: the answer, its French, and its sound. Missed pictures
// go to the reviews.
import { h } from './dom.js';
import { addReview, registerDeck } from './review.js';
import { shuffle } from './bank.js';
import { scoreSpeech } from './score.js';
import { withSayIt, canRecognise, prepareRecognition, hearOnce } from './sayit.js';
import { stopAudio } from './audio.js';

const STORE = 'dl.pictures.v1';
const ROUND = 10;
const SAY_BONUS_SECONDS = 2; // speaking and recognising take a little longer
let data = null;
let byId = null;
let loading = null;

function load() {
  loading ??= fetch('pictures.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
    .then((d) => { data = d; byId = new Map(d.items.map((x) => [x.id, x])); return byId; })
    .catch((e) => { loading = null; throw e; });
  return loading;
}

/** replaceChildren that skips empty slots (null, false). */
const put = (el, ...nodes) => el.replaceChildren(...nodes.flat(Infinity).filter((n) => n != null && n !== false));

const pic = (it, cls = 'pimg') => h('img', { src: `pics/${it.id}.svg`, alt: '', class: cls, width: '160', height: '160', decoding: 'async', draggable: 'false' });
const accepted = (it) => new Set([it.en.toLowerCase(), ...it.alts]);

const progress = () => { try { return JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch { return {}; } };
function saveBest(level, mode, score, right) {
  const p = progress();
  const k = `${mode}${level}`;
  if (!p[k] || score > p[k].score) p[k] = { score, right };
  try { localStorage.setItem(STORE, JSON.stringify(p)); } catch { /* private mode */ }
}

/** Three wrong names: same kind of thing first, near the same level, never a name that also fits. */
function choicesFor(it) {
  const mine = accepted(it);
  const ok = (x) => x.id !== it.id && !mine.has(x.en.toLowerCase()) && ![...accepted(x)].some((a) => mine.has(a));
  const near = (x) => Math.abs(x.level - it.level) <= 1;
  const pools = [
    data.items.filter((x) => x.cat === it.cat && near(x)),
    data.items.filter((x) => x.cat === it.cat),
    data.items.filter(near),
  ];
  const out = [];
  for (const pool of pools) {
    for (const x of shuffle([...pool])) {
      if (out.length === 3) break;
      if (ok(x) && !out.some((y) => y.id === x.id || accepted(y).has(x.en.toLowerCase()))) out.push(x);
    }
  }
  return shuffle([it, ...out]).map((x) => x.en);
}

/** Pictures for a round: this level, the least recently seen first. */
function pickRound(level) {
  const p = progress();
  const seen = p.seen || {};
  const pool = shuffle(data.items.filter((x) => x.level === level));
  pool.sort((a, b) => (seen[a.id] || 0) - (seen[b.id] || 0));
  return shuffle(pool.slice(0, ROUND));
}
function markSeen(ids) {
  const p = progress();
  p.seen ??= {};
  const t = Date.now();
  for (const id of ids) p.seen[id] = t;
  try { localStorage.setItem(STORE, JSON.stringify(p)); } catch { /* private mode */ }
}

// ------------------------------------------------------------------ game
const state = { mode: 'tap', game: null };

export async function mountPictures(root, ctx) {
  put(root, h('div', { class: 'skel big' }));
  try { await load(); } catch {
    put(root, h('p', { class: 'msg' }, 'Could not load the pictures. Check your connection.'));
    return;
  }
  let timers = [];
  let listening = null;
  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };
  const later = (fn, ms) => { timers.push(setTimeout(fn, ms)); };
  const stopAll = () => { clearTimers(); listening?.stop(); listening = null; stopAudio(); };

  const head = () => h('div', { class: 'vhead' }, ctx.header(),
    h('p', { class: 'note' }, `${data.count} pictures in ${data.levels.length} levels. A picture appears: name it before the time runs out. The game moves on by itself.`));

  // ------------------------------------------------------------ menu
  function menu(msg = '') {
    stopAll();
    state.game = null;
    const p = progress();
    const modeBtn = (m, title, sub) => {
      const b = h('button', { type: 'button', class: 'seg', 'aria-pressed': String(state.mode === m) }, title);
      b.title = sub;
      b.addEventListener('click', () => { state.mode = m; menu(); });
      return b;
    };
    const levels = data.levels.map((lv) => {
      const n = data.items.filter((x) => x.level === lv.level).length;
      const best = p[`${state.mode}${lv.level}`];
      const secs = lv.seconds + (state.mode === 'say' ? SAY_BONUS_SECONDS : 0);
      const sample = data.items.filter((x) => x.level === lv.level).slice(0, 3);
      const b = h('button', { type: 'button', class: `lvcard lv${lv.level}` },
        h('span', { class: 'lvpics', 'aria-hidden': 'true' }, sample.map((x) => pic(x, 'lvpic'))),
        h('span', { class: 'lvtext' },
          h('strong', {}, `${lv.level} · ${lv.name}`),
          h('span', {}, lv.desc),
          h('span', { class: 'lvmeta' }, `${n} pictures · ${secs} s each${best ? ` · best ${best.right}/${ROUND}, ${best.score} pts` : ''}`)));
      b.addEventListener('click', () => start(lv.level));
      return b;
    });
    put(root, head(),
      msg ? h('p', { class: 'msg' }, msg) : null,
      h('div', { class: 'segs', role: 'group', 'aria-label': 'How to answer' },
        modeBtn('tap', 'Tap the answer', 'Choose the name among four'),
        canRecognise() ? modeBtn('say', 'Say it', 'Say the name out loud') : null),
      h('p', { class: 'note' }, state.mode === 'say'
        ? 'Say the name out loud as soon as you see the picture. Your voice stays on your device.'
        : 'Tap the right name among four. The quicker you are, the more points you get.'),
      h('div', { class: 'lvgrid' }, levels),
      h('p', { class: 'note credits' }, 'Pictures: Microsoft Fluent Emoji (MIT licence).'));
  }

  // ----------------------------------------------------------- round
  async function start(level) {
    stopAll();
    const lv = data.levels.find((x) => x.level === level);
    const items = pickRound(level);
    // Pictures and recordings start loading now, so nothing waits later.
    for (const it of items) { const im = new Image(); im.src = `pics/${it.id}.svg`; ctx.prefetchWord?.(it.en); }
    if (state.mode === 'say') {
      const bar = h('span', { class: 'pfill', 'data-pct': '0' });
      const label = h('span', { class: 'plabel' }, 'Getting the speech recogniser ready…');
      put(root, head(), h('section', { class: 'card' }, h('p', {}, 'One moment…'), h('div', { class: 'pbar' }, bar, label)));
      try {
        await prepareRecognition((f) => { bar.style.width = `${Math.round(f * 100)}%`; label.textContent = `Getting the speech recogniser ready… ${Math.round(f * 100)}%`; });
      } catch {
        state.mode = 'tap';
        menu('The speech recogniser could not start here. Tap mode it is!');
        return;
      }
    }
    state.game = { level, lv, items, i: 0, points: 0, right: 0, streak: 0, best: 0, missed: [], paused: false, secs: lv.seconds + (state.mode === 'say' ? SAY_BONUS_SECONDS : 0) };
    markSeen(items.map((x) => x.id));
    show();
  }

  function hud(g) {
    return h('div', { class: 'phud' },
      h('span', { class: 'pcount' }, `${g.i + 1} / ${g.items.length}`),
      h('span', { class: 'ppts' }, h('b', {}, String(g.points)), ' pts'),
      g.streak >= 2 ? h('span', { class: 'pstreak' }, `Streak ${g.streak}`) : null);
  }

  function show() {
    const g = state.game;
    if (!g) return;
    if (g.i >= g.items.length) { results(); return; }
    const it = g.items[g.i];
    const timer = h('div', { class: 'ptimer' }, h('span', { class: 'ptime' }));
    const answerArea = h('div', { class: 'panswer' });
    const reveal = h('div', { class: 'preveal', 'aria-live': 'polite' });
    const card = h('section', { class: `card pcard lv${g.level}` },
      h('p', { class: 'pq' }, 'What is this called?'),
      h('div', { class: 'pframe' }, pic(it)),
      timer, answerArea, reveal);
    // During a round: no titles, so the picture and the answers fit on a phone screen.
    put(root, h('div', { class: 'row pgametop' }, h('button', { type: 'button', class: 'link-btn', onclick: () => menu() }, '← Stop'), hud(g)), card);
    root.scrollIntoView({ block: 'start' });
    const t0 = performance.now();
    let answered = false;
    // The time bar empties in g.secs seconds.
    const fill = timer.firstChild;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      fill.style.transitionDuration = `${g.secs}s`;
      fill.classList.add('run');
    }));

    const finish = (ok, given = '', heard = '') => {
      if (answered) return;
      answered = true;
      clearTimers();
      listening?.stop();
      listening = null;
      const left = Math.max(0, 1 - (performance.now() - t0) / (g.secs * 1000));
      fill.style.transitionDuration = '0s';
      fill.style.width = getComputedStyle(fill).width;
      fill.classList.remove('run');
      let gained = 0;
      if (ok) {
        g.streak += 1;
        g.best = Math.max(g.best, g.streak);
        g.right += 1;
        gained = 100 + Math.round(left * 50) + (g.streak >= 3 ? 25 : 0);
        g.points += gained;
      } else {
        g.streak = 0;
        g.missed.push(it);
        addReview('pictures', it.id);
      }
      card.classList.add(ok ? 'is-right' : 'is-wrong');
      for (const b of answerArea.querySelectorAll('.popt')) {
        b.disabled = true;
        if (b.textContent === it.en) b.classList.add('right');
        else if (b.textContent === given) b.classList.add('wrong');
      }
      const listen = h('button', { type: 'button', class: 'form-btn' }, h('span', { class: 'mini-ic', 'aria-hidden': 'true' }), 'Listen');
      listen.addEventListener('click', () => ctx.playWord(it.en, listen));
      const nextB = h('button', { type: 'button', class: 'primary' }, g.i >= g.items.length - 1 ? 'See your score' : 'Next →');
      const pause = h('button', { type: 'button', class: 'ghost small' }, 'Pause');
      const go = () => { clearTimers(); g.i += 1; show(); };
      nextB.addEventListener('click', go);
      pause.addEventListener('click', () => { clearTimers(); pause.remove(); });
      put(reveal, 
        h('p', { class: ok ? 'good' : 'bad' }, ok ? `Right! +${gained}` : given || heard ? 'Not quite.' : 'Time’s up!'),
        heard ? h('p', { class: 'note' }, `Heard: “${heard}”`) : null,
        h('p', { class: 'pname' }, h('strong', { lang: 'en' }, it.en), ' ', h('span', { class: 'fr' }, `(${it.fr})`), ' ', withSayIt(listen, it.en)),
        it.alts.length ? h('p', { class: 'note' }, `Also: ${it.alts.join(', ')}`) : null,
        h('div', { class: 'row' }, nextB, pause));
      ctx.playWord(it.en, listen);
      // Then it moves on by itself (a little longer after a mistake).
      later(go, ok ? 2200 : 3600);
    };

    if (state.mode === 'tap') {
      const opts = choicesFor(it).map((name) => {
        const b = h('button', { type: 'button', class: 'popt', lang: 'en' }, name);
        b.addEventListener('click', () => finish(name === it.en, name));
        return b;
      });
      put(answerArea, h('div', { class: 'popts' }, opts));
    } else {
      const status = h('p', { class: 'plisten' }, h('span', { class: 'si-ic', 'aria-hidden': 'true' }), 'Listening… say the name');
      put(answerArea, status);
      listening = hearOnce({
        maxMs: g.secs * 1000,
        onLevel: (l) => status.style.setProperty('--lv', l.toFixed(2)),
        onThinking: () => { status.lastChild.textContent = 'Checking…'; status.classList.add('thinking'); },
      });
      listening.done.then((heard) => {
        if (answered) return;
        if (!heard) { finish(false); return; }
        const best = Math.max(...[...accepted(it)].map((a) => scoreSpeech(a, heard).score));
        finish(best >= 60, '', heard);
      }).catch(() => finish(false));
    }
    later(() => finish(false), g.secs * 1000 + (state.mode === 'say' ? 4000 : 0));
  }

  function results() {
    stopAll();
    const g = state.game;
    saveBest(g.level, state.mode, g.points, g.right);
    const again = h('button', { type: 'button', class: 'primary' }, 'Play again');
    again.addEventListener('click', () => start(g.level));
    const nextLv = data.levels.find((x) => x.level === g.level + 1);
    const up = g.right >= 7 && nextLv ? h('button', { type: 'button', class: 'primary' }, `Next level: ${nextLv.name} →`) : null;
    up?.addEventListener('click', () => start(nextLv.level));
    const back = h('button', { type: 'button', class: 'ghost' }, 'Levels');
    back.addEventListener('click', () => menu());
    put(root, head(), h('section', { class: 'card result presult' },
      h('p', { class: 'big-score' }, `${g.right} / ${g.items.length}`),
      h('p', {}, h('b', {}, `${g.points} points`), g.best >= 3 ? ` · best streak ${g.best}` : ''),
      h('p', {}, g.right === g.items.length ? 'Perfect!' : g.right >= 7 ? 'Very good!' : 'Keep going: the missed pictures are in your reviews.'),
      g.missed.length ? h('div', { class: 'pmissed' }, g.missed.map((it) => h('figure', {}, pic(it, 'pmini'), h('figcaption', { lang: 'en' }, it.en)))) : null,
      h('div', { class: 'row' }, up, again, back)));
  }

  menu();
  return () => { stopAll(); state.game = null; };
}

registerDeck({
  id: 'pictures',
  title: 'What is this called?',
  load,
  flash: (it, ctx) => {
    const listen = h('button', { type: 'button', class: 'form-btn' }, h('span', { class: 'mini-ic', 'aria-hidden': 'true' }), 'Listen');
    listen.addEventListener('click', () => ctx.playWord(it.en, listen));
    return {
      front: [h('p', { class: 'fq' }, 'What is this called?'), h('div', { class: 'pframe small' }, pic(it))],
      back: [h('p', { class: 'fa', lang: 'en' }, it.en, ' ', withSayIt(listen, it.en)), h('p', { class: 'fr' }, it.fr)],
    };
  },
});
