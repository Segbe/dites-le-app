// The exercises of a word bank (bank.js) that are not four answers to choose
// from: sentences to rebuild, words to write, pairs to find, sentences to say.
// Each one draws what goes under the question and calls finish(ok, note).
import { h } from './dom.js';
import { fold, shuffle } from './bank.js';
import { canRecognise, sayIt } from './sayit.js';

const btn = (cls, text, fn) => h('button', { type: 'button', class: cls, onclick: fn }, text);
const bareWords = (s) => s.replace(/[.?!]+$/, '').split(/\s+/);
/** One sentence, neither too short nor too long for a puzzle. */
export const canOrder = (s) => { const n = bareWords(s).length; return n > 3 && n < 11 && !/[.?!] /.test(s); };

/** Put the words back in order. */
export function order(text, finish) {
  const all = bareWords(text);
  const line = h('div', { class: 'gline', lang: 'en', 'aria-label': 'Your sentence' });
  const pool = h('div', { class: 'gbank', lang: 'en' });
  const placed = [];
  const check = btn('primary', 'Check', () => {
    for (const t of tiles) t.b.disabled = true;
    check.disabled = true;
    const ok = placed.map((t) => t.w).join(' ') === all.join(' ');
    line.classList.add(ok ? 'right' : 'wrong');
    finish(ok);
  });
  const paint = () => { line.replaceChildren(...placed.map((t) => t.b)); pool.replaceChildren(...tiles.filter((t) => !placed.includes(t)).map((t) => t.b)); check.disabled = placed.length !== tiles.length; };
  const tiles = shuffle(all.map((w) => ({ w })));
  if (tiles.map((t) => t.w).join(' ') === all.join(' ')) tiles.reverse();
  for (const t of tiles) t.b = btn('gtile', t.w, () => { const at = placed.indexOf(t); if (at >= 0) placed.splice(at, 1); else placed.push(t); paint(); });
  paint();
  return h('div', { class: 'bkorder' }, line, pool, h('div', { class: 'row' }, check));
}

/** Write what is missing; the first letter and the length help. */
export function write(answers, finish) {
  const input = h('input', { type: 'text', class: 'winput', lang: 'en', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Your answer' });
  const hint = h('p', { class: 'note whint', lang: 'en' }, answers[0].replace(/[^\s'’-]/g, (c, at, t) => (at === 0 || /[\s-]/.test(t[at - 1]) ? c : '·')));
  const clean = (s) => fold(s).replace(/[^a-z' ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const check = (given) => {
    if (input.disabled) return;
    input.disabled = true;
    const ok = answers.some((a) => clean(a) === clean(given));
    input.classList.add(ok ? 'right' : 'wrong');
    finish(ok, !ok && given ? h('p', { class: 'note' }, 'You wrote: ', h('span', { lang: 'en' }, given)) : null);
  };
  return h('form', { class: 'wform', onsubmit: (e) => { e.preventDefault(); if (input.value.trim()) check(input.value); } }, input, hint,
    h('div', { class: 'row' }, h('button', { type: 'submit', class: 'primary' }, 'Check'), btn('link-btn', 'I don’t know', () => check(''))));
}

/** Say it from the French, then see it. Without a microphone the learner judges. */
export function speak(text, finish) {
  const WELL = 70; // out of 100, as « Good » next to the microphone
  const area = h('div', { class: 'bksay' });
  const shown = h('p', { class: 'qsentence', lang: 'en', hidden: true }, text);
  const self = h('div', { class: 'row', hidden: true }, btn('ghost', 'Not yet', () => end(false)), btn('primary', 'I said it', () => end(true)));
  const show = btn(canRecognise() ? 'link-btn' : 'primary', 'Show me', () => { shown.hidden = false; self.hidden = false; show.hidden = true; });
  let over = false;
  const end = (ok) => { if (over) return; over = true; self.hidden = true; show.hidden = true; shown.hidden = false; finish(ok); };
  if (canRecognise()) {
    const mic = sayIt(text);
    mic.classList.add('big');
    mic.addEventListener('dl:said', (e) => end(e.detail.score >= WELL));
    mic.addEventListener('dl:sayfail', () => show.click());
    area.append(h('div', { class: 'row' }, mic));
  }
  area.append(shown, self, h('div', { class: 'row' }, show));
  return area;
}

/**
 * Find the pairs: items on the left, their twins on the right.
 * label(it) → [left, right]; each(it, ok): the first try of each pair.
 */
export function pairs(items, label, each, finish) {
  const left = shuffle([...items]);
  const right = shuffle([...items]);
  const missed = new Set();
  const found = new Set();
  let picked = null;
  const cell = (it, side) => {
    const b = btn('bkpair', label(it)[side], () => {
      if (!picked || picked.side === side) {
        picked?.b.setAttribute('aria-pressed', 'false');
        picked = picked?.b === b ? null : { b, it, side };
        if (picked) b.setAttribute('aria-pressed', 'true');
        return;
      }
      const other = picked;
      picked = null;
      other.b.setAttribute('aria-pressed', 'false');
      if (other.it === it) {
        for (const x of [b, other.b]) { x.disabled = true; x.classList.add('right'); }
        found.add(it);
        each(it, !missed.has(it));
        if (found.size === items.length) finish(missed.size === 0);
      } else {
        missed.add(side === 0 ? it : other.it); // the English one was misread
        for (const x of [b, other.b]) { x.classList.remove('oops'); requestAnimationFrame(() => x.classList.add('oops')); }
      }
    });
    b.setAttribute('aria-pressed', 'false');
    b.lang = side === 0 ? 'en' : 'fr';
    return b;
  };
  return h('div', { class: 'bkpairs' }, h('div', {}, left.map((it) => cell(it, 0))), h('div', {}, right.map((it) => cell(it, 1))));
}
