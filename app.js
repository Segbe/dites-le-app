// Dites-le — client. No framework, no innerHTML: every piece of text coming
// from the server is inserted with DOM APIs (text nodes), which together with
// the Trusted Types CSP makes DOM-based XSS impossible.
//
// All data goes through ./api.js. The server edition's api.js calls our own
// /api/ routes; the GitHub Pages edition swaps in site/api.js, which calls the
// open dictionaries directly from the browser.
import { get, set } from './settings.js';
import { playerFor } from './player.js';
import { podcastCard } from './podcasts.js';
import { FR_WORD, fold as foldFr, warmFrench, frenchWords, suggestFrench, lookupFrench, definitions, definitionList, publishers, frenchEntry, english, brief, langSwitch, isFrenchToo, hint } from './french.js';
import './quick.js';
import { api } from './api.js';
import { h, $, parkFrames, unparkFrames } from './dom.js';
import { mountVerbs, openGroup } from './verbs.js';
import { mountIdioms, idiomsBank } from './idioms.js';
import { scriptURL } from './trust.js';
import { sayIt, stopListening } from './sayit.js';
import { mountAtelier, paneUrl, noteUrl, parkAtelier, isSub, watchDue, SUBS } from './atelier.js';
import { dailyCard, progressCard, initDaily, refreshDaily, openLevel } from './daily.js';
import { mountSettings } from './settings-page.js';
import { finishLogin } from './ownai.js';
import { resume } from './ownai-panel.js';
import { mountPage, pageTitle, welcome } from './pages.js';
import { initSoundMap, openLesson } from './soundmap.js';
import { pronMenu, mountPronPractice } from './pronpractice.js';
import { playUrl, speak, canSpeak, stopAudio, isSlow, setSlow } from './audio.js';
import { voiceOf as recorded } from './realvoice.js';
import { humanSentences, sayButton, loadSentences, playSentence, playInSentence, hasSentence, findRecording, within, notice } from './sentences.js';
import { preloadImages } from './prefetch.js';
import { wordQuiz } from './wordquiz.js';
const WORD_RE = /^[A-Za-z](?:[A-Za-z'’-]|\s(?=[A-Za-z])){0,47}$/;
const VIDEO_RE = /^[A-Za-z0-9_-]{11}$/;

// Tips of the dictionary → lessons of the sounds course.
const LESSON = { 'θ': 'th', 'ð': 'dh', h: 'h', r: 'r', 'ɪ': 'i', 'iː': 'i', 'æ': 'ae', 'ʌ': 'uh', 'ɜː': 'er', 'ə': 'schwa', 'ʊ': 'u', 'eɪ': 'ei', 'oʊ': 'ou', 'əʊ': 'ou', 'ŋ': 'ng', w: 'w', 'tʃ': 'ch', 'dʒ': 'j', finale: 'finals', '-ed': 'endings' };
const safeHttps = (u) => {
  try { const x = new URL(u); return x.protocol === 'https:' ? x.href : null; } catch { return null; }
};

// ------------------------------------------------------------ local store
const RECENT_KEY = 'dl.recent.v1';
function getRecent() {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(v) ? v.filter((w) => typeof w === 'string' && (WORD_RE.test(w) || FR_WORD.test(w.replace(/^fr:/, '')))).slice(0, 10) : [];
  } catch { return []; }
}
function addRecent(w) {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify([w, ...getRecent().filter((x) => x !== w)].slice(0, 10))); } catch { /* private mode */ }
}
function renderRecent() {
  const list = getRecent();
  $('recent-wrap').hidden = !list.length;
  $('recent').replaceChildren(...list.map((w) => (w.startsWith('fr:')
    ? h('button', { type: 'button', 'data-f': w.slice(3) }, h('span', { lang: 'fr' }, w.slice(3)), h('span', { class: 'lg' }, 'FR'))
    : h('button', { type: 'button', 'data-w': w }, w))));
}

// ------------------------------------------------------------------- audio
// ---------------------------------------------------------- record yourself
let recorder = null;
let myVoiceUrl = null;
function recordButton() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return null;
  const mine = h('button', { type: 'button', class: 'ghost', hidden: true }, 'Ma voix');
  const btn = h('button', { type: 'button', class: 'ghost rec' }, 'S’enregistrer');
  mine.addEventListener('click', () => myVoiceUrl && playUrl(myVoiceUrl, null));
  btn.addEventListener('click', async () => {
    if (recorder?.state === 'recording') return recorder.stop();
    stopAudio();
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch {
      btn.textContent = 'Micro refusé';
      return;
    }
    const chunks = [];
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      if (myVoiceUrl) URL.revokeObjectURL(myVoiceUrl);
      myVoiceUrl = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType }));
      btn.textContent = 'Recommencer';
      mine.hidden = false;
      playUrl(myVoiceUrl, null);
    };
    recorder.start();
    btn.textContent = 'Stop';
    setTimeout(() => recorder?.state === 'recording' && recorder.stop(), 4000);
  });
  return [btn, mine];
}

// -------------------------------------------------------------- rendering
function ipaNode(text) {
  // Colour the stress marks so learners see where the accent falls.
  const parts = text.split(/([ˈˌ])/);
  return h('span', { class: 'ipa' }, '/', parts.map((p) => (p === 'ˈ' || p === 'ˌ' ? h('span', { class: 'st' }, p) : p)), '/');
}

/**
 * The page of an English word, filled as the answers arrive: what the app knows
 * by itself at once (translation, definitions), then the human voices, the
 * examples and the videos from the open dictionaries.
 */
function entryPage(word) {
  stopAudio();
  const accLabel = { uk: 'UK', us: 'US', au: 'AU', ca: 'CA', ie: 'IE', nz: 'NZ', sc: 'SC' };
  const slot = (cls) => h('div', { class: cls, hidden: true });
  const put = (el, ...kids) => { el.replaceChildren(...kids.flat(5).filter(Boolean)); el.hidden = !el.childNodes.length; };
  const [sw, prons, bref, fr, tips, reference, en, phrases, videos, quiz, voices, sources] = ['', 'prons', '', 'o1', 'o2', 'o3', 'o4', 'o5', 'o6', 'wqslot', '', ''].map(slot);
  const title = h('h1', { class: 'word', lang: 'en' }, word);
  const listen = h('div', { class: 'listen' });
  const openFr = (w) => go(w, 'fr');

  // Kept from one filling to the next: a recording may be going on.
  const say = sayIt(word); // the learner says the word, the button shows the score
  say?.classList.add('big');
  const slowBtn = h('button', { type: 'button', class: 'ghost', 'aria-pressed': String(isSlow()) }, 'Lent');
  slowBtn.addEventListener('click', () => {
    setSlow(!isSlow());
    slowBtn.setAttribute('aria-pressed', String(isSlow()));
  });
  const tools = [say, slowBtn, ...(recordButton() || [])].filter(Boolean);
  const play = (label, small, fn, title2) => {
    const b = h('button', { type: 'button', class: 'play', title: title2 }, h('span', { class: 'ic', 'aria-hidden': 'true' }), label, ' ', small ? h('small', {}, small) : null);
    b.addEventListener('click', () => fn(b));
    return b;
  };
  const setListen = (...first) => {
    // The tools stay in the page (moving them would stop a recording).
    for (const x of [...listen.children]) if (!tools.includes(x)) x.remove();
    if (!tools[0]?.isConnected) listen.append(...tools);
    listen.prepend(...first);
  };
  setListen(play('Listen', '', (b) => playWord(word, b)));

  const exampleList = (examples) => examples.length ? h('ul', { class: 'ex' }, examples.map((ex) => h('li', {}, h('i', { lang: 'en' }, ex.en, sayButton(ex.en)), ex.fr ? h('span', {}, ex.fr) : null))) : null;
  /** Broad transcriptions only: « laɪt », not « ɫɐɪ̯ʔ ». */
  const plain = (list) => {
    const seen = new Set();
    const l = list.map((p) => ({ ...p, text: p.text.replace(/[\u032f\u035c\u0361.]/g, '') })); // « d͡ʒ », « vɛ.dʒə »: the same sounds
    const broad = l.filter((p) => !/[ɫʔ\u0300-\u036f]/.test(p.text));
    return (broad.length ? broad : l).filter((p) => { const k = p.text.replace(/[ˈˌ.]/g, ''); return !seen.has(k) && seen.add(k); });
  };
  let ipa1 = ''; // the one the quiz asks about
  const showIpa = (list) => { const l = plain(list); ipa1 = (l.find((p) => /ˈ/.test(p.text)) || l[0])?.text || ''; return put(prons, l.map((p) => h('span', {}, p.accent ? h('span', { class: 'acc' }, accLabel[p.accent] || p.accent.toUpperCase()) : null, ipaNode(p.text)))); };
  const showDefs = (found) => put(reference, h('section', { class: 'card refdefs' }, h('h2', {}, 'Définitions en anglais', found.word !== word.toLowerCase() ? h('span', { class: 'note' }, ` (${found.word})`) : null), definitionList(found, { open: (w) => (WORD_RE.test(w) ? () => go(w, 'en') : null) })));
  let more = false; // videos and sentences asked for

  const el = h('article', { class: 'entry' },
    h('div', { class: 'head' }, sw, title, prons, bref, listen),
    h('div', { class: 'cols' }, h('div', { class: 'stackc' }, fr, reference, en, phrases), h('div', { class: 'stackc' }, tips, videos)),
    quiz, publishers(word, 'en'), voices, sources);

  /** Sentences and videos don't depend on the dictionary. */
  const extras = (examples = [], tipList = [], lemmas = []) => {
    if (more) return;
    more = true;
    const hard = tipList.find((t) => LESSON[t.sound]);
    wordQuiz(title.textContent, { ipa: ipa1, also: lemmas, playWord, lesson: hard ? { id: LESSON[hard.sound], sound: hard.sound === 'finale' ? 'final' : hard.sound } : null, go: (url) => navigate(url, { open: true, fresh: true }) })
      .then((q) => put(quiz, q)).catch((e) => console.error('quiz', e));
    put(phrases, humanSentences([title.textContent], { extra: examples }));
    const box = h('section', { class: 'videos card' }, h('h2', {}, 'Vidéos courtes'), h('div', { class: 'skel' }));
    put(videos, box);
    loadVideos(title.textContent, box);
  };
  /** The app's own files: { d, f } and the American pronunciation. */
  const local = (known, ipa) => {
    if (known?.f) put(bref, brief(known.f, openFr));
    if (known?.d) showDefs({ word: word.toLowerCase(), list: known.d });
    if (ipa && prons.hidden) showIpa([{ text: ipa, accent: 'us' }]);
    isFrenchToo(word).then((yes) => { if (yes) put(sw, langSwitch(word, 'en', go)); }).catch(() => {});
  };
  const fill = (d) => {
    title.textContent = d.word;
    if (d.ipa.length) showIpa(d.ipa);
    if (d.audio.length) {
      // One voice for each accent first (British, American…), the others behind « + ».
      const firsts = d.audio.filter((a, i) => ['uk', 'us'].includes(a.accent) && d.audio.findIndex((x) => x.accent === a.accent) === i);
      const order = [...firsts, ...d.audio.filter((a) => !firsts.includes(a))];
      const buttons = order.map((a) => play((a.label || 'Listen').replace(/\s*\(.*\)\s*$/, ''), 'voix humaine', (b) => playUrl(api.audioSources(a), b), `Voix humaine · ${a.source}${a.speaker ? ' · ' + a.speaker : ''}`));
      const rest = buttons.splice(2);
      if (rest.length) {
        const plus = h('button', { type: 'button', class: 'ghost' }, `+ ${rest.length} voix`);
        plus.addEventListener('click', () => plus.replaceWith(...rest));
        buttons.push(plus);
      }
      setListen(...buttons);
      put(voices, h('p', { class: 'src' }, 'Voix : ', d.audio.map((a, i) => {
        const url = safeHttps(a.page);
        const name = [a.label, a.speaker].filter(Boolean).join(', ');
        return [i ? ' · ' : '', url ? h('a', { href: url, rel: 'noopener noreferrer' }, name || a.source) : name || a.source, a.license ? ` (${a.license})` : ''];
      }), ' · auteurs et licences sur Wikimedia Commons.'));
    } else {
      const robot = canSpeak() ? play('Listen', 'device voice', () => speak(d.word)) : null;
      setListen(...[robot].filter(Boolean));
      put(voices, h('p', { class: 'src' }, 'Personne n’a encore enregistré ce mot seul. ', robot ? 'C’est la voix de synthèse de votre appareil qui le lit.' : null));
      // Heard in a real sentence, if we have one.
      hasSentence(d.word).then((yes) => {
        if (!yes || d.word !== title.textContent) return;
        setListen(...[play('In a sentence', 'voix humaine', (b) => playInSentence(d.word, b)), robot].filter(Boolean));
      });
    }
    if (d.tips.length) {
      put(tips, h('section', { class: 'tips card' },
        h('h2', {}, 'Conseils pour bien le dire'),
        h('ul', {}, d.tips.map((t) => h('li', {}, h('span', { class: 'snd' }, t.sound), h('span', {}, t.text, LESSON[t.sound] ? [' ', h('button', { type: 'button', class: 'link-btn', onclick: () => openLesson(LESSON[t.sound]) }, 'La leçon →')] : null))))));
    }
    if (d.fr.length) {
      put(fr, h('section', { class: 'card' },
        h('h2', {}, 'Sens en français'),
        d.fr.map((s) => [
          h('h3', {}, s.pos),
          h('ol', { class: 'defs' }, s.defs.map((def) => {
            let lemma = null;
            if (def.lemma && WORD_RE.test(def.lemma)) {
              lemma = h('button', { type: 'button', class: 'lemma' }, `→ ${def.lemma}`);
              lemma.addEventListener('click', () => go(def.lemma, 'en'));
            }
            return h('li', {}, def.text, lemma, exampleList(def.examples));
          })),
        ])));
    }
    const wiktionary = (open) => d.en.length ? h('details', { class: 'en card', open },
      h('summary', {}, open ? 'Définitions en anglais' : 'D’autres définitions, du Wiktionary'),
      d.en.map((m) => [
        h('h3', {}, m.posFr),
        h('ol', { class: 'defs', lang: 'en' }, m.defs.map((def) => h('li', {}, def.text, def.example ? exampleList([{ en: def.example, fr: '' }]) : null))),
      ])) : null;
    if (reference.hidden) {
      // « walked »: the definitions of « walk ».
      definitions(...d.fr.flatMap((s) => s.defs.map((x) => x.lemma)).filter(Boolean)).then((found) => { if (found) showDefs(found); put(en, wiktionary(!found)); }).catch(() => put(en, wiktionary(true)));
    } else put(en, wiktionary(false));
    put(sources, h('p', { class: 'src' }, 'Sources : ',
      d.sources.map((s, i) => {
        const url = safeHttps(s.url);
        return [i ? ' · ' : '', url ? h('a', { href: url, rel: 'noopener noreferrer' }, s.name) : s.name, ` (${s.license})`];
      }),
      d.partial ? ' · une source était indisponible, résultat partiel.' : ''));
    extras(d.examples || [], d.tips, d.fr.flatMap((s) => s.defs.map((x) => x.lemma)).filter(Boolean).slice(0, 2));
  };
  /** The open dictionaries don't answer, or don't have it: what we have is still good. */
  const alone = (text) => { put(sources, h('p', { class: 'src' }, text)); extras(); };
  return { el, local, fill, alone };
}

const fmtTime = (sec) => (sec ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : '');
const fmtDate = (d) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};

// Shows the word in bold inside a caption, with text nodes only.
function highlight(text, word) {
  const esc = word.replace(/[^a-zA-Z' -]/g, '').replace(/ /g, '\\s+');
  if (!esc) return text;
  return text.split(new RegExp(`(\\b${esc}(?:e?s|e?d|ing)?\\b)`, 'i')).map((part, i) => (i % 2 ? h('b', {}, part) : part));
}

function videoCard(v, word, onPlay) {
  const srcs = [v.thumb, v.thumb2].filter(Boolean).map((t) => api.imgSrc(t)).filter(Boolean);
  const img = srcs.length ? h('img', { src: srcs[0], alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' }) : null;
  // Missing frame grab: try the programme's picture, then show the plain tile.
  img?.addEventListener('error', () => {
    const next = srcs.indexOf(img.getAttribute('src')) + 1;
    if (next > 0 && next < srcs.length) img.src = srcs[next];
    else img.remove();
  });
  const meta = v.source === 'tv'
    ? [v.author, fmtDate(v.date), fmtTime(v.seconds)]
    : [v.author, fmtTime(v.seconds), v.licence];
  const b = h('button', { type: 'button', class: 'thumb' },
    h('span', { class: 'pic' }, img, v.topic ? h('span', { class: 'topic' }, v.topic) : null),
    v.source === 'tv'
      ? h('span', { class: 't cap', lang: 'en' }, '« ', highlight(v.snippet, word), ' »')
      : h('span', { class: 't', lang: 'en' }, v.title),
    h('span', { class: 'a' }, meta.filter(Boolean).join(' · ')));
  b.addEventListener('click', () => {
    for (const x of b.parentElement?.querySelectorAll('.thumb') || []) x.removeAttribute('aria-current');
    b.setAttribute('aria-current', 'true');
    onPlay(v);
  });
  return b;
}

function youtubeEmbed(origin, kind, id) {
  const o = safeHttps(origin);
  if (!o || !VIDEO_RE.test(id)) return null;
  const u = new URL(`/embed/${id}`, o);
  const params = kind === 'invidious'
    ? { autoplay: '1', local: 'true', related_videos: 'false', comments: 'false', quality: 'medium' }
    : { autoplay: '1', rel: '0', playsinline: '1', modestbranding: '1' };
  for (const [k, val] of Object.entries(params)) u.searchParams.set(k, val);
  return u.href;
}

function showPlayer(stage, { src, title, page, pageLabel, referrer, scroll = true }) {
  if (!safeHttps(src)) return;
  stopAudio();
  const frame = h('iframe', {
    src, title, loading: 'lazy',
    allow: 'autoplay; fullscreen; picture-in-picture; encrypted-media',
    // No popups, no top-level navigation, no forms: the player stays in its box.
    sandbox: 'allow-scripts allow-same-origin allow-presentation',
    referrerpolicy: referrer || 'no-referrer',
  });
  const row = h('div', { class: 'row' });
  const pageUrl = safeHttps(page);
  if (pageUrl) row.append(h('a', { href: pageUrl, rel: 'noopener noreferrer', class: 'note' }, pageLabel));
  stage.replaceChildren(frame, row);
  if (scroll) frame.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

/** A row of TV clips; the first one is shown in the player straight away. */
function tvReel(clips, phrase, stage) {
  const play = (c, scroll = true) => showPlayer(stage, {
    src: c.embed, title: c.title, page: c.page, pageLabel: 'Voir l’émission sur Internet Archive', scroll,
  });
  const reel = h('div', { class: 'reel' }, clips.map((v) => videoCard(v, phrase, play)));
  reel.firstElementChild?.setAttribute('aria-current', 'true');
  play(clips[0], false);
  return reel;
}

/** TV clips for a phrase, fetched once (the static edition caches, the server sets HTTP caching). */
const tvCache = new Map();
function tvClips(phrase) {
  const key = phrase.toLowerCase();
  if (!tvCache.has(key)) {
    const p = (api.tvClips ? api.tvClips(phrase) : Promise.resolve(null)).catch(() => null);
    tvCache.set(key, p);
    p.then((c) => { if (!c) tvCache.delete(key); });
  }
  return tvCache.get(key);
}

/** Load a phrase's clips and their first pictures before the card is opened. */
async function prefetchTv(phrase) {
  const clips = await tvClips(phrase);
  if (clips?.length) preloadImages(clips.map((c) => (c.thumb ? api.imgSrc(c.thumb) : '')));
}

/** TV clips where a phrase is said, with the in-page player (idioms module). */
function tvBlock(phrase) {
  const box = h('div', { class: 'tvblock' });
  const stage = h('div', { class: 'player' });
  const search = h('a', { href: `https://archive.org/details/tv?q=${encodeURIComponent(`"${phrase.toLowerCase()}"`)}`, rel: 'noopener noreferrer' }, 'chercher sur Internet Archive');
  box.append(h('p', { class: 'note' }, 'Recherche d’extraits télévisés…'), h('div', { class: 'skel' }));
  (async () => {
    const clips = await tvClips(phrase);
    if (!clips?.length) {
      box.replaceChildren(h('p', { class: 'note' }, clips ? 'Pas d’extrait télévisé trouvé pour cette expression. Vous pouvez ' : 'La recherche d’extraits ne répond pas. Vous pouvez ', search, '.'));
      return;
    }
    box.replaceChildren(
      h('p', { class: 'note' }, 'Une minute d’émission autour de l’expression (Internet Archive). Écoutez le passage cité, ou choisissez un autre extrait.'),
      stage,
      tvReel(clips, phrase, stage));
  })();
  return box;
}

async function loadVideos(word, box) {
  const data = await api.videos(word).catch(() => null);
  const youglish = h('a', { href: `https://youglish.com/pronounce/${encodeURIComponent(word)}/english`, rel: 'noopener noreferrer' }, 'Plus d’exemples sur YouGlish');
  const stage = h('div', { class: 'player' });
  const parts = [h('h2', {}, 'Vidéos')];

  const clips = data?.clips || [];
  const tvSearch = h('a', { href: `https://archive.org/details/tv?q=${encodeURIComponent(`"${word.toLowerCase()}"`)}`, rel: 'noopener noreferrer' }, 'Extraits de journaux télévisés sur Internet Archive');
  if (!clips.length) {
    parts.push(h('h3', {}, 'Le mot en contexte'), h('p', { class: 'note' }, 'Écoutez-le dans de vrais journaux télévisés : ', tvSearch, '.'));
  } else {
    parts.push(
      h('h3', {}, 'Le mot en contexte'),
      h('p', { class: 'note' }, 'De vraies personnes le disent à la télévision : une minute d’émission autour du mot (Internet Archive). Écoutez le passage cité, ou choisissez un autre extrait.'),
      stage,
      tvReel(clips, word, stage));
  }

  const lessons = data?.lessons || [];
  if (lessons.length) {
    parts.push(
      h('h3', {}, 'Leçons sur les sons difficiles'),
      h('p', { class: 'note' }, 'Courtes leçons de prononciation, sur PeerTube.'),
      h('div', { class: 'reel' }, lessons.map((v) => videoCard(v, word, (c) => showPlayer(stage, {
        src: c.embed, title: c.title, page: c.page, pageLabel: 'Voir la vidéo sur PeerTube',
      })))));
  }

  const yt = data?.youtube;
  if (yt?.player && yt.videos?.length) {
    parts.push(
      h('h3', {}, 'YouTube'),
      h('div', { class: 'reel' }, yt.videos.filter((v) => VIDEO_RE.test(v.id)).map((v) => videoCard(v, word, (c) => showPlayer(stage, {
        src: youtubeEmbed(yt.player.origin, yt.player.kind, c.id), title: c.title,
        // YouTube's embed requires the site's origin as referrer.
        referrer: yt.player.kind === 'invidious' ? 'no-referrer' : 'strict-origin',
      })))));
  }

  if (parts.length === 1) parts.push(h('p', { class: 'note' }, 'Aucune vidéo trouvée pour ce mot. '));
  if (!stage.isConnected && !parts.includes(stage)) parts.push(stage);
  parts.push(h('p', { class: 'note' }, youglish));
  if (box.isConnected) box.replaceChildren(...parts);
}

function renderMessage(text, words = []) {
  const box = h('div', { class: 'msg' }, h('p', {}, text));
  if (words.length) {
    box.append(h('p', { class: 'note' }, 'Vouliez-vous dire :'), h('div', { class: 'chips' }, words.filter((w) => w.fr || WORD_RE.test(w)).map((w) => (w.fr ? h('button', { type: 'button', 'data-f': w.fr, lang: 'fr' }, w.fr) : h('button', { type: 'button', 'data-w': w }, w)))));
  }
  $('result').replaceChildren(box);
}

// ------------------------------------------------------------- navigation
let lookupCtl = null;
const nothing = (word, near) => renderMessage(`Aucun résultat pour « ${word} ».`, near);
/** A French word: its English equivalents, from the app's own files. */
async function lookupFr(word) {
  lookupCtl?.abort();
  const ctl = lookupCtl = new AbortController();
  $('band').classList.add('compact');
  $('q').value = word;
  document.title = `${word} en anglais · Dites-le`;
  $('result').replaceChildren(h('div', { class: 'entry' }, h('div', { class: 'skel big' }), h('div', { class: 'skel' })));
  let d = null;
  let near = [];
  try {
    d = await lookupFrench(word);
    if (!d) near = await suggestFrench(word.slice(0, Math.max(2, word.length - 2)), 6);
  } catch {
    if (!ctl.signal.aborted) renderMessage('Connexion impossible. Vérifiez votre réseau et réessayez.');
    return;
  }
  if (ctl.signal.aborted) return;
  if (!d) { nothing(word, near.map((x) => ({ fr: x.w }))); return; }
  addRecent(`fr:${d.word}`);
  $('result').replaceChildren(frenchEntry(d, { playWord, go, openWord: (w) => go(w, 'en'), canOpen: (w) => WORD_RE.test(w) }));
}
async function lookup(word) {
  lookupCtl?.abort();
  const ctl = lookupCtl = new AbortController();
  $('band').classList.add('compact');
  $('q').value = word;
  document.title = `${word} · Dites-le`;
  $('result').replaceChildren(h('div', { class: 'entry' }, h('div', { class: 'skel big' }), h('div', { class: 'skel' }), h('div', { class: 'skel' })));
  const page = entryPage(word);
  const show = () => { if (!page.el.isConnected && !ctl.signal.aborted) $('result').replaceChildren(page.el); };
  const here = Promise.all([english(word).catch(() => null), api.ipa ? api.ipa(word).catch(() => null) : null]).then(([known, ipa]) => {
    if (ctl.signal.aborted || !known) return false;
    page.local(known, ipa);
    show();
    return true;
  });
  const far = await api.word(word, ctl.signal).catch((e) => ({ ok: false, status: e.name === 'AbortError' ? -1 : 0 }));
  const known = await here;
  if (ctl.signal.aborted) return;
  const d = far.data;
  if (far.ok && d?.found) {
    addRecent(word.toLowerCase() === d.word.toLowerCase() ? d.word : word);
    if (!known) page.local(null, null);
    show();
    page.fill(d);
  } else if (known) {
    addRecent(word);
    page.alone(far.status === 404 ? '' : 'Les dictionnaires en ligne ne répondent pas : voici ce que l’app sait toute seule.');
  } else if (far.status === 404) {
    nothing(word, d?.suggestions || []);
  } else if (far.status === 429) {
    renderMessage('Trop de recherches d’un coup. Patientez quelques secondes.');
  } else {
    renderMessage(far.status ? 'Le dictionnaire est momentanément indisponible. Réessayez dans un instant.' : 'Connexion impossible. Vérifiez votre réseau et réessayez.');
  }
}

/**
 * Look a word up. lang: 'en', 'fr', or nothing for what was typed in the
 * search box: a word that exists only in French goes from French to English;
 * one that is in both is taken as English, and its page has a switch.
 */
let asked = 0;
async function go(raw, lang) {
  const word = String(raw).normalize('NFC').replace(/’/g, "'").trim().replace(/\s+/g, ' ');
  const mine = ++asked;
  clearTimeout(suggTimer);
  suggRun++;
  hideSugg();
  if (!FR_WORD.test(word)) {
    renderMessage('Tapez un mot anglais ou français (lettres, apostrophe ou tiret, 48 caractères maximum).');
    return;
  }
  let to = lang;
  if (!to) {
    const found = await within(frenchWords(word).catch(() => []), 1500);
    if (mine !== asked) return;
    // Without its accents (« ecole »), a word is only French if English hasn't got it.
    to = !WORD_RE.test(word) || (found?.length && !found.some((x) => x.e && foldFr(x.w) === foldFr(word)) && !(await isEnglish(word, found))) ? 'fr' : 'en';
    if (mine !== asked) return;
  }
  navigate(`?${to === 'fr' ? 'f' : 'w'}=${encodeURIComponent(word)}`, { fresh: true });
}
/** An English word, when the spelling typed isn't the French one's (« deja », « resume »). */
async function isEnglish(word, found) {
  const low = word.toLowerCase();
  if (found.some((x) => x.w.toLowerCase() === low)) return false;
  return Boolean((await within(api.suggest(low).catch(() => []), 1500))?.includes(low));
}

// ---------------------------------------------------------------- modules
// Six modules share the page (settings: ?m=reglages, plain pages:
// ?m=infos&p=…): "Prononciation" (dictionary), "Verbes
// irréguliers" (?m=verbes), "Expressions" (?m=expressions) and "Atelier"
// (?m=atelier, with its workshops in &s=…).
function showModule(name) {
  const pron = name === 'pron';
  $('band').hidden = !pron;
  $('result').hidden = !pron;
  $('verbs').hidden = name !== 'verbs';
  $('idioms').hidden = name !== 'idioms';
  $('atelier').hidden = name !== 'atelier';
  $('settings').hidden = name !== 'settings';
  $('infos').hidden = name !== 'infos';
  for (const id of ['m-pron', 'm-verbs', 'm-idioms', 'm-atelier']) $(id).removeAttribute('aria-current');
  $({ pron: 'm-pron', verbs: 'm-verbs', idioms: 'm-idioms', atelier: 'm-atelier' }[name])?.setAttribute('aria-current', 'page');
}

/**
 * Play a word with a human recording: of the word alone when the dictionary
 * has one, else of a sentence that has it. The device's voice only speaks if
 * the learner asked for it. quiet: the sentence isn't shown (games).
 */
const wordLookups = new Map();
function lookupWord(word) {
  if (!wordLookups.has(word)) {
    const p = api.word(word).then((r) => (r.ok ? r.data?.audio || [] : [])).catch(() => []);
    wordLookups.set(word, p);
    p.then((a) => { if (!a.length) wordLookups.delete(word); });
  }
  return wordLookups.get(word);
}
async function playWord(word, btn, { quiet = false } = {}) {
  btn?.classList.add('busy');
  const voice = async (w) => { const all = await within(lookupWord(w), 8000); return all?.find((x) => x.accent === get('accent').slice(3).toLowerCase().replace('gb', 'uk')) || all?.[0]; };
  const ours = await recorded(word);
  if (ours) { btn?.classList.remove('busy'); return playUrl([ours.audio.file], btn); }
  // « to book », « a bargain », « got (UK) »: the word itself is the one recorded.
  const bare = word.replace(/^(?:to|an?|the) (?=\S)/i, '').replace(/ \(.*\)$/, '');
  const one = /\s/.test(bare) ? null : await voice(bare);
  const a = one || await voice(word) || null;
  if (a) { btn?.classList.remove('busy'); return playUrl(api.audioSources(a), btn); }
  if (await playInSentence(word, btn, { quiet })) { btn?.classList.remove('busy'); return true; }
  // Nobody says the whole expression: its words, one after the other.
  const words = bare.split(/[\s-]+/);
  const each = words.length > 1 && words.length < 5 ? await Promise.all(words.map(voice)) : [];
  btn?.classList.remove('busy');
  if (each.length && each.every(Boolean)) {
    const [first, ...rest] = each.map((x) => api.audioSources(x));
    if (!quiet) notice(h('b', {}, 'Mot par mot : '), h('span', { lang: 'en' }, words.join(' · ')));
    return playUrl(first, btn, rest);
  }
  if (canSpeak()) return speak(word, undefined, btn);
  if (!quiet) notice('Personne n’a encore enregistré « ', h('span', { lang: 'en' }, word), ' ».');
  return false;
}

let verbsMounted = false;
let idiomsMounted = false;
const shared = () => ({ playWord, prefetchWord: lookupWord, speak, openWord: (w) => go(w, 'en'), canOpen: (w) => WORD_RE.test(w), tvBlock, prefetchTv, humanSentences, loadSentences, sayButton, playSentence, findRecording });

/** Go to an address of the app ('' = home); options: see route(). */
function navigate(search, options) {
  if (location.search !== search) history.pushState({}, '', search || location.pathname);
  route(options);
}
/** The Atelier's hub (null) or a workshop, where it was left unless fresh. */
function atelierNav(sub, { fresh = false } = {}) {
  navigate((!fresh && sub && paneUrl(sub)) || `?m=atelier${sub ? `&s=${sub}` : ''}`, { fresh });
}
const goHome = () => navigate('', { fresh: true });

initDaily((sub) => { if (sub) atelierNav(sub); else navigate(''); });

initSoundMap();
document.addEventListener('dl:lesson', (e) => {
  // The daily path (tour.js) knows the address of each theme.
  if (e.detail.url) { navigate(e.detail.url, { open: true }); return; }
  navigate(`?m=atelier&s=${isSub(e.detail.sub) ? e.detail.sub : 'sounds'}&l=${encodeURIComponent(e.detail.id)}`, { open: true });
});

// What is on screen, and where each module was left: its address, its title.
// Switching modules parks a screen; coming back shows it as it was.
const PLAIN = ['settings', 'infos'];
let before = '';
let settingsPage = null;
const leave = () => navigate(before);
let view = null; // { mod, key }
const last = {};
const scrolls = new Map();
document.addEventListener('dl:url', () => { if (view?.mod === 'atelier') { last.atelier = { ...last.atelier, url: location.search }; noteUrl(location.search); } });

const boxOf = (mod) => $(mod === 'pron' ? 'result' : mod);

/**
 * Show the screen of the current address. fresh: start it again even if it is
 * still there; open: a lesson asked for by name; back: the browser's back or
 * forward button.
 */
function route({ fresh = false, open = false, back = false } = {}) {
  const params = new URLSearchParams(location.search);
  const m = { atelier: 'atelier', expressions: 'idioms', verbes: 'verbs', reglages: 'settings', infos: 'infos' }[params.get('m')] || 'pron';
  const sub = m === 'atelier' && isSub(params.get('s')) ? params.get('s') : null;
  const key = m === 'pron' ? `pron${location.search}` : m === 'atelier' ? `atelier/${sub || 'hub'}` : m === 'infos' ? `infos/${params.get('p')}` : m;
  if (view) {
    scrolls.set(view.key, window.scrollY);
    last[view.mod] = { ...last[view.mod], title: document.title };
    if (view.mod !== m) {
      stopListening();
      if (view.mod === 'atelier') parkAtelier(); else parkFrames(boxOf(view.mod));
    }
  }
  const same = view?.mod === m;
  const theme = open ? params.get('l') : null;
  // Where "← Retour" goes: the last screen that wasn't one of the plain pages.
  if (view && !PLAIN.includes(view.mod)) before = last[view.mod]?.url ?? '';
  const was = last[m];
  last[m] = { url: location.search };
  view = { mod: m, key };
  playerFor(sub === 'podcasts');
  stopAudio();
  hideSugg();
  showModule(m);
  if (!same && m !== 'atelier') unparkFrames(boxOf(m));
  let kept = false;
  if (m === 'atelier') {
    document.title = `${sub ? `${SUBS.find((x) => x.id === sub).title} · ` : ''}Atelier · Dites-le`;
    kept = mountAtelier($('atelier'), sub, shared(), atelierNav, { fresh, open });
  } else if (m === 'idioms') {
    document.title = 'Expressions idiomatiques · Dites-le';
    kept = idiomsMounted;
    if (!idiomsMounted) { idiomsMounted = true; mountIdioms($('idioms'), shared()); } else if (theme) kept = !openTheme(idiomsBank.open(theme));
  } else if (m === 'verbs') {
    document.title = 'Verbes irréguliers · Dites-le';
    kept = verbsMounted;
    if (!verbsMounted) { verbsMounted = true; mountVerbs($('verbs'), { playWord, prefetchWord: lookupWord, speak, openWord: (w) => go(w, 'en') }); } else if (theme) kept = !openTheme(openGroup(theme));
  } else if (m === 'settings') {
    document.title = 'Réglages · Dites-le';
    settingsPage?.stop();
    settingsPage = mountSettings($('settings'), { back: leave, level: () => openLevel(), backup: () => { navigate(''); $('progres')?.scrollIntoView({ block: 'center' }); } });
  } else if (m === 'infos') {
    document.title = `${pageTitle(params.get('p'))} · Dites-le`;
    mountPage($('infos'), params.get('p'), leave);
  } else if (!fresh && !open && was?.url === location.search) {
    kept = true;
    document.title = was.title || document.title;
    refreshDaily();
  } else pronScreen(params);
  window.scrollTo({ top: (kept && !fresh) || back ? scrolls.get(key) || 0 : 0 });
}

/** A theme opened in a module that was already there: its plain address again. */
function openTheme(ok) {
  if (!ok) return false;
  const url = location.search.replace(/&l=.*$/, '');
  history.replaceState(history.state, '', url);
  last[view.mod].url = url;
  return true;
}

/** The first module: an exercise, a word, or the home page. */
function pronScreen(params) {
  lookupCtl?.abort();
  const ex = params.get('ex');
  const w = params.get('w');
  const f = params.get('f');
  if (ex) {
    $('band').classList.add('compact');
    document.title = 'S’entraîner · Dites-le';
    mountPronPractice($('result'), ex, { playWord, speak, openWord: (w2) => go(w2, 'en'), back: goHome });
  } else if (f && FR_WORD.test(f)) lookupFr(f);
  else if (w && WORD_RE.test(w)) lookup(w);
  else {
    $('band').classList.remove('compact');
    $('result').replaceChildren(dailyCard(), podcastCard(), pronMenu((k) => navigate(`?ex=${k}`, { fresh: true })), progressCard());
    $('q').value = '';
    document.title = 'Dites-le · prononciation anglaise';
    renderRecent();
  }
}

// ------------------------------------------------------------ autocomplete
let suggCtl = null;
let suggTimer = 0;
let suggRun = 0; // an answer that comes after the search is dropped
let active = -1;
function hideSugg() {
  $('sugg').hidden = true;
  $('q').setAttribute('aria-expanded', 'false');
  $('q').removeAttribute('aria-activedescendant');
  active = -1;
}
function showSugg(list) {
  const ul = $('sugg');
  if (!list.length) return hideSugg();
  ul.replaceChildren(...list.map(({ w, lang }, i) => {
    const li = h('li', { role: 'option', id: `s${i}`, 'aria-selected': 'false', 'data-lang': lang }, h('span', { lang }, w), h('span', { class: 'lg' }, lang.toUpperCase()));
    li.addEventListener('mousedown', (e) => { e.preventDefault(); go(w, lang); });
    return li;
  }));
  ul.hidden = false;
  // The translation next to each word: often the answer itself.
  list.forEach(({ w, lang }, i) => hint(w, lang).then((t) => { const li = ul.children[i]; if (t && li?.firstChild.textContent === w) li.firstChild.after(h('span', { class: 'sghint', lang: lang === 'en' ? 'fr' : 'en' }, t)); }).catch(() => {}));
  $('q').setAttribute('aria-expanded', 'true');
}
function moveActive(delta) {
  const items = [...$('sugg').children];
  if (!items.length || $('sugg').hidden) return;
  active = (active + delta + items.length) % items.length;
  items.forEach((li, i) => li.setAttribute('aria-selected', String(i === active)));
  $('q').setAttribute('aria-activedescendant', items[active].id);
}

/** Both languages, turn by turn; the words typed in full come first. */
function mixed(q, en, fr) {
  const a = en.map((w) => ({ w, lang: 'en' }));
  const b = fr.map((x) => ({ w: x.w, lang: 'fr' }));
  const all = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) all.push(...[a[i], b[i]].filter(Boolean));
  const full = (x) => foldFr(x.w) === foldFr(q);
  return [...all.filter(full), ...all.filter((x) => !full(x))].slice(0, 8);
}
$('q').addEventListener('focus', warmFrench, { once: true });
// A new search replaces the last word: no need to erase it.
$('q').addEventListener('focus', () => { if ($('band').classList.contains('compact')) $('q').select(); });
$('q').addEventListener('input', () => {
  clearTimeout(suggTimer);
  const q = $('q').value.normalize('NFC').trim().toLowerCase().replace(/’/g, "'");
  suggRun++;
  if (!FR_WORD.test(q)) return hideSugg();
  const run = ++suggRun;
  suggTimer = setTimeout(async () => {
    suggCtl?.abort();
    suggCtl = new AbortController();
    const none = () => [];
    const [en, fr] = await Promise.all([/^[a-z][a-z'-]{0,39}$/.test(q) ? api.suggest(q, suggCtl.signal).catch(none) : [], suggestFrench(q).catch(none)]);
    if (run === suggRun) showSugg(mixed(q, en.filter((w) => WORD_RE.test(w)), fr));
  }, 120);
});
$('q').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); moveActive(1); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); moveActive(-1); }
  else if (e.key === 'Escape') hideSugg();
  else if (e.key === 'Enter' && active >= 0 && !$('sugg').hidden) { e.preventDefault(); const li = $('sugg').children[active]; go(li.firstChild.textContent, li.dataset.lang); }
});
$('q').addEventListener('blur', () => setTimeout(hideSugg, 100));

$('search').addEventListener('submit', (e) => { e.preventDefault(); if ($('q').value.trim()) { $('q').blur(); go($('q').value); } });
$('home').addEventListener('click', (e) => { e.preventDefault(); goHome(); });
// A tab brings its module back as it was left. The tab of the module on
// screen goes to its first page.
const TABS = { 'm-pron': ['pron', ''], 'm-verbs': ['verbs', '?m=verbes'], 'm-idioms': ['idioms', '?m=expressions'], 'm-atelier': ['atelier', '?m=atelier'] };
for (const [id, [mod, first]] of Object.entries(TABS)) {
  $(id).addEventListener('click', (e) => {
    e.preventDefault();
    if (view?.mod === mod) navigate(first, { fresh: true });
    else navigate(last[mod]?.url ?? first);
  });
}
watchDue($('due'));
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('button[data-w]');
  if (b) go(b.dataset.w, 'en');
  const f = e.target.closest?.('button[data-f]');
  if (f) go(f.dataset.f, 'fr');
});
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && document.activeElement !== $('q')) { e.preventDefault(); $('q').focus(); }
});
history.scrollRestoration = 'manual';
window.addEventListener('popstate', () => route({ back: true }));

// Back to top: appears once the page has been scrolled a long way.
{
  const top = $('totop');
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { top.hidden = window.scrollY < 900; ticking = false; });
  }, { passive: true });
  top.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
}
if ('speechSynthesis' in window) speechSynthesis.getVoices();
// Links inside the app (footer, settings tab) change the screen, not the page.
document.addEventListener('click', (e) => {
  const link = e.target.closest?.('a[href^="?m=reglages"], a[href^="?m=infos"]');
  if (!link || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
  e.preventDefault();
  navigate(link.getAttribute('href'), { fresh: true });
});
route();
welcome();
// Back from OpenRouter's page (ownai.js): the code in the address is used once
// and leaves the address bar at once.
if (new URLSearchParams(location.search).get('m') === 'ia') {
  const params = new URLSearchParams(location.search);
  history.replaceState(null, '', '?m=reglages');
  finishLogin(params).then(resume, () => resume(null, 'La connexion à OpenRouter n’a pas abouti. Réessayez.')).finally(() => {
    set('talk', 'own');
    route({ fresh: true });
    document.querySelector('[data-setting="talk"]')?.scrollIntoView({ block: 'start' });
  });
}

// Installable app (Android "Add to home screen" / Play Store). The Trusted
// Types policy (trust.js) accepts our service worker and the speech worker only.
if ('serviceWorker' in navigator) {
  try {
    navigator.serviceWorker.register(scriptURL('./sw.js')).catch(() => {});
  } catch { /* the app works without it */ }
}
