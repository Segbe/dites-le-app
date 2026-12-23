// The app's own small server (relay/index.js on Cloudflare): the free
// conversations and the better ear. Only the public site uses it. The voice
// leaves the phone only after a clear yes, and this choice can be changed.
import { h } from './dom.js';
import { api } from './api.js';

const RELAY = 'https://parler.dites-le.workers.dev';
const VOICE_KEY = 'dl.voice.v1';
export const online = () => api.edition === 'static';

export async function relay(path, body, ms) {
  const res = await fetch(`${RELAY}${path}`, { method: 'POST', headers: { 'content-type': 'text/plain' }, credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(ms), body });
  const out = await res.json();
  if (!res.ok) throw new Error(String(out.error));
  return out;
}

// ---------------------------------------------------------------- the voice
let spentOn = ''; // the day the free allowance ran out
const today = () => new Date().toISOString().slice(0, 10);
/** 'net', 'phone', or null when never asked. */
export function voiceChoice() {
  if (!online()) return 'phone';
  try { const v = localStorage.getItem(VOICE_KEY); return v === 'net' || v === 'phone' ? v : null; } catch { return null; }
}
let asked = null; // private mode: remembered for this visit only
export function setVoiceChoice(v) {
  asked = v;
  try { localStorage.setItem(VOICE_KEY, v); } catch { /* private mode */ }
  document.dispatchEvent(new CustomEvent('dl:voice'));
}
/** Should this recording be sent? */
export const voiceOnline = () => (voiceChoice() || asked) === 'net' && spentOn !== today() && navigator.onLine !== false;

/** Before the first recording: asks once. Resolves to false if the question is closed. */
export function chooseVoice() {
  if (voiceChoice() || asked) return Promise.resolve(true);
  return new Promise((resolve) => {
    const d = h('dialog', { class: 'voicebox', 'aria-labelledby': 'voice-t' });
    const pick = (v) => { if (v) setVoiceChoice(v); d.close(); };
    d.append(h('h2', { id: 'voice-t' }, 'Comment vous écouter ?'),
      h('p', {}, 'Avec un accent français, l’écoute en ligne vous comprend bien mieux.'),
      h('button', { type: 'button', class: 'vopt main', onclick: () => pick('net') }, h('strong', {}, 'En ligne'), h('span', {}, 'Votre enregistrement est envoyé à Cloudflare, écrit en texte, puis effacé. Il ne sert pas à entraîner une IA.')),
      h('button', { type: 'button', class: 'vopt', onclick: () => pick('phone') }, h('strong', {}, 'Sur mon appareil'), h('span', {}, 'Votre voix ne sort jamais d’ici. Moins précis, et 63 Mo à télécharger une fois.')),
      h('p', { class: 'note' }, 'Vous pourrez changer d’avis en bas de la page d’accueil.'));
    d.addEventListener('close', () => { d.remove(); resolve(Boolean(voiceChoice() || asked)); });
    document.body.append(d);
    d.showModal();
  });
}

/** The setting, for the home page. */
export function voiceSetting() {
  if (!online()) return null;
  const box = h('div', { class: 'segs', role: 'group', 'aria-label': 'Écoute de votre voix' });
  const paint = () => {
    const now = voiceChoice() || asked;
    box.replaceChildren(...[['net', 'En ligne'], ['phone', 'Sur mon appareil']].map(([v, t]) => h('button', { type: 'button', class: 'seg', 'aria-pressed': String(now === v), onclick: () => setVoiceChoice(v) }, t)));
  };
  paint();
  document.addEventListener('dl:voice', paint);
  return h('div', { class: 'voiceset' }, h('p', {}, h('b', {}, 'Écoute de votre voix')), box, h('p', { class: 'note' }, 'En ligne : plus juste ; l’enregistrement est envoyé à Cloudflare, puis effacé. Sur mon appareil : rien n’est envoyé, mais c’est moins précis.'));
}

/** 16 kHz samples → a WAV file, in base64. */
function wav(x) {
  const v = new DataView(new ArrayBuffer(44 + x.length * 2));
  const word = (at, t) => { for (let i = 0; i < 4; i++) v.setUint8(at + i, t.charCodeAt(i)); };
  word(0, 'RIFF'); v.setUint32(4, 36 + x.length * 2, true); word(8, 'WAVE'); word(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  word(36, 'data'); v.setUint32(40, x.length * 2, true);
  for (let i = 0; i < x.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 32767, true);
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result.slice(r.result.indexOf(',') + 1));
    r.onerror = () => reject(new Error('wav'));
    r.readAsDataURL(new Blob([v]));
  });
}
/** What was said, heard online. talk: free speech, mistakes kept as said. */
export async function hearOnline(samples, talk) {
  try {
    return String((await relay(`/hear${talk ? '?k=talk' : ''}`, await wav(samples), 12000)).text || '');
  } catch (e) {
    if (e.message === 'daily limit') spentOn = today();
    throw e;
  }
}
