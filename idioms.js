// Module "Expressions": 100 common English idioms in 10 themes, from the bank
// in data/idioms (checked against English Wiktionary and the Wiktionnaire).
//  • Apprendre: stressed syllables, meaning, French equivalent, word-for-word
//    translation, example, real people saying it (Tatoeba recordings, literal
//    uses filtered out) and TV clips.
//  • S'entraîner: the meaning, the English idiom for a French one, complete
//    the idiom. Missed answers go to the reviews.
import { h } from './dom.js';
import { createBank, marked, matcher, stressLine, blanked, esc, wikiUrl } from './bank.js';
import { withSayIt } from './sayit.js';

const re = (it) => matcher(it.match);
const spoken = (it) => it.say.toLowerCase();

export function listenButton(ctx, text, label = 'Écouter') {
  const b = h('button', { type: 'button', class: 'form-btn', 'aria-label': `Écouter « ${text} »` },
    h('span', { class: 'mini-ic', 'aria-hidden': 'true' }), label);
  b.addEventListener('click', () => ctx.speak(text, 'en-GB', b));
  return withSayIt(b, text);
}

const example = (it, ctx) => h('div', { class: 'iex' },
  h('p', { class: 'en', lang: 'en' }, marked(it.ex.en, re(it)), ' ', ctx.sayButton(it.ex.en)),
  h('p', { class: 'fr' }, it.ex.fr));

export const idiomsBank = createBank({
  id: 'idioms',
  url: 'idioms.json',
  list: 'idioms',
  store: 'dl.idioms.v1',
  title: 'Expressions',
  accent: 'acc-idioms',
  word: { one: 'expression', many: 'expressions', known: 'connue', knownMany: 'connues', fem: true },
  placeholder: 'Chercher une expression (anglais ou français)…',
  intro: (d, known) => `${d.count} expressions idiomatiques courantes, en ${d.themes.length} thèmes. Pour chacune : le sens, l’équivalent français, l’accent, et de vraies personnes qui la disent.${known ? ` Vous en connaissez ${known}.` : ''}`,
  summary: (it) => [it.en, it.equiv],
  search: (it) => [it.en, it.equiv, it.sens, it.lit],
  body: (it, ctx) => [
    h('div', { class: 'row ilisten' }, listenButton(ctx, spoken(it)), stressLine(it.say)),
    h('p', { class: 'note' }, 'En gras : les syllabes accentuées, à dire plus fort et plus longues.'),
    h('dl', { class: 'idl' },
      h('dt', {}, 'Sens'), h('dd', {}, it.sens),
      h('dt', {}, 'En français'), h('dd', {}, h('strong', {}, it.equiv)),
      h('dt', {}, 'Mot à mot'), h('dd', {}, h('i', {}, it.lit)),
      it.reg !== 'courant' ? [h('dt', {}, 'Registre'), h('dd', {}, it.reg)] : null),
    example(it, ctx),
    it.tip ? h('p', { class: 'itip' }, h('strong', {}, 'Prononciation : '), it.tip) : null,
    it.note ? h('p', { class: 'itip' }, h('strong', {}, 'À savoir : '), it.note) : null,
  ],
  media: (it) => ({
    forms: it.search,
    opts: { level: 'h3', limit: 4, phrase: true, match: it.match, avoid: it.avoid, what: 'cette expression' },
    tv: it.search[0],
  }),
  links: (it, ctx) => [
    ctx.canOpen(it.ew) ? h('button', { type: 'button', class: 'link-btn', onclick: () => ctx.openWord(it.ew) }, 'Ouvrir dans le dictionnaire →') : null,
    h('a', { href: wikiUrl('en.wiktionary.org', it.ew), rel: 'noopener noreferrer' }, 'Wiktionary'),
    it.frw ? h('a', { href: wikiUrl('fr.wiktionary.org', it.frw), rel: 'noopener noreferrer' }, 'Wiktionnaire') : null,
  ].filter(Boolean),
  modes: {
    sens: {
      title: 'Le sens', desc: 'Une expression anglaise : choisissez ce qu’elle veut dire.', lang: 'fr',
      prompt: (it, ctx) => [h('p', { class: 'note' }, 'Que veut dire cette expression ?'),
        h('p', { class: 'qbig', lang: 'en' }, it.en, ' ', listenButton(ctx, spoken(it), ''))],
      right: (it) => it.sens, field: (x) => x.sens,
    },
    equiv: {
      title: 'L’équivalent', desc: 'Une expression française : retrouvez l’expression anglaise.',
      prompt: (it) => [h('p', { class: 'note' }, 'Quelle expression anglaise correspond à :'), h('p', { class: 'qbig' }, it.equiv)],
      right: (it) => it.en, field: (x) => x.en,
    },
    complete: {
      title: 'Complétez', desc: 'Une phrase où il manque un mot de l’expression : trouvez-le.',
      prompt: (it) => [h('p', { class: 'note' }, 'Complétez l’expression :'),
        h('p', { class: 'qsentence', lang: 'en' }, blanked(it.ex.en, new RegExp(`\\b${esc(it.key)}\\b`, 'i'))),
        h('p', { class: 'fr' }, it.ex.fr)],
      right: (it) => it.key, field: (x) => x.key,
    },
  },
  feedback: (it, ctx) => [
    h('p', { class: 'row' }, listenButton(ctx, spoken(it)), stressLine(it.say)),
    h('p', {}, h('strong', {}, it.equiv), ' : ', it.sens),
    h('p', { class: 'en', lang: 'en' }, marked(it.ex.en, re(it)), ' ', ctx.sayButton(it.ex.en)),
  ],
  flash: (it, ctx) => ({
    front: [h('p', { class: 'fq' }, 'Que veut dire cette expression ?'),
      h('p', { class: 'qbig', lang: 'en' }, it.en, ' ', listenButton(ctx, spoken(it), ''))],
    back: [h('p', { class: 'fa' }, h('strong', {}, it.equiv)), h('p', {}, it.sens), example(it, ctx)],
  }),
});

export const mountIdioms = (el, ctx) => idiomsBank.mount(el, ctx);
