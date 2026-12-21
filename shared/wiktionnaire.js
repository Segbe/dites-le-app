// French Wiktionary (Wiktionnaire, CC BY-SA) gives French definitions of
// English words, example sentences with French translations, IPA and links to
// human recordings on Wikimedia Commons (including Lingua Libre).
import { toPlainText, findTemplates, splitTopLevel } from './wikitext.js';

const POS = {
  nom: 'Nom', 'nom commun': 'Nom', 'nom propre': 'Nom propre', verbe: 'Verbe', adjectif: 'Adjectif',
  adverbe: 'Adverbe', pronom: 'Pronom', 'pronom personnel': 'Pronom personnel',
  'pronom relatif': 'Pronom relatif', 'pronom interrogatif': 'Pronom interrogatif',
  'pronom démonstratif': 'Pronom démonstratif', 'pronom indéfini': 'Pronom indéfini',
  'pronom possessif': 'Pronom possessif', préposition: 'Préposition', conjonction: 'Conjonction',
  'conjonction de coordination': 'Conjonction de coordination', interjection: 'Interjection',
  'article défini': 'Article défini', 'article indéfini': 'Article indéfini',
  'adjectif numéral': 'Adjectif numéral', 'adjectif possessif': 'Adjectif possessif',
  'adjectif démonstratif': 'Adjectif démonstratif', 'adjectif interrogatif': 'Adjectif interrogatif',
  'adjectif indéfini': 'Adjectif indéfini', 'adjectif exclamatif': 'Adjectif exclamatif',
  'locution-phrase': 'Locution-phrase', 'locution phrase': 'Locution-phrase', locution: 'Locution',
  onomatopée: 'Onomatopée', prénom: 'Prénom', 'nom de famille': 'Nom de famille', préfixe: 'Préfixe',
  suffixe: 'Suffixe', particule: 'Particule', symbole: 'Symbole', numéral: 'Numéral',
  déterminant: 'Déterminant', lettre: 'Lettre', 'verbe auxiliaire': 'Verbe auxiliaire',
  'verbe modal': 'Verbe modal', 'adverbe interrogatif': 'Adverbe interrogatif',
};

const LEMMA_RE = /(pluriel|participe|prétérit|passé|personne|comparatif|superlatif|gérondif|forme|variante)[^[]{0,80}\[\[([^\]|#]+)/i;

const MAX_DEFS = 12;

// Recordings from these places are usually learners, not native speakers
// (e.g. "Haute-Loire (France) — bon niveau"). Learners need native models.
const NON_NATIVE = /\b(France|Suisse|Belgique|Québec|Allemagne|Autriche|Espagne|Italie|Portugal|Pays-Bas|Brésil|Japon|Chine|Corée|Russie|Pologne|Roumanie|Turquie|Maroc|Algérie|Tunisie|Sénégal)\b/i;

/** Join lines while a {{template}} is still open, so multi-line templates parse as one line. */
function joinTemplates(text) {
  const out = [];
  let buf = '';
  let depth = 0;
  for (const line of text.split('\n')) {
    buf = buf ? `${buf} ${line.trim()}` : line;
    depth += (line.match(/\{\{/g) || []).length - (line.match(/\}\}/g) || []).length;
    if (depth <= 0 || buf.length > 4000) {
      out.push(buf);
      buf = '';
      depth = 0;
    }
  }
  if (buf) out.push(buf);
  return out;
}
const MAX_EXAMPLES = 3;

/** Parse the English (== {{langue|en}} ==) section of a Wiktionnaire page. */
export function parseWiktionnaire(wikitext) {
  const start = wikitext.match(/^==\s*\{\{langue\|en\}\}\s*==\s*$/m);
  if (!start) return null;
  let body = wikitext.slice(start.index + start[0].length);
  const end = body.search(/^==\s*\{\{langue\|[^}]+\}\}\s*==\s*$/m);
  if (end >= 0) body = body.slice(0, end);

  const senses = [];
  const ipa = [];
  const audio = [];
  let current = null;
  let inPron = false;
  let lastDef = null;
  let lastEx = null;

  const addIpa = (text, label) => {
    const t = String(text || '').replace(/^[\\/[]|[\\/\]]$/g, '').trim();
    if (t && t.length < 60 && !ipa.some((x) => x.text === t)) ipa.push({ text: t, label: label || '' });
  };

  for (const raw of joinTemplates(body)) {
    const line = raw.trimEnd();
    const heading = line.match(/^(={3,6})\s*\{\{S\|([^|}]+)((?:\|[^}]*)?)\}\}.*?\1\s*$/);
    if (heading) {
      const name = heading[2].trim().toLowerCase();
      const level = heading[1].length;
      inPron = name === 'prononciation';
      lastDef = lastEx = null;
      if (POS[name] && level === 3) {
        const flexion = /flexion/.test(heading[3]);
        current = { pos: POS[name] + (flexion ? ' (forme fléchie)' : ''), defs: [] };
        senses.push(current);
      } else if (level <= 4) {
        current = null;
      }
      continue;
    }
    if (/^=+/.test(line)) { current = null; inPron = false; continue; }

    // IPA and audio can appear anywhere in the English section.
    for (const t of findTemplates(line, ['pron'])) {
      const parts = splitTopLevel(t);
      if (parts.slice(1).includes('en')) addIpa(parts[1]);
    }
    for (const t of findTemplates(line, ['écouter'])) {
      const parts = splitTopLevel(t).slice(1);
      const named = {};
      const pos = [];
      for (const p of parts) {
        const m = p.match(/^([\w-]+)\s*=\s*(.*)$/);
        if (m) named[m[1].toLowerCase()] = m[2].trim();
        else pos.push(p);
      }
      if (named.lang && named.lang !== 'en') continue;
      const region = toPlainText(pos[0] || '').replace(/^\((.*)\)$/, '$1');
      if (NON_NATIVE.test(region) || /bon niveau|niveau|non natif|apprenant/i.test(line)) continue;
      const pron = named.pron || pos[1];
      if (pron) addIpa(pron, region);
      if (named.audio) audio.push({ file: named.audio, region });
    }

    if (!current) continue;

    const def = line.match(/^#{1,2}(?![*:#])\s*(.*)$/);
    if (def) {
      if (current.defs.length >= MAX_DEFS) { lastDef = null; continue; }
      const lemmaMatch = def[1].match(LEMMA_RE);
      const text = toPlainText(def[1]);
      if (!text || text.length < 2) { lastDef = null; continue; }
      lastDef = { text, examples: [] };
      if (lemmaMatch) lastDef.lemma = lemmaMatch[2].trim();
      current.defs.push(lastDef);
      lastEx = null;
      continue;
    }

    const ex = line.match(/^#+\*(?!:)\s*(.*)$/);
    if (ex && lastDef) {
      if (lastDef.examples.length >= MAX_EXAMPLES) continue;
      const tpl = findTemplates(ex[1], ['exemple'])[0];
      if (tpl) {
        const parts = splitTopLevel(tpl).slice(1);
        const pos = [];
        const named = {};
        for (const p of parts) {
          const m = p.match(/^([\w-]+)\s*=\s*([\s\S]*)$/);
          if (m) named[m[1].toLowerCase()] = m[2];
          else pos.push(p);
        }
        const en = toPlainText(pos[0] || '');
        const fr = toPlainText(pos[1] || named.sens || named.trad || '');
        if (en) { lastEx = { en, fr }; lastDef.examples.push(lastEx); }
      } else {
        const en = toPlainText(ex[1]);
        if (en) { lastEx = { en, fr: '' }; lastDef.examples.push(lastEx); }
      }
      continue;
    }

    const tr = line.match(/^#+\*:\s*(.*)$/);
    if (tr && lastEx && !lastEx.fr) {
      lastEx.fr = toPlainText(tr[1]);
    }
  }

  const filtered = senses.filter((s) => s.defs.length);
  return { senses: filtered, ipa, audio };
}

/** Query URL for one page's wikitext (origin=* allows browser CORS). */
export function wiktionnaireUrl(title) {
  const params = new URLSearchParams({
    action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main',
    titles: title, format: 'json', formatversion: '2', redirects: '1', origin: '*',
  });
  return `https://fr.wiktionary.org/w/api.php?${params}`;
}

/** Extract the wikitext from an API response, or null. */
export function pageContent(data) {
  const page = data?.query?.pages?.[0];
  if (!page || page.missing || page.invalid) return null;
  const content = page.revisions?.[0]?.slots?.main?.content;
  return typeof content === 'string' ? content : null;
}
