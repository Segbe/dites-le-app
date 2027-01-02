// Atelier · Mots de la vie: vocabulary packs for real situations (health, pay,
// money) with ready-made sentences, a game per pack, and the role-plays that
// use the words. Words that differ are marked UK or Australia.
import { get, set } from './settings.js';
import { h, stepDone, placeUrl } from './dom.js';
import { shuffle, fold } from './bank.js';
import { freshFirst, markSeen, seenIn } from './seen.js';
import { addReview, registerDeck } from './review.js';
import { sayButton, loadSentences, sentenceList, hasSentence } from './sentences.js';
import { cardsWithSentences } from './realvoice.js';

const STORE = 'dl.terms.v1';
const WHERE = { UK: 'Royaume-Uni', AU: 'Australie' };
let data = null;
let loading = null;
const json = (f) => fetch(f).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
function load() {
  loading ||= Promise.all([json('terms.json'), json('roleplay.json'), cardsWithSentences()]).then(([d, r, real]) => { data = { ...d, scenes: r.scenes, real }; return data; }).catch((e) => { loading = null; throw e; });
  return loading;
}
const isObj = (v) => v && typeof v === 'object';
const progress = () => { try { const p = JSON.parse(localStorage.getItem(STORE) || '{}'); return { best: isObj(p.best) ? p.best : {} }; } catch { return { best: {} }; } };
const save = (p) => { try { localStorage.setItem(STORE, JSON.stringify(p)); } catch { /* private mode */ } };
const btn = (cls, t, fn) => h('button', { type: 'button', class: cls, onclick: fn }, t);
const stars = (n) => h('span', { class: 'gstars', role: 'img', 'aria-label': `${n} étoiles sur 3` }, [1, 2, 3].map((i) => h('span', { class: i <= n ? 'on' : '' }, '★')));
const flag = (t) => (t.c ? h('span', { class: `tflag ${t.c}` }, WHERE[t.c]) : null);
/** The example, with the words it illustrates in bold (or hidden). */
const parts = (t, fn) => { let rest = t.ex; const out = []; for (const k of t.key) { const i = rest.indexOf(k); out.push(rest.slice(0, i), fn(k)); rest = rest.slice(i + k.length); } return [...out, rest]; };
const bold = (t) => parts(t, (k) => h('b', {}, k));
const blank = (t) => parts(t, () => h('span', { class: 'tgap' }, '____'));
/** The words offered for a gap: the form used there, when it's one block. */
const form = (t) => t.key.join(' … ');

export async function mountTerms(root, ctx) {
  const top = () => window.scrollTo({ top: 0 });
  const show = (...kids) => root.replaceChildren(h('div', { class: 'vhead' }, ctx.header()), ...kids.flat().filter(Boolean));
  const setUrl = (id) => placeUrl(root, `?m=atelier&s=terms${id ? `&l=${id}` : ''}`);
  const open = (s, id) => document.dispatchEvent(new CustomEvent('dl:lesson', { detail: { sub: s, id } }));
  show(h('p', { class: 'note' }, 'Chargement…'));
  try { await load(); } catch {
    show(h('p', {}, 'Les mots n’ont pas pu être chargés.'), h('div', { class: 'row' }, btn('primary', 'Réessayer', () => mountTerms(root, ctx))));
    return;
  }
  let where = get('country');
  let atMenu = false;
  const words = (p) => p.terms.filter((t) => !where || !t.c || t.c === where);
  const packs = () => data.packs.filter((p) => words(p).length >= 6);

  /** Folded: sentences by real people with this word, filled when opened. */
  const real = (p, t) => {
    const key = `terms|${p.id}.${t.id}`;
    if (!data.real.has(key)) return null;
    const box = h('details', { class: 'treal' }, h('summary', {}, 'Dans la vraie vie'));
    const forms = [t.en.replace(/^(?:an?|the|to) /i, ''), ...t.key];
    box.addEventListener('toggle', () => loadSentences(forms, { card: key }).then((l) => box.append(sentenceList(l, forms))).catch(() => box.remove()), { once: true });
    return box;
  };
  const card = (t, p) => h('article', { class: 'tcard' },
    h('p', { class: 'ten', lang: 'en' }, t.en, ' ', flag(t)), h('p', { class: 'tfr' }, t.fr),
    h('div', { class: 'trow' }, sayButton(t.en)),
    h('p', { class: 'tex', lang: 'en' }, bold(t)), h('p', { class: 'tfr' }, t.exfr), h('div', { class: 'trow' }, sayButton(t.ex)),
    t.note ? h('p', { class: 'tnote' }, t.note) : null, real(p, t));

  function menu() {
    atMenu = true;
    setUrl(null);
    const best = progress().best;
    const seg = (v, t) => { const b = btn('seg', t, () => { set('country', v); }); b.setAttribute('aria-pressed', String(where === v)); return b; };
    const list = h('div', { class: 'tlist' });
    const groups = () => [...new Set(packs().map((p) => p.group))].flatMap((g) => [h('h3', {}, g), h('div', { class: 'rpgrid' }, packs().filter((p) => p.group === g).map((p) => {
      const b = btn('rpcard', null, () => { pack(p); top(); });
      b.append(h('span', { class: 'rpicon', 'aria-hidden': 'true' }, p.icon), h('span', {}, h('strong', {}, p.title), h('span', { class: 'glv' }, `${words(p).length} mots · ${p.say.length} phrases`)), stars(best[p.id] || 0));
      return b;
    }))]);
    const search = h('input', { type: 'search', class: 'gsearch', placeholder: 'Un mot, en français ou en anglais…', 'aria-label': 'Chercher un mot', autocomplete: 'off' });
    search.addEventListener('input', () => {
      const q = fold(search.value.trim());
      if (q.length < 2) { list.replaceChildren(...groups()); return; }
      const hits = packs().flatMap((p) => words(p).filter((t) => fold(`${t.en} ${t.fr}`).includes(q)).map((t) => card(t, p))).slice(0, 20);
      const said = packs().flatMap((p) => p.say.filter((x) => fold(`${x.en} ${x.fr}`).includes(q))).slice(0, 10);
      list.replaceChildren(...(hits.length + said.length ? [h('div', { class: 'tcards' }, hits), said.length ? sentences(said) : ''] : [h('p', { class: 'note' }, 'Rien trouvé ici. Le dictionnaire, lui, connaît sûrement ce mot.')]));
    });
    list.append(...groups());
    show(h('p', {}, 'Les mots et les phrases qui servent vraiment : chez le médecin, au travail, à la banque. On apprend, on joue, puis on passe à la scène.'),
      h('div', { class: 'segs', role: 'group', 'aria-label': 'Pays' }, seg('', 'Tout'), seg('UK', 'Royaume-Uni'), seg('AU', 'Australie')),
      search, list,
      h('p', { class: 'note acredits' }, `${data.count} mots et expressions, ${data.say} phrases : textes originaux, faits pour apprendre la langue. « Dans la vraie vie » : phrases de la communauté Tatoeba.`));
  }

  const sentences = (list) => h('div', { class: 'tsay' }, list.map((x) => h('div', {}, h('p', { class: 'ten', lang: 'en' }, x.en), h('p', { class: 'tfr' }, x.fr), h('div', { class: 'trow' }, sayButton(x.en)))));

  function pack(p) {
    atMenu = false;
    setUrl(p.id);
    const list = words(p);
    findMute(list);
    const scenes = data.scenes.filter((s) => s.pack === p.id);
    const go = () => btn('primary big', 'Play →', () => { game(p); top(); });
    show(h('div', { class: 'gtop' }, ['Émotions', 'Amour'].includes(p.group) ? btn('link-btn', '← Le cœur', () => document.dispatchEvent(new CustomEvent('dl:lesson', { detail: { sub: 'heart', id: '' } }))) : btn('link-btn', '← Tous les thèmes', () => { menu(); top(); }), stars(progress().best[p.id] || 0)),
      h('div', { class: 'ttitle' }, h('h2', {}, `${p.icon} ${p.title}`), go()),
      h('h3', {}, 'Real-life sentences'), sentences(p.say),
      h('h3', {}, `Words (${list.length})`), h('div', { class: 'tcards' }, list.map((t) => card(t, p))),
      scenes.length ? [h('h3', {}, 'À vous de jouer la scène'), h('div', { class: 'rpgrid' }, scenes.map((s) => {
        const b = btn('rpcard', null, () => open('roleplay', s.id));
        b.append(h('span', { class: 'rpicon', 'aria-hidden': 'true' }, s.icon), h('span', {}, h('strong', {}, s.title), h('span', { class: 'glv' }, 'Role-play')));
        return b;
      }))] : null,
      h('div', { class: 'row gmid' }, go()),
      p.src ? h('p', { class: 'note acredits' }, 'Sources consultées : ', p.src.flatMap((x, i) => [i ? ', ' : null, h('a', { href: x.u, target: '_blank', rel: 'noopener noreferrer' }, x.t)]).filter(Boolean), '. Nos textes et nos exemples sont originaux.') : null);
  }

  // -------------------------------------------------------------- the game
  const mute = new Set(); // expressions nobody says in our recordings: never asked by ear
  const findMute = (list) => list.filter((t) => /\s/.test(t.en)).forEach((t) => hasSentence(t.en).then((yes) => { if (!yes) mute.add(t); }));
  function game(p) {
    const list = words(p);
    // One short sentence at a time: long ones make a tedious puzzle.
    const short = shuffle(p.say.filter((x) => x.en.split(' ').length <= 9 && !/[.?!] /.test(x.en))).slice(0, get('round') < 10 ? 1 : 3);
    const terms = freshFirst(list, 'terms', p.id).slice(0, get('round') - short.length);
    const kinds = shuffle(terms.map((t, i) => (mute.has(t) && i % 4 === 1 ? 'fr' : ['gap', 'ear', 'fr', 'gap'][i % 4])));
    const qs = shuffle([...terms.map((t, i) => ({ t, k: kinds[i] })), ...short.map((x) => ({ x, k: 'order' }))]);
    const box = h('section', { class: 'card quiz' });
    let i = 0;
    let good = 0;
    show(h('div', { class: 'gtop' }, btn('link-btn', '← Stop', () => { pack(p); top(); }), h('strong', {}, `${p.icon} ${p.title}`), h('span', {})), box);

    const others = (t, get1) => {
      const seen = new Set([get1(t).toLowerCase()]);
      const same = shuffle(list.filter((o) => o !== t && o.fr !== t.fr));
      return same.filter((o) => { const v = get1(o).toLowerCase(); if (seen.has(v)) return false; seen.add(v); return true; }).slice(0, 3);
    };
    const step = () => {
      if (i >= qs.length) { finish(); return; }
      const q = qs[i];
      const after = h('div', { class: 'gafter', hidden: true, 'aria-live': 'polite' });
      const count = h('p', { class: 'note' }, `${i + 1} / ${qs.length}`);
      const end = (ok, ...more) => {
        if (q.t) markSeen('terms', p.id, q.t.id);
        if (ok) good++; else if (q.t) addReview('terms', `${p.id}.${q.t.id}`);
        after.replaceChildren(...[h('p', { class: ok ? 'good' : 'bad' }, ok ? 'Right!' : 'Not quite.'), ...more.filter(Boolean),
          h('div', { class: 'row' }, btn('primary', i + 1 < qs.length ? 'Next →' : 'Finish', () => { i++; step(); }))]);
        after.hidden = false;
        after.querySelector('.primary').focus({ preventScroll: true });
        after.scrollIntoView({ block: 'nearest' });
      };
      if (q.k === 'order') { box.replaceChildren(count, ...order(q.x, end), after); return; }
      const { t, k } = q;
      const label = k === 'ear' ? (o) => o.fr : k === 'gap' ? form : (o) => o.en;
      const options = shuffle([t, ...others(t, label)]);
      const buttons = options.map((o) => {
        const b = btn('opt', label(o), () => {
          buttons.forEach((x, n) => { x.disabled = true; if (options[n] === t) x.classList.add('right'); });
          if (o !== t) b.classList.add('wrong');
          end(o === t, h('p', { lang: 'en' }, h('b', {}, t.en), ' ', flag(t)), h('p', {}, t.fr), h('p', { lang: 'en' }, bold(t), ' ', sayButton(t.ex)), h('p', { class: 'note' }, t.exfr), t.note ? h('p', { class: 'note' }, t.note) : null);
        });
        if (k !== 'ear') b.lang = 'en';
        return b;
      });
      const play = k === 'ear' ? h('button', { type: 'button', class: 'form-btn big-play' }, h('span', { class: 'mini-ic', 'aria-hidden': 'true' }), 'Listen') : null;
      play?.addEventListener('click', () => ctx.playWord(t.en, play, { quiet: true }));
      box.replaceChildren(...[count,
        h('p', { class: 'fq' }, { gap: 'Complete the sentence.', ear: /\s/.test(t.en) ? 'Listen to the sentence. Which of these is in it?' : 'Listen. What does it mean?', fr: 'How do you say it?' }[k]),
        k === 'gap' ? h('div', {}, h('p', { class: 'qsentence', lang: 'en' }, blank(t)), h('p', { class: 'note' }, t.fr, ' ', flag(t))) : k === 'fr' ? h('p', { class: 'qsentence' }, t.fr, ' ', flag(t)) : h('div', { class: 'row' }, play),
        h('div', { class: 'opts' }, buttons), after].filter(Boolean));
      if (play && get('autoplay')) setTimeout(() => { if (play.isConnected) play.click(); }, 150);
    };

    // A real-life sentence to rebuild from its words.
    const order = (x, end) => {
      const all = x.en.replace(/[.?!]$/, '').split(' ');
      const line = h('div', { class: 'gline', lang: 'en', 'aria-label': 'Your sentence' });
      const bank = h('div', { class: 'gbank', lang: 'en' });
      const placed = [];
      const check = btn('primary', 'Check', () => {
        for (const w of tiles) w.b.disabled = true;
        check.hidden = true;
        const ok = placed.map((w) => w.w).join(' ') === all.join(' ');
        line.classList.add(ok ? 'right' : 'wrong');
        end(ok, h('p', { lang: 'en' }, h('b', {}, x.en), ' ', sayButton(x.en)));
      });
      const paint = () => { line.replaceChildren(...placed.map((w) => w.b)); bank.replaceChildren(...tiles.filter((w) => !placed.includes(w)).map((w) => w.b)); check.disabled = placed.length !== tiles.length; };
      const tiles = shuffle(all.map((w) => ({ w })));
      for (const w of tiles) w.b = btn('gtile', w.w, () => { const at = placed.indexOf(w); if (at >= 0) placed.splice(at, 1); else placed.push(w); paint(); });
      paint();
      return [h('p', { class: 'fq' }, 'Say it in English: tap the words in order.'), h('p', { class: 'qsentence' }, x.fr), line, bank, h('div', { class: 'row' }, check)];
    };

    const finish = () => {
      const n = good >= qs.length ? 3 : good >= qs.length * 0.75 ? 2 : good >= qs.length * 0.5 ? 1 : 0;
      const pr = progress();
      pr.best[p.id] = Math.max(pr.best[p.id] || 0, n);
      save(pr);
      // All the words of the chosen country met: nothing is left here.
      if (list.every((t) => seenIn('terms', p.id).includes(t.id))) markSeen('terms', p.id, ...p.terms.map((t) => t.id));
      stepDone('terms', 1);
      const scene = data.scenes.find((s) => s.pack === p.id);
      box.replaceWith(h('div', { class: 'card gresult' }, h('div', { class: 'gbig' }, stars(n)), h('p', { class: 'big-score' }, `${good} / ${qs.length}`), h('p', {}, n === 3 ? 'Sans faute !' : 'Les mots manqués vous attendent dans Révisions.')),
        h('div', { class: 'row gmid' }, scene ? btn('primary', `${scene.icon} Jouer la scène →`, () => open('roleplay', scene.id)) : null, btn(scene ? 'ghost' : 'primary', 'Play again', () => { game(p); top(); }), btn('ghost', 'Tous les thèmes', () => { menu(); top(); })));
      top();
    };
    step();
  }

  // Chosen here or on the settings page.
  const onSetting = (e) => { if (e.detail.id !== 'country') return; where = e.detail.value; if (atMenu) menu(); };
  document.addEventListener('dl:setting', onSetting);
  const want = data.packs.find((p) => p.id === new URLSearchParams(location.search).get('l'));
  if (want) { if (words(want).length < 6) where = ''; pack(want); } else menu();
  return { stop: () => document.removeEventListener('dl:setting', onSetting) };
}

registerDeck({
  id: 'terms',
  title: 'Mots de la vie',
  load: async () => { const d = await load(); return new Map(d.packs.flatMap((p) => p.terms.map((t) => [`${p.id}.${t.id}`, { p, t }]))); },
  flash: ({ p, t }) => ({
    front: [h('p', { class: 'fq' }, `${p.icon} How do you say it?`), h('p', { class: 'qsentence' }, t.fr, ' ', flag(t))],
    back: [h('p', { class: 'fa', lang: 'en' }, h('b', {}, t.en), ' ', sayButton(t.en)), h('p', { lang: 'en' }, bold(t), ' ', sayButton(t.ex)), h('p', { class: 'note' }, t.exfr), t.note ? h('p', { class: 'note' }, t.note) : null].filter(Boolean),
  }),
});
