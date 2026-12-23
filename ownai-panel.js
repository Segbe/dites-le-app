// Connecting one's own AI: shown on the settings page when "Ma propre IA" is
// chosen, and before a free conversation when none is connected yet.
import { h } from './dom.js';
import { SERVICES, serviceOf, mine, keep, forget, models, propose, chat, label, loginUrl, WORDS } from './ownai.js';

const btn = (cls, t, fn) => h('button', { type: 'button', class: cls, onclick: fn }, t);
const link = (u, t) => h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, t);
const say = (e) => WORDS[e?.message] || WORDS.busy;
const price = (c) => (c === null ? '' : c === 0 ? ' · gratuit' : c < 0.1 ? ' · moins de 0,1 centime la scène' : ` · environ ${c.toLocaleString('fr-FR', { maximumFractionDigits: c < 1 ? 1 : 0 })} centime${c >= 2 ? 's' : ''} la scène`);

let waiting = null; // an account just connected on OpenRouter's page: the model is still to choose
let failed = '';
export function resume(found, error = '') { waiting = found; failed = error; }

/** done(): connected and tested. */
export function aiPanel(done = () => {}) {
  // Shown inside another site, someone else could guide the taps.
  if (window.top !== window.self) return h('p', { class: 'note' }, 'Ouvrez Dites-le directement pour connecter votre IA.');
  const box = h('div', { class: 'aibox' });
  const put = (...x) => box.replaceChildren(...x.flat().filter(Boolean));

  function connected() {
    const ai = mine();
    const state = h('p', { class: 'note', role: 'status' });
    put(h('p', {}, h('b', {}, '✓ Connectée\u00a0: '), label(ai)), state,
      h('div', { class: 'row' },
        btn('ghost small', 'Tester', () => test(ai, state)),
        btn('ghost small', 'Changer de modèle', () => pick(ai)),
        btn('ghost small', 'Déconnecter', () => { forget(); choose(); })),
      ai.s === 'local' ? null : h('p', { class: 'note' }, 'Déconnecter efface la clé de cet appareil. Pour l’annuler partout, supprimez-la aussi ', link(serviceOf(ai.s).keys, 'chez le service'), '.'));
  }

  async function test(ai, state) {
    state.textContent = 'Test en cours…';
    const t = performance.now();
    try {
      if (!(await chat(ai, [{ role: 'system', content: 'Answer in one word.' }, { role: 'user', content: 'Say hello.' }])).trim()) throw new Error('busy');
      const s = (performance.now() - t) / 1000;
      state.textContent = `Votre IA répond en ${s.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s.${s > 6 ? ' C’est lent pour une conversation\u00a0: essayez un modèle plus petit.' : ''}`;
      return true;
    } catch (e) { state.textContent = say(e); return false; }
  }

  /** The key works: which model? */
  async function pick(ai) {
    const s = serviceOf(ai.s);
    put(h('p', { class: 'note', role: 'status' }, 'Vos modèles arrivent…'));
    let list;
    try { list = await models(ai); if (!list.length) throw new Error('model'); } catch (e) {
      if (waiting) { waiting = null; failed = say(e); choose(); } else form(s, say(e));
      return;
    }
    const field = h('select', { class: 'gsearch', id: 'ai-model' }, list.map((m) => h('option', { value: m.id }, `${m.name}${price(m.cost)}`)));
    field.value = list.some((m) => m.id === ai.model) ? ai.model : propose(s, list);
    const state = h('p', { class: 'note', role: 'status' });
    const ok = btn('primary', 'Utiliser ce modèle', async () => {
      const next = { s: ai.s, key: ai.key, base: ai.base, model: field.value };
      ok.disabled = true;
      const good = await test(next, state);
      ok.disabled = false;
      if (!good) return;
      keep(next);
      waiting = null;
      connected();
      done();
    });
    put(h('label', { for: 'ai-model' }, h('b', {}, `${s.name}\u00a0: quel modèle ?`)), field,
      h('p', { class: 'note' }, s.id === 'openrouter' ? 'Un petit modèle suffit. Les modèles gratuits ont une limite par jour, et gardent souvent les phrases\u00a0: Dites-le refuse alors de les utiliser.' : s.local ? 'Plus le modèle est gros, plus il est juste, et lent.' : 'Un petit modèle suffit, et répond plus vite.'),
      state, h('div', { class: 'row' }, ok, btn('link-btn', 'Annuler', () => { waiting = null; if (mine()) connected(); else choose(); })));
  }

  function form(s, error = '') {
    const state = h('p', { class: 'note', role: 'status' }, error);
    const back = btn('link-btn', '← Autre service', () => choose());
    if (s.local) {
      const go = btn('primary', 'Chercher mon IA', async () => {
        go.disabled = true;
        state.textContent = 'Recherche…';
        for (const base of s.bases) { try { await models({ s: s.id, key: '', base }); pick({ s: s.id, key: '', base }); return; } catch { /* the next one */ } }
        go.disabled = false;
        state.textContent = 'Aucune IA trouvée sur cet ordinateur.';
      });
      put(h('p', {}, h('b', {}, s.name)), h('p', { class: 'note' }, s.hint, ' Il faut autoriser ce site dans le programme\u00a0: pour Ollama, lancez-le avec ', h('code', {}, `OLLAMA_ORIGINS=${location.origin}`), '\u00a0; dans LM Studio, activez «\u00a0CORS\u00a0» dans les réglages du serveur.'), state, h('div', { class: 'row' }, go, back));
      return;
    }
    const field = h('input', { type: 'password', class: 'gsearch', id: 'ai-key', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'Collez la clé ici', maxlength: '400' });
    const go = h('button', { type: 'submit', class: 'primary' }, 'Connecter');
    const how = h('div', { class: 'note aihow' }, h('b', {}, 'Quelles options choisir ?'), h('ol', {}, s.make.map((t) => h('li', {}, t.replace(/ ([:?»])/g, '\u00a0$1').replace(/« /g, '«\u00a0')))), h('span', {}, 'Copiez la clé tout de suite\u00a0: elle n’est montrée qu’une fois.'));
    const f = h('form', { class: 'aiform' }, h('label', { for: 'ai-key' }, h('b', {}, `Clé ${s.name}`)), field, state, h('div', { class: 'row' }, go, back));
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const key = field.value.trim();
      if (/^sk-(?:ant-)?admin/.test(key)) { state.textContent = 'C’est une clé «\u00a0Admin\u00a0»\u00a0: elle gère le compte et ne sait pas converser. Créez une clé ordinaire.'; field.value = ''; return; }
      if (!s.key.test(key)) { state.textContent = 'Ce n’est pas une clé de ce service, ou il en manque un morceau.'; return; }
      go.disabled = true;
      field.value = '';
      pick({ s: s.id, key, base: s.base });
    });
    put(h('p', { class: 'note' }, 'Créez une clé ', link(s.keys, `sur le site de ${s.name.replace(/ \(.*/, '')}`), ', puis collez-la ici.', s.hint ? ` ${s.hint}` : '', s.bill ? ' L’usage est payé à part\u00a0: un abonnement ChatGPT ou Claude ne suffit pas.' : ''), how, h('p', { class: 'note' }, h('b', {}, 'Vos phrases. '), s.data), f);
  }

  function choose() {
    const error = failed;
    failed = '';
    const easy = SERVICES.find((s) => s.login);
    const go = btn('primary', 'Se connecter en un clic →', async () => { go.disabled = true; location.assign(await loginUrl(`${location.origin}${location.pathname}?m=ia`)); });
    put(error ? h('p', { role: 'status' }, error) : null,
      go,
      h('p', { class: 'note' }, h('b', {}, `Avec ${easy.name}. `), easy.hint, ' Vous vous identifiez sur leur page, vous acceptez, et vous revenez ici. Aucune clé à copier. ', easy.data),
      h('details', {}, h('summary', {}, 'J’ai déjà une clé, ou une IA sur mon ordinateur'),
        h('div', { class: 'ailist' }, SERVICES.map((s) => btn('ghost small', s.name, () => form(s))))),
      h('p', { class: 'note' }, 'Dites-le parle directement à votre IA, par une connexion chiffrée, sans passer par notre serveur. Votre clé reste sur cet appareil et ne va qu’à ce service. Fixez une limite de dépense\u00a0: une personne qui utilise votre appareil pourrait la lire.'));
  }

  if (waiting) pick(waiting); else if (mine()) connected(); else choose();
  return box;
}
