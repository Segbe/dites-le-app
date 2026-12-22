// Atelier · Faux amis: 72 English words that look French but mean something
// else (data/fauxamis, all checked on English Wiktionary). Each card: what you
// might think, what it means, how to say the French word in English, an
// example, real people using it.
import { h } from './dom.js';
import { createBank, marked, blanked, esc, wikiUrl, shuffle } from './bank.js';
import { withSayIt } from './sayit.js';

const re = (it) => new RegExp(`\\b(${it.forms.map(esc).join('|')})\\b`, 'i');
/** First words of a meaning, for the answer buttons: "En fait, en réalité." → "en fait". */
const short = (s) => { const t = s.split(/[,;(.]/)[0].trim(); return t.charAt(0).toLowerCase() + t.slice(1); };
const firstDire = (it) => it.dire.split(/[,;(]/)[0].trim();

function hearButton(ctx, word) {
  const b = h('button', { type: 'button', class: 'form-btn', 'aria-label': `Écouter « ${word} »` },
    h('span', { class: 'mini-ic', 'aria-hidden': 'true' }), 'Écouter');
  b.addEventListener('click', () => ctx.playWord(word, b));
  return withSayIt(b, word);
}

/** The trap at a glance: what you think / what it means / how to say what you think. */
const trap = (it) => h('div', { class: 'trap' },
  h('div', { class: 'tno' }, h('span', { class: 'tlabel' }, 'Ce n’est pas'), h('span', { class: 'tword' }, it.piege)),
  h('div', { class: 'tyes' }, h('span', { class: 'tlabel' }, 'Ça veut dire'), h('span', { class: 'tword' }, short(it.sens))),
  h('div', { class: 'tsay' }, h('span', { class: 'tlabel' }, `Pour dire « ${it.piege} »`), h('span', { class: 'tword', lang: 'en' }, it.dire)));

const example = (it, ctx) => h('div', { class: 'iex' },
  h('p', { class: 'en', lang: 'en' }, marked(it.ex.en, re(it)), ' ', ctx.sayButton(it.ex.en)),
  h('p', { class: 'fr' }, it.ex.fr));

const POS = { n: 'nom', v: 'verbe', adj: 'adjectif', adv: 'adverbe' };

export const fauxamisBank = createBank({
  id: 'fauxamis',
  url: 'fauxamis.json',
  list: 'items',
  store: 'dl.fauxamis.v1',
  title: 'Faux amis',
  accent: 'acc-fauxamis',
  word: { one: 'faux ami', many: 'faux amis', known: 'connu', knownMany: 'connus', fem: false },
  placeholder: 'Chercher un mot (anglais ou français)…',
  intro: (d, known) => `${d.count} mots anglais qui ressemblent au français mais n’ont pas le même sens : actually, library, sensible… Pour chacun, le piège et le bon mot à utiliser.${known ? ` Vous en connaissez ${known}.` : ''}`,
  summary: (it) => [it.en, `≠ ${it.piege}`],
  search: (it) => [it.en, it.piege, it.sens, it.dire],
  body: (it, ctx) => [
    h('div', { class: 'row ilisten' }, hearButton(ctx, it.en), h('span', { class: 'pos' }, POS[it.pos])),
    trap(it),
    h('p', {}, h('strong', {}, 'Sens : '), it.sens),
    example(it, ctx),
    it.note ? h('p', { class: 'itip' }, h('strong', {}, 'À savoir : '), it.note) : null,
    it.tip ? h('p', { class: 'itip' }, h('strong', {}, 'Prononciation : '), it.tip) : null,
  ],
  media: (it) => ({ forms: it.forms, opts: { level: 'h3', limit: 4, what: 'ce mot' } }),
  links: (it, ctx) => [
    ctx.canOpen(it.en) ? h('button', { type: 'button', class: 'link-btn', onclick: () => ctx.openWord(it.en) }, 'Fiche complète : prononciation, définitions →') : null,
    h('a', { href: wikiUrl('en.wiktionary.org', it.ew), rel: 'noopener noreferrer' }, 'Wiktionary'),
  ].filter(Boolean),
  modes: {
    sens: {
      title: 'Le vrai sens', desc: 'Un mot anglais : choisissez son sens… sans tomber dans le piège.', lang: 'fr',
      prompt: (it, ctx) => [h('p', { class: 'note' }, 'Que veut dire ce mot ?'),
        h('p', { class: 'qbig', lang: 'en' }, it.en, ' ', hearButton(ctx, it.en))],
      right: (it) => short(it.sens),
      // The French look-alike is always one of the wrong answers.
      options: (it, list) => {
        const right = short(it.sens).toLowerCase();
        const out = it.piege.toLowerCase() !== right ? [it.piege] : [];
        for (const x of shuffle(list.filter((y) => y.id !== it.id))) {
          const v = short(x.sens);
          if (out.length < 3 && v.toLowerCase() !== right && !out.some((o) => o.toLowerCase() === v.toLowerCase())) out.push(v);
        }
        return out;
      },
    },
    dire: {
      title: 'Le bon mot', desc: 'Un mot français : comment le dire en anglais ?',
      prompt: (it) => [h('p', { class: 'note' }, 'Comment dit-on en anglais :'), h('p', { class: 'qbig' }, `« ${it.piege} »`)],
      right: (it) => firstDire(it),
      // The false friend itself is the trap.
      options: (it, list) => {
        const out = [it.en];
        for (const x of shuffle(list.filter((y) => y.id !== it.id && y.pos === it.pos))) {
          const v = firstDire(x);
          if (out.length < 3 && v !== firstDire(it) && !out.includes(v)) out.push(v);
        }
        return out;
      },
    },
    complete: {
      title: 'Complétez', desc: 'Une phrase où il manque le mot : lequel ?',
      prompt: (it) => [h('p', { class: 'note' }, 'Quel mot manque ?'),
        h('p', { class: 'qsentence', lang: 'en' }, blanked(it.ex.en, new RegExp(`\\b${esc(it.key)}\\b`, 'i'))),
        h('p', { class: 'fr' }, it.ex.fr)],
      right: (it) => it.key,
      field: (x, it) => (x.pos === it.pos ? x.key : null),
    },
  },
  feedback: (it, ctx) => [trap(it), example(it, ctx)],
  flash: (it, ctx) => ({
    front: [h('p', { class: 'fq' }, 'Que veut dire ce mot ?'), h('p', { class: 'qbig', lang: 'en' }, it.en, ' ', hearButton(ctx, it.en))],
    back: [trap(it), example(it, ctx)],
  }),
});
