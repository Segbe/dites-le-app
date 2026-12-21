// Sentences read by real people, from Tatoeba (tatoeba.org).
//  • sayButton(text): "écouter" for an example sentence. It plays a human
//    recording of that exact sentence when Tatoeba has one, otherwise the
//    device's voice, and says which one it is.
//  • humanSentences(forms): a list of real recorded sentences containing the
//    word (or verb forms), with French translations and voice credits.
import { h } from './dom.js';
import { api } from './api.js';
import { playUrl, speak } from './audio.js';

const https = (u) => { try { const x = new URL(u); return x.protocol === 'https:' ? x.href : ''; } catch { return ''; } };

export function sayButton(text) {
  const label = h('span', {}, 'écouter');
  const b = h('button', { type: 'button', class: 'say', 'aria-label': 'Écouter la phrase' }, label);
  let found; // undefined: not checked yet · null: no human recording · object: Tatoeba sentence
  b.addEventListener('click', async () => {
    if (found === undefined) {
      b.classList.add('busy');
      found = await api.sentenceAudio(text).catch(() => null);
      b.classList.remove('busy');
      label.textContent = found ? 'écouter · voix humaine' : 'écouter · synthèse';
      b.title = found
        ? `Voix : ${found.audio.author} (${found.audio.license}), via Tatoeba`
        : 'Pas d’enregistrement humain de cette phrase : voix de synthèse de l’appareil';
    }
    if (found) playUrl(api.sentenceSources(found), b);
    else speak(text, 'en-GB', b);
  });
  return b;
}

function highlight(text, forms) {
  const alts = forms.map((f) => f.replace(/[^a-zA-Z' -]/g, '')).filter(Boolean).sort((a, b) => b.length - a.length);
  if (!alts.length) return text;
  const re = new RegExp(`\\b(${alts.join('|')})\\b`, 'i');
  return text.split(re).map((part, i) => (i % 2 ? h('b', {}, part) : part));
}

/**
 * @param {string[]} forms   word or verb forms to look for
 * @param {{level?: string, limit?: number}} [opts]
 */
export function humanSentences(forms, { level = 'h2', limit = 6 } = {}) {
  const box = h('section', { class: `human${level === 'h2' ? ' card' : ''}` },
    h(level, {}, 'Phrases dites par de vraies personnes'),
    h('div', { class: 'skel' }));
  api.sentences(forms).then((list) => {
    const items = list.slice(0, limit);
    if (!items.length) {
      box.replaceChildren(h(level, {}, 'Phrases dites par de vraies personnes'),
        h('p', { class: 'note' }, 'Aucune phrase enregistrée trouvée pour l’instant.'));
      return;
    }
    box.replaceChildren(
      h(level, {}, 'Phrases dites par de vraies personnes'),
      h('ul', { class: 'hs' }, items.map((s) => {
        const play = h('button', { type: 'button', class: 'form-btn', 'aria-label': 'Écouter (voix humaine)' }, h('span', { class: 'mini-ic', 'aria-hidden': 'true' }));
        play.addEventListener('click', () => playUrl(api.sentenceSources(s), play));
        const page = https(s.page);
        return h('li', {}, play,
          h('span', { class: 'hs-t' },
            h('span', { class: 'en', lang: 'en' }, highlight(s.en, forms)),
            s.fr ? h('span', { class: 'fr' }, s.fr) : null,
            h('span', { class: 'credit' }, `Voix : ${s.audio.author || 'anonyme'} · ${s.audio.license}`,
              page ? [' · ', h('a', { href: page, rel: 'noopener noreferrer' }, 'Tatoeba')] : ' · Tatoeba')));
      })),
      h('p', { class: 'note' }, 'Enregistrements de la communauté Tatoeba : de vraies voix, avec leurs auteurs et licences.'));
  }).catch(() => box.remove());
  return box;
}
