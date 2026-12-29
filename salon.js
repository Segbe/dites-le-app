// "Ensemble": links browsers directly, two or more, with no account.
//   The invitation holds a random key after the #, a part of the address that
//   browsers never send. From it come the number of the room and the key that
//   seals everything before it leaves the device.
//   The introduction goes through relay/salon.js, which only sees sealed text and
//   keeps nothing. Then the browsers talk to each other (WebRTC, encrypted too);
//   when they can't, or when a learner prefers to hide their address, written
//   messages go on through the relay, still sealed.
//   Each browser has a pair of keys: the public one gives its identifier, the
//   private one never leaves it and signs what it says. Knowing someone's
//   identifier isn't enough to speak in their name.
// A pair and a community work the same way; only the number of seats changes.
const RELAY = 'wss://salon.dites-le.workers.dev';
const STUN = 'stun:stun.cloudflare.com:3478';
export const TEXT_MAX = 600;
export const NAME_MAX = 20;
export const KEPT = 200; // messages of a circle, on each device
const PACK = 12; // messages at a time, for someone who was away
const AHEAD = 5 * 60000; // a clock may be a little fast

const enc = new TextEncoder();
const bytes = (n) => crypto.getRandomValues(new Uint8Array(n));
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export const to64 = (b) => btoa(Array.from(new Uint8Array(b), (x) => String.fromCharCode(x)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const from64 = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

// ----------------------------------------------------------- the invitation
export const newSecret = () => to64(bytes(16));
/** { k, seats, name } ↔ the end of the address. */
export const invitation = ({ k, seats, name = '' }) => `#${k}.${seats}${name ? `.${encodeURIComponent(name).replace(/\./g, '%2E')}` : ''}`;
export function readInvitation(hash) {
  const m = String(hash).match(/^#([A-Za-z0-9_-]{22})\.([2-8])(?:\.([^.]{1,200}))?$/);
  if (!m) return null;
  let name = '';
  try { name = decodeURIComponent(m[3] || '').slice(0, 40); } catch { /* a cut link: no name */ }
  return { k: m[1], seats: Number(m[2]), name };
}

// ------------------------------------------------------------------ sealing
export async function keysOf(k) {
  const raw = await crypto.subtle.importKey('raw', from64(k), 'HKDF', false, ['deriveBits', 'deriveKey']);
  const from = (info) => ({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('dites-le ensemble 1'), info: enc.encode(info) });
  return {
    room: hex(await crypto.subtle.deriveBits(from('room'), raw, 128)),
    key: await crypto.subtle.deriveKey(from('seal'), raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
  };
}
export async function seal(key, x) {
  const iv = bytes(12);
  const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(x)));
  return `${to64(iv)}.${to64(c)}`;
}
export async function unseal(key, t) {
  const [iv, c] = String(t).split('.');
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: from64(iv) }, key, from64(c))));
}

// ----------------------------------------------------------- who is speaking
const EC = { name: 'ECDSA', namedCurve: 'P-256' };
const SIGN = { name: 'ECDSA', hash: 'SHA-256' };
export const idOf = async (pub) => hex(await crypto.subtle.digest('SHA-256', from64(pub))).slice(0, 24);
export async function newIdentity() {
  const pair = await crypto.subtle.generateKey(EC, false, ['sign', 'verify']); // the private key can't be read, not even by us
  const pub = to64(await crypto.subtle.exportKey('raw', pair.publicKey));
  return { pub, id: await idOf(pub), priv: pair.privateKey };
}
export const DB = 'dites-le-ensemble';
/** This browser's identity, made on the first visit. */
export async function identity() {
  const db = await new Promise((ok, ko) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('keys');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
  const ask = (mode, fn) => new Promise((ok, ko) => { const r = fn(db.transaction('keys', mode).objectStore('keys')); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
  try {
    let me = await ask('readonly', (s) => s.get('me'));
    if (!me) { me = await newIdentity(); await ask('readwrite', (s) => s.put(me, 'me')); }
    return me;
  } finally { db.close(); }
}
const sign = async (me, t) => to64(await crypto.subtle.sign(SIGN, me.priv, enc.encode(t)));
async function signed({ p, by, s }, t) {
  try {
    if (await idOf(p) !== by) return false;
    const key = await crypto.subtle.importKey('raw', from64(p), EC, false, ['verify']);
    return await crypto.subtle.verify(SIGN, key, from64(s), enc.encode(t));
  } catch { return false; }
}
// Control characters, and the ones that turn text around to disguise it.
export const plain = (t, max) => String(t ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim().slice(0, max);

const body = (room, m) => [room, m.i, m.t, m.n, m.x].join('\n');
export async function write(me, room, name, text) {
  const m = { i: hex(bytes(8)), by: me.id, p: me.pub, n: plain(name, NAME_MAX), t: Date.now(), x: plain(text, TEXT_MAX) };
  return { ...m, s: await sign(me, body(room, m)) };
}
/** A message that can be shown: well formed, signed by the one it names, for this room. */
export async function good(room, m) {
  if (!m || typeof m !== 'object' || !/^[0-9a-f]{16}$/.test(m.i) || !Number.isSafeInteger(m.t) || m.t > Date.now() + AHEAD) return null;
  if (typeof m.x !== 'string' || !m.x || m.x !== plain(m.x, TEXT_MAX) || typeof m.n !== 'string' || !m.n || m.n !== plain(m.n, NAME_MAX)) return null;
  return await signed(m, body(room, m)) ? { i: m.i, by: m.by, p: m.p, n: m.n, t: m.t, x: m.x, s: m.s } : null;
}
/** Two histories in one, the latest messages only. */
export function merge(a, b) {
  const by = new Map([...a, ...b].map((m) => [m.i, m]));
  return [...by.values()].sort((x, y) => x.t - y.t || (x.i < y.i ? -1 : 1)).slice(-KEPT);
}

// ------------------------------------------------------------------ the room
/**
 * Take a seat. direct: let the others reach this browser (voice needs it).
 * on: people(list), message(m), voice(seat, stream), state('open' | 'lost' | 'full')
 * history: () => messages kept here, for those who missed them.
 */
export async function join({ k, seats, name, me, direct = true, history = () => [], on, url = RELAY }) {
  const { room, key } = await keysOf(k);
  const people = new Map(); // seat → { id, name, pc, dc, sender, how }
  let ws = null;
  let seat = '';
  let track = null;
  let left = false;
  let tries = 0;
  let beat = 0;
  let again = 0;
  const list = () => on.people([...people].filter(([, p]) => p.id).map(([s, p]) => ({ seat: s, id: p.id, name: p.name, how: p.how, mic: p.mic })));

  const post = async (x, to) => { const d = await seal(key, x); if (ws?.readyState === 1) ws.send(JSON.stringify({ ...(to ? { to } : {}), d })); };
  /** Straight to them when it's possible, through the relay otherwise. */
  const tell = (to, x) => { const p = people.get(to); if (p?.dc?.readyState === 'open') p.dc.send(JSON.stringify(x)); else return post(x, to); };
  const all = (x) => { for (const [s, p] of people) if (p.id) tell(s, x); };

  const hello = async (to) => {
    const n = plain(name, NAME_MAX);
    await post({ k: 'hello', by: me.id, p: me.pub, n, direct, s: await sign(me, ['hello', room, seat, to, n].join('\n')) }, to);
  };
  function drop(s) {
    const p = people.get(s);
    if (!p) return;
    people.delete(s);
    p.pc?.close();
    on.voice(s, null);
    list();
  }
  // One of the two calls the other: the smaller seat number.
  async function call(s, first) {
    const p = people.get(s);
    if (!p) return null;
    p.pc?.close();
    const pc = p.pc = new RTCPeerConnection({ iceServers: [{ urls: STUN }] });
    const dc = p.dc = pc.createDataChannel('d', { negotiated: true, id: 0 });
    dc.onmessage = (e) => { let x; try { x = JSON.parse(e.data); } catch { return; } hear(s, x); };
    pc.ontrack = (e) => on.voice(s, new MediaStream([e.track]));
    pc.onconnectionstatechange = () => {
      if (people.get(s) !== p || p.pc !== pc) return;
      p.how = pc.connectionState === 'connected' ? 'direct' : ['failed', 'closed'].includes(pc.connectionState) ? 'relay' : p.how;
      list();
      if (pc.connectionState === 'failed' && first && (p.calls = (p.calls || 0) + 1) < 3) offer(s);
    };
    return pc;
  }
  /** The addresses found in a moment: one message each way is enough. */
  const ready = (pc) => new Promise((ok) => {
    if (pc.iceGatheringState === 'complete') { ok(); return; }
    const t = setTimeout(ok, 2500);
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); } });
  });
  async function offer(s) {
    const pc = await call(s, true);
    if (!pc) return;
    // The line for the voice is there from the start; it stays silent until the microphone is on.
    people.get(s).sender = pc.addTransceiver('audio', { direction: 'sendrecv' }).sender;
    if (track) await people.get(s).sender.replaceTrack(track);
    await pc.setLocalDescription();
    await ready(pc);
    await post({ k: 'sdp', d: pc.localDescription.toJSON() }, s);
  }
  async function sdp(s, d) {
    const p = people.get(s);
    if (!p?.id || !direct) return;
    if (d?.type === 'offer') {
      const pc = await call(s, false);
      await pc.setRemoteDescription(d);
      const [line] = pc.getTransceivers();
      line.direction = 'sendrecv';
      p.sender = line.sender;
      if (track) await p.sender.replaceTrack(track);
      await pc.setLocalDescription();
      await ready(pc);
      await post({ k: 'sdp', d: pc.localDescription.toJSON() }, s);
    } else if (d?.type === 'answer' && p.pc?.signalingState === 'have-local-offer') await p.pc.setRemoteDescription(d);
  }
  async function hear(s, x) {
    if (!x || typeof x !== 'object') return;
    if (x.k === 'hello') {
      const n = plain(x.n, NAME_MAX);
      if (!n || !await signed(x, ['hello', room, s, seat, x.n].join('\n'))) return;
      const p = people.get(s) || {};
      if (p.id) return;
      people.set(s, Object.assign(p, { id: x.by, name: n, how: 'relay' }));
      list();
      await tell(s, { k: 'have', ids: history().map((m) => m.i) });
      if (track) await tell(s, { k: 'mic', on: true });
      if (direct && x.direct === true && seat < s) await offer(s);
      return;
    }
    if (!people.get(s)?.id) return; // the name first
    if (x.k === 'sdp') await sdp(s, x.d);
    else if (x.k === 'chat') { const m = await good(room, x.m); if (m) on.message(m); }
    else if (x.k === 'more' && Array.isArray(x.ms)) for (const y of x.ms.slice(0, PACK)) { const m = await good(room, y); if (m) on.message(m, true); }
    else if (x.k === 'have' && Array.isArray(x.ids)) {
      const theirs = new Set(x.ids.slice(0, KEPT));
      const miss = history().filter((m) => !theirs.has(m.i));
      for (let i = 0; i < miss.length; i += PACK) await tell(s, { k: 'more', ms: miss.slice(i, i + PACK) });
    } else if (x.k === 'mic') { people.get(s).mic = x.on === true; list(); }
  }

  function open() {
    if (left) return;
    ws = new WebSocket(`${url}/r/${room}?n=${seats}`);
    const mine = ws;
    let queue = Promise.resolve(); // one after the other, in the order they came
    ws.onmessage = (e) => { queue = queue.then(() => take(e.data)).catch(() => {}); };
    async function take(raw) {
      if (raw === 'pong' || mine !== ws) return;
      const m = JSON.parse(raw);
      if (m.t === 'seat') {
        seat = m.seat; tries = 0;
        on.state('open');
        for (const s of m.peers) { people.set(s, people.get(s) || {}); await hello(s); }
      } else if (m.t === 'in') { people.set(m.seat, people.get(m.seat) || {}); await hello(m.seat); }
      else if (m.t === 'out') drop(m.seat);
      else if (m.t === 'msg') { let x; try { x = await unseal(key, m.d); } catch { return; } await hear(m.from, x); }
    }
    ws.onclose = (e) => {
      if (mine !== ws) return;
      clearInterval(beat);
      for (const s of [...people.keys()]) drop(s);
      if (left) return;
      if (e.code === 4001) { left = true; on.state('full'); return; }
      on.state('lost');
      again = setTimeout(open, Math.min(30000, 1000 * 2 ** tries++));
    };
    clearInterval(beat);
    beat = setInterval(() => { if (mine.readyState === 1) mine.send('ping'); }, 25000);
  }
  open();

  return {
    room,
    async say(text) { const m = await write(me, room, name, text); if (m.x) { all({ k: 'chat', m }); on.message(m); } },
    /** The microphone's track, or null to be silent again. */
    async mic(t) {
      track = t;
      for (const p of people.values()) await p.sender?.replaceTrack(t);
      all({ k: 'mic', on: Boolean(t) });
    },
    leave() {
      left = true;
      clearTimeout(again); clearInterval(beat);
      for (const s of [...people.keys()]) drop(s);
      ws?.close();
    },
  };
}
