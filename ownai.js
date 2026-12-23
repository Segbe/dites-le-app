// The learner's own AI for the free conversations: an account they have at an
// AI service, or a program on their computer. The app talks to it directly:
// our server is not involved, and the key stays on this device (dl.ai.v1; it
// is never in a backup). Only the addresses below are allowed by the page's
// security policy (scripts/build-site.js), so a key can't be sent elsewhere.
import { messages, checkMessages, parse, parseCheck } from './talk-rules.js';

const STORE = 'dl.ai.v1';
const LOGIN = 'dl.ai.login.v1'; // while the OpenRouter page is open
const small = (...res) => res;
/**
 * keys: where a key is made; use: which models can chat; first: the ones to
 * propose, small and quick. Names change often: the list always comes from the
 * service itself.
 */
export const SERVICES = [
  { id: 'openrouter', name: 'OpenRouter', base: 'https://openrouter.ai/api/v1', keys: 'https://openrouter.ai/settings/keys', key: /^sk-or-\S{20,}$/, login: true,
    hint: 'Un compte pour presque toutes les IA (ChatGPT, Claude, Gemini, Mistral…), avec des modèles gratuits.',
    make: ["Touchez « Create » ou « New Key », et donnez un nom, par exemple Dites-le.", "Credit limit : mettez une petite limite.", "Ne prenez pas une clé « Management » ou « Provisioning » : elle ne sait pas converser."],
    use: (m) => /^~[^:]+(?::free)?$|^openrouter\/free$/.test(m.id) && Number(m.pricing?.prompt) >= 0, first: small(/^~z-ai\/glm-latest:free$/, /^openrouter\/free$/), 
    always: { provider: { data_collection: 'deny', zdr: true } }, extra: { reasoning: { effort: 'low' }, max_tokens: 1200 },
    data: 'Dites-le n’accepte que les fournisseurs qui s’engagent à ne pas enregistrer vos phrases ni s’en servir. Certains peuvent en garder une trace un temps, contre les abus.' },
  { id: 'openai', name: 'OpenAI (ChatGPT)', base: 'https://api.openai.com/v1', keys: 'https://platform.openai.com/api-keys', key: /^sk-\S{20,}$/, bill: true,
    make: ["Touchez « Create new secret key », et donnez un nom, par exemple Dites-le.", "Owned by : You.", "Permissions : All, le plus simple. Ou Restricted, avec « Models » en Read et « Model capabilities » en Request.", "Ne prenez pas une clé « Admin »."],
    use: (m) => /^(?:gpt|chatgpt|o\d)/.test(m.id) && !/audio|realtime|image|tts|transcribe|search|embed|instruct|codex|\d{4}-\d\d-\d\d|-\d{4}$/.test(m.id), first: small(/luna|nano/, /mini/), always: { store: false }, extra: { reasoning_effort: 'low', max_completion_tokens: 1200 },
    data: 'OpenAI ne s’en sert pas pour entraîner ses modèles, sauf si vous l’avez accepté, mais peut les garder 30 jours contre les abus.' },
  { id: 'anthropic', name: 'Anthropic (Claude)', base: 'https://api.anthropic.com/v1', keys: 'https://platform.claude.com/settings/keys', key: /^sk-ant-\S{20,}$/, bill: true, kind: 'anthropic',
    make: ["Touchez « Create key ». Si d’autres façons de se connecter sont proposées, choisissez « Somewhere else ».", "Name : Dites-le.", "Linked account : choisissez la ligne marquée « (you) ».", "Scope : votre espace de travail (Default). Pas « Organization » : la clé ne marcherait pas ici.", "Expires : une date à vous, dans quelques mois. Elle ne se change plus ensuite.", "Ne prenez pas une clé « Admin »."],
    use: (m) => /^claude/.test(m.id), first: small(/haiku/),
    data: 'Par défaut, Anthropic ne s’en sert pas pour l’entraînement et ne garde pas les conversations, sauf 30 jours avec certains modèles.' },
  { id: 'google', name: 'Google (Gemini)', base: 'https://generativelanguage.googleapis.com/v1beta/openai', keys: 'https://aistudio.google.com/apikey', key: /^\S{30,}$/,
    hint: 'Google propose un usage gratuit limité.', strip: 'models/',
    make: ["Touchez « Create API key », et donnez un nom, par exemple Dites-le.", "Gardez le projet proposé, ou créez-en un.", "La clé commence en général par « AQ. »."],
    use: (m) => /gemini/.test(m.id) && !/embed|image|banana|tts|live|audio|robot|computer|omni|vision|exp|preview/.test(m.id), first: small(/flash-latest$/, /flash-lite/, /flash/), extra: { reasoning_effort: 'low', max_tokens: 1200 },
    data: 'Avec l’usage gratuit, Google peut s’en servir pour améliorer ses produits, et des personnes peuvent les lire, sauf en Europe, au Royaume-Uni et en Suisse.' },
  { id: 'mistral', name: 'Mistral', base: 'https://api.mistral.ai/v1', keys: 'https://console.mistral.ai/api-keys', key: /^\S{20,}$/,
    make: ["Dans Studio › API Keys, touchez « New key ». Pas une clé Vibe.", "Name : Dites-le.", "Expiration : une date dans quelques mois.", "Connector access : « Shared connectors only ».", "Pour que vos phrases ne servent pas à l’entraînement : Admin › Privacy, et coupez l’interrupteur."],
    use: (m) => m.capabilities?.completion_chat !== false && !/embed|moderation|ocr|transcribe|voxtral|code|devstral|\d{4}$/.test(m.id), first: small(/small-latest/, /small|flash/), extra: { max_tokens: 1200 },
    data: 'Mistral peut s’en servir pour l’entraînement tant que l’interrupteur de l’étape 5 est allumé.' },
  { id: 'groq', name: 'Groq', base: 'https://api.groq.com/openai/v1', keys: 'https://console.groq.com/keys', key: /^gsk_\S{20,}$/,
    hint: 'Très rapide, avec un usage gratuit limité.',
    make: ["Touchez « Create API Key », et donnez un nom, par exemple Dites-le."],
    use: (m) => m.active !== false && !/whisper|tts|guard|orpheus|safeguard|compound/.test(m.id), first: small(/gpt-oss-20b/, /gpt-oss/, /llama/), extra: { max_tokens: 1200 },
    data: 'Par défaut, Groq ne les garde pas, sauf un temps en cas de panne ou d’abus.' },
  { id: 'local', name: 'Mon ordinateur (Ollama, LM Studio)', bases: ['http://localhost:11434/v1', 'http://localhost:1234/v1'], local: true,
    hint: 'Pour une IA installée sur l’ordinateur où vous utilisez Dites-le. Rien ne sort de chez vous.',
    use: (m) => !/embed/.test(m.id), first: small(/./), extra: { max_tokens: 1200 } },
];
export const serviceOf = (id) => SERVICES.find((s) => s.id === id) || null;

// ---------------------------------------------------------------- what is kept
const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const write = (k, v) => { try { if (v) localStorage.setItem(k, JSON.stringify(v)); else localStorage.removeItem(k); } catch { /* private mode: for this visit only */ } };
let now; // { s: service, key, model, base }
/** The connected AI, or null. */
export function mine() {
  if (now === undefined) {
    const k = read(STORE);
    const s = serviceOf(k?.s);
    now = s && typeof k.model === 'string' && k.model && (s.local ? s.bases.includes(k.base) : typeof k.key === 'string' && s.key.test(k.key)) ? { s: s.id, key: s.local ? '' : k.key, model: k.model, base: s.local ? k.base : s.base } : null;
  }
  return now;
}
const tell = () => globalThis.document?.dispatchEvent(new CustomEvent('dl:ownai'));
export function keep(ai) { now = ai; plain = false; write(STORE, ai); tell(); }
export function forget() { now = null; write(STORE, null); write(LOGIN, null); tell(); }
/** "OpenRouter · gpt-mini": for the screens. */
export const label = (ai = mine()) => (ai ? `${serviceOf(ai.s).name.replace(/ \(.*/, '')} · ${ai.model.replace(/^~?[\w-]+\//, '').replace(/^free$/, 'modèles gratuits')}` : '');

// ------------------------------------------------------------- talking to it
/** What went wrong, in one word: 'key', 'money', 'slow down', 'model', 'offline', 'busy',
    'private' (nobody offers this model without keeping the text). */
export function problem(status, text = '') {
  if (/data policy/i.test(text)) return 'private';
  if (status === 401 || status === 403 || /api key|x-api-key/i.test(text)) return 'key';
  if (status === 402 || /insufficient|billing|credit|payment/i.test(text)) return 'money';
  if (status === 429) return /quota/i.test(text) ? 'money' : 'slow down';
  if (status === 404) return 'model';
  return 'busy';
}
export const WORDS = {
  key: 'La clé est refusée. Vérifiez qu’elle est entière et toujours active.',
  money: 'Le compte n’a plus de crédit, ou sa limite est atteinte.',
  'slow down': 'Trop de demandes en peu de temps. Attendez une minute.',
  model: 'Ce modèle n’est pas disponible pour vous. Choisissez-en un autre.',
  private: 'Personne ne propose ce modèle sans garder vos phrases : Dites-le n’a donc rien envoyé au modèle. Choisissez-en un autre.',
  offline: 'Pas de réponse. Vérifiez votre connexion.',
  busy: 'Le service n’a pas pu répondre. Réessayez dans un moment.',
};
async function call(ai, path, body, ms = 25000) {
  const own = serviceOf(ai.s).kind === 'anthropic'
    ? { 'x-api-key': ai.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }
    : ai.key ? { authorization: `Bearer ${ai.key}` } : {};
  let res;
  try {
    res = await fetch(`${ai.base}${path}`, { method: body ? 'POST' : 'GET', headers: { ...own, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store', signal: AbortSignal.timeout(ms) });
  } catch { throw new Error('offline'); }
  const text = await res.text();
  if (!res.ok) throw Object.assign(new Error(problem(res.status, text)), { status: res.status });
  try { return JSON.parse(text); } catch { throw new Error('busy'); }
}

/** The models of this account that can chat, newest first: [{ id, name, cost }]. */
export async function models(ai) {
  const s = serviceOf(ai.s);
  const d = await call(ai, s.kind === 'anthropic' ? '/models?limit=100' : '/models', null, 15000);
  const when = (m) => Number(m.created) || Date.parse(m.created_at) / 1000 || 0;
  return (Array.isArray(d.data) ? d.data : []).filter((m) => typeof m?.id === 'string')
    .map((m) => (s.strip && m.id.startsWith(s.strip) ? { ...m, id: m.id.slice(s.strip.length) } : m)).filter(s.use)
    .sort((a, b) => when(b) - when(a) || (a.id < b.id ? 1 : -1))
    .map((m) => ({ id: m.id, name: String(m.display_name || m.name || m.id).slice(0, 80), cost: m.pricing ? sceneCost(m.pricing) : null }));
}
/** About what a ten-sentence scene costs, in cents of a dollar (18,000 tokens read, 2,500 written). */
export const sceneCost = (p) => (Number(p.prompt) * 18000 + Number(p.completion) * 2500) * 100;
/** The one to propose first. */
export function propose(service, list) {
  for (const re of service.first) { const m = list.find((x) => re.test(x.id)); if (m) return m.id; }
  return list[0]?.id || '';
}

let plain = false; // this model refuses our extra wishes (short thinking, length)
/** The answer to a list of messages. */
export async function chat(ai, msgs) {
  const s = serviceOf(ai.s);
  if (s.kind === 'anthropic') {
    const talk = msgs.filter((m) => m.role !== 'system');
    // It must begin with the learner's side.
    if (talk[0]?.role !== 'user') talk.unshift({ role: 'user', content: '(The scene starts.)' });
    const d = await call(ai, '/messages', { model: ai.model, max_tokens: 1200, system: msgs.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n'), messages: talk });
    return (Array.isArray(d.content) ? d.content : []).filter((c) => c.type === 'text').map((c) => c.text).join('');
  }
  const ask = (extra) => call(ai, '/chat/completions', { model: ai.model, messages: msgs, ...s.always, ...extra }); // always: what protects the learner, never dropped
  let d;
  try { d = await ask(plain ? {} : s.extra); } catch (e) {
    if (plain || (e.status !== 400 && e.status !== 422)) throw e;
    d = await ask({});
    plain = true;
  }
  const c = d.choices?.[0]?.message?.content;
  return typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => x.text || '').join('') : '';
}

/** One turn of a scene, like the relay's: { reply, goals, check }; goals count from 0. */
export async function turn(scene, history, done, { check = true } = {}) {
  const ai = mine();
  if (!ai) throw new Error('key');
  const talk = history.slice(-9);
  const heard = talk.at(-1).text;
  const settled = [...done].map((i) => i + 1);
  const advice = check ? chat(ai, checkMessages(scene, talk.at(-2)?.text, heard)).then((raw) => parseCheck(raw, heard)).catch(() => null) : null;
  let out = null;
  for (let i = 0; i < 2 && !out; i++) out = parse(await chat(ai, messages(scene, talk, settled)), scene);
  if (!out) throw new Error('busy');
  return { reply: out.reply, goals: out.goals.map((n) => n - 1), check: (await advice) || { kind: 'none' } };
}

// ------------------------------------------- connecting without copying a key
const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = () => b64(crypto.getRandomValues(new Uint8Array(32)));
/** The address of OpenRouter's own page, where the learner says yes. */
export async function loginUrl(back) {
  const verifier = random();
  const state = random();
  write(LOGIN, { verifier, state, at: Date.now() });
  const challenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  return `https://openrouter.ai/auth?${new URLSearchParams({ callback_url: back, code_challenge: challenge, code_challenge_method: 'S256', state, key_label: 'Dites-le' })}`;
}
/** Back from that page: the code becomes a key. Only for a request made here, minutes ago. */
export async function finishLogin(params) {
  const asked = read(LOGIN);
  write(LOGIN, null);
  const code = params.get('code') || '';
  if (!asked || !code || code.length > 300 || params.get('state') !== asked.state || Date.now() - asked.at > 15 * 60e3) throw new Error('key');
  const s = serviceOf('openrouter');
  const { key } = await call({ s: s.id, key: '', base: s.base }, '/auth/keys', { code, code_verifier: asked.verifier, code_challenge_method: 'S256' });
  if (!s.key.test(key || '')) throw new Error('key');
  return { s: s.id, key, base: s.base };
}
