// "Tout effacer": everything Dites-le keeps on this phone, as if it had never
// been opened. Only our own names (dl.…, dites-le…): another app may live at
// the same address and keeps its data.
import { h } from './dom.js';
import { saveCopy } from './backup.js';
import { closePlayer } from './player.js';

const ours = (k) => k.startsWith('dl.');
const names = (box) => Array.from({ length: box.length }, (_, i) => box.key(i));

export async function wipe() {
  closePlayer();
  let alone = true; // nobody else at this address
  for (const box of [() => localStorage, () => sessionStorage]) {
    try { const b = box(); for (const k of names(b)) { if (ours(k)) b.removeItem(k); else alone = false; } } catch { /* storage blocked: nothing kept */ }
  }
  try {
    for (const k of await caches.keys()) {
      if (k.startsWith('dites-le')) await caches.delete(k);
      else if (k !== 'transformers-cache') alone = false;
    }
    // The downloaded models hold nothing personal; another app may use them too.
    if (alone) await caches.delete('transformers-cache');
  } catch { /* no caches here */ }
  try { await (await navigator.serviceWorker.getRegistration())?.unregister(); } catch { /* none */ }
  // A last save on the way out must not bring anything back: theme.js, the
  // first script of the next page, clears once more.
  try { sessionStorage.setItem('dl.wipe', '1'); } catch { /* as above */ }
  location.replace(location.pathname);
}

/** The question: what goes, a copy first if wanted, then a plain yes. */
export function askWipe() {
  const d = h('dialog', { class: 'voicebox', 'aria-labelledby': 'wipe-t' });
  const btn = (cls, t, fn) => h('button', { type: 'button', class: cls, onclick: fn }, t);
  const said = h('p', { class: 'note', role: 'status' });
  const yes = btn('danger', 'Oui, tout effacer', () => { for (const b of d.querySelectorAll('button')) b.disabled = true; yes.textContent = 'Effacement…'; wipe(); });
  d.append(h('h2', { id: 'wipe-t', tabindex: '-1', autofocus: '' }, 'Tout effacer ?'),
    h('p', {}, 'Vos progrès, vos étoiles, vos cartes à revoir, vos favoris, vos réglages et la clé de votre IA disparaîtront de cet appareil. C’est définitif.'),
    h('div', { class: 'row' }, btn('ghost', 'Enregistrer une copie d’abord', () => { saveCopy(); said.textContent = 'Copie enregistrée dans vos téléchargements. Elle ne contient pas la clé de votre IA.'; })), said,
    h('div', { class: 'row' }, btn('primary', 'Annuler', () => d.close()), yes));
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
}
