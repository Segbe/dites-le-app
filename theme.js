// Light, dark or like the phone, and the favourite colour. Runs before the page is painted (a plain
// script in <head>), so the right colours show from the first frame. The
// choice itself is made in the side tab (quick.js) or on the settings page
// ("theme" in settings.js).
(() => {
  // Just after "Tout effacer" (wipe.js): what the old page saved while closing.
  try {
    if (sessionStorage.getItem('dl.wipe')) {
      sessionStorage.removeItem('dl.wipe');
      document.documentElement.dataset.wiped = '1'; // the welcome says so (pages.js)
      for (const k of Object.keys(localStorage)) if (k.startsWith('dl.')) localStorage.removeItem(k);
    }
  } catch { /* storage blocked */ }
  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  const known = (c) => (c === 'light' || c === 'dark' || c === 'auto' ? c : null);
  // A favourite colour: its hue is in style.css ([data-colour]). Navy blue needs nothing.
  const COLOURS = ['ciel', 'turquoise', 'vert', 'olive', 'dore', 'orange', 'rouge', 'rose', 'violet', 'marron', 'gris', 'noir', 'blanc'];
  const hue = (c) => (COLOURS.includes(c) ? c : null);
  // The background, from the same palette. White paper needs nothing.
  const paper = (c) => (c !== 'blanc' && (c === 'marine' || COLOURS.includes(c)) ? c : null);
  let choice = null;
  let colour = null;
  let ground = null;
  try {
    const kept = JSON.parse(localStorage.getItem('dl.settings.v1') || '{}')?.s;
    colour = hue(kept?.colour);
    ground = paper(kept?.ground);
    choice = known(kept?.theme) || known(localStorage.getItem('dl.theme.v1'));
  } catch { /* private mode, or damaged */ }
  const apply = () => {
    if (choice === 'light' || choice === 'dark') root.dataset.theme = choice; else root.removeAttribute('data-theme');
    // White on white or black on black can't be chosen; a damaged record could hold it.
    const c = colour === 'blanc' && !ground ? null : colour;
    const g = ground === 'noir' && c === 'noir' ? null : ground;
    if (c) root.dataset.colour = c; else root.removeAttribute('data-colour');
    if (g) root.dataset.ground = g; else root.removeAttribute('data-ground');
    const dark = choice === 'dark' || (choice !== 'light' && system.matches);
    // The bar of the phone, in the same colour (known once the style sheet is there).
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', c || g ? getComputedStyle(root).outlineColor : dark ? '#0a1430' : '#0f2350');
  };
  apply();
  if (colour || ground) document.addEventListener('DOMContentLoaded', apply);
  system.addEventListener('change', apply);
  document.addEventListener('dl:setting', (e) => { if (e.detail.id === 'theme') choice = e.detail.value; else if (e.detail.id === 'colour') colour = hue(e.detail.value); else if (e.detail.id === 'ground') ground = paper(e.detail.value); else return; apply(); });
})();
