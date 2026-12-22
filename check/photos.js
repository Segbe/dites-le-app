// Review page: every photo of "What is this called?", with its answer, to check by eye.
// ?from=0&n=120 pages through the list.
import { api } from '../api.js';

const q = new URLSearchParams(location.search);
const from = Number(q.get('from')) || 0;
const n = Math.min(200, Number(q.get('n')) || 120);
const status = document.getElementById('status');
const grid = document.getElementById('grid');

const data = await (await fetch('../pictures.json')).json();
const all = data.items.filter((x) => x.s === 'w');
const items = all.slice(from, from + n);
let missing = [];
for (let k = 0; k < items.length; k += 20) {
  const batch = items.slice(k, k + 20);
  const list = await api.photos(batch.map((x) => x.wp)).catch(() => []);
  for (const it of batch) {
    const p = list.find((x) => x.title === it.wp);
    const fig = document.createElement('figure');
    fig.className = 'rev';
    const cap = document.createElement('figcaption');
    cap.textContent = `${from + items.indexOf(it)} · ${it.en}`;
    if (p) {
      const img = document.createElement('img');
      img.src = api.imgSrc(p.thumb);
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      fig.append(img, cap);
    } else {
      missing.push(it.en);
      fig.classList.add('none');
      fig.append(cap);
    }
    grid.append(fig);
  }
  status.textContent = `${from}–${from + items.length - 1} of ${all.length} photos · no photo: ${missing.join(', ') || 'none'}`;
}
