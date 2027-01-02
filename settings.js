// Every choice the app makes for the learner, in one list. The settings page
// (settings-page.js) is drawn from it, and the rest of the app reads it with
// get(). Adding a setting = one entry here + one get() where it matters + one
// probe in test/browser/settings.mjs. The rules are in SETTINGS.md; they are
// checked by test/settings.test.js and nothing is published when one is broken.
// No DOM is needed here: this file also runs in the tests.

const KEY = 'dl.settings.v1';

export const GROUPS = [
  { id: 'voice', title: 'Voix et intelligence artificielle' },
  { id: 'sound', title: 'Son' },
  { id: 'games', title: 'Jeux et exercices' },
  { id: 'daily', title: 'Chaque jour' },
  { id: 'look', title: 'Affichage et données' },
];

/**
 * id       never changes and is never used again for something else
 * options  [value, label]; the first match of `def` is what a new learner gets
 * def      null: not chosen yet, the app asks when it's needed
 * device   true: belongs to this phone (a consent, a connection), so it is
 *          never copied to another one with a backup
 * site     true: only for the public site (needs our small server)
 * panel    { value: name }: more to fill in when this value is chosen
 *          (PANELS in settings-page.js)
 * quick    also in the side tab (quick.js); { value: shorter word } when needed
 * dots     the values are colours, a dot each (style.css, [data-colour]); its value
 *          is the setting they go with: white on white is not possible
 * swap     a button that exchanges it with that other one
 * old()    a value kept by an earlier version, read once
 */
const PALETTE = [['marine', 'Marine'], ['ciel', 'Ciel'], ['turquoise', 'Lagon'], ['vert', 'Vert'], ['olive', 'Olive'], ['dore', 'Doré'], ['orange', 'Orange'],
  ['rouge', 'Rouge'], ['rose', 'Rose'], ['violet', 'Violet'], ['marron', 'Marron'], ['gris', 'Gris'], ['blanc', 'Blanc'], ['noir', 'Noir']];
export const SETTINGS = [
  { id: 'voice', group: 'voice', label: 'Qui écoute votre voix ?', def: null, device: true, site: true,
    help: 'En ligne : bien plus juste avec un accent français ; l’enregistrement est envoyé à Cloudflare, écrit en texte, puis effacé. Sur mon appareil : rien n’est envoyé, mais c’est moins précis (63 Mo à télécharger une fois).',
    options: [['net', 'En ligne'], ['phone', 'Sur mon appareil']], old: (read) => read('dl.voice.v1') },
  { id: 'talk', group: 'voice', label: 'L’IA des conversations libres', def: null, device: true, site: true,
    help: 'En ligne : la plus douée ; le texte de la conversation est envoyé à Cloudflare, et n’est pas conservé. Sur mon appareil : rien n’est envoyé, mais elle est plus limitée. Elle s’installe à la première conversation (760 Mo). Ma propre IA : le compte que vous avez chez un service d’IA, à vos frais ; le texte lui est envoyé directement, selon ses règles.',
    options: [['net', 'En ligne'], ['phone', 'Sur mon appareil'], ['own', 'Ma propre IA']], panel: { own: 'ownai' },
    old: (read) => (read('dl.chat.v1') === '1' ? 'phone' : read('dl.chat.online.v1') === '1' ? 'net' : null) },
  { id: 'talkPause', group: 'voice', label: 'Temps pour chercher vos mots', def: 1900,
    help: 'Dans les conversations, le micro s’arrête après ce silence. Vous pouvez toujours l’arrêter vous-même.',
    options: [[1200, '1 s'], [1900, '2 s'], [3000, '3 s'], [5000, '5 s']] },
  { id: 'fixes', group: 'voice', label: 'Corriger mes phrases', def: 'now',
    help: 'Dans les conversations libres.',
    options: [['now', 'Tout de suite'], ['end', 'À la fin'], ['off', 'Jamais']] },

  { id: 'autoplay', group: 'sound', label: 'Lire à voix haute tout seul', def: true,
    help: 'Les répliques des conversations et les mots des exercices d’écoute. Sinon, touchez « Listen ».',
    options: [[true, 'Oui'], [false, 'Non']] },
  { id: 'robot', group: 'sound', label: 'Voix de synthèse', def: false,
    help: 'Non : vous n’entendez que de vraies personnes, et rien quand personne n’a enregistré la phrase. Oui : la voix de votre appareil lit le reste, y compris les réponses de l’IA. Sa prononciation n’est pas toujours juste.',
    options: [[false, 'Non'], [true, 'Oui']] },
  { id: 'speed', group: 'sound', label: 'Vitesse des voix', def: 1, quick: {},
    help: 'Le bouton « Lent » d’un mot reste disponible.',
    options: [[0.7, 'Lente'], [0.85, 'Posée'], [1, 'Normale']] },
  { id: 'accent', group: 'sound', label: 'Accent préféré', def: 'en-GB',
    help: 'Quand un mot a plusieurs enregistrements, et pour la voix de synthèse si vous l’avez choisie.',
    options: [['en-GB', 'Britannique'], ['en-US', 'Américain'], ['en-AU', 'Australien']] },

  { id: 'round', group: 'games', label: 'Questions par partie', def: 10,
    help: 'Pour tous les exercices. Moins, si une liste est plus courte.',
    options: [[5, '5'], [10, '10'], [15, '15'], [20, '20']] },
  { id: 'picTime', group: 'games', label: 'Temps pour nommer une image', def: 1,
    help: 'Dans « What is this called? ».',
    options: [[0.7, 'Rapide'], [1, 'Normal'], [2, 'Double'], [0, 'Illimité']] },
  { id: 'picNext', group: 'games', label: 'Passer seul à l’image suivante', def: true,
    help: 'Sinon, le jeu attend que vous touchiez « Next ».',
    options: [[true, 'Oui'], [false, 'Non']] },
  { id: 'sprint', group: 'games', label: 'Durée du sprint de grammaire', def: 60,
    help: 'Un record est gardé pour chaque durée.',
    options: [[30, '30 s'], [60, '1 min'], [120, '2 min'], [180, '3 min']] },

  { id: 'dayLen', group: 'daily', label: 'Votre parcours du jour', def: 4,
    help: 'Cartes à revoir et phrases à dire, toujours ; le reste change chaque jour, pour passer par tous les ateliers.',
    options: [[4, '4 étapes, 10 min'], [5, '5 étapes, 15 min'], [6, '6 étapes, 20 min']] },
  { id: 'daySay', group: 'daily', label: 'Phrases à dire par jour', def: 3,
    options: [[1, '1'], [3, '3'], [5, '5'], [10, '10']] },
  { id: 'dayCards', group: 'daily', label: 'Cartes à revoir par jour', def: 10,
    help: 'L’objectif de l’étape « Revoir ». Un changement compte à partir de demain.',
    options: [[5, '5'], [10, '10'], [20, '20'], [40, '40']] },
  { id: 'cards', group: 'daily', label: 'Cartes par séance de révision', def: 20,
    options: [[10, '10'], [20, '20'], [40, '40']] },
  { id: 'remind', group: 'daily', label: 'Me rappeler de sauvegarder mes progrès', def: 21,
    options: [[7, 'Chaque semaine'], [21, 'Toutes les 3 semaines'], [0, 'Jamais']] },

  { id: 'ground', group: 'look', label: 'Couleur du fond', def: 'blanc', quick: {}, dots: 'colour', swap: 'Inverser les deux couleurs',
    help: 'Claire le jour, profonde la nuit. « Inverser » échange les deux couleurs : des boutons blancs sur un fond bleu marine, par exemple.', options: PALETTE },
  { id: 'colour', group: 'look', label: 'Votre couleur', def: 'marine', quick: {}, dots: 'ground',
    help: 'Celle des boutons, des titres et des cartes. Elle s’ajuste seule pour que le texte reste lisible.', options: PALETTE },
  { id: 'theme', group: 'look', label: 'Thème', def: 'auto', quick: { auto: 'Auto' },
    options: [['light', 'Clair'], ['dark', 'Sombre'], ['auto', 'Comme le téléphone']], old: (read) => read('dl.theme.v1') },
  { id: 'country', group: 'look', label: 'Vocabulaire de quel pays ?', def: '',
    help: 'Dans « Mots de la vie ».',
    options: [['', 'Les deux'], ['UK', 'Royaume-Uni'], ['AU', 'Australie']], old: (read) => { try { return JSON.parse(read('dl.terms.v1')).where; } catch { return null; } } },
  { id: 'ahead', group: 'look', label: 'Charger les sons et les vidéos à l’avance', def: true, device: true,
    help: 'Non : moins de données mobiles, mais un peu d’attente quand vous ouvrez une carte.',
    options: [[true, 'Oui'], [false, 'Non']] },
];

const byId = new Map(SETTINGS.map((s) => [s.id, s]));
/** The value if it is one of the options, otherwise undefined. */
export const valid = (s, v) => s.options.find(([o]) => o === v)?.[0];

// ---------------------------------------------------------------- storage
let mine = null; // what the learner chose, and entries of a newer version (kept as they are)
const raw = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
function load() {
  if (mine) return mine;
  mine = {};
  let kept = null;
  try { kept = JSON.parse(raw(KEY) || 'null'); } catch { /* damaged: start again */ }
  if (kept?.s && typeof kept.s === 'object' && !Array.isArray(kept.s)) mine = { ...kept.s };
  // Choices made before this page existed.
  for (const s of SETTINGS) {
    if (!s.old || Object.hasOwn(mine, s.id)) continue;
    const v = valid(s, s.old(raw));
    if (v !== undefined && v !== s.def) mine[s.id] = v;
  }
  return mine;
}
function store() { try { localStorage.setItem(KEY, JSON.stringify({ v: 1, s: mine })); } catch { /* private mode: for this visit only */ } }

/** The value to use now. Anything missing, damaged or withdrawn gives the default. */
export function get(id) {
  const s = byId.get(id);
  if (!s) { console.error(`unknown setting: ${id}`); return null; }
  const v = valid(s, load()[id]);
  return v === undefined ? s.def : v;
}
/** Has the learner chosen it? */
export const chosen = (id) => valid(byId.get(id), load()[id]) !== undefined;
const tell = (id) => globalThis.document?.dispatchEvent(new CustomEvent('dl:setting', { detail: { id, value: get(id) } }));
export function set(id, v) {
  const s = byId.get(id);
  if (!s || valid(s, v) === undefined) return false;
  // White on white, black on black: the other one takes the colour that leaves.
  const other = s.dots && ['blanc', 'noir'].includes(v) && get(s.dots) === v ? s.dots : null;
  if (other) load()[other] = get(id);
  load()[id] = v;
  store();
  tell(id);
  if (other) tell(other);
  return true;
}
/** Exchange two settings that have the same values (the two colours). */
export function swap(a, b) {
  const [x, y] = [get(a), get(b)];
  Object.assign(load(), { [a]: y, [b]: x });
  store();
  tell(a);
  tell(b);
}
/** Everything as on the first day (consents are asked again). */
export function resetAll() {
  mine = {};
  // An explicit empty choice, so that an old version's record doesn't come back.
  for (const s of SETTINGS) if (s.old) mine[s.id] = s.def;
  store();
  for (const s of SETTINGS) tell(s.id);
}
// Changed in another tab.
globalThis.addEventListener?.('storage', (e) => { if (e.key === KEY) { mine = null; for (const s of SETTINGS) tell(s.id); } });

/** Settings of a backup file: this phone's own choices win; consents never travel. */
export function mergeSettings(here, file) {
  const s = {};
  for (const x of SETTINGS) {
    if (x.device) continue;
    const v = valid(x, file?.s?.[x.id]);
    if (v !== undefined) s[x.id] = v;
  }
  return { v: 1, s: { ...s, ...(here?.s && typeof here.s === 'object' ? here.s : {}) } };
}
/** What goes in a backup file. */
export const portable = (kept) => ({ v: 1, s: Object.fromEntries(Object.entries(kept?.s || {}).filter(([id]) => byId.has(id) && !byId.get(id).device)) });

/**
 * The other records kept on the phone. They hold progress or facts, not
 * choices; test/settings.test.js refuses a record that is not listed.
 */
export const RECORDS = {
  'dl.settings.v1': 'the settings themselves',
  'dl.review.v1': 'cards to review', 'dl.grammar.v1': 'stars and records', 'dl.pictures.v1': 'best scores, pictures seen',
  'dl.fauxamis.v1': 'cards known', 'dl.phrasal.v1': 'cards known', 'dl.idioms.v1': 'cards known', 'dl.verbs.v1': 'verbs known',
  'dl.pron.v1': 'best scores', 'dl.sounds.v1': 'map of sounds', 'dl.roleplay.v1': 'stars, last kind of conversation',
  'dl.terms.v1': 'stars', 'dl.heart.v1': 'stars', 'dl.world.v1': 'best scores (geography, body, illnesses, history)', 'dl.films.v1': 'best scores', 'dl.podcasts.v1': 'favourite shows, last one played, playlists', 'dl.daily.v1': 'the daily path and the level (chosen on the home page, it also moves by itself)',
  'dl.seen.v1': 'what was already met in each workshop',
  'dl.recent.v1': 'last words', 'dl.backup.v1': 'date of the last copy', 'dl.notice': 'a message kept during a reload', 'dl.wipe': 'for one reload, after everything was erased',
  'dl.charter.v1': 'version of the charter already read',
  'dl.stt.v1': 'the recogniser is downloaded', 'dl.chat.v1': 'the conversation AI is downloaded',
  'dl.ai.v1': 'the learner\'s own AI: service, key, model (never in a backup)', 'dl.ai.login.v1': 'for a few minutes, while connecting it',
  'dl.voice.v1': 'old: now the setting "voice"', 'dl.chat.online.v1': 'old: now the setting "talk"', 'dl.theme.v1': 'old: now the setting "theme"',
};
