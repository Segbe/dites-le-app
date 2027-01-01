// The settings page, drawn from the list in settings.js: nothing to change
// here when a setting is added. A faulty entry is skipped, never the page.
import { h } from './dom.js';
import { api } from './api.js';
import { GROUPS, SETTINGS, get, set, swap, chosen, resetAll } from './settings.js';
import { aiPanel } from './ownai-panel.js';
import { askWipe } from './wipe.js';

// What a value needs besides being chosen ("panel" in settings.js).
const PANELS = { ownai: aiPanel };

const shown = (s) => !s.site || api.edition === 'static';

/** One setting. quick: in the side tab (short words, no explanation). */
export function row(s, quick = false) {
  const id = `${quick ? 'quick' : 'set'}-${s.id}`;
  const box = h('div', { class: `segs setopts${s.dots ? ' dots' : ''}`, role: 'radiogroup', 'aria-labelledby': id });
  const state = h('p', { class: 'note setask' }, 'Pas encore choisi : l’app vous le demandera.');
  const extra = h('div', { class: 'setpanel' });
  const name1 = s.dots ? h('span', { class: 'setname' }) : null; // dots have no words: the one chosen is named
  const paint = () => {
    const now = get(s.id);
    for (const b of box.children) { const on = b.value0 === now; b.setAttribute('aria-checked', String(on)); b.tabIndex = on || (now === null && b === box.firstChild) ? 0 : -1; }
    state.hidden = now !== null;
    name1?.replaceChildren(` · ${s.options.find(([v]) => v === now)[1]}`);
    const name = s.panel?.[now] || '';
    if (extra.dataset.panel !== name) { extra.dataset.panel = name; extra.replaceChildren(...(name ? [PANELS[name]()] : [])); }
  };
  for (const [v, label] of s.options) {
    const b = h('button', { type: 'button', class: 'seg', role: 'radio', 'data-v': String(v) }, s.dots ? null : (quick && s.quick[v]) || label);
    b.value0 = v;
    if (s.dots) { b.title = label; b.setAttribute('aria-label', label); if (v !== 'marine') b.dataset.colour = v; }
    b.addEventListener('click', () => set(s.id, v));
    box.append(b);
  }
  box.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const all = [...box.children];
    const next = all[(all.indexOf(document.activeElement) + step + all.length) % all.length];
    next.click();
    next.focus();
  });
  paint();
  return { id: s.id, paint, el: h('div', { class: 'setrow', [quick ? 'data-quick' : 'data-setting']: s.id }, h('h3', { id }, s.label, name1), box, s.swap ? h('button', { type: 'button', class: 'ghost setswap', onclick: () => swap(s.id, s.dots) }, `⇄ ${s.swap}`) : null, ...(quick ? [] : [state, extra, s.help ? h('p', { class: 'note' }, s.help) : null])) };
}

/** go: { back(), level(), backup() } from app.js. */
export function mountSettings(root, go) {
  const rows = [];
  const cards = GROUPS.map((g) => {
    const list = SETTINGS.filter((s) => s.group === g.id && shown(s)).flatMap((s) => {
      try { const r = row(s); rows.push(r); return [r.el]; } catch (e) { console.error(`setting ${s.id}`, e); return []; }
    });
    if (g.id === 'daily') list.unshift(h('div', { class: 'setrow' }, h('h3', {}, 'Votre niveau'), h('div', { class: 'row' }, h('button', { type: 'button', class: 'ghost', onclick: go.level }, 'Changer de niveau →')), h('p', { class: 'note' }, 'Il se choisit sur la page d’accueil, et peut s’adapter à vos résultats.')));
    if (g.id === 'look') list.push(h('div', { class: 'setrow' }, h('h3', {}, 'Vos progrès'), h('div', { class: 'row' }, h('button', { type: 'button', class: 'ghost', onclick: go.backup }, 'Enregistrer ou restaurer une copie →'))));
    return list.length ? h('section', { class: 'card setcard' }, h('h2', {}, g.title), list) : null;
  });
  const msg = h('p', { class: 'note', role: 'status' });
  const reset = h('button', { type: 'button', class: 'ghost' }, 'Remettre les réglages d’origine');
  let sure = false;
  reset.addEventListener('click', () => {
    if (!sure) { sure = true; reset.textContent = 'Oui, tout remettre'; msg.textContent = 'Vos progrès ne seront pas touchés. Touchez encore pour confirmer.'; return; }
    sure = false;
    resetAll();
    reset.textContent = 'Remettre les réglages d’origine';
    msg.textContent = 'C’est fait.';
  });
  const onChange = (e) => { if (!root.isConnected) return; for (const r of rows) if (r.id === e.detail.id) r.paint(); };
  document.addEventListener('dl:setting', onChange);
  root.replaceChildren(
    h('div', { class: 'settop' }, h('button', { type: 'button', class: 'link-btn', onclick: go.back }, '← Retour'), h('h1', {}, 'Réglages'), h('p', { class: 'note' }, 'Chaque choix est gardé tout de suite, sur cet appareil. Une partie en cours finit avec les réglages du départ.')),
    ...cards.filter(Boolean),
    h('div', { class: 'setend' }, reset, msg),
    h('section', { class: 'card setcard setzero' }, h('h2', {}, 'Repartir de zéro'), h('p', {}, 'Efface toutes vos données de cet appareil, comme si vous ouvriez Dites-le pour la première fois.'), h('div', { class: 'row' }, h('button', { type: 'button', class: 'danger', onclick: askWipe }, 'Tout effacer…'))));
  return { stop: () => document.removeEventListener('dl:setting', onChange), untouched: () => SETTINGS.every((s) => !chosen(s.id)) };
}
