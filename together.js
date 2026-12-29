// "Ensemble": the screens. A pair or a circle, inside the app: who is there, the
// microphone, the messages, the invitation. The links themselves are in salon.js.
// Being tested: opened by its address (?m=ensemble), no menu leads here yet.
import { h } from './dom.js';
import { invitation, readInvitation, newSecret, identity, join, merge, plain, NAME_MAX, TEXT_MAX } from './salon.js';
import { sayButton } from './sentences.js';

const STORE = 'dl.ensemble.v1'; // { name, text, circles: { id: { k, name, seats, off: [ids] } } }
const TALKS = 'dl.ensemble.m.v1'; // { circle: [messages] }
const PENDING = 'dl.invite'; // an invitation being read, for one tab
const PAIR = 2;
const CIRCLE = 8;
const isObj = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
const read = (k) => { try { const p = JSON.parse(localStorage.getItem(k) || '{}'); return isObj(p) ? p : {}; } catch { return {}; } };
const save = (k, p) => { try { localStorage.setItem(k, JSON.stringify(p)); return true; } catch { return false; } };
const kept = () => { const p = read(STORE); return { name: plain(p.name, NAME_MAX), text: p.text === true, circles: isObj(p.circles) ? p.circles : {} }; };
const circles = () => Object.entries(kept().circles).filter(([, c]) => isObj(c) && readInvitation(`#${c.k}.${CIRCLE}`)).map(([id, c]) => ({ id, k: c.k, name: plain(c.name, 40) || 'Cercle', off: Array.isArray(c.off) ? c.off : [] }));
const btn = (cls, text, fn) => h('button', { type: 'button', class: cls, onclick: fn }, text);

// To get started when nobody knows what to say.
const IDEAS = ['What was the best thing you ate this week?', 'Describe your kitchen without saying the word "kitchen".', 'If you could wake up anywhere tomorrow, where would it be?', 'Tell me about a teacher you still remember.', 'What do you always forget to pack?', 'Convince me to visit your home town.', 'What did you want to be when you were ten?', 'Explain a French dish to someone who has never tasted it.', 'What small thing made you smile today?', 'Which film could you watch again and again, and why?', 'You are stuck in a lift together. Start talking.', 'What is something everyone likes, except you?'];

let room = null; // the one being used: { info, link, people, talk, stream, sounds, note }
let root = null;
let home = () => {};
const pill = h('button', { type: 'button', class: 'tgpill', hidden: true });

/** Invitations arrive after the #: read, then taken out of the address bar. */
function invited() {
  const inv = readInvitation(location.hash);
  try {
    if (inv) { sessionStorage.setItem(PENDING, JSON.stringify(inv)); history.replaceState({}, '', location.pathname + location.search); return inv; }
    return JSON.parse(sessionStorage.getItem(PENDING) || 'null');
  } catch { return inv; }
}
const forget = () => { try { sessionStorage.removeItem(PENDING); } catch { /* storage blocked */ } };

// ------------------------------------------------------------------- the home
function start() {
  const mine = circles();
  const make = (seats, name = '') => gate({ k: newSecret(), seats, name }, true);
  const cname = h('input', { type: 'text', class: 'gsearch', maxlength: '40', placeholder: 'Le nom du cercle', 'aria-label': 'Le nom du cercle', autocomplete: 'off' });
  const form = h('form', { class: 'row pword' }, cname, h('button', { type: 'submit', class: 'ghost' }, 'Créer'));
  form.addEventListener('submit', (e) => { e.preventDefault(); if (plain(cname.value, 40)) make(CIRCLE, plain(cname.value, 40)); else cname.focus(); });
  root.replaceChildren(h('h1', {}, 'Ensemble'), h('p', { class: 'tgtest' }, 'En test'),
    h('p', {}, 'Parlez anglais avec de vraies personnes, sans quitter Dites-le. Pas de compte : une invitation suffit.'),
    h('section', { class: 'card' }, h('h2', {}, 'À deux'), h('p', {}, 'Vous invitez quelqu’un, vous parlez. Rien n’est gardé après.'), btn('primary', 'Inviter quelqu’un', () => make(PAIR))),
    h('section', { class: 'card' }, h('h2', {}, 'Un cercle'), h('p', {}, `Un petit groupe qui se retrouve, jusqu’à ${CIRCLE} à la fois. Les messages restent sur l’appareil de chaque membre, et ceux qui étaient absents les reçoivent des autres.`),
      mine.length ? h('div', { class: 'tglist' }, mine.map((c) => btn('rpcard', c.name, () => gate({ k: c.k, seats: CIRCLE, name: c.name, id: c.id })))) : null, form));
}

/** Before going in: a first name, and what the others will see. */
function gate(info, first = false) {
  const p = kept();
  const name = h('input', { type: 'text', class: 'gsearch', id: 'tg-name', maxlength: String(NAME_MAX), value: p.name, autocomplete: 'nickname', placeholder: 'Un prénom ou un surnom' });
  const text = h('input', { type: 'checkbox', checked: p.text });
  const pair = info.seats === PAIR;
  const form = h('form', { class: 'card tggate' },
    h('h2', {}, first ? (pair ? 'À deux' : info.name) : info.id ? info.name : pair ? 'On vous invite à parler anglais' : `On vous invite dans le cercle « ${info.name || 'Cercle'} »`),
    h('label', { for: 'tg-name' }, 'Votre nom ici'), name,
    h('ul', { class: 'csum' },
      h('li', {}, h('b', {}, 'Direct et chiffré.'), ' Votre voix va d’un appareil à l’autre. Vos messages aussi, ou bien ils passent, scellés, par notre relais. Nous ne pouvons ni lire ni écouter, et nous ne gardons rien.'),
      h('li', {}, h('b', {}, 'L’autre peut voir votre adresse IP'), ', comme dans beaucoup d’appels sur internet.'),
      h('li', {}, h('b', {}, 'Le lien est la clé.'), ' Qui l’a peut entrer : donnez-le seulement à des gens que vous connaissez. Ils peuvent copier ce que vous écrivez.'),
      h('li', {}, 'Pendant le test, réservé aux plus de 18 ans.')),
    h('label', { class: 'tgcheck' }, text, h('span', {}, 'Écrire seulement : cache mon adresse IP, mais sans la voix')),
    h('div', { class: 'row' }, h('button', { type: 'submit', class: 'primary' }, 'J’ai plus de 18 ans, entrer'), btn('ghost', 'Non merci', () => { forget(); start(); })));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const n = plain(name.value, NAME_MAX);
    if (!n) { name.focus(); return; }
    save(STORE, { ...read(STORE), name: n, text: text.checked });
    enter(info, n, !text.checked);
  });
  root.replaceChildren(h('h1', {}, 'Ensemble'), h('p', { class: 'tgtest' }, 'En test'), form);
}

// ------------------------------------------------------------------- the room
async function enter(info, name, direct) {
  leave();
  forget();
  const here = room = { info, people: [], talk: [], sounds: new Map(), state: 'wait', direct };
  if (info.seats > PAIR && !info.id) {
    // Already a member? The same key means the same circle.
    const known = circles().find((c) => c.k === info.k);
    info.id = known?.id || `c${Date.now().toString(36)}`;
    if (!known) { const p = read(STORE); save(STORE, { ...p, circles: { ...(isObj(p.circles) ? p.circles : {}), [info.id]: { k: info.k, name: info.name || 'Cercle', off: [] } } }); }
  }
  if (info.id) here.talk = Array.isArray(read(TALKS)[info.id]) ? read(TALKS)[info.id].filter((m) => isObj(m) && typeof m.x === 'string') : [];
  paint();
  let me;
  try { me = await identity(); } catch { if (room === here) { here.note = 'Votre navigateur bloque le stockage : « Ensemble » en a besoin pour savoir qui vous êtes.'; paint(); } return; }
  if (room !== here) return;
  here.me = me.id;
  const link = await join({ k: info.k, seats: info.seats, name, me, direct, history: () => here.talk, on: {
    people: (l) => { here.people = l; people(); },
    state: (s) => { here.state = s; people(); },
    message: (m) => {
      if (here.talk.some((x) => x.i === m.i)) return;
      here.talk = merge(here.talk, [m]);
      if (info.id) save(TALKS, { ...read(TALKS), [info.id]: here.talk });
      talk();
    },
    voice: (seat, stream) => {
      here.sounds.get(seat)?.remove();
      here.sounds.delete(seat);
      if (!stream) return;
      const a = h('audio', { autoplay: true });
      a.srcObject = stream;
      here.sounds.set(seat, a);
      document.body.append(a); // it goes on in the other screens
      hush();
      a.play().catch(() => { here.note = 'Touchez l’écran pour entendre les autres.'; people(); document.addEventListener('click', () => { a.play().then(() => { here.note = ''; people(); }).catch(() => {}); }, { once: true }); });
    },
  } });
  if (room !== here) { link.leave(); return; }
  here.link = link;
  paint();
}
export function leave() {
  if (!room) return;
  room.link?.leave();
  room.stream?.getTracks().forEach((t) => t.stop());
  for (const a of room.sounds.values()) a.remove();
  room = null;
  pill.hidden = true;
}
const off = () => (room?.info.id ? circles().find((c) => c.id === room.info.id)?.off || [] : room?.off || []);
/** Someone put aside is neither read nor heard, on this device only. */
function setAside(id, yes) {
  const l = yes ? [...off(), id] : off().filter((x) => x !== id);
  if (room.info.id) { const p = read(STORE); if (p.circles?.[room.info.id]) { p.circles[room.info.id].off = l; save(STORE, p); } } else room.off = l;
  hush(); people(); talk();
}
function hush() { for (const [seat, a] of room.sounds) a.muted = off().includes(room.people.find((p) => p.seat === seat)?.id); }

const parts = {}; // the pieces of the room's screen that change
function people() {
  const r = room;
  if (!r) return;
  hush();
  const others = r.people;
  const where = { wait: 'Connexion…', open: others.length ? '' : r.info.seats === PAIR ? 'En attente de l’autre personne.' : 'Personne d’autre pour l’instant.', lost: 'Connexion perdue, on réessaie…', full: 'La place est déjà prise. Demandez une nouvelle invitation.' }[r.state];
  if (parts.who?.isConnected) {
    parts.who.replaceChildren(...others.map((p) => {
      const aside = off().includes(p.id);
      const b = btn('tgwho', null, () => setAside(p.id, !off().includes(p.id)));
      b.append(h('span', { class: `tgdot ${p.how}` }), h('b', {}, p.name), p.mic && !aside ? h('span', { 'aria-hidden': 'true' }, '🎙') : '', h('small', {}, aside ? 'mis de côté' : p.how === 'direct' ? 'en direct' : 'par écrit'));
      b.title = aside ? `Entendre et lire ${p.name} de nouveau` : `Ne plus entendre ni lire ${p.name}`;
      b.setAttribute('aria-label', `${p.name}. ${b.title}`);
      return b;
    }));
    parts.state.textContent = [where, r.note].filter(Boolean).join(' ');
    const voices = others.some((p) => p.how === 'direct');
    parts.mic.hidden = !r.direct;
    parts.mic.disabled = !voices && !r.stream;
    parts.mic.textContent = r.stream ? '🎙 Couper mon micro' : '🎙 Activer mon micro';
    parts.mic.setAttribute('aria-pressed', String(Boolean(r.stream)));
    if (others.length && !r.met) { r.met = true; parts.invite.open = false; } // room for the talk
    parts.invite.hidden = r.state === 'full' || (r.info.seats === PAIR && others.length > 0);
  }
  pill.hidden = !root || !root.hidden || r.state === 'full';
  pill.replaceChildren(h('span', { class: `tgdot ${others.some((p) => p.how === 'direct') ? 'direct' : 'relay'}` }), others.length ? `Avec ${others.map((p) => p.name).join(', ')}` : 'Ensemble', ' · revenir');
}
function talk() {
  const r = room;
  if (!r || !parts.log?.isConnected) return;
  const aside = off();
  const low = parts.log.scrollHeight - parts.log.scrollTop - parts.log.clientHeight < 80;
  parts.log.replaceChildren(...r.talk.filter((m) => !aside.includes(m.by)).map((m) => h('div', { class: `tgmsg${m.by === r.me ? ' me' : ''}` }, h('small', {}, m.by === r.me ? 'Vous' : m.n, ' · ', new Date(m.t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })), h('p', {}, m.x, m.by === r.me ? null : sayButton(m.x)))));
  if (low) parts.log.scrollTop = parts.log.scrollHeight;
}
async function toggleMic() {
  const r = room;
  if (r.stream) { r.stream.getTracks().forEach((t) => t.stop()); r.stream = null; await r.link.mic(null); people(); return; }
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    if (room !== r) { s.getTracks().forEach((t) => t.stop()); return; }
    r.stream = s; r.note = '';
    await r.link.mic(s.getAudioTracks()[0]);
  } catch { r.note = 'Le micro ne répond pas. Autorisez-le, ou ouvrez Dites-le dans votre navigateur : celui de Telegram ne le permet pas toujours.'; }
  people();
}
function inviteCard(r) {
  const link = `${location.origin}${location.pathname}?m=ensemble${invitation(r.info)}`;
  const words = r.info.seats === PAIR ? 'Shall we practise our English? I’m on Dites-le: tap to join me.' : `Join our English circle “${r.info.name}” on Dites-le.`;
  const done = h('span', { class: 'note', role: 'status' });
  return h('details', { class: 'card tginvite', open: !r.talk.length }, h('summary', {}, 'Inviter'),
    h('div', { class: 'row' },
      h('a', { class: 'primary tgbtn', target: '_blank', rel: 'noopener noreferrer', href: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(words)}` }, 'Telegram'),
      navigator.share ? btn('ghost', 'Autre app', () => navigator.share({ title: 'Dites-le', text: words, url: link }).catch(() => {})) : null,
      btn('ghost', 'Copier le lien', async () => { try { await navigator.clipboard.writeText(link); done.textContent = 'Lien copié.'; } catch { done.replaceChildren(h('input', { class: 'gsearch', readonly: true, value: link, 'aria-label': 'Le lien' })); } })), done,
    h('p', { class: 'note' }, 'Gardez cette page ouverte : l’autre personne vous y retrouve.'));
}
function paint() {
  const r = room;
  if (!r || !root) return;
  parts.who = h('div', { class: 'tgpeople' });
  parts.state = h('p', { class: 'note', role: 'status' });
  parts.mic = btn('primary tgmic', '', toggleMic);
  parts.log = h('div', { class: 'tglog', role: 'log', 'aria-label': 'Messages' });
  parts.invite = inviteCard(r);
  const box = h('input', { type: 'text', class: 'gsearch', maxlength: String(TEXT_MAX), placeholder: 'Write in English…', 'aria-label': 'Votre message', autocomplete: 'off', lang: 'en' });
  const send = (t) => { if (plain(t, TEXT_MAX) && r.link) r.link.say(t); };
  const form = h('form', { class: 'row pword' }, box, h('button', { type: 'submit', class: 'ghost' }, 'Envoyer'));
  form.addEventListener('submit', (e) => { e.preventDefault(); send(box.value); box.value = ''; });
  let sure = false;
  const out = btn('ghost small', r.info.id ? 'Quitter ce cercle' : 'Terminer', () => {
    if (r.info.id && !sure) { sure = true; out.textContent = 'Quitter et effacer ses messages ?'; return; }
    if (r.info.id) {
      const p = read(STORE); if (isObj(p.circles)) delete p.circles[r.info.id]; save(STORE, p);
      const t = read(TALKS); delete t[r.info.id]; save(TALKS, t);
    }
    leave(); start();
  });
  root.replaceChildren(
    h('div', { class: 'gtop' }, btn('link-btn', '← Ensemble', () => { leave(); start(); }), out),
    h('h1', {}, r.info.seats === PAIR ? 'À deux' : r.info.name || 'Cercle'), parts.who, parts.state,
    h('div', { class: 'row' }, parts.mic, btn('ghost', '🎲 Un sujet', () => send(IDEAS[Math.floor(Math.random() * IDEAS.length)]))),
    parts.invite, parts.log, form);
  people();
  talk();
  parts.log.scrollTop = parts.log.scrollHeight;
}

/** The screen; go: back to it, from the little reminder shown elsewhere. */
export function mountTogether(el, { go }) {
  root = el;
  home = go;
  if (!pill.isConnected) { pill.addEventListener('click', () => home()); document.body.append(pill); }
  const inv = invited();
  if (inv && inv.k !== room?.info.k) { gate(inv); return; }
  if (room) paint(); else start();
}
/** Called at each change of screen. */
export const awayFromTogether = () => { if (room) people(); };
addEventListener('hashchange', () => { if (root && !root.hidden && readInvitation(location.hash)) mountTogether(root, { go: home }); });
