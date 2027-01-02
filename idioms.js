// Module "Expressions": common English idioms and proverbs by theme, from the
// bank in data/idioms (looked up in English Wiktionary and the Wiktionnaire).
//  • Apprendre: stressed syllables, meaning, French equivalent, word-for-word
//    translation, a real-life situation, example, real people saying it
//    (Tatoeba recordings, literal uses filtered out) and TV clips.
//  • S'entraîner: eleven kinds of exercises, alone or mixed (bank.js,
//    bankplay.js). Missed answers go to the reviews.
import { h } from './dom.js';
import { createBank, marked, matcher, stressLine, blanked, esc, wikiUrl, shuffle, commonModes, withVoices } from './bank.js';
import { phraseButton } from './sentences.js';

const re = (it) => matcher(it.match);

/** The idiom cut around its key word: ["take the bull by the ", "horns", ""], or null. */
function around(it) {
  const m = it.en.match(new RegExp(`\\b${esc(it.key)}\\b`, 'i'));
  return m ? [it.en.slice(0, m.index), m[0], it.en.slice(m.index + m[0].length)] : null;
}
const common = commonModes({ key: (it) => it.key, fr: (it) => it.equiv });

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
  intro: (d, known) => `${d.count} expressions et proverbes courants, en ${d.themes.length} thèmes. Pour chacun : le sens, l’équivalent français, une situation, et de vraies personnes qui le disent.${known ? ` Vous en connaissez ${known}.` : ''}`,
  summary: (it) => [it.en, it.equiv],
  search: (it) => [it.en, it.equiv, it.sens, it.lit],
  body: (it, ctx) => [
    h('div', { class: 'row ilisten' }, phraseButton(it.en), stressLine(it.say)),
    h('p', { class: 'note' }, 'En gras : les syllabes accentuées, à dire plus fort et plus longues.'),
    h('dl', { class: 'idl' },
      h('dt', {}, 'Sens'), h('dd', {}, it.sens),
      h('dt', {}, 'En français'), h('dd', {}, h('strong', {}, it.equiv)),
      h('dt', {}, 'Mot à mot'), h('dd', {}, h('i', {}, it.lit)),
      it.reg !== 'courant' ? [h('dt', {}, 'Registre'), h('dd', {}, it.reg)] : null),
    h('p', { class: 'iwhen' }, h('small', {}, 'When would you say it?'), h('span', { lang: 'en' }, it.when)),
    example(it, ctx),
    it.tip ? h('p', { class: 'itip' }, h('strong', {}, 'Prononciation : '), it.tip) : null,
    it.note ? h('p', { class: 'itip' }, h('strong', {}, 'À savoir : '), it.note) : null,
  ],
  media: (it) => ({
    forms: it.search,
    opts: { level: 'h3', limit: 4, match: it.match, find: true, what: 'cette expression' },
    tv: it.search[0],
  }),
  links: (it, ctx) => [
    it.ew && ctx.canOpen(it.ew) ? h('button', { type: 'button', class: 'link-btn', onclick: () => ctx.openWord(it.ew) }, 'Ouvrir dans le dictionnaire →') : null,
    it.ew ? h('a', { href: wikiUrl('en.wiktionary.org', it.ew), rel: 'noopener noreferrer' }, 'Wiktionary') : null,
    it.frw ? h('a', { href: wikiUrl('fr.wiktionary.org', it.frw), rel: 'noopener noreferrer' }, 'Wiktionnaire') : null,
  ].filter(Boolean),
  prepare: withVoices,
  modes: {
    sens: {
      group: 'Understand', title: 'The meaning', desc: 'An English idiom: choose what it means.', lang: 'fr',
      prompt: (it, ctx) => [h('p', { class: 'note' }, 'What does this idiom mean?'),
        h('p', { class: 'qbig', lang: 'en' }, it.en, ' ', phraseButton(it.en, ''))],
      right: (it) => it.sens, field: (x) => x.sens,
    },
    when: {
      group: 'Understand', title: 'What would you say?', desc: 'A real-life situation: which idiom fits?',
      prompt: (it) => [h('p', { class: 'note' }, 'Which idiom fits this situation?'), h('p', { class: 'qsentence', lang: 'en' }, it.when)],
      right: (it) => it.en,
      // From other themes: two idioms of the same theme could both fit.
      options: (it, list) => shuffle(list.filter((x) => x.theme !== it.theme && x.equiv !== it.equiv)).slice(0, 3).map((x) => x.en),
    },
    equiv: {
      group: 'Understand', title: 'The English idiom', desc: 'A French expression: find the English idiom.',
      prompt: (it) => [h('p', { class: 'note' }, 'Which English idiom means:'), h('p', { class: 'qbig' }, it.equiv)],
      right: (it) => it.en, field: (x) => x.en,
    },
    real: {
      group: 'Understand', title: 'The real one', desc: 'Only one of these exists: the others have a wrong word.', usable: (it) => Boolean(around(it)),
      prompt: (it) => [h('p', { class: 'note' }, 'Which one is a real idiom?'), h('p', { class: 'fr' }, it.sens)],
      right: (it) => it.en,
      options: (it, list) => {
        const [a, word, b] = around(it);
        const real = new Set(list.map((x) => x.en.toLowerCase()));
        const words = [...new Set(shuffle(list.filter((x) => around(x) && x.id !== it.id)).sort((x, y) => (y.theme === it.theme) - (x.theme === it.theme)).map((x) => x.key))];
        return words.filter((w) => w !== word.toLowerCase() && !it.en.toLowerCase().includes(w) && !real.has(`${a}${w}${b}`.toLowerCase())).slice(0, 3).map((w) => `${a}${w}${b}`);
      },
    },
    complete: {
      group: 'Build it', title: 'Fill the gap', desc: 'A word of the idiom is missing: find it.',
      prompt: (it) => [h('p', { class: 'note' }, 'Complete the idiom:'),
        h('p', { class: 'qsentence', lang: 'en' }, blanked(it.ex.en, new RegExp(`\\b${esc(it.key)}\\b`, 'i'))),
        h('p', { class: 'fr' }, it.ex.fr)],
      right: (it) => it.key, field: (x) => x.key,
    },
    ...common,
  },
  feedback: (it, ctx) => [
    h('p', { class: 'row' }, phraseButton(it.en), stressLine(it.say)),
    h('p', {}, h('strong', {}, it.equiv), ' : ', it.sens),
    example(it, ctx),
  ],
  flash: (it, ctx) => ({
    front: [h('p', { class: 'fq' }, 'What does this idiom mean?'),
      h('p', { class: 'qbig', lang: 'en' }, it.en, ' ', phraseButton(it.en, ''))],
    back: [h('p', { class: 'fa' }, h('strong', {}, it.equiv)), h('p', {}, it.sens), example(it, ctx)],
  }),
});

export const mountIdioms = (el, ctx) => idiomsBank.mount(el, ctx);
