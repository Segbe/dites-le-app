import { scriptURL } from '../trust.js';
const size = new URLSearchParams(location.search).get('size') === 'full' ? 'full' : 'light';
const st = document.getElementById('st');
const out = document.getElementById('out');
const sys = `You are the receptionist at Park Road Surgery, a doctor's surgery in London. You are on the phone with a patient who is learning English.
Stay in character. Reply in one or two short, simple sentences, then ask one question. Never correct the patient's English. Never write the patient's lines.
What you know: today is full. You can offer Thursday at ten past nine, or Thursday at twenty to five with Doctor Khan. You need the reason for the visit and the date of birth.`;
const fix = 'You correct a French learner\'s English. Rewrite the sentence in correct, natural British English. Keep the same meaning and the same words when they are right. Answer with the sentence only.';
const T = [
  ['A1', [['s', sys], ['a', 'Good morning, Park Road Surgery. How can I help?'], ['u', 'Hello, I want see a doctor today because my back hurts.']]],
  ['A2', [['s', sys], ['a', 'Good morning, Park Road Surgery. How can I help?'], ['u', 'Hello, I want see a doctor today because my back hurts.'], ['a', "I'm sorry to hear that. We're full today. What's your date of birth, please?"], ['u', 'The five of March 1990. But I work on Thursday morning.']]],
  ['A3', [['s', sys], ['a', 'Good morning, Park Road Surgery. How can I help?'], ['u', 'Sorry, can you speak more slowly please? I am French.']]],
  ['A4', [['s', sys], ['a', 'Good morning, Park Road Surgery. How can I help?'], ['u', 'Do you like football?']]],
  ...['I am agree with you.', 'I have thirty years.', 'I live here since three years.', 'I would like a coffee, please.', 'He explained me the problem yesterday.', 'I look forward to meet you.', 'My back hurts for two weeks now.'].map((s, i) => [`F${i + 1}`, [['s', fix], ['u', 'I want see the doctor.'], ['a', 'I want to see the doctor.'], ['u', "I'm French and I live in Lyon."], ['a', "I'm French and I live in Lyon."], ['u', s]], true]),
];
const R = { s: 'system', a: 'assistant', u: 'user' };
document.getElementById('go').addEventListener('click', () => {
  const w = new Worker(scriptURL('../chat-worker.js'), { type: 'module' });
  const t0 = performance.now();
  let i = 0; let t = 0;
  const next = () => {
    if (i >= T.length) { st.textContent = 'done'; return; }
    t = performance.now();
    w.postMessage({ type: 'run', id: i, size, messages: T[i][1].map(([r, content]) => ({ role: R[r], content })), max: 60, greedy: Boolean(T[i][2]) });
  };
  w.addEventListener('message', ({ data: m }) => {
    if (m.type === 'progress') st.textContent = `download ${(m.loaded / 1e6).toFixed(0)} / ${(m.total / 1e6).toFixed(0)} MB`;
    if (m.type === 'ready') { st.textContent = `ready on ${m.device} after ${((performance.now() - t0) / 1000).toFixed(1)} s`; out.textContent += `${size} ${m.device}\n`; next(); }
    if (m.type === 'text') st.textContent = `${T[m.id][0]}…`;
    if (m.type === 'result') { out.textContent += `${T[i][0]} (${((performance.now() - t) / 1000).toFixed(1)} s) ${T[i][1].at(-1)[1]}\n   → ${m.text}\n`; i++; next(); }
    if (m.type === 'error') { st.textContent = `error ${m.message}`; out.textContent += `ERROR ${m.message}\n`; }
  });
  w.addEventListener('error', (e) => { st.textContent = `worker error ${e.message}`; });
  w.postMessage({ type: 'load', size });
});
