// Atelier · Phrasal verbs: 100 everyday verb + particle pairs in 10 themes
// (data/phrasal, all checked on English Wiktionary). Each card: the stressed
// word, separable or not, meaning, French equivalent, example, real people
// saying it (literal uses filtered out) and TV clips.
import { h } from './dom.js';
import { createBank, marked, matcher, stressLine, shuffle, wikiUrl, commonModes, withVoices } from './bank.js';
import { phraseButton } from './sentences.js';

const re = (it) => matcher(it.match);
const verbOf = (it) => it.en.split(' ')[0];

const SEP = 'Le complément peut se glisser au milieu (« turn the light off ») ; un pronom doit s’y glisser (« turn it off », jamais « turn off it »).';
const INSEP = 'La particule reste collée au verbe, même avec un pronom (« look after them »).';

/** The example with the particle hidden: "She gets ___ early." */
function particleBlank(it) {
  const s = it.ex.en;
  const m = s.match(re(it));
  if (!m) return null;
  const end = m.index + m[0].length;
  const start = end - it.particle.length;
  if (s.slice(start, end).toLowerCase() !== it.particle) return null;
  return [s.slice(0, start), h('span', { class: 'blank', 'aria-label': 'missing particle' }, '___'), s.slice(end)];
}

const example = (it, ctx) => h('div', { class: 'iex' },
  h('p', { class: 'en', lang: 'en' }, marked(it.ex.en, re(it)), ' ', ctx.sayButton(it.ex.en)),
  h('p', { class: 'fr' }, it.ex.fr));

export const phrasalBank = createBank({
  id: 'phrasal',
  url: 'phrasal.json',
  list: 'items',
  store: 'dl.phrasal.v1',
  title: 'Phrasal verbs',
  accent: 'acc-phrasal',
  word: { one: 'verbe', many: 'verbes', known: 'connu', knownMany: 'connus', fem: false },
  placeholder: 'Chercher un phrasal verb (anglais ou français)…',
  intro: (d, known) => `${d.count} verbes à particule du quotidien, en ${d.themes.length} thèmes : get up, look after, run out of… Le sens change avec la particule, et c’est elle qu’on accentue.${known ? ` Vous en connaissez ${known}.` : ''}`,
  summary: (it) => [it.en, it.equiv],
  search: (it) => [it.en, it.equiv, it.sens],
  body: (it, ctx) => [
    h('div', { class: 'row ilisten' }, phraseButton(it.en), stressLine(it.say)),
    h('p', { class: 'note' }, it.say === it.say.toLowerCase() ? '' : 'En gras : le mot accentué.'),
    h('dl', { class: 'idl' },
      h('dt', {}, 'Sens'), h('dd', {}, it.sens),
      h('dt', {}, 'En français'), h('dd', {}, h('strong', {}, it.equiv)),
      h('dt', {}, 'Construction'), h('dd', {}, h('span', { class: `pill ${it.sep ? 'sep' : 'insep'}` }, it.sep ? 'séparable' : 'inséparable'), ' ', it.sep ? SEP : INSEP)),
    example(it, ctx),
    it.note ? h('p', { class: 'itip' }, h('strong', {}, 'À savoir : '), it.note) : null,
  ],
  media: (it) => ({
    forms: it.search,
    opts: { level: 'h3', limit: 4, match: it.match, what: 'ce verbe' },
    tv: it.search[0],
  }),
  links: (it, ctx) => [
    ctx.canOpen(verbOf(it)) ? h('button', { type: 'button', class: 'link-btn', onclick: () => ctx.openWord(verbOf(it)) }, `Prononcer « ${verbOf(it)} » →`) : null,
    h('a', { href: wikiUrl('en.wiktionary.org', it.ew), rel: 'noopener noreferrer' }, 'Wiktionary'),
  ].filter(Boolean),
  prepare: withVoices,
  modes: {
    sens: {
      group: 'Understand', title: 'The meaning', desc: 'A phrasal verb: choose its translation.', lang: 'fr',
      prompt: (it, ctx) => [h('p', { class: 'note' }, 'What does this verb mean?'),
        h('p', { class: 'qbig', lang: 'en' }, it.en, ' ', phraseButton(it.en, ''))],
      right: (it) => it.equiv, field: (x) => x.equiv,
    },
    equiv: {
      group: 'Understand', title: 'In English', desc: 'A French verb: find the phrasal verb.',
      prompt: (it) => [h('p', { class: 'note' }, 'How do you say this in English?'), h('p', { class: 'qbig' }, it.equiv)],
      right: (it) => it.en,
      // Same verb, other particles first: that is the real difficulty.
      options: (it, list) => {
        const same = shuffle(list.filter((x) => x.id !== it.id && verbOf(x) === verbOf(it)));
        const other = shuffle(list.filter((x) => verbOf(x) !== verbOf(it)));
        return [...same, ...other].slice(0, 3).map((x) => x.en);
      },
    },
    particle: {
      group: 'Build it', title: 'The particle', desc: 'A sentence without its particle: up, out, off…?',
      usable: (it) => Boolean(particleBlank(it)),
      prompt: (it) => [h('p', { class: 'note' }, 'Which particle is missing?'),
        h('p', { class: 'qsentence', lang: 'en' }, particleBlank(it)),
        h('p', { class: 'fr' }, it.ex.fr)],
      right: (it) => it.particle,
      // Never a particle that makes another verb of the bank with this verb (get on / get off…).
      options: (it, list) => {
        const taken = new Set(list.filter((x) => verbOf(x) === verbOf(it)).map((x) => x.particle));
        const size = it.particle.split(' ').length;
        const pool = [...new Set(list.map((x) => x.particle))].filter((p) => !taken.has(p) && p.split(' ').length === size);
        return shuffle(pool).slice(0, 3);
      },
      two: true,
    },
    ...commonModes({ key: (it) => (particleBlank(it) ? it.particle : ''), fr: (it) => it.equiv }),
  },
  feedback: (it, ctx) => [
    h('p', { class: 'row' }, phraseButton(it.en), stressLine(it.say)),
    h('p', {}, h('strong', {}, it.equiv), ' : ', it.sens),
    example(it, ctx),
  ],
  flash: (it, ctx) => ({
    front: [h('p', { class: 'fq' }, 'What does this verb mean?'), h('p', { class: 'qbig', lang: 'en' }, it.en, ' ', phraseButton(it.en, ''))],
    back: [h('p', { class: 'fa' }, h('strong', {}, it.equiv)), h('p', {}, it.sens), example(it, ctx)],
  }),
});
