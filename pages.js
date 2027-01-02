// The plain pages: sources and licences, legal notices, code of conduct; and
// the short welcome shown once. Reached from the footer (?m=infos&p=…).
import { h } from './dom.js';
import { wordVoices } from './realvoice.js';

const ME = 'https://sites.google.com/view/rosnelsessinou'; // the owner's page, with an e-mail address
const REPO = 'https://github.com/Segbe/dites-le-app';
const a = (href, text) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);
const p = (...x) => h('p', {}, x);
const ul = (...x) => h('ul', {}, x.map((y) => h('li', {}, y)));
const sec = (title, ...x) => h('section', { class: 'card' }, h('h2', {}, title), x);

/** Raise it when the summary changes in a way people should read again. */
export const CHARTER = 2;
/** In the legal notice and in the welcome: the same words. */
const NOT_ADVICE = 'Les scènes sur la santé, l’amour, le travail ou l’argent sont des exercices de langue : elles ne remplacent pas l’avis d’un professionnel.';
const CHARTER_KEY = 'dl.charter.v1';
/** The summary: shown on the first visit, and at the top of the full text. */
const SUMMARY = [
  ['On apprend en se trompant.', 'Les notes sont des repères, pas des jugements.'],
  ['Restez respectueux avec l’IA.', 'Pas de propos haineux, sexuels ou menaçants dans les conversations.'],
  ['Protégez-vous.', 'Ne donnez jamais vos vraies informations : inventez un nom, une date, un numéro.'],
  ['Dites-le est un outil d’apprentissage, fourni tel quel.', `${NOT_ADVICE} L’app et l’IA peuvent se tromper.`],
  ['Vos progrès restent sur cet appareil.', 'Votre voix et vos conversations ne sont envoyées que si vous le choisissez.'],
];
const summary = () => h('ul', { class: 'csum' }, SUMMARY.map(([b, t]) => h('li', {}, h('b', {}, b), ' ', t)));

/** The voices of Wikimedia Commons shipped with the app, one by one: file, author, licence. */
function voiceList() {
  const box = h('ul', {});
  const el = h('details', {}, h('summary', {}, 'Ces voix, une par une'), box);
  el.addEventListener('toggle', async () => {
    if (!el.open || box.childElementCount) return;
    try {
      const l = await wordVoices();
      box.replaceChildren(...l.map((r) => h('li', {}, a(r.page, r.en), ` : ${r.audio.author}, ${r.audio.license}`)));
    } catch { box.replaceChildren(h('li', {}, 'La liste n’a pas pu s’ouvrir. Réessayez quand vous serez en ligne.')); }
  });
  return el;
}

const PAGES = {
  sources: ['Sources et licences', () => [
    sec('Le dictionnaire',
      ul([a('https://fr.wiktionary.org', 'Wiktionnaire'), ' et ', a('https://en.wiktionary.org', 'Wiktionary'), ' (CC BY-SA) : sens, exemples, phonétique, et les mots français avec leurs équivalents anglais (extraits par ', a('https://kaikki.org', 'Wiktextract'), ').'],
        [a('https://wordnet.princeton.edu', 'WordNet'), ' 3.0, de l’université de Princeton : définitions en anglais. © 2006 Princeton University.'],
        [a('https://ouvert.canada.ca/data/fr/dataset/94fc74d6-9b9a-4c2e-9c6c-45a5092453aa', 'TERMIUM Plus®'), ', la banque de données terminologiques et linguistiques du gouvernement du Canada : équivalents officiels (✓) et définitions. Contient de l’information visée par la ', a('https://ouvert.canada.ca/fr/licence-du-gouvernement-ouvert-canada', 'Licence du gouvernement ouvert – Canada'), '.'],
        [a('http://www.lexique.org', 'Lexique 3'), ' (CC BY-SA) : fréquence des mots français.'],
        'Larousse, Oxford, Cambridge, Collins et Merriam-Webster sont protégés par le droit d’auteur : rien n’en est copié, chaque mot a un lien vers leur page. Les noms français des sens les plus courants sont de nous.',
        [a('https://commons.wikimedia.org', 'Wikimedia Commons'), ' et ', a('https://lingualibre.org', 'Lingua Libre'), ' : voix humaines. L’auteur et la licence sont indiqués sous chaque mot. Les mots et expressions dits seuls par des voix australiennes et britanniques, surtout Commander Keane (Australie) et Vealhurl (sud de l’Angleterre), sous licence CC BY-SA 4.0 pour la plupart, sont copiés dans l’app : convertis en MP3, silences coupés et volume égalisé.', voiceList()],
        [a('https://github.com/cmusphinx/cmudict', 'CMUdict'), ' : prononciations américaines.'],
        [a('https://tatoeba.org', 'Tatoeba'), ' : phrases dites par de vraies personnes. Quand la traduction manque ou nous semble fausse, c’est la nôtre. Une partie des voix est copiée telle quelle dans l’app, chacune avec son auteur et sa licence. Quand personne n’a enregistré une phrase, l’app vous en fait entendre une proche, et vous montre laquelle. Aucune voix de synthèse, sauf si vous l’activez dans les réglages.'],
        [a('https://archive.org/details/tv', 'Internet Archive'), ' et ', a('https://joinpeertube.org', 'PeerTube'), ' : extraits vidéo.'])),
    sec('Les modules',
      p('Verbes irréguliers : fiches et exercices du dossier « Irregular verbs » (116 verbes, 9 familles de sons).'),
      p('Expressions : 389 expressions et proverbes courants, vérifiés dans le Wiktionary quand ils y sont (370). Les définitions et les situations sont originales ; les exemples viennent de Tatoeba.'),
      p('Le cœur : 103 phrases et 18 lettres originales. Les besoins viennent des travaux d’Abraham Maslow. L’argot amoureux a été vérifié dans les dictionnaires Merriam-Webster, Cambridge, Collins et Dictionary.com ; rien n’en est recopié.'),
      p('Podcasts : les émissions, leurs noms et leurs images appartiennent à la BBC, ou à l’auteur indiqué sur leur page. Elles s’écoutent dans le lecteur qu’Apple Podcasts propose pour les autres sites, et la liste des épisodes vient de l’annuaire d’Apple. Dites-le n’en garde aucune copie. Nos descriptions sont originales.'),
      p('Atelier : 20 leçons sur les sons de l’anglais, 49 jeux de rôle originaux, 794 mots et expressions et 286 phrases de la vie courante, 207 leçons de grammaire originales (2 558 exercices), un tableau de 65 quantifieurs, 72 faux amis et 100 phrasal verbs vérifiés dans le Wiktionary, 63 phrases de parler naturel. La plupart des mots d’argot ont été vérifiés dans des dictionnaires et des guides, cités sous chaque liste.'),
      p('Géographie : cartes de ', a('https://www.naturalearthdata.com', 'Natural Earth'), ' (domaine public), frontières selon la norme ISO 3166 ; drapeaux de ', a('https://github.com/lipis/flag-icons', 'flag-icons'), ' (licence MIT) ; photos de Wikimedia Commons, créditées sous chacune. Le corps vu de face et de dos vient de ', a('https://github.com/soroojshehryar/react-muscle-highlighter', 'react-muscle-highlighter'), ' (licence MIT) ; les autres dessins du corps, les définitions et les notes sont de l’application.'),
      p('Répliques de films : de courtes citations, une par film, avec son titre et son année, pour étudier la traduction. Ni image ni son des films. Les réponses fausses et les explications sont originales.'),
      p('« What is this called? » : 2 201 images. Fluent Emoji de Microsoft (MIT), silhouettes de ', a('https://game-icons.net', 'game-icons.net'), ' (CC BY 3.0) et 1 950 photos de Wikimedia Commons, créditées sous chacune.')),
    sec('La voix et l’IA',
      ul(['Sur votre appareil : ', a('https://github.com/usefulsensors/moonshine', 'Moonshine'), ' (MIT) pour l’écoute, LFM2.5 1.2B de ', a('https://www.liquid.ai', 'Liquid AI'), ' (LFM Open License v1.0) pour les conversations, avec ', a('https://github.com/huggingface/transformers.js', 'Transformers.js'), '. Les modèles viennent de Hugging Face.'],
        ['En ligne, si vous le choisissez : Whisper large d’OpenAI (MIT) pour l’écoute et Gemma 4 de Google pour les conversations, chez ', a('https://developers.cloudflare.com/workers-ai/platform/data-usage/', 'Cloudflare'), '.'])),
    sec('Les contenus de Dites-le',
      p('Les textes, leçons, dialogues et exercices écrits pour Dites-le sont sous licence ', a('https://creativecommons.org/licenses/by-nc/4.0/deed.fr', 'CC BY-NC 4.0'), ' : vous pouvez les reprendre en citant Dites-le, sans usage commercial. Le détail est dans le ', a(REPO, 'dépôt public'), '.')),
  ]],
  mentions: ['Mentions légales', () => [
    sec('Éditeur',
      p('Dites-le est un site personnel, gratuit et sans but commercial, édité par un particulier.'),
      p('Contact en privé : l’adresse e-mail est sur ', a(ME, 'la page personnelle de l’éditeur'), '.'),
      p('Signaler une erreur ou demander un retrait : par e-mail aussi, ou sur ', a(`${REPO}/issues`, 'la page des demandes, sur GitHub'), '. Celle-ci est publique : n’y écrivez rien de personnel.')),
    sec('Hébergement',
      p('Le site : GitHub, Inc., 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, États-Unis. ', a('https://github.com', 'github.com')),
      p('Le relais des conversations et de l’écoute en ligne : Cloudflare, Inc., 101 Townsend Street, San Francisco, CA 94107, États-Unis. ', a('https://www.cloudflare.com', 'cloudflare.com'))),
    sec('Conception',
      p('Ce site a été conçu et développé avec Claude, l’IA d’', a('https://www.anthropic.com', 'Anthropic'), '. Une grande partie des textes, des leçons et des dialogues a été écrite avec son aide : des erreurs sont possibles, signalez-les.'),
      p('Dites-le n’est affilié ni à Anthropic, ni aux éditeurs, dictionnaires et services cités.')),
    sec('Vos données',
      h('p', {}, h('b', {}, 'En bref : pas de compte, pas de cookie, pas de publicité, pas de mesure d’audience.'), ' Nous ne savons pas qui vous êtes, et nous ne gardons rien sur vous.'),
      ul('Vos progrès et vos réglages sont enregistrés dans votre navigateur, sur votre appareil. Nous n’y avons pas accès. Vous pouvez tout effacer en bas de la page Réglages.',
        'Écoute en ligne et IA en ligne, seulement si vous les choisissez : l’enregistrement ou le texte passe par Cloudflare pour être traité, et nous ne le conservons pas. Votre adresse IP sert un instant à limiter les abus.',
        'Si vous connectez votre propre IA : la conversation va directement de votre appareil à ce service, par une connexion chiffrée, selon ses règles de confidentialité et à vos frais. Nous ne la voyons pas. La clé reste sur votre appareil ; nous ne la recevons jamais.',
        'Comme tout hébergeur, GitHub enregistre l’adresse IP des visiteurs pour des raisons de sécurité.',
        'Pour afficher un mot, une image ou une vidéo, votre navigateur interroge directement les sources citées (Wikimedia, Tatoeba, Internet Archive, PeerTube, Hugging Face, Apple et les éditeurs pour les podcasts…), qui voient votre adresse IP.'),
      h('h3', {}, 'Pourquoi, et combien de temps'),
      ul(['Votre voix et vos textes en ligne : parce que vous l’avez choisi (votre consentement). Le temps de vous répondre, pas plus. Vous pouvez changer d’avis à tout moment dans les ', h('a', { href: '?m=reglages' }, 'Réglages'), '.'],
        ['Votre adresse IP : pour faire marcher le site et le protéger des abus (notre intérêt légitime). Nous n’en gardons pas de trace. GitHub et Cloudflare suivent leurs propres règles : ', a('https://docs.github.com/fr/site-policy/privacy-policies/github-general-privacy-statement', 'GitHub'), ', ', a('https://www.cloudflare.com/fr-fr/privacypolicy/', 'Cloudflare'), '.'],
        'Ces deux entreprises sont américaines : ces données peuvent être traitées aux États-Unis et dans d’autres pays, avec les garanties prévues par leurs contrats.'),
      h('h3', {}, 'Vos droits'),
      p('Vous pouvez demander à voir, corriger ou effacer vos données, en limiter l’usage, vous y opposer ou retirer votre accord. En pratique, tout est sur votre appareil, et vous avez la main : les Réglages permettent d’en faire une copie ou de tout effacer. Nous n’avons rien qui nous permette de vous reconnaître.'),
      p('Pour une question ou une demande sur vos données, écrivez-nous en privé : l’adresse e-mail est sur ', a(ME, 'la page personnelle de l’éditeur'), '.'),
      p('Vous pouvez aussi vous plaindre à l’autorité de votre pays : la ', a('https://www.cnil.fr/fr/plaintes', 'CNIL'), ' en France, l’', a('https://ico.org.uk/make-a-complaint/', 'ICO'), ' au Royaume-Uni, l’', a('https://www.oaic.gov.au/privacy/privacy-complaints', 'OAIC'), ' en Australie.')),
    sec('Responsabilité',
      p(`Dites-le est un outil d’apprentissage, en version d’essai et fourni tel quel : il peut changer, s’arrêter ou se tromper. ${NOT_ADVICE}`)),
  ]],
  charte: ['Charte d’utilisation', () => [
    h('section', { class: 'card' }, h('h2', {}, 'En bref'), summary()),
    sec('Apprendre',
      ul('Se tromper fait partie du jeu : personne ne voit vos erreurs.',
        'La reconnaissance vocale se trompe aussi, surtout avec un accent ou du bruit. Une note basse ne veut pas dire que vous parlez mal.',
        'Tous les accents se valent. Le but est d’être compris, pas d’effacer le vôtre.')),
    sec('Les conversations avec l’IA',
      ul('Vous parlez à un programme qui joue un rôle, jamais à une vraie personne.',
        'Pas de propos haineux, sexuels, menaçants ou illégaux. L’IA refuse d’y répondre.',
        'Ne donnez pas de vraies informations, ni sur vous ni sur quelqu’un d’autre : nom complet, adresse, date de naissance, numéro de carte, dossier médical.',
        'N’essayez pas de détourner l’IA, ni de surcharger le service : il est gratuit, et partagé entre tous.',
        'Avant 15 ans, utilisez les conversations avec un adulte.')),
    sec('Ce que Dites-le n’est pas',
      ul('Un avis médical, juridique ou financier.',
        'Un service d’urgence. En danger, appelez le 112 en Europe, le 999 au Royaume-Uni, le 000 en Australie.',
        'Un examen : les niveaux et les étoiles n’ont pas de valeur officielle.')),
    sec('Partager',
      ul('Vous pouvez partager l’app et ses contenus, sans en faire commerce, en citant Dites-le et ses sources.',
        'Ne reprenez pas les voix, les photos et les vidéos sans vérifier leur licence, indiquée à côté.')),
    sec('Un problème ?', p('Une erreur, un contenu gênant, une idée ? ', a(`${REPO}/issues`, 'Dites-le-nous sur GitHub'), '. La page est publique : n’y mettez rien de personnel.')),
  ]],
};
export const pageTitle = (id) => (PAGES[id] || PAGES.sources)[0];
export function mountPage(root, id, back) {
  const [title, body] = PAGES[id] || PAGES.sources;
  root.replaceChildren(h('div', { class: 'settop' }, h('button', { type: 'button', class: 'link-btn', onclick: back }, '← Retour'), h('h1', {}, title)), ...body());
}

/** The first visit (or a new version of the charter): the summary, once. */
export function welcome() {
  let read = 0;
  try { read = Number(localStorage.getItem(CHARTER_KEY)) || 0; } catch { return; /* storage blocked: it would come back every time */ }
  if (read >= CHARTER || document.querySelector('dialog[open]')) return;
  const done = () => { try { localStorage.setItem(CHARTER_KEY, String(CHARTER)); } catch { /* private mode */ } };
  // Kept at the tap: "close" comes a moment later, maybe after the page is gone.
  const leave = () => { done(); d.close(); };
  const d = h('dialog', { class: 'voicebox welcome', 'aria-labelledby': 'welcome-t' });
  d.append(...[h('h2', { id: 'welcome-t', tabindex: '-1', autofocus: '' }, 'Bienvenue dans Dites-le'), document.documentElement.dataset.wiped ? h('p', { class: 'wiped', role: 'status' }, '✓ Tout a été effacé. Vous repartez de zéro.') : null, h('p', {}, 'Cinq choses à savoir avant de commencer.'), summary(),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'primary big', onclick: leave }, 'J’ai compris'), h('a', { href: '?m=infos&p=charte', onclick: leave }, 'Lire la charte'))].filter(Boolean));
  d.addEventListener('close', () => { done(); d.remove(); });
  document.body.append(d);
  d.showModal();
}
