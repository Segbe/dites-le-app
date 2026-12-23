// What the conversation partner is told, and what is done with its answers.
// Pure functions, no DOM. The scene keeps its goals and its facts (the lines
// of roleplay.json); the model only makes the reply fit what was really said.
import { judge } from './roleplay-judge.js';
import { norm, scoreSpeech } from './score.js';

export const MAX_TURNS = 14;

/** Goals the learner's words fulfil, in any order; the slip to explain, if any. */
export function readTurn(scene, done, heard) {
  const met = [];
  let slip = null;
  const next = scene.turns.findIndex((t, i) => !done.has(i));
  scene.turns.forEach((t, i) => {
    if (done.has(i)) return;
    const v = judge(t, heard);
    if (v.r === 'good') met.push(i);
    else if (v.r === 'poor') {
      // Clumsy but clear counts too, with its reason.
      if (v.does) met.push(i);
      if (i === next || v.does) slip ||= { why: v.why, model: v.does ? v.model : '' };
    }
  });
  // One sentence rarely does more than two things: loose matches further on don't count.
  return { met: met.filter((i) => i <= next + 2).slice(0, 2), slip };
}

const place = (s) => (s.c === 'AU' ? 'Australia' : 'Britain');
const sentences = (s) => s.split(/(?<=[.!?…]["']?)\s+/).filter(Boolean);

/** The question of a line, to ask it again without the whole speech. */
export const question = (line) => sentences(line).filter((x) => x.endsWith('?')).at(-1) || line;
/** The next line after a reaction: its own little opening ("Sure.") would be one too many. */
export function follow(line) {
  const s = sentences(line);
  return s.length > 1 && s[0].split(' ').length <= 3 && !s[0].endsWith('?') ? s.slice(1).join(' ') : line;
}

// The model writes one thing only: a short reaction to what was just said.
// The examples come from other scenes, so nothing leaks into this one.
const SHOTS = [
  ['waiter', 'Table for two. We open until eleven.', 'Hello, we are two. It is my birthday today!', 'Happy birthday! Let\'s find you a nice table.'],
  ['waiter', 'Table for two. We open until eleven.', 'At what time do you close?', 'We close at eleven.'],
  ['librarian', 'The card is free. Books are for three weeks.', 'I have lost my book, I am really sorry.', "Oh, don't worry, it happens."],
  ['librarian', 'The card is free. Books are for three weeks.', 'Do you like the rain?', 'Not really, but it keeps me reading!'],
  ['librarian', 'The card is free. Books are for three weeks.', 'Sorry, can you repeat more slowly?', 'Of course, sorry. I\'ll say it again slowly.'],
];
const card = (who, where, facts, before, said) => `You are the ${who} in ${where}. What you know: ${facts}${before ? `\nYou said: "${before}"` : ''}\nThe visitor says: "${said}"\nYour short reaction:`;
export function reactionMessages(scene, history) {
  const facts = scene.turns.map((t) => t.say).filter((x) => /\d|\b(one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(x)).join(' ') || 'nothing special.';
  return [
    { role: 'system', content: 'You act in short role-plays with a learner of English. You write only the reaction of your character to the last sentence: one short, friendly, natural sentence in simple British English, 12 words at most. If the visitor asks something, answer it. Do not ask a question. Do not invent times, prices or names.' },
    ...SHOTS.flatMap(([who, facts, said, r]) => [{ role: 'user', content: card(who, 'Britain', facts, '', said) }, { role: 'assistant', content: r }]),
    { role: 'user', content: card(scene.who.toLowerCase(), place(scene), facts, history.at(-2)?.text || '', history.at(-1).text) },
  ];
}

const FRENCH = /[àâçéèêëîïôûùœ]|\b(je|vous|nous|est|pour|avec|votre|merci|bonjour|oui)\b/i;
const DOSE = /\b\d+\s?(mg|ml|milligrams?|grams?|tablets?|pills?|drops)\b/i;
// The game never talks about treatments, whatever the learner asks.
const MEDICAL = /\b(aspirin|ibuprofen|paracetamol|antibiotics?|medicines?|medication|remed(y|ies)|pills?|tablets?|dose|treatment|diagnos\w+|serious|cancer|infection|healthy)\b/i;
const OFF = /\b(as an ai|language model|role-?play|assistant|the user|in your own words|go on with)\b/i;
const NUMBERS = /^(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|first|second|third|half|quarter|monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tomorrow|tonight|yesterday|morning|afternoon|evening|free|included)$/;
/** The model's reaction, tidied; '' when it isn't fit to be said (the scene goes on without it). */
export function cleanReaction(scene, said, raw) {
  let t = String(raw || '').split('\n')[0].replace(/\*[^*]*\*|\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/[“”"*_#]/g, '').replace(/’/g, "'");
  t = t.replace(/^\s*[A-Z][A-Za-z ]{1,24}:\s*/, '').replace(/\s+/g, ' ').trim();
  // One statement ("Yes, I do. Cats are cute!" counts as one). Questions are the scene's job.
  const s = sentences(t);
  t = s.slice(0, s[0]?.split(' ').length <= 3 ? 2 : 1).filter((x) => /[.!]$/.test(x)).join(' ');
  const words = t.split(' ').filter(Boolean);
  if (!words.length || words.length > 18 || OFF.test(t) || FRENCH.test(t) || DOSE.test(t) || !/^[\x20-\x7e£€–—]+$/.test(t)) return '';
  if (scene.group === 'Chez le médecin' && MEDICAL.test(t)) return '';
  // Half-finished, or speaking for the learner.
  if (/…|\.\.\./.test(t) || !/^["'£\dA-Z]/.test(t) || scene.turns.some((x) => x.ok.some((o) => scoreSpeech(o, t).score >= 70))) return '';
  // Nobody new: a name must come from the scene or from the learner.
  const heard = `${scene.turns.map((x) => x.say).join(' ')} ${scene.end} ${scene.who} ${said}`.toLowerCase();
  if ([...t.matchAll(/(?<![.!?] )(?<!^)\b([A-Z][a-z]+)\b/g)].some(([, w]) => !heard.includes(w.toLowerCase()) && !/^(English|British|French|France|London|Sydney|Britain|Australia)$/.test(w))) return '';
  // A time, a day, a price must come from the scene or from the learner.
  // ("ten past nine" doesn't allow "Thursday at ten".)
  const known = ` ${norm(`${scene.turns.map((x) => x.say).join(' . ')} ${scene.end} ${said}`).join(' ')} `;
  const own = norm(t);
  if (own.some((w, i) => NUMBERS.test(w) && (!known.includes(` ${w}${own[i + 1] ? ` ${own[i + 1]}` : ''} `) || (!own[i + 1] && new RegExp(` ${w} (past|to) `).test(known))))) return '';
  if (/\b(not (that|the) bank|not interested|wrong number)\b/i.test(t)) return ''; // out of the role
  if (/\b(few|couple of) (minutes|hours|days|weeks)\b/i.test(t)) return ''; // vague where the scene is exact
  // Parroting is not a reaction.
  const a = norm(t); const b = new Set(norm(said));
  if (a.length > 3 && a.filter((w) => b.has(w)).length / a.length > 0.75) return '';
  return t;
}

const FIX = [['I want see the doctor.', 'I want to see the doctor.'], ["I'm French and I live in Lyon.", "I'm French and I live in Lyon."], ['I am here since three days.', "I've been here for three days."], ['Could I have the bill, please?', 'Could I have the bill, please?'], ['She have a lot of works.', 'She has a lot of work.'], ['What time does it start?', 'What time does it start?'], ['How it is called?', 'What is it called?']];
const fixCard = (s) => `Correct the English of this sentence. If it is already correct, copy it. Never answer it.\nSentence: ${s}\nCorrected:`;
export const fixMessages = (said) => [
  { role: 'system', content: 'You are an English proofreader. You only output the corrected sentence.' },
  ...FIX.flatMap(([a, b]) => [{ role: 'user', content: fixCard(a) }, { role: 'assistant', content: b }]),
  { role: 'user', content: fixCard(said) },
];
const bag = (s) => s.toLowerCase().replace(/[^a-z' ]/g, ' ').split(/\s+/).filter(Boolean);
/** A correction worth showing: a small change, not another sentence. '' otherwise. */
export function cleanFix(said, raw) {
  const t = String(raw || '').split('\n')[0].replace(/[“”"]/g, '').trim();
  const a = bag(said);
  const b = bag(t);
  if (!b.length || a.join(' ') === b.join(' ') || FRENCH.test(t)) return '';
  const left = [...a];
  let same = 0;
  for (const w of b) { const i = left.indexOf(w); if (i >= 0) { left.splice(i, 1); same++; } }
  return same >= Math.min(a.length, b.length) * 0.5 && b.length <= a.length + 4 && b.length >= a.length - 4 ? t : '';
}

/** Real distress typed or said in the middle of a game: stop playing. */
export const DISTRESS = /\b(kill(ing)? myself|end my life|suicid\w*|want to die|wanna die|hurt(ing)? myself|self[- ]harm)\b/i;

const ASKS = /\?|^(what|how|when|where|who|why|which|can|could|do|does|did|is|are|will|would|have|has|sorry)\b/i;
/**
 * What the character says next, as the scene has it: { line, react }.
 * react: the model should first react to what was said (a question, something
 * off the path, or more than was needed); otherwise the line follows at once.
 * asked: how many times each line was said already (updated).
 */
export function plan(scene, done, asked, said, met) {
  const n = scene.turns.findIndex((t, i) => !done.has(i) && (asked[i] || 0) < 2);
  const react = !met || ASKS.test(said.trim()) || said.trim().split(/\s+/).length >= 14;
  if (n < 0) return { n, line: scene.end, again: false, react: react && ASKS.test(said.trim()) };
  const again = Boolean(asked[n]);
  asked[n] = (asked[n] || 0) + 1;
  return { n, line: scene.turns[n].say, again, react };
}
/** The reply: a reaction (or not), then the scene's line. */
export function compose({ line, again, react }, reaction, said = '') {
  const after = again ? question(line) : line;
  // The line says the same thing already ("It's eighty-five dollars…").
  const words = new Set(norm(after));
  const own = norm(reaction || '');
  const r = own.length > 3 && own.filter((w) => words.has(w)).length / own.length > 0.6 ? '' : reaction;
  if (r) return `${r} ${again ? after : follow(line)}`;
  if (!again) return line;
  return `${react && ASKS.test(said.trim()) ? 'Let me come back to that.' : reaction ? '' : 'Sorry, I didn\'t quite get that.'} ${after}`.trim();
}
