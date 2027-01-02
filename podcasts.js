// Atelier · Podcasts: a shelf of shows (BBC and a few others) by level and theme.
// Nothing of theirs is copied here: only names and our own descriptions.
// The sound, the pictures and the texts stay in Apple's official player, made
// to be placed on other sites; it streams from the publisher, who counts each play.
// The list of recent episodes (titles and dates) comes from Apple's directory.
import { h, placeUrl, stepDone } from './dom.js';
import { markSeen } from './seen.js';
import { fold } from './bank.js';
import { openPlayer, playing, updateQueue } from './player.js';

const STORE = 'dl.podcasts.v1';
const LEVELS = ['Pour apprendre', 'Intermédiaire', 'Comme un natif'];
const PLAYER = 'https://embed.podcasts.apple.com/gb/podcast/id';
const PAGE = 'https://podcasts.apple.com/gb/podcast/id';
let loading = null;
const load = () => { loading ||= fetch('podcasts.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).catch((e) => { loading = null; throw e; }); return loading; };
const isObj = (v) => v && typeof v === 'object';
const kept = () => { try { const p = JSON.parse(localStorage.getItem(STORE) || '{}'); return { fav: isObj(p.fav) ? p.fav : {}, last: typeof p.last === 'string' ? p.last : '', lists: isObj(p.lists) ? p.lists : {} }; } catch { return { fav: {}, last: '', lists: {} }; } };
const save = (p) => { try { localStorage.setItem(STORE, JSON.stringify(p)); } catch { /* private mode */ } };
// The show listened to last comes back on the home page.
globalThis.document?.addEventListener?.('dl:player', () => { const id = playing()?.split('/')[0]; const p = kept(); if (id && p.last !== id) save({ ...p, last: id }); });
const btn = (cls, t, fn) => h('button', { type: 'button', class: cls, onclick: fn }, t);

/** Our name first when we gave one, always with the real one. */
const title = (s) => (s.nick ? [h('strong', {}, s.nick), h('span', { class: 'preal', lang: 'en' }, s.name)] : [h('strong', { lang: 'en' }, s.name)]);

/** Apple's answer → the episodes already out: [{ id, title, day, min }]. */
export function episodesOf(answer, now = Date.now()) {
  return (Array.isArray(answer?.results) ? answer.results : [])
    .filter((e) => e?.wrapperType === 'podcastEpisode' && Number.isInteger(e.trackId) && typeof e.trackName === 'string' && Date.parse(e.releaseDate) <= now)
    .map((e) => ({ id: e.trackId, title: e.trackName.slice(0, 200), day: new Date(e.releaseDate), min: Math.round((Number(e.trackTimeMillis) || 0) / 60000) }));
}
async function episodes(id) {
  const r = await fetch(`https://itunes.apple.com/lookup?id=${id}&country=gb&media=podcast&entity=podcastEpisode&limit=30`, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(String(r.status));
  return episodesOf(await r.json());
}

// ---------------------------------------------------------------- playlists
// Kept with the favourites: { id: { n: name, e: ['show/episode|title', …] } }.
// Text only, so that two phones' lists merge well in a backup.
const EP = /^(\d{1,12})\/(\d{1,15})\|(.{1,200})$/;
const NAME_MAX = 40;
const entry = (s, e) => `${s.id}/${e.id}|${e.title}`;
export const episodeOf = (text) => { const m = EP.exec(String(text)); return m ? { show: m[1], id: m[2], title: m[3] } : null; };
/** The learner's lists, whatever the record holds: [{ id, name, eps: [text] }]. */
export const playlistsOf = (lists) => Object.entries(isObj(lists) ? lists : {}).filter(([id, l]) => /^p[a-z0-9]{1,20}$/.test(id) && isObj(l))
  .map(([id, l]) => ({ id, name: String(l.n || 'Ma playlist').slice(0, NAME_MAX), eps: (Array.isArray(l.e) ? l.e : []).filter((x) => episodeOf(x)) }));
const playlists = () => playlistsOf(kept().lists);
function savePlaylist(id, name, eps) {
  const p = kept();
  if (eps === null) delete p.lists[id]; else p.lists[id] = { n: name.trim().slice(0, NAME_MAX) || 'Ma playlist', e: eps };
  save(p);
}
const newId = () => `p${Date.now().toString(36)}`;
/** What the player needs to go through a list. */
const itemsOf = (eps, names) => eps.map(episodeOf).filter(Boolean).map((e) => ({ id: `${e.show}/${e.id}`, src: `${PLAYER}${e.show}?i=${e.id}`, title: e.title, show: names.get(e.show) || 'Podcast' }));

/** « Ajouter à une playlist »: a tick for each list, and a new one if needed. */
function askPlaylist(text, names, done) {
  const box = h('div', { class: 'pllist' });
  const refresh = (l) => updateQueue(l.id, itemsOf(l.eps, names));
  const paint = () => box.replaceChildren(...playlists().map((l) => {
    const c = h('input', { type: 'checkbox', checked: l.eps.includes(text) });
    c.addEventListener('change', () => { savePlaylist(l.id, l.name, c.checked ? [...l.eps, text] : l.eps.filter((x) => x !== text)); refresh(playlists().find((x) => x.id === l.id)); paint(); });
    return h('label', {}, c, h('span', {}, l.name), h('small', {}, String(l.eps.length)));
  }));
  paint();
  const name = h('input', { type: 'text', class: 'gsearch', maxlength: String(NAME_MAX), placeholder: 'Nouvelle playlist', 'aria-label': 'Nom de la nouvelle playlist', autocomplete: 'off' });
  if (!playlists().length) name.value = 'Ma playlist';
  const form = h('form', { class: 'row pword' }, name, h('button', { type: 'submit', class: 'primary' }, 'Créer'));
  form.addEventListener('submit', (e) => { e.preventDefault(); if (!name.value.trim()) return; savePlaylist(newId(), name.value, [text]); name.value = ''; paint(); });
  const d = h('dialog', { class: 'pldlg', 'aria-label': 'Ajouter à une playlist' }, h('h2', {}, 'Ajouter à une playlist'), h('p', { class: 'note', lang: 'en' }, episodeOf(text).title), box, form,
    h('div', { class: 'row' }, btn('ghost', 'Terminé', () => d.close())));
  d.addEventListener('close', () => { d.remove(); done(); });
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  document.body.append(d);
  d.showModal();
}

/** On the home page: straight to the shelf, or to a show already chosen. */
const FIRST = ['262026947', '1460036160', '1514880062'];
export function podcastCard() {
  const open = (id) => document.dispatchEvent(new CustomEvent('dl:lesson', { detail: { sub: 'podcasts', id } }));
  const chips = h('div', { class: 'chips' });
  const el = h('section', { class: 'card podcard' }, h('h2', {}, 'Podcasts'), h('p', { class: 'note' }, 'Juste écouter : de vraies voix, et l’app continue de marcher à côté.'), chips,
    h('div', { class: 'row' }, btn('primary', '▶\uFE0E Écouter un podcast', () => open(''))));
  const paint = () => load().then((d) => {
    const all = new Map(d.groups.flatMap((g) => g.shows).map((s) => [s.id, s]));
    const { fav, last } = kept();
    // These three never move or leave; the learner's own come after them.
    const ids = [...new Set([...FIRST, last, ...Object.keys(fav)])].filter((id) => all.has(id)).slice(0, 7);
    chips.replaceChildren(...ids.map((id) => btn('', all.get(id).nick || all.get(id).name, () => open(id))));
  }).catch(() => {});
  paint();
  document.addEventListener('dl:player', () => { if (el.isConnected) paint(); });
  return el;
}

export async function mountPodcasts(root, ctx) {
  const top = () => window.scrollTo({ top: 0 });
  const show = (...kids) => root.replaceChildren(h('div', { class: 'vhead' }, ctx.header()), ...kids.flat().filter(Boolean));
  const setUrl = (id) => placeUrl(root, `?m=atelier&s=podcasts${id ? `&l=${id}` : ''}`);
  show(h('p', { class: 'note' }, 'Chargement…'));
  let data;
  try { data = await load(); } catch {
    show(h('p', {}, 'La liste n’a pas pu être chargée.'), h('div', { class: 'row' }, btn('primary', 'Réessayer', () => mountPodcasts(root, ctx))));
    return;
  }
  const all = data.groups.flatMap((g) => g.shows);
  const names = new Map(all.map((s) => [s.id, s.nick || s.name]));
  let level = 0;
  let q = '';

  // The episode being played, in its list.
  const mark = () => { for (const b of root.querySelectorAll('.pep')) b.setAttribute('aria-pressed', String(b.dataset.ep === playing())); };
  document.addEventListener('dl:player', mark);

  function menu() {
    setUrl(null);
    const list = h('div', {});
    const card = (s) => {
      const b = btn('rpcard', null, () => { listen(s); top(); });
      b.append(h('span', {}, ...title(s), h('span', { class: 'note' }, s.about), h('span', { class: `plv l${s.level}` }, LEVELS[s.level - 1])), kept().fav[s.id] ? h('span', { class: 'pfav', role: 'img', 'aria-label': 'Favori' }, '♥\uFE0E') : '');
      return b;
    };
    const paint = () => {
      const ok = (s) => (!level || s.level === level) && (!q || fold(`${s.name} ${s.nick || ''} ${s.about}`).includes(q));
      const fav = all.filter((s) => kept().fav[s.id] && ok(s));
      const groups = [...(fav.length ? [{ title: 'Mes favoris', shows: fav }] : []), ...data.groups].map((g) => [g.title, g.shows.filter(ok)]).filter(([, l]) => l.length);
      list.replaceChildren(...(groups.length ? groups.flatMap(([t, l]) => [h('h3', {}, t), h('div', { class: 'rpgrid' }, l.map(card))]) : [h('p', { class: 'note' }, 'Aucune émission ne correspond.')]));
    };
    const segs = [0, 1, 2, 3].map((n) => { const b = btn('seg', n ? LEVELS[n - 1] : 'Tout', () => { level = n; segs.forEach((x, i) => x.setAttribute('aria-pressed', String(i === n))); paint(); }); b.setAttribute('aria-pressed', String(level === n)); return b; });
    const search = h('input', { type: 'search', class: 'gsearch', placeholder: 'Un nom, un sujet…', 'aria-label': 'Chercher une émission', autocomplete: 'off', value: q });
    search.addEventListener('input', () => { q = fold(search.value.trim()); paint(); });
    paint();
    const mine = playlists();
    const own = h('section', { class: 'plmine' }, h('h3', {}, 'Mes playlists'), mine.length
      ? h('div', { class: 'rpgrid' }, mine.map((l) => { const b = btn('rpcard', null, () => { playlist(l.id); top(); }); b.append(h('span', {}, h('strong', {}, l.name), h('span', { class: 'note' }, `${l.eps.length} épisode${l.eps.length > 1 ? 's' : ''}`))); return b; }))
      : h('p', { class: 'note' }, 'Ouvrez une émission, puis touchez + à côté d’un épisode : votre première playlist se crée là.'));
    show(h('p', {}, 'De vraies voix, surtout celles de la BBC, choisies par niveau. Commencez court, réécoutez, puis montez d’un cran.'),
      h('div', { class: 'segs', role: 'group', 'aria-label': 'Niveau' }, segs), search, own, list,
      h('p', { class: 'note acredits' }, `${data.count} émissions. Les émissions, leurs noms et leurs images appartiennent à la BBC ou à l’auteur indiqué sur leur page. Dites-le ne copie, n’enregistre et ne transcrit rien : l’écoute se fait dans le lecteur officiel d’Apple Podcasts. Dites-le n’est lié ni à la BBC, ni à Apple, ni aux auteurs, et ne partage pas forcément leurs opinions. Nos descriptions sont originales.`));
  }

  function listen(s) {
    setUrl(s.id);
    const real = s.nick || s.name;
    let queue = null; // the episodes of the list below, for « suivant »
    const play = (e) => { tried(); openPlayer(e ? { id: `${s.id}/${e.id}`, src: `${PLAYER}${s.id}?i=${e.id}`, title: e.title, show: real } : { id: s.id, src: `${PLAYER}${s.id}`, title: s.name, show: 'Dernier épisode' }, queue); };
    /** Two minutes with the show in the player: it has been tried. */
    const tried = () => setTimeout(() => { if (playing()?.split('/')[0] === s.id) { markSeen('podcasts', s.id, 'done'); stepDone('podcasts'); } }, 120_000);
    let latest = null; // without the list, Apple's player still has the last one
    const start = btn('primary', '▶\uFE0E Dernier épisode', () => play(latest));
    const on = () => Boolean(kept().fav[s.id]);
    const fav = btn('ghost small', '', () => { const p = kept(); if (p.fav[s.id]) delete p.fav[s.id]; else p.fav[s.id] = 1; save(p); name(); });
    const name = () => { fav.textContent = on() ? '♥\uFE0E Favori' : '♡\uFE0E Favori'; fav.setAttribute('aria-pressed', String(on())); };
    name();
    const list = h('div', { class: 'peps' }, h('p', { class: 'note' }, 'Les épisodes arrivent…'));
    episodes(s.id).then((l) => {
      if (!l.length) throw new Error('none');
      queue = { id: s.id, items: itemsOf(l.map((e) => entry(s, e)), names) };
      const buttons = l.map((e) => {
        const b = btn('pep', null, () => play(e));
        b.dataset.ep = `${s.id}/${e.id}`;
        b.append(h('strong', { lang: 'en' }, e.title), h('span', { class: 'note' }, [e.day.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }), e.min ? `${e.min} min` : ''].filter(Boolean).join(' · ')));
        const text = entry(s, e);
        const add = btn('pladd', '+', () => askPlaylist(text, names, tick));
        const tick = () => { const on = playlists().some((x) => x.eps.includes(text)); add.textContent = on ? '✓' : '+'; add.setAttribute('aria-label', `${on ? 'Dans une playlist' : 'Ajouter à une playlist'} : ${e.title}`); };
        tick();
        return h('div', { class: 'peprow' }, b, add);
      });
      [latest] = l;
      list.replaceChildren(...buttons);
      mark();
    }).catch(() => list.replaceChildren(h('p', { class: 'note' }, 'La liste des épisodes n’est pas disponible. Le bouton ci-dessus lance le dernier.')));
    const word = h('input', { type: 'text', class: 'gsearch', id: 'pod-word', lang: 'en', autocomplete: 'off', autocapitalize: 'off', maxlength: '48', placeholder: 'Ex. : awkward' });
    const look = h('form', { class: 'row pword' }, word, h('button', { type: 'submit', class: 'ghost' }, 'Chercher'));
    look.addEventListener('submit', (e) => { e.preventDefault(); const w = word.value.trim(); if (ctx.canOpen(w)) ctx.openWord(w); });
    show(h('div', { class: 'gtop' }, btn('link-btn', '← Les émissions', () => { menu(); top(); }), fav),
      h('h2', s.nick ? {} : { lang: 'en' }, s.nick || s.name), s.nick ? h('p', { class: 'preal', lang: 'en' }, s.name) : null, h('p', {}, s.about, ' ', h('span', { class: `plv l${s.level}` }, LEVELS[s.level - 1])),
      h('div', { class: 'row' }, start), h('p', { class: 'note' }, 'Le lecteur reste en bas de l’écran : cherchez un mot ou changez de page, l’écoute continue. ⏮\uFE0E et ⏭\uFE0E passent d’un épisode à l’autre ; touchez ensuite ▶\uFE0E dans le lecteur.'),
      h('details', { class: 'treal' }, h('summary', {}, 'Comment bien écouter ?'), h('ol', { class: 'phow' },
        h('li', {}, 'Une première fois sans pause : de quoi parle-t-on, et qui parle ?'),
        h('li', {}, 'Une deuxième fois par morceaux de trente secondes : notez trois mots, même mal écrits.'),
        h('li', {}, 'Puis résumez l’épisode à voix haute, en anglais, en trois phrases.'))),
      h('label', { for: 'pod-word' }, h('b', {}, 'Un mot vous a échappé ?')), look,
      h('h3', {}, 'Episodes'), list,
      h('p', { class: 'note acredits' }, `© ${s.by}. Écoute dans le lecteur officiel d’Apple Podcasts, qui voit votre adresse IP, comme l’éditeur de l’émission. `, h('a', { href: `${PAGE}${s.id}`, target: '_blank', rel: 'noopener noreferrer' }, 'Ouvrir dans Apple Podcasts'), '.'));
  }
  /** A playlist: play it all, change the order, the name. */
  function playlist(id) {
    const l = playlists().find((x) => x.id === id);
    if (!l) { menu(); return; }
    setUrl(id);
    const queue = () => ({ id, items: itemsOf(l.eps, names) });
    const keep = () => { savePlaylist(id, l.name, l.eps); updateQueue(id, queue().items); paint(); };
    const list = h('div', { class: 'peps' });
    const start = btn('primary', '▶\uFE0E Écouter la playlist', () => openPlayer(queue().items[0], queue()));
    const move = (i, n) => { const [x] = l.eps.splice(i, 1); l.eps.splice(i + n, 0, x); keep(); list.children[i + n]?.querySelector(n < 0 ? '.plup' : '.pldown')?.focus(); };
    const paint = () => {
      start.disabled = !l.eps.length;
      list.replaceChildren(...(l.eps.length ? queue().items.map((e, i) => {
        const b = btn('pep', null, () => openPlayer(e, queue()));
        b.dataset.ep = e.id;
        b.append(h('strong', { lang: 'en' }, e.title), h('span', { class: 'note' }, e.show));
        const tool = (cls, sign, what, off, fn) => { const t = btn(`pladd ${cls}`, sign, fn); t.disabled = off; t.setAttribute('aria-label', `${what} : ${e.title}`); return t; };
        return h('div', { class: 'peprow' }, b, h('div', { class: 'pltools' },
          tool('plup', '↑', 'Monter', i === 0, () => move(i, -1)), tool('pldown', '↓', 'Descendre', i === l.eps.length - 1, () => move(i, 1)), tool('plout', '✕', 'Retirer', false, () => { l.eps.splice(i, 1); keep(); })));
      }) : [h('p', { class: 'note' }, 'Cette playlist est vide. Ouvrez une émission et touchez + à côté d’un épisode.')]));
      mark();
    };
    const name = h('input', { type: 'text', class: 'gsearch', maxlength: String(NAME_MAX), 'aria-label': 'Nom de la playlist', autocomplete: 'off', value: l.name });
    name.addEventListener('change', () => { l.name = name.value.trim() || l.name; name.value = l.name; savePlaylist(id, l.name, l.eps); });
    let sure = false;
    const gone = btn('ghost small', 'Supprimer', () => { if (!sure) { sure = true; gone.textContent = 'Supprimer pour de bon ?'; return; } savePlaylist(id, '', null); menu(); top(); });
    paint();
    show(h('div', { class: 'gtop' }, btn('link-btn', '← Les émissions', () => { menu(); top(); }), gone), name,
      h('div', { class: 'row' }, start), h('p', { class: 'note' }, 'Dans le lecteur, ⏮\uFE0E et ⏭\uFE0E passent d’un épisode à l’autre ; touchez ensuite ▶\uFE0E. La playlist reste sur cet appareil et dans vos sauvegardes.'), list);
  }
  const wantList = playlists().find((l) => l.id === new URLSearchParams(location.search).get('l'));
  const want = all.find((s) => s.id === new URLSearchParams(location.search).get('l'));
  if (wantList) playlist(wantList.id); else if (want) listen(want); else menu();
  return { stop: () => document.removeEventListener('dl:player', mark) };
}
