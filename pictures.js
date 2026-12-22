// Atelier · What is this called? A picture appears; you have a few seconds
// to name it, then the game moves on by itself. About 2,000 pictures in 25
// themes and four levels, from three clean, licensed sources:
//   f · Microsoft Fluent Emoji (MIT), shipped with the app
//   g · game-icons.net silhouettes (CC BY 3.0), recoloured, shipped
//   w · photos: the main free picture of a Wikipedia article, fetched when
//       needed and credited (author, licence) under the picture
// Play by level (all themes) or by theme (all levels, easiest first).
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
import { api } from './api.js';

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

// ------------------------------------------------------------- photos
const photos = new Map(); // Wikipedia title → Promise<photo|null>
/** Fetch the photos of these items (20 per request); items without a photo resolve to null. */
function resolvePhotos(items) {
  const todo = [...new Set(items.filter((x) => x.s === 'w' && !photos.has(x.wp)).map((x) => x.wp))];
  for (let k = 0; k < todo.length; k += 20) {
    const batch = todo.slice(k, k + 20);
    const req = api.photos(batch).catch(() => null);
    for (const t of batch) {
      photos.set(t, req.then((list) => {
        if (!list) { photos.delete(t); return null; } // network: try again later
        return list.find((p) => p.title === t) || null;
      }));
    }
  }
  return Promise.all(items.map((x) => (x.s === 'w' ? photos.get(x.wp) : x)));
}

/** The picture of an item: an SVG of the app, or the photo once known. */
function pic(it, cls = 'pimg') {
  if (it.s !== 'w') return h('img', { src: `pics/${it.id}.svg`, alt: '', class: `${cls} ${it.s}`, width: '160', height: '160', decoding: 'async', draggable: 'false' });
  const img = h('img', { alt: '', class: `${cls} w`, width: '160', height: '160', decoding: 'async', draggable: 'false', referrerpolicy: 'no-referrer' });
  photos.get(it.wp)?.then((p) => {
    if (!p) return;
    img.src = api.imgSrc(p.thumb);
    img.title = `Photo: ${p.artist} · ${p.license}`;
  });
  return img;
}

/** Credit line under a photo or a silhouette. */
function credit(it) {
  if (it.s === 'g') return h('p', { class: 'pcredit' }, `Icon by ${it.by} · `, h('a', { href: 'https://game-icons.net', rel: 'noopener noreferrer' }, 'game-icons.net'), ' · CC BY 3.0');
  if (it.s !== 'w') return null;
  const line = h('p', { class: 'pcredit' });
  photos.get(it.wp)?.then((p) => {
    if (!p) return;
    line.replaceChildren('Photo: ', p.artist, ' · ', p.filePage ? h('a', { href: p.filePage, rel: 'noopener noreferrer' }, p.license) : p.license, ' · Wikimedia Commons');
  });
  return line;
}
const accepted = (it) => new Set([it.en.toLowerCase(), ...it.alts]);

const progress = () => { try { return JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch { return {}; } };
function saveBest(key, mode, score, right) {
  const p = progress();
  const k = `${mode}${key}`;
  if (!p[k] || score > p[k].score) p[k] = { score, right };
  try { localStorage.setItem(STORE, JSON.stringify(p)); } catch { /* private mode */ }
}

/** Three wrong names: same kind of thing first, near the same level, never a name that also fits. */
function choicesFor(it) {
  const mine = accepted(it);
  const ok = (x) => x.id !== it.id && !mine.has(x.en.toLowerCase()) && ![...accepted(x)].some((a) => mine.has(a));
  const near = (x) => Math.abs(x.level - it.level) <= 1;
  const pools = [
    data.items.filter((x) => x.theme === it.theme && near(x)),
    data.items.filter((x) => x.theme === it.theme),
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

/** Candidates for a round, the least recently seen first. */
function candidates(sel) {
  const p = progress();
  const seen = p.seen || {};
  const pool = shuffle(data.items.filter((x) => (sel.theme ? x.theme === sel.theme : x.level === sel.level)));
  pool.sort((a, b) => (seen[a.id] || 0) - (seen[b.id] || 0));
  return pool;
}

/** Ten pictures whose image is ready (photos fetched; ones that fail are replaced). */
async function pickRound(sel) {
  const pool = candidates(sel);
  const chosen = [];
  let k = 0;
  for (let tries = 0; tries < 4 && chosen.length < ROUND && k < pool.length; tries++) {
    const batch = pool.slice(k, k + (ROUND - chosen.length) + 3);
    k += batch.length;
    const got = await Promise.race([resolvePhotos(batch), new Promise((r) => { setTimeout(() => r(null), 7000); })]);
    batch.forEach((x, i) => { if (chosen.length < ROUND && (x.s !== 'w' || got?.[i])) chosen.push(x); });
  }
  // By theme: easiest first. By level: mixed.
  return sel.theme ? chosen.sort((a, b) => a.level - b.level) : shuffle(chosen);
}
function markSeen(ids) {
  const p = progress();
  p.seen ??= {};
  const t = Date.now();
  for (const id of ids) p.seen[id] = t;
  try { localStorage.setItem(STORE, JSON.stringify(p)); } catch { /* private mode */ }
}

// ------------------------------------------------------------------ game
const state = { mode: 'tap', game: null, tab: 'level' };
const secsOf = (it) => data.levels.find((l) => l.level === it.level).seconds + (state.mode === 'say' ? SAY_BONUS_SECONDS : 0);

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
    h('p', { class: 'note' }, `${data.count.toLocaleString('en-GB')} pictures in ${data.themes.length} themes and ${data.levels.length} levels. A picture appears: name it before the time runs out. The game moves on by itself.`));

  // ------------------------------------------------------------ menu
  function menu(msg = '') {
    stopAll();
    state.game = null;
    const p = progress();
    const seg = (value, current, label, onPick) => {
      const b = h('button', { type: 'button', class: 'seg', 'aria-pressed': String(value === current) }, label);
      b.addEventListener('click', () => onPick(value));
      return b;
    };
    const modes = h('div', { class: 'segs', role: 'group', 'aria-label': 'How to answer' },
      seg('tap', state.mode, 'Tap the answer', (v) => { state.mode = v; menu(); }),
      canRecognise() ? seg('say', state.mode, 'Say it', (v) => { state.mode = v; menu(); }) : null);
    const tabs = h('div', { class: 'segs', role: 'group', 'aria-label': 'Play by' },
      seg('level', state.tab, 'By level', (v) => { state.tab = v; menu(); }),
      seg('theme', state.tab, 'By theme', (v) => { state.tab = v; menu(); }));
    let body;
    if (state.tab === 'level') {
      body = h('div', { class: 'lvgrid' }, data.levels.map((lv) => {
        const list = data.items.filter((x) => x.level === lv.level);
        const best = p[`${state.mode}${lv.level}`];
        const sample = list.filter((x) => x.s === 'f').slice(0, 3);
        const b = h('button', { type: 'button', class: `lvcard lv${lv.level}` },
          h('span', { class: 'lvpics', 'aria-hidden': 'true' }, sample.map((x) => pic(x, 'lvpic'))),
          h('span', { class: 'lvtext' },
            h('strong', {}, `${lv.level} · ${lv.name}`),
            h('span', {}, lv.desc),
            h('span', { class: 'lvmeta' }, `${list.length} pictures · ${lv.seconds + (state.mode === 'say' ? SAY_BONUS_SECONDS : 0)} s each${best ? ` · best ${best.right}/${ROUND}` : ''}`)));
        b.addEventListener('click', () => start({ level: lv.level }));
        return b;
      }));
    } else {
      body = h('div', { class: 'thgrid' }, data.themes.map((t) => {
        const best = p[`${state.mode}t-${t.id}`];
        const icon = data.items.find((x) => x.theme === t.id && x.s === 'f') || data.items.find((x) => x.theme === t.id && x.s === 'g');
        const b = h('button', { type: 'button', class: `thcard th-${t.id}` },
          icon ? pic(icon, 'thpic') : null,
          h('span', { class: 'thtext' }, h('strong', {}, t.title), h('span', {}, `${t.count} pictures${best ? ` · best ${best.right}/${ROUND}` : ''}`)));
        b.addEventListener('click', () => start({ theme: t.id }));
        return b;
      }));
    }
    put(root, head(),
      msg ? h('p', { class: 'msg' }, msg) : null,
      h('div', { class: 'row pmenu-segs' }, tabs, modes),
      h('p', { class: 'note' }, state.mode === 'say'
        ? 'Say the name out loud as soon as you see the picture. Your voice stays on your device.'
        : 'Tap the right name among four. The quicker you are, the more points you get.'),
      body,
      h('p', { class: 'note credits' }, 'Pictures: Microsoft Fluent Emoji (MIT); silhouettes from game-icons.net (CC BY 3.0, credited under each one); photos from Wikimedia Commons via Wikipedia (author and licence under each photo).'));
  }

  // ----------------------------------------------------------- round
  async function start(sel) {
    stopAll();
    const label = sel.theme ? data.themes.find((t) => t.id === sel.theme).title : data.levels.find((l) => l.level === sel.level).name;
    const bar = h('span', { class: 'pfill', 'data-pct': '0' });
    const status = h('span', { class: 'plabel' }, 'Getting the pictures ready…');
    put(root, h('section', { class: 'card pready' }, h('p', { class: 'pq' }, label), h('div', { class: 'pbar' }, bar, status)));
    const items = await pickRound(sel);
    if (items.length < 4) { menu('Could not load enough pictures. Check your connection.'); return; }
    // Images and recordings start loading now, so nothing waits later.
    for (const it of items) { if (it.s !== 'w') { const im = new Image(); im.src = `pics/${it.id}.svg`; } ctx.prefetchWord?.(it.en); }
    if (state.mode === 'say') {
      try {
        await prepareRecognition((f) => { bar.style.width = `${Math.round(f * 100)}%`; status.textContent = `Getting the speech recogniser ready… ${Math.round(f * 100)}%`; });
      } catch {
        state.mode = 'tap';
        menu('The speech recogniser could not start here. Tap mode it is!');
        return;
      }
    }
    state.game = { sel, label, items, i: 0, points: 0, right: 0, streak: 0, best: 0, missed: [] };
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
    const secs = secsOf(it);
    const timer = h('div', { class: 'ptimer' }, h('span', { class: 'ptime' }));
    const answerArea = h('div', { class: 'panswer' });
    const reveal = h('div', { class: 'preveal', 'aria-live': 'polite' });
    const card = h('section', { class: `card pcard lv${it.level}` },
      h('p', { class: 'pq' }, 'What is this called?'),
      h('div', { class: `pframe ${it.s}` }, pic(it)),
      credit(it),
      timer, answerArea, reveal);
    // During a round: no titles, so the picture and the answers fit on a phone screen.
    put(root, h('div', { class: 'row pgametop' }, h('button', { type: 'button', class: 'link-btn', onclick: () => menu() }, '← Stop'), hud(g)), card);
    root.scrollIntoView({ block: 'start' });
    const t0 = performance.now();
    let answered = false;
    const fill = timer.firstChild;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      fill.style.transitionDuration = `${secs}s`;
      fill.classList.add('run');
    }));

    const finish = (ok, given = '', heard = '') => {
      if (answered) return;
      answered = true;
      clearTimers();
      listening?.stop();
      listening = null;
      const left = Math.max(0, 1 - (performance.now() - t0) / (secs * 1000));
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
        maxMs: secs * 1000,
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
    later(() => finish(false), secs * 1000 + (state.mode === 'say' ? 4000 : 0));
  }

  function results() {
    stopAll();
    const g = state.game;
    const key = g.sel.theme ? `t-${g.sel.theme}` : String(g.sel.level);
    saveBest(key, state.mode, g.points, g.right);
    const again = h('button', { type: 'button', class: 'primary' }, 'Play again');
    again.addEventListener('click', () => start(g.sel));
    const nextLv = !g.sel.theme && data.levels.find((x) => x.level === g.sel.level + 1);
    const up = g.right >= 7 && nextLv ? h('button', { type: 'button', class: 'primary' }, `Next level: ${nextLv.name} →`) : null;
    up?.addEventListener('click', () => start({ level: nextLv.level }));
    const back = h('button', { type: 'button', class: 'ghost' }, g.sel.theme ? 'Themes' : 'Levels');
    back.addEventListener('click', () => menu());
    put(root, head(), h('section', { class: 'card result presult' },
      h('p', { class: 'pq' }, g.label),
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
    if (it.s === 'w') resolvePhotos([it]);
    const listen = h('button', { type: 'button', class: 'form-btn' }, h('span', { class: 'mini-ic', 'aria-hidden': 'true' }), 'Listen');
    listen.addEventListener('click', () => ctx.playWord(it.en, listen));
    return {
      front: [h('p', { class: 'fq' }, 'What is this called?'), h('div', { class: `pframe small ${it.s}` }, pic(it)), credit(it)],
      back: [h('p', { class: 'fa', lang: 'en' }, it.en, ' ', withSayIt(listen, it.en)), h('p', { class: 'fr' }, it.fr)],
    };
  },
});
