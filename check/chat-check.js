// Runs a few fixed turns through the on-device model, with the app's own
// prompts, and shows the raw answers and the time each one takes.
import { scriptURL } from '../trust.js';
import { reactionMessages, cleanReaction, fixMessages, cleanFix } from '../freetalk-brain.js';
const st = document.getElementById('st');
const out = document.getElementById('out');
const scenes = (await (await fetch('../roleplay.json')).json()).scenes;
const at = (id, me) => { const s = scenes.find((x) => x.id === id); return { s, m: reactionMessages(s, [{ me: false, text: s.turns[0].say }, { me: true, text: me }]), me }; };
const T = [at('gpcall', 'Sorry, can you speak more slowly please?'), at('cafe', 'What cakes do you have?'), at('augp', 'How much does it cost?'), at('fraud', 'Do you like cats?'),
  ...['I look forward to meet you.', 'I live here since three years.', 'Could I have a receipt, please?'].map((me) => ({ me, m: fixMessages(me) }))];
document.getElementById('go').addEventListener('click', () => {
  const w = new Worker(scriptURL('../chat-worker.js'), { type: 'module' });
  const t0 = performance.now(); let i = 0; let t = 0;
  const next = () => { if (i >= T.length) { st.textContent = 'done'; return; } t = performance.now(); w.postMessage({ type: 'run', id: i, size: 'full', messages: T[i].m, max: 32, greedy: true }); };
  w.addEventListener('message', ({ data: m }) => {
    if (m.type === 'progress') st.textContent = `download ${(m.loaded / 1e6).toFixed(0)} / ${(m.total / 1e6).toFixed(0)} MB`;
    if (m.type === 'ready') { out.textContent += `ready on ${m.device} after ${((performance.now() - t0) / 1000).toFixed(1)} s\n`; next(); }
    if (m.type === 'result') { const x = T[i]; out.textContent += `(${((performance.now() - t) / 1000).toFixed(1)} s) ${x.me}\n   raw: ${m.text}\n   shown: ${(x.s ? cleanReaction(x.s, x.me, m.text) : cleanFix(x.me, m.text)) || '(nothing)'}\n`; i++; next(); }
    if (m.type === 'error') { st.textContent = `error: ${m.message}`; }
  });
  w.addEventListener('error', (e) => { st.textContent = `worker error ${e.message}`; });
  w.postMessage({ type: 'load', size: 'full' });
});
