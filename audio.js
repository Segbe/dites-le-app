// Audio playback shared by every module: human recordings (HTML audio). The
// device's speech synthesis only speaks when the learner has asked for it
// (setting "robot", off by default): a machine is no model for an accent.
//
// Fixes for clips that were cut short:
//  • Phones (and Bluetooth headphones) power their audio output down when
//    idle and take a moment to wake up, which swallows the start of very
//    short clips. A silent Web Audio signal keeps the output awake while the
//    app is being used, and playback waits for it to be ready.
//  • Chrome can stop speech half-way when the utterance object is garbage
//    collected, or when speak() follows cancel() too quickly: the current
//    utterance is kept referenced, and a short pause follows cancel().

import { get } from './settings.js';

let player = null; // created on first use
let slow = false;
let playingBtn = null;
let pending = [];
let queue = []; // what to say after this recording
const RIVAL_MS = 1200; // a voice still silent after this: its second source joins the race

/** "Lent" for this word, otherwise the learner's usual speed. */
const rate = () => (slow ? Math.min(0.7, get('speed')) : get('speed'));
export const isSlow = () => slow;
export function setSlow(v) {
  slow = Boolean(v);
  if (player) player.defaultPlaybackRate = player.playbackRate = rate();
}

function getPlayer() {
  if (player) return player;
  player = new Audio();
  player.preload = 'auto';
  player.addEventListener('ended', () => {
    const next = queue.shift();
    if (!next) { done(playingBtn); return; }
    pending = next.slice(1);
    player.src = next[0];
    player.play().catch(() => done(playingBtn));
  });
  player.addEventListener('error', () => {
    // Try the next candidate file (e.g. the original Ogg after the MP3 copy).
    if (pending.length) {
      player.src = pending.shift();
      player.play().catch(() => {});
      return;
    }
    if (playingBtn) {
      const s = playingBtn.querySelector('small');
      if (s) s.textContent = 'indisponible';
    }
    done(playingBtn);
  });
  return player;
}

// ------------------------------------------------- keep the output awake
let ctx = null;
let idleTimer = 0;
async function wakeOutput() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ctx) {
      ctx = new AC();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.value = 0.00001; // inaudible
      osc.connect(gain).connect(ctx.destination);
      osc.start();
    }
    const wasAsleep = ctx.state !== 'running';
    if (wasAsleep) {
      await ctx.resume();
      await new Promise((r) => setTimeout(r, 180)); // let the output power up
    }
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => ctx?.suspend().catch(() => {}), 45_000); // save battery when idle
  } catch { /* playback still works without it */ }
}

const done = (btn) => {
  btn?.classList.remove('on');
  if (playingBtn === btn) playingBtn = null;
};

export function stopAudio() {
  queue = [];
  player?.pause();
  done(playingBtn);
  playingBtn = null;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}

/** Play the first URL that works. Tapping the same button again stops it. then: more lists of URLs, said one after the other. */
export async function playUrl(urls, btn, then = []) {
  if (btn && playingBtn === btn && player && !player.paused) return stopAudio();
  stopAudio();
  const list = (Array.isArray(urls) ? urls : [urls]).filter(Boolean);
  if (!list.length) return false;
  playingBtn = btn || null;
  btn?.classList.add('on');
  await wakeOutput();
  if (playingBtn !== (btn || null)) return false; // another sound was requested meanwhile
  pending = list.slice(1);
  queue = then.filter((l) => l.length);
  getPlayer().src = list[0];
  player.defaultPlaybackRate = player.playbackRate = rate(); // kept when the source changes
  player.preservesPitch = true;
  // A race: the next source (Tatoeba, for our copies) starts loading when the
  // first is still silent after a moment, and takes its place if it's ready before.
  const tried = list[0];
  const waiting = () => playingBtn === (btn || null) && pending.length && player.getAttribute('src') === tried && player.readyState < 3;
  if (list.length > 1) setTimeout(() => {
    if (!waiting()) return;
    const rival = new Audio();
    rival.addEventListener('canplaythrough', () => { if (waiting()) { player.src = pending.shift(); player.play().catch(() => done(btn)); } }, { once: true });
    rival.preload = 'auto';
    rival.src = pending[0];
  }, RIVAL_MS);
  try {
    await player.play();
  } catch (e) {
    if (player.getAttribute('src') === tried && (e?.name !== 'NotSupportedError' || !pending.length)) done(btn); // else the next source is on
  }
  return true;
}

// ---------------------------------------------------------- speech synthesis
let utterance = null; // kept referenced so Chrome doesn't cut it short

/** May the device's voice be used? Only if the learner turned it on. */
export const canSpeak = () => get('robot') && 'speechSynthesis' in window;

export async function speak(text, lang = get('accent'), btn = null) {
  if (!canSpeak()) return;
  const wasSpeaking = speechSynthesis.speaking || speechSynthesis.pending;
  stopAudio();
  await wakeOutput();
  if (wasSpeaking) await new Promise((r) => setTimeout(r, 120));
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  u.rate = rate() * 0.9;
  const voices = speechSynthesis.getVoices();
  const voice = voices.find((v) => v.lang === lang && v.localService) || voices.find((v) => v.lang === lang) || voices.find((v) => v.lang?.startsWith('en'));
  if (voice) u.voice = voice;
  utterance = u;
  btn?.classList.add('on');
  u.onend = u.onerror = () => { btn?.classList.remove('on'); if (utterance === u) utterance = null; };
  speechSynthesis.speak(u);
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  speechSynthesis.getVoices();
  speechSynthesis.addEventListener?.('voiceschanged', () => speechSynthesis.getVoices());
}
