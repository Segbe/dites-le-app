// Diagnostic page for "Say it": runs the real speech recogniser on three
// short test recordings (synthesised with flite) and shows what it heard,
// how long it took and the score. Nothing is recorded or sent anywhere.
import { scoreSpeech, verdict } from '../score.js';
import { scriptURL } from '../trust.js';

const TESTS = [['ship.wav', 'ship'], ['home.wav', 'I want to go home.'], ['beans.wav', 'She spilled the beans about the party.']];
const out = document.getElementById('out');
const line = (t) => { const p = document.createElement('p'); p.textContent = t; out.append(p); return p; };

async function samples(file) {
  const buf = await (await fetch(file)).arrayBuffer();
  const ctx = new AudioContext();
  const dec = await ctx.decodeAudioData(buf);
  await ctx.close();
  const off = new OfflineAudioContext(1, Math.ceil(dec.duration * 16000), 16000);
  const n = off.createBufferSource();
  n.buffer = dec; n.connect(off.destination); n.start();
  return (await off.startRendering()).getChannelData(0).slice();
}

document.getElementById('go').addEventListener('click', async (e) => {
  e.target.disabled = true;
  const w = new Worker(scriptURL('../stt-worker.js'), { type: 'module' });
  const status = line('Chargement du modèle…');
  const t0 = performance.now();
  let id = 0;
  const waiting = new Map();
  w.onmessage = (m) => {
    const d = m.data;
    if (d.type === 'progress') status.textContent = `Chargement du modèle… ${Math.round((d.loaded / Math.max(1, d.total)) * 100)} %`;
    if (d.type === 'ready') status.textContent = `Modèle prêt en ${((performance.now() - t0) / 1000).toFixed(1)} s`;
    if (d.type === 'error' && !waiting.has(d.id)) status.textContent = `Erreur : ${d.message}`;
    if (waiting.has(d.id)) { waiting.get(d.id)(d); waiting.delete(d.id); }
  };
  w.onerror = (err) => line(`Erreur du worker : ${err.message || 'inconnue'}`);
  for (const [file, target] of TESTS) {
    const audio = await samples(file);
    const t1 = performance.now();
    const r = await new Promise((resolve) => { waiting.set(++id, resolve); w.postMessage({ type: 'run', id, audio }, [audio.buffer]); });
    const ms = Math.round(performance.now() - t1);
    if (r.type === 'error') { line(`${file} : erreur ${r.message}`); continue; }
    const s = scoreSpeech(target, r.text);
    line(`« ${target} » → entendu « ${r.text} » · ${s.score} ${verdict(s.score)} · ${ms} ms`).dataset.result = String(s.score);
  }
  line('Terminé.').id = 'done';
});
