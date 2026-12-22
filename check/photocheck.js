// Build-time helper (not linked from the app). Three steps, all in the browser:
//  1. asks the Wikipedia API, gently, for the free main picture of each photo
//     answer, its author and licence (kept in this browser, asked only once);
//  2. shows every photo with its answer, for a visual check (?review=1);
//  3. prints a compact list, without the rejected ones (?out=1&skip=3,17,…).
// Compact line: row ⇥ hash dir ⇥ file name (decoded) ⇥ author ⇥ licence [⇥ full path if not a standard 500 px Commons thumbnail]
import { pageImagesUrl, parsePageImages, fileInfoUrl, parseFileInfo, joinPhotos, MAX_TITLES, photoPath } from '../shared/wikiphotos.js';

const KEY = 'dl.harvest.v1';
const q = new URLSearchParams(location.search);
const status = document.getElementById('status');
const out = document.getElementById('out');
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
async function get(url) {
  for (let i = 0; i < 8; i++) {
    const r = await fetch(url);
    if (r.ok) { const j = await r.json(); if (!j.error) return j; }
    status.textContent = `Waiting (HTTP ${r.status})…`;
    await sleep(15000 * (i + 1));
  }
  throw new Error('gave up');
}

const list = await (await fetch('photo-list.json')).json(); // [{ en, title }]
let found = {};
let tried = new Set();
try { found = JSON.parse(localStorage.getItem(KEY)) || {}; tried = new Set(JSON.parse(localStorage.getItem(`${KEY}.tried`)) || Object.keys(found)); } catch { /* none */ }
if (q.has('fresh')) { found = {}; tried = new Set(); }
// Only the titles not asked yet (the list grows by appending rows).
const titles = [...new Set(list.map((x) => x.title))].filter((t) => !tried.has(t));
if (titles.length) {
  for (let k = 0; k < titles.length; k += MAX_TITLES) {
    const batch = titles.slice(k, k + MAX_TITLES);
    status.textContent = `${k} / ${titles.length}`;
    const images = parsePageImages(await get(pageImagesUrl(batch)), batch);
    await sleep(1500);
    const infos = images.size ? parseFileInfo(await get(fileInfoUrl([...images.values()].map((v) => v.file)))) : new Map();
    await sleep(1500);
    for (const p of joinPhotos(batch, images, infos)) found[p.title] = { path: photoPath(p.thumb), artist: p.artist, license: p.license };
    batch.forEach((t) => tried.add(t));
    localStorage.setItem(KEY, JSON.stringify(found));
    localStorage.setItem(`${KEY}.tried`, JSON.stringify([...tried]));
  }
}

const clean = (a) => a.replace(/^No machine-readable author provided\. (.+?) assumed \(based on copyright claims\)\.?$/, '$1')
  .replace(/^Photograph: /, '').replace(/[\t\n]/g, ' ').trim().slice(0, 60);
const min = Number(q.get('min')) || 0;
const items = list.map((x, i) => ({ ...x, i, p: found[x.title] })).filter((x) => x.p?.path && x.i >= min);
status.textContent = `${items.length} of ${list.length} answers have a photo.`;

if (q.has('review')) {
  const grid = document.createElement('div');
  grid.className = 'revgrid';
  const from = Number(q.get('from')) || 0;
  const queue = [];
  for (const x of items.slice(from, from + (Number(q.get('n')) || 60))) {
    const fig = document.createElement('figure');
    fig.className = 'rev';
    const img = document.createElement('img');
    queue.push([img, `https://${x.p.path.includes('/thumb/') ? 'thumb' : 'upload'}.wikimedia.org/wikipedia/${x.p.path.replace('/500px-', '/250px-')}`]);
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    const cap = document.createElement('figcaption');
    cap.textContent = `${x.i} ${x.en}`;
    fig.append(img, cap);
    grid.append(fig);
  }
  out.replaceWith(grid);
  // A few at a time: Wikimedia throttles bursts of thumbnails.
  const load = (img, src, tries = 0) => new Promise((done) => {
    img.onload = () => done();
    img.onerror = () => (tries < 3 ? setTimeout(() => load(img, `${src}${src.includes('?') ? '' : '?'}r=${tries}`, tries + 1).then(done), 2500) : done());
    img.src = src;
  });
  const worker = async () => { while (queue.length) { const [img, src] = queue.shift(); await load(img, src); } };
  await Promise.all([worker(), worker(), worker()]);
  status.textContent += ' · all loaded';
}

if (q.has('out')) {
  const skip = new Set((q.get('skip') || '').split(',').filter(Boolean).map(Number));
  // The file name travels decoded; the build encodes it again like Wikimedia does.
  const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  const lines = [];
  for (const x of items) {
    if (skip.has(x.i)) continue;
    const m = x.p.path.match(/^commons\/thumb\/([0-9a-f])\/([0-9a-f]{2})\/([^/]+)\/500px-([^/]+)$/);
    let name = '';
    try { name = m ? decodeURIComponent(m[3]) : ''; } catch { name = ''; }
    const std = m && m[3] === m[4] && m[2].startsWith(m[1]) && name && enc(name) === m[3] && !/[\t\n]/.test(name);
    // ¦ between fields, ¶ between lines: page text loses tabs and line breaks when read back.
    lines.push([x.i, std ? m[2] : '', std ? name : '', clean(x.p.artist).slice(0, 40), x.p.license, std ? '' : x.p.path].map((f) => String(f).replace(/[¦¶]/g, ' ')).join('¦').replace(/¦+$/, ''));
  }
  out.textContent = `${lines.join('¶')}¶##END ${lines.length}`;
}
