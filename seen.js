// What the learner has already met, item by item, in every workshop. It makes
// the games ask new things first, and the daily path knows what is left
// (tour.js). Kept on this device only: { v: { 'geo/lakes': [ids] } }.
const STORE = 'dl.seen.v1';
let kept = null;
function load() {
  if (kept) return kept;
  kept = {};
  try { const p = JSON.parse(localStorage.getItem(STORE) || '{}'); if (p?.v && typeof p.v === 'object') for (const [k, l] of Object.entries(p.v)) if (Array.isArray(l)) kept[k] = l.filter((x) => typeof x === 'string'); } catch { /* start again */ }
  return kept;
}
globalThis.addEventListener?.('storage', (e) => { if (e.key === STORE) kept = null; });

export const seenIn = (mod, unit) => load()[`${mod}/${unit}`] || [];
/** A question about this item (or these items) has been answered. */
export function markSeen(mod, unit, ...ids) {
  const v = load();
  const l = (v[`${mod}/${unit}`] ||= []);
  const fresh = ids.map(String).filter((x) => !l.includes(x));
  if (!fresh.length) return;
  l.push(...fresh);
  try { localStorage.setItem(STORE, JSON.stringify({ v })); } catch { /* private mode: for this visit */ }
}
/** Mixed, the ones never met first. unitOf: the unit of an item (or the same for all). */
export function freshFirst(list, mod, unitOf, idOf = (x) => x.id) {
  const mixed = [...list];
  for (let i = mixed.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [mixed[i], mixed[j]] = [mixed[j], mixed[i]]; }
  const met = new Map();
  const has = (x) => { const u = typeof unitOf === 'function' ? unitOf(x) : unitOf; if (!met.has(u)) met.set(u, new Set(seenIn(mod, u))); return met.get(u).has(String(idOf(x))); };
  return [...mixed.filter((x) => !has(x)), ...mixed.filter(has)];
}
