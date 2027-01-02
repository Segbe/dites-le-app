// The map and the pictures with pins of "Le monde" (world.js): the outlines
// are Natural Earth's (public domain, public/map.json, built by
// scripts/build-map.py), in 1/20 of a degree. One map only, drawn once: each
// question moves the view and the colours.
import { h } from './dom.js';

const K = 20;
const NS = 'http://www.w3.org/2000/svg';
const FRAME = 4 / 3; // width / height of the frame on the screen
const TIGHT = 24; // degrees: never closer, so that the neighbours can be seen
const SMALL = 2.5; // square degrees: too small to be seen or tapped, it gets a pin
const PIN = 0.021; // of the width of the view
const MAX_LAT = 84;
const MIN_LAT = -86;
const rad = (d) => (d * Math.PI) / 180;
export const s = (tag, props = {}, ...kids) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) if (v != null && v !== false) el.setAttribute(k, v);
  el.append(...kids.filter(Boolean));
  return el;
};

let data = null;
let loading = null;
export function loadMap() {
  loading ||= fetch('map.json').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then((d) => { data = d; return d; }).catch((e) => { loading = null; throw e; });
  return loading;
}

/** The part of the world to show around a box [west, south, east, north]: { x, y, w, h, k } in map units. */
export function viewOf(box, least = TIGHT) {
  let [x0, y0, x1, y1] = box;
  y0 = Math.max(y0, MIN_LAT); y1 = Math.min(y1, MAX_LAT);
  const k = Math.max(0.35, Math.cos(rad((y0 + y1) / 2))); // a degree of longitude is shorter far from the equator
  let w = Math.max((x1 - x0) * k * 1.16, least);
  let hh = Math.max((y1 - y0) * 1.16, least / FRAME);
  if (w / hh > FRAME) hh = w / FRAME; else w = hh * FRAME;
  if (w > 360 * k) { w = 360 * k; hh = Math.min(w / FRAME, MAX_LAT - MIN_LAT); }
  const cx = ((x0 + x1) / 2) * k;
  let cy = (y0 + y1) / 2;
  cy = Math.min(Math.max(cy, MIN_LAT + hh / 2), MAX_LAT - hh / 2);
  if (hh >= MAX_LAT - MIN_LAT) cy = (MAX_LAT + MIN_LAT) / 2;
  return { x: (cx - w / 2) * K, y: (-cy - hh / 2) * K, w: w * K, h: hh * K, k };
}
const union = (boxes) => [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];

/** Where something is: { at: [lon, lat], box, area } */
export function placeOf(m) {
  if (m.k === 'land') { const [x, y, box, area] = data.at[m.id]; return { at: [x, y], box, area }; }
  if (m.k === 'city') { const [x, y] = data.cities[m.id]; return { at: [x, y], box: [x, y, x, y], area: 0 }; }
  const p = data.places[m.id];
  return { at: p.at, box: p.box || [...p.at, ...p.at], area: p.d ? 99 : 0, d: p.d };
}

/**
 * A map. on: what is lit (one thing); pins: [{ id, m }] to choose from; view:
 * a box; tap(id): touching a pin, or a country when lands is a set of ids.
 */
export function mapEl({ on = null, view = null, pins = [], lands = null, tap = null, label = '', least } = {}) {
  const place = on && placeOf(on);
  const around = (p) => { const [x, y] = p.at; return p.area ? p.box : [x - 1, y - 1, x + 1, y + 1]; };
  const box = view || (place ? around(place) : pins.length ? union(pins.map((p) => around(placeOf(p.m)))) : [-170, -56, 180, 76]);
  const v = viewOf(box, least ?? (place && on.k === 'city' ? 34 : place && !place.area ? 40 : TIGHT));
  const at = ([x, y]) => [(x < -100 && v.x + v.w > 180 * v.k * K ? x + 360 : x) * v.k * K, -y * K]; // the Pacific goes on after 180°
  const r = v.w * PIN;
  const land = s('g', { transform: `scale(${v.k.toFixed(4)} 1)` });
  for (const [id, d] of Object.entries(data.land)) {
    const p = s('path', { d, class: on?.k === 'land' && on.id === id ? 'land on' : on?.k === 'city' && on.id.startsWith(`${id}:`) ? 'land home' : lands?.has(id) ? 'land tap' : 'land', 'data-id': id });
    if (lands?.has(id) && tap) p.addEventListener('click', () => tap(id));
    land.append(p);
  }
  land.append(s('path', { d: data.other + data.south, class: 'land' }));
  if (place?.d) land.append(s('path', { d: place.d, class: `place ${on.t || ''}` }));
  // Across the 180th meridian, the world starts again.
  const turn = 360 * K;
  const again = v.x + v.w > 180 * v.k * K ? turn : v.x < -180 * v.k * K ? -turn : 0;
  let more = null;
  if (again) { more = land.cloneNode(true); more.setAttribute('transform', `scale(${v.k.toFixed(4)} 1) translate(${again} 0)`); if (tap) for (const p of more.querySelectorAll('.tap')) p.addEventListener('click', () => tap(p.dataset.id)); }
  const svg = s('svg', { viewBox: [v.x, v.y, v.w, v.h].map((n) => n.toFixed(1)).join(' '), class: 'wmap', role: tap ? 'group' : 'img', 'aria-label': label || 'Map' }, land, more);
  const pin = (p, cls) => s('circle', { cx: at(p)[0].toFixed(1), cy: at(p)[1].toFixed(1), r: r.toFixed(1), class: cls });
  if (place && (on.k !== 'land' ? !place.d : place.area < SMALL * (v.w / K / TIGHT) ** 2)) svg.append(pin(place.at, 'halo'), pin(place.at, 'pin on'));
  // A small lake or strait: a ring around it.
  if (place?.d) { const [x0, y0, x1, y1] = place.box; const size = Math.max((x1 - x0) * v.k, y1 - y0) * K; if (size < v.w * 0.07) svg.append(s('circle', { cx: (((x0 + x1) / 2) * v.k * K).toFixed(1), cy: (-((y0 + y1) / 2) * K).toFixed(1), r: (v.w * 0.055).toFixed(1), class: 'ring' })); }
  for (const p of pins) {
    const c = pin(placeOf(p.m).at, 'pin');
    const hit = pin(placeOf(p.m).at, 'hit');
    hit.setAttribute('r', (r * 2.1).toFixed(1));
    const g = s('g', { class: 'pingroup', 'data-id': p.id, tabindex: tap ? '0' : null, role: tap ? 'button' : null, 'aria-label': tap ? 'a place on the map' : null }, c, hit);
    if (tap) { g.addEventListener('click', (e) => { e.stopPropagation(); tap(p.id); }); g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(p.id); } }); }
    svg.append(g);
  }
  return h('div', { class: 'wframe' }, svg);
}
/** Countries of a pack which need a pin to be tapped, in this view. */
export const tiny = (m, view) => { const v = viewOf(view); return placeOf(m).area < SMALL * (v.w / K / TIGHT) ** 2; };

/** After an answer on a map or a picture: the right one in green, the wrong one in red. */
export function markTap(el, right, given) {
  el.classList.add('done');
  for (const x of el.querySelectorAll('[data-id]')) {
    if (x.dataset.id === right) x.classList.add('right');
    else if (x.dataset.id === given) x.classList.add('wrong');
  }
}

/** A drawing of the body with pins (in % of its size), or with its own shapes. */
export function figureEl(fig, { on = null, spots = [], tap = null, label = '' } = {}) {
  const W = 1000;
  const H = Math.round(W * (fig.h / fig.w));
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: `wfig${fig.dark ? ' dark' : ''}`, role: tap ? 'group' : 'img', 'aria-label': label || 'Drawing of the body' });
  if (fig.src) svg.append(s('image', { href: fig.src, width: W, height: H }));
  const big = Math.max(1, H / W / 1.2).toFixed(2); // a tall drawing is shown smaller: the one pin must still be seen
  const spot = (id, lit) => {
    const at = fig.spots[id];
    const g = s('g', { class: lit ? 'pingroup lit' : 'pingroup', 'data-id': id, tabindex: tap ? '0' : null, role: tap ? 'button' : null, 'aria-label': tap ? 'a part of the body' : null });
    for (const [x, y] of at) {
      const c = { cx: Math.round(x * W / 100), cy: Math.round(y * H / 100) };
      if (lit) g.append(s('circle', { ...c, r: 44 * big, class: 'halo' }));
      g.append(s('circle', { ...c, r: lit ? 20 * big : 20, class: lit ? 'pin on' : 'pin' }));
      if (tap) g.append(s('circle', { ...c, r: 46, class: 'hit' }));
    }
    if (tap) { g.addEventListener('click', () => tap(id)); g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(id); } }); }
    svg.append(g);
  };
  for (const id of spots) spot(id, false);
  if (on) spot(on, true);
  return h('div', { class: 'wframe fig' }, svg);
}
