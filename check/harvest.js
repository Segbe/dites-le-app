// Build-time helper (not linked from the app): asks the Wikipedia API, gently,
// for the free main picture of each photo answer, its author and licence.
// Output, one line per photo: title ⇥ thumbnail path ⇥ author ⇥ licence ⇥ file.
import { pageImagesUrl, parsePageImages, fileInfoUrl, parseFileInfo, joinPhotos, MAX_TITLES } from '../shared/wikiphotos.js';

const status = document.getElementById('status');
const out = document.getElementById('out');
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
async function get(url) {
  for (let i = 0; i < 6; i++) {
    const r = await fetch(url);
    if (r.ok) { const j = await r.json(); if (!j.error) return j; }
    status.textContent = `Waiting (HTTP ${r.status})…`;
    await sleep(15000 * (i + 1));
  }
  throw new Error('gave up');
}

const titles = (await (await fetch('photo-titles.json')).json());
const lines = [];
const none = [];
for (let k = 0; k < titles.length; k += MAX_TITLES) {
  const batch = titles.slice(k, k + MAX_TITLES);
  status.textContent = `${k} / ${titles.length}`;
  const images = parsePageImages(await get(pageImagesUrl(batch)), batch);
  await sleep(1500);
  const infos = images.size ? parseFileInfo(await get(fileInfoUrl([...images.values()].map((v) => v.file)))) : new Map();
  await sleep(1500);
  const got = joinPhotos(batch, images, infos);
  for (const t of batch) {
    const p = got.find((x) => x.title === t);
    if (!p) { none.push(t); continue; }
    const file = images.get(t).file;
    lines.push([t, p.thumb.replace('https://upload.wikimedia.org/wikipedia/', ''), p.artist, p.license, file].map((s) => String(s).replace(/[\t\n]/g, ' ')).join('\t'));
  }
}
out.textContent = `${lines.join('\n')}\n##NONE\t${none.join('|')}\n##END`;
status.textContent = `Done: ${lines.length} photos, ${none.length} without.`;
