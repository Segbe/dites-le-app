// Atelier · Shadowing: listen to a real person, say it the same way right
// after, compare. Sentences come live from Tatoeba (recorded by volunteers,
// with French translations), by theme. Your voice never leaves the device.
import { h } from './dom.js';
import { api } from './api.js';
import { playUrl, stopAudio, isSlow, setSlow } from './audio.js';
import { loadSentences } from './sentences.js';
import { sayIt } from './sayit.js';

let themes = null;
const state = { theme: null, list: null, i: 0, hide: false };
let myUrl = null;
let recorder = null;

async function loadThemes() {
  if (themes) return themes;
  const r = await fetch('shadowing.json');
  if (!r.ok) throw new Error(String(r.status));
  themes = (await r.json()).themes;
  return themes;
}

function recorderButtons(sentence) {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    return h('p', { class: 'note' }, 'Votre navigateur ne permet pas d’enregistrer : répétez à voix haute juste après la voix.');
  }
  const mine = h('button', { type: 'button', class: 'ghost', disabled: !myUrl }, 'Ma voix');
  const both = h('button', { type: 'button', class: 'ghost', disabled: !myUrl }, 'L’original puis moi');
  const rec = h('button', { type: 'button', class: 'recbtn', 'aria-label': 'M’enregistrer' }, h('span', { class: 'dot', 'aria-hidden': 'true' }), 'M’enregistrer');
  const hint = h('p', { class: 'note', 'aria-live': 'polite' });
  mine.addEventListener('click', () => myUrl && playUrl(myUrl, mine));
  both.addEventListener('click', async () => {
    if (!myUrl) return;
    await playOriginal(both, true);
    playUrl(myUrl, both);
  });
  rec.addEventListener('click', async () => {
    if (recorder?.state === 'recording') { recorder.stop(); return; }
    stopAudio();
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch {
      hint.textContent = 'Micro refusé : autorisez-le dans les réglages du navigateur.';
      return;
    }
    const chunks = [];
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      if (myUrl) URL.revokeObjectURL(myUrl);
      myUrl = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType }));
      rec.classList.remove('on');
      rec.lastChild.textContent = 'Recommencer';
      mine.disabled = both.disabled = false;
      hint.textContent = 'Écoutez-vous, puis comparez avec l’original.';
      playUrl(myUrl, mine);
    };
    recorder.start();
    rec.classList.add('on');
    rec.lastChild.textContent = 'Stop';
    hint.textContent = 'Parlez… (arrêt automatique)';
    // Long enough for the sentence said slowly, never more than 10 s.
    const ms = Math.min(10000, 2500 + sentence.split(/\s+/).length * 450);
    setTimeout(() => recorder?.state === 'recording' && recorder.stop(), ms);
  });
  return [h('div', { class: 'row recrow' }, rec, mine, both), hint];
}

let current = null;
function playOriginal(btn, wait = false) {
  if (!current) return null;
  const p = playUrl(api.sentenceSources(current), btn);
  if (!wait) return p;
  // Resolve when the recording ends (playUrl returns once it starts).
  return new Promise((resolve) => {
    const check = () => (btn.classList.contains('on') ? setTimeout(check, 150) : resolve());
    setTimeout(check, 400);
  });
}

function player(root, ctx, render) {
  const s = state.list[state.i];
  current = s;
  if (myUrl) { URL.revokeObjectURL(myUrl); myUrl = null; }
  const play = h('button', { type: 'button', class: 'play bigplay' }, h('span', { class: 'ic', 'aria-hidden': 'true' }), 'Écouter');
  play.addEventListener('click', () => playOriginal(play));
  const slow = h('button', { type: 'button', class: 'ghost small', 'aria-pressed': String(isSlow()) }, 'Ralenti');
  slow.addEventListener('click', () => { setSlow(!isSlow()); slow.setAttribute('aria-pressed', String(isSlow())); });
  const hide = h('button', { type: 'button', class: 'ghost small', 'aria-pressed': String(state.hide) }, 'Cacher le texte');
  const text = h('div', { class: `shtext${state.hide ? ' masked' : ''}` },
    h('p', { class: 'shen', lang: 'en' }, s.en),
    s.fr ? h('p', { class: 'fr' }, s.fr) : null);
  hide.addEventListener('click', () => { state.hide = !state.hide; hide.setAttribute('aria-pressed', String(state.hide)); text.classList.toggle('masked', state.hide); });
  const t = themes.find((x) => x.id === state.theme);
  const prev = h('button', { type: 'button', class: 'ghost', disabled: state.i === 0 }, '← Précédente');
  const next = h('button', { type: 'button', class: 'ghost', disabled: state.i >= state.list.length - 1 }, 'Suivante →');
  prev.addEventListener('click', () => { state.i--; render(); });
  next.addEventListener('click', () => { state.i++; render(); });
  // The next recording starts downloading now: no wait when you move on.
  const nx = state.list[state.i + 1];
  if (nx) for (const u of api.sentenceSources(nx)) { const a = new Audio(); a.preload = 'auto'; a.src = u; }
  return [
    h('div', { class: 'row shtop' },
      h('button', { type: 'button', class: 'link-btn', onclick: () => { state.list = null; render(); } }, '← Thèmes'),
      h('span', { class: 'gkicker' }, `${t.title} · ${state.i + 1} / ${state.list.length}`)),
    h('section', { class: 'card shcard' },
      h('ol', { class: 'steps' }, h('li', {}, 'Écoutez'), h('li', {}, 'Répétez en même temps ou juste après'), h('li', {}, 'Comparez')),
      text,
      h('div', { class: 'row' }, play, sayIt(s.en), slow, hide),
      recorderButtons(s.en),
      h('p', { class: 'credit' }, h('span', { class: 'tag human-tag' }, 'voix humaine'), ` ${s.audio.author || 'anonyme'} · ${s.audio.license} · Tatoeba`)),
    h('div', { class: 'row gnav' }, prev, next),
  ];
}

async function openTheme(t, render, root) {
  state.theme = t.id;
  state.i = 0;
  root.querySelector('.shgrid')?.setAttribute('aria-busy', 'true');
  const { human } = await loadSentences(t.forms, { limit: 15 }).catch(() => ({ human: [] }));
  state.list = human.filter((s) => s.en.split(/\s+/).length <= 14);
  if (!state.list.length) {
    state.list = null;
    render('Pas de phrases enregistrées pour l’instant (Tatoeba ne répond pas). Réessayez dans un moment.');
    return;
  }
  render();
}

export async function mountShadowing(root, ctx) {
  root.replaceChildren(h('div', { class: 'skel big' }));
  try { await loadThemes(); } catch {
    root.replaceChildren(h('p', { class: 'msg' }, 'Impossible de charger les thèmes. Vérifiez votre connexion.'));
    return;
  }
  const render = (msg = '') => {
    const head = h('div', { class: 'vhead' }, ctx.header(),
      h('p', { class: 'note' }, 'Le « shadowing » : écouter une vraie voix et la suivre comme son ombre, avec le même rythme et la même mélodie. Quelques minutes par jour suffisent.'));
    if (!state.list) {
      const grid = h('div', { class: 'shgrid' }, themes.map((t, i) => {
        const b = h('button', { type: 'button', class: `shtile t${i % 8}` }, h('strong', {}, t.title), h('span', {}, t.desc));
        b.addEventListener('click', () => { b.classList.add('busy'); openTheme(t, render, root); });
        return b;
      }));
      root.replaceChildren(head, msg ? h('p', { class: 'msg' }, msg) : null, h('h2', {}, 'Choisissez un thème'), grid,
        h('p', { class: 'note' }, 'Phrases enregistrées par les bénévoles de Tatoeba. Votre voix reste sur cet appareil.'));
      return;
    }
    root.replaceChildren(head, ...player(root, ctx, render));
    root.querySelector('.bigplay')?.focus({ preventScroll: true });
  };
  render();
  return () => { stopAudio(); if (recorder?.state === 'recording') recorder.stop(); };
}
