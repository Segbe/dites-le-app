// Atelier · Role-plays: the app plays one side of a short conversation, the
// learner answers aloud in their own words (or picks an answer). The goal is
// given in French, never the sentence; a hint shows model answers.
import { get } from './settings.js';
import { h, stepDone, placeUrl, WHOLE } from './dom.js';
import { shuffle } from './bank.js';
import { addReview, registerDeck } from './review.js';
import { sayButton } from './sentences.js';
import { canRecognise, prepareRecognition, hearOnce } from './sayit.js';
import { stopAudio } from './audio.js';
import { judge, starsOf } from './roleplay-judge.js';
import { freeTalk, setupCard, installed, ready, usesNet, usesOwn, led, myAiName, uninstall, release, MEGABYTES } from './freetalk.js';

const STORE = 'dl.roleplay.v1';
const WHERE = { UK: 'Royaume-Uni', AU: 'Australie' };
const LEVELS = { 1: 'Basics', 2: 'Everyday', 3: 'Advanced' };
let data = null;
let loading = null;
function load() {
  loading ||= fetch('roleplay.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then((d) => { data = d; return d; }).catch((e) => { loading = null; throw e; });
  return loading;
}
const progress = () => { try { const p = JSON.parse(localStorage.getItem(STORE) || '{}'); return { best: p.best && typeof p.best === 'object' ? p.best : {}, free: p.free === true }; } catch { return { best: {}, free: false }; } };
const save = (p) => { try { localStorage.setItem(STORE, JSON.stringify(p)); } catch { /* private mode */ } };
const btn = (cls, t, fn) => h('button', { type: 'button', class: cls, onclick: fn }, t);
const stars = (n) => h('span', { class: 'gstars', role: 'img', 'aria-label': `${n} étoiles sur 3` }, [1, 2, 3].map((i) => h('span', { class: i <= n ? 'on' : '' }, '★')));

export async function mountRoleplay(root, ctx) {
  let live = 0; // changes when the learner leaves a scene: late answers are dropped
  let rec = null;
  let mode = canRecognise() ? 'say' : 'pick';
  let free = progress().free; // free talk (AI) or guided scenes; not ready: the set-up card says what to do
  let talk = null;
  const quiet = () => { live++; talk?.stop(); talk = null; rec?.stop(); rec = null; stopAudio(); };
  const top = () => window.scrollTo({ top: 0 });
  const show = (...kids) => { quiet(); root.replaceChildren(h('div', { class: 'vhead' }, ctx.header()), ...kids.flat().filter(Boolean)); };
  show(h('p', { class: 'note' }, 'Chargement…'));
  try { await load(); } catch {
    show(h('p', {}, 'Les scènes n’ont pas pu être chargées.'), h('div', { class: 'row' }, btn('primary', 'Réessayer', () => mountRoleplay(root, ctx))));
    return quiet;
  }

  const setUrl = (id) => placeUrl(root, `?m=atelier&s=roleplay${id ? `&l=${id}` : ''}`);

  let atMenu = false;
  const onSetting = (e) => { if (e.detail.id === 'talk' && atMenu && root.offsetParent === null) menu(); };
  const onAi = () => { if (atMenu && root.offsetParent === null) menu(); }; // connected on the settings page
  document.addEventListener('dl:setting', onSetting);
  document.addEventListener('dl:ownai', onAi);
  function menu() {
    atMenu = true;
    const best = progress().best;
    const seg = (v, t) => { const b = btn('seg', t, () => { mode = v; menu(); }); b.setAttribute('aria-pressed', String(mode === v)); return b; };
    setUrl(null);
    const kind = (v, t) => { const b = btn('seg', t, () => { free = v; save({ ...progress(), free }); menu(); }); b.setAttribute('aria-pressed', String(free === v)); return b; };
    show(h('div', { class: 'segs', role: 'group', 'aria-label': 'Type de conversation' }, kind(false, 'Scène guidée'), kind(true, 'Libre, avec l’IA')),
      h('p', {}, free ? 'Dites ce que vous voulez : l’IA vous répond en restant dans son rôle. Vos buts se cochent au fur et à mesure.' : 'Une vraie petite conversation : on vous parle, vous répondez avec vos mots. Pas de phrase à répéter, juste un but à atteindre.'),
      free && !ready() ? setupCard(menu) : null,
      !free && canRecognise() ? h('div', { class: 'segs', role: 'group', 'aria-label': 'How to answer' }, seg('say', 'Say it'), seg('pick', 'Tap the answer')) : null,
      [...new Set(data.scenes.map((s) => s.group))].flatMap((g) => [h('h3', {}, g), h('div', { class: 'rpgrid' }, data.scenes.filter((s) => s.group === g).map((s) => {
        const b = btn('rpcard', null, () => { play(s); top(); });
        b.append(h('span', { class: 'rpicon', 'aria-hidden': 'true' }, s.icon), h('span', {}, h('strong', {}, s.title, s.c ? [' ', h('span', { class: `tflag ${s.c}` }, WHERE[s.c])] : null), h('span', { class: `glv l${s.level}` }, `${LEVELS[s.level]} · ${s.turns.length} répliques`)), stars(best[s.id] || 0));
        return b;
      }))]),
      free && usesNet() ? h('p', { class: 'note' }, 'L’IA (Gemma, de Google) répond en ligne, chez Cloudflare\u00a0: seul le texte est envoyé, il n’est pas conservé. Elle peut se tromper, et ne donne ni avis médical ni conseil financier. ', h('a', { href: '?m=reglages' }, 'Changer →')) : null,
      free && usesOwn() ? h('p', { class: 'note' }, `Votre IA répond (${myAiName()})\u00a0: le texte de la conversation lui est envoyé directement, à vos frais et selon ses règles. Elle peut se tromper, et ne donne ni avis médical ni conseil financier. `, h('a', { href: '?m=reglages' }, 'Changer →')) : null,
      free && !led() && ready() ? h('p', { class: 'note' }, 'Une petite IA (LFM2.5, de Liquid AI) tourne sur votre appareil : elle peut se tromper, et ne donne ni avis médical ni conseil financier. ', installed() ? btn('link-btn', `Supprimer l’IA (libérer ${MEGABYTES} Mo)`, async () => { await uninstall(); menu(); }) : null) : null,
      h('p', { class: 'note' }, 'La réponse est jugée sur les mots importants : plusieurs façons de dire sont acceptées.'));
  }

  const wordsOf = (s) => h('details', { class: 'rpwords' }, h('summary', {}, 'Mots utiles'),
    s.words.map((w) => h('div', {}, h('p', {}, h('b', { lang: 'en' }, w.en), ` · ${w.fr}`), sayButton(w.en))),
    btn('link-btn', 'Tout le thème →', () => document.dispatchEvent(new CustomEvent('dl:lesson', { detail: { sub: 'terms', id: s.pack } }))));

  function playFree(s) {
    atMenu = false;
    setUrl(s.id);
    const box = h('div', { class: 'ftbox' });
    show(h('div', { class: 'gtop' }, btn('link-btn', '← Stop', () => { menu(); top(); }), h('strong', {}, `${s.icon} ${s.title}`), h('span', {})), h('p', { class: 'gidea' }, s.intro), s.words ? wordsOf(s) : null, box);
    const me = live;
    const begin = () => {
      if (me !== live || !box.isConnected) return;
      talk = freeTalk(box, s, ctx, {
        onEnd: (n) => { const p = progress(); p.best[s.id] = Math.max(p.best[s.id] || 0, n); save(p); },
        buttons: { stars, again: () => btn('primary', 'Play again', () => { playFree(s); top(); }), menu: () => btn('ghost', 'Toutes les scènes', () => { menu(); top(); }) },
      });
    };
    if (led()) { queueMicrotask(begin); return; }
    box.append(setupCard(begin));
    if (installed()) box.querySelector('.ftsetup').dataset.auto = '1';
  }

  function play(s) {
    atMenu = false;
    if (free) { playFree(s); return; }
    setUrl(s.id);
    let i = 0;
    let good = 0;
    const lang = s.c === 'AU' ? 'en-AU' : 'en-GB';
    const log = h('div', { class: 'rplog' });
    const dock = h('section', { class: 'card rpdock' });
    show(h('div', { class: 'gtop' }, btn('link-btn', '← Stop', () => { menu(); top(); }), h('strong', {}, `${s.icon} ${s.title}`), h('span', {})), h('p', { class: 'gidea' }, s.intro), s.words ? wordsOf(s) : null, log, dock);
    const me = live;
    const here = () => me === live;
    const down = () => dock.scrollIntoView({ block: 'nearest' });
    const them = (text) => {
      const again = h('button', { type: 'button', class: 'rpplay', 'aria-label': 'Listen again' }, h('span', { class: 'mini-ic', 'aria-hidden': 'true' }));
      again.addEventListener('click', () => ctx.speak(text, lang, again));
      log.append(h('div', { class: 'rpb them' }, h('small', {}, s.who), h('p', { lang: 'en' }, text), again));
      if (get('autoplay')) ctx.speak(text, lang, again);
    };
    const you = (text) => log.append(h('div', { class: 'rpb you' }, h('small', {}, 'Vous'), h('p', { lang: 'en' }, text)));

    const turn = () => {
      if (i >= s.turns.length) { finish(); return; }
      const t = s.turns[i];
      let first = true; // only the first try counts for the stars
      let usedHint = false;
      them(t.say);
      const next = () => { i++; turn(); };
      const score = (ok) => {
        if (!first) return;
        first = false;
        if (ok && !usedHint) good++; else addReview('roleplay', `${s.id}.${i}`);
      };
      const ask = () => {
        const out = h('div', { class: 'rpout', 'aria-live': 'polite' });
        const hint = btn('link-btn', 'Un indice', () => { usedHint = true; hint.replaceWith(h('div', { class: 'rphint' }, t.ok.map((a) => h('p', { lang: 'en' }, a, ' ', sayButton(a))))); });
        const goal = h('p', { class: 'rpgoal' }, h('small', {}, `Votre but · ${i + 1} / ${s.turns.length}`), t.goal);
        if (mode === 'pick') {
          const options = shuffle([{ s: t.ok[0], ok: true }, ...t.no.map((x) => ({ ...x, ok: false }))]);
          const list = options.map((o) => btn('opt', o.s, () => {
            list.forEach((b, k) => { b.disabled = true; if (options[k].ok) b.classList.add('right'); });
            if (!o.ok) list[options.indexOf(o)].classList.add('wrong');
            score(o.ok);
            out.replaceChildren(h('p', { class: o.ok ? 'good' : 'bad' }, o.ok ? 'Right!' : 'Not quite.'), ...(o.ok ? [] : [h('p', {}, o.why)]),
              h('p', { lang: 'en' }, h('b', {}, t.ok[0]), ' ', sayButton(t.ok[0])),
              h('div', { class: 'row' }, btn('primary', 'Next →', () => { you(t.ok[0]); next(); })));
            down();
          }));
          for (const b of list) b.lang = 'en';
          dock.replaceChildren(goal, h('div', { class: 'opts' }, list), out);
        } else {
          const label = h('span', {}, 'Answer');
          const mic = h('button', { type: 'button', class: 'rpmic' }, h('span', { class: 'si-ic', 'aria-hidden': 'true' }), label);
          const idle = (text = 'Answer') => { mic.dataset.state = ''; mic.disabled = false; label.textContent = text; };
          const skip = btn('link-btn', 'Tap an answer instead', () => { rec?.stop(); mode = 'pick'; ask(); });
          mic.addEventListener('click', async () => {
            if (mic.dataset.state === 'on') { rec?.stop(); return; }
            if (mic.dataset.state) return;
            out.replaceChildren();
            stopAudio();
            try {
              mic.dataset.state = 'load';
              label.textContent = 'Getting ready…';
              await prepareRecognition((f) => { if (mic.dataset.state === 'load') label.textContent = `Loading ${Math.round(f * 100)}%`; });
              if (!here() || !mic.isConnected) return;
              mic.dataset.state = 'on';
              label.textContent = 'Listening… tap to stop';
              rec = hearOnce({ maxMs: 18000, talk: true, onLevel: (l) => mic.style.setProperty('--lv', l.toFixed(2)), onThinking: () => { mic.dataset.state = 'think'; label.textContent = 'Checking…'; } });
              const heard = await rec.done;
              rec = null;
              if (!here() || !mic.isConnected) return;
              answer(heard);
            } catch (e) {
              rec = null;
              if (!here() || !mic.isConnected) return;
              idle('Try again');
              if (e?.name !== 'AbortError') out.replaceChildren(h('p', { class: 'bad' }, e?.name === 'NotAllowedError' ? 'The microphone is blocked: allow it in the browser settings, or tap an answer instead.' : 'Something went wrong. Try again, or tap an answer instead.'));
            }
          });
          const answer = (heard) => {
            const v = judge(t, heard);
            if (v.r === 'none') { idle('Try again'); out.replaceChildren(h('p', { class: 'bad' }, 'I didn’t hear anything.')); return; }
            // Close to a model sentence: its sounds feed the sound map too.
            if (v.score >= 60) mic.dispatchEvent(new CustomEvent('dl:said', { bubbles: true, detail: { score: v.score, target: v.model, heard, mini: true } }));
            const ok = v.r === 'good';
            score(ok);
            idle('Say it again');
            const natural = v.score >= 90 ? null : h('p', { lang: 'en' }, h('span', { class: 'note', lang: 'fr' }, ok ? 'On peut aussi dire : ' : 'Par exemple : '), h('b', {}, v.model), ' ', sayButton(v.model));
            out.replaceChildren(...[
              h('p', {}, h('span', { class: 'note' }, 'On a entendu : '), h('i', { lang: 'en' }, heard)),
              h('p', { class: ok ? 'good' : 'bad' }, { good: 'Message reçu !', almost: 'Presque : il manque une partie du message.', off: 'Je n’ai pas compris le message.', poor: 'On vous comprend, mais…' }[v.r]),
              v.why ? h('p', {}, v.why) : null, natural,
              h('div', { class: 'row' }, btn('primary', ok ? 'Next →' : 'Continuer quand même →', () => { you(ok ? heard : v.model); next(); })),
            ].filter(Boolean));
            down();
          };
          mic.addEventListener('dl:heard', (e) => answer(e.detail)); // tests
          dock.replaceChildren(goal, h('div', { class: 'row' }, mic), h('div', { class: 'row' }, hint, skip), out);
        }
        down();
      };
      ask();
    };

    const finish = () => {
      them(s.end);
      const n = starsOf(good, s.turns.length);
      const p = progress();
      p.best[s.id] = Math.max(p.best[s.id] || 0, n);
      try { localStorage.setItem(STORE, JSON.stringify(p)); } catch { /* private mode */ }
      stepDone('say', WHOLE, { score: good / s.turns.length, level: s.level });
      const nx = data.scenes[(data.scenes.indexOf(s) + 1) % data.scenes.length];
      dock.replaceChildren(h('div', { class: 'card gresult' }, h('div', { class: 'gbig' }, stars(n)), h('p', { class: 'big-score' }, `${good} / ${s.turns.length}`), h('p', {}, n === 3 ? 'Parfait : vous vous débrouillez !' : 'Rejouez la scène sans indice pour gagner les étoiles.')),
        h('div', { class: 'row gmid' }, btn('primary', `${nx.icon} ${nx.title} →`, () => { play(nx); top(); }), btn('ghost', 'Play again', () => { play(s); top(); }), btn('ghost', 'Toutes les scènes', () => { menu(); top(); })),
        h('details', {}, h('summary', {}, 'Les phrases à garder'), h('div', { class: 'rpkeep' }, s.turns.map((t) => h('div', {}, h('small', {}, t.goal), h('p', { lang: 'en' }, t.ok[0], ' ', sayButton(t.ok[0])))))));
      dock.classList.remove('rpdock');
      down();
    };
    turn();
  }

  const want = data.scenes.find((s) => s.id === new URLSearchParams(location.search).get('l'));
  if (want) play(want); else menu();
  // Parked while another module is open: the scene goes on when the learner is back.
  return { stop: () => { document.removeEventListener('dl:setting', onSetting); document.removeEventListener('dl:ownai', onAi); quiet(); release(); }, pause: () => { rec?.stop(); talk?.pause(); stopAudio(); } };
}

registerDeck({
  id: 'roleplay',
  title: 'Role-plays',
  load: async () => { const d = await load(); return new Map(d.scenes.flatMap((s) => s.turns.map((t, i) => [`${s.id}.${i}`, { s, t }]))); },
  flash: ({ s, t }) => ({
    front: [h('p', { class: 'fq' }, `${s.icon} ${s.who}:`), h('p', { class: 'qsentence', lang: 'en' }, t.say), h('p', {}, t.goal)],
    back: t.ok.map((a) => h('p', { class: 'gsol', lang: 'en' }, a, ' ', sayButton(a))),
  }),
});
