// Tiny DOM helpers shared by both modules. Text is always inserted as text
// nodes (never innerHTML), so content from any source can't inject markup.
export const $ = (id) => document.getElementById(id);

/** Tell the daily path that a piece of work is finished (daily.js). */
export const stepDone = (step, n = 1, result = {}) => document.dispatchEvent(new CustomEvent('dl:step', { detail: { step, n, ...result } }));

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : String(kid));
  }
  return el;
}
