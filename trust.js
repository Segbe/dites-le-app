// The page's only Trusted Types policy ("dites-le", see the CSP). It accepts
// exactly two script URLs, both on this site: the service worker (offline
// use) and the speech-recognition worker (stt-worker.js). Anything else throws.
const ALLOWED = ['/sw.js', '/stt-worker.js'];

let policy;
try {
  policy = globalThis.trustedTypes?.createPolicy('dites-le', {
    createScriptURL: (u) => {
      const url = new URL(u, location.href);
      if (url.origin !== location.origin || !ALLOWED.some((p) => url.pathname.endsWith(p))) throw new TypeError('blocked script URL');
      return url.href;
    },
  });
} catch { policy = null; }

/** A script URL the browser will accept for a worker (TrustedScriptURL where supported). */
export const scriptURL = (u) => (policy ? policy.createScriptURL(u) : new URL(u, location.href).href);
