// Did the learner's answer do the job? Pure functions, no DOM.
// A free answer is fine: it counts when it holds one word of each needed group
// ("coffee|latte" and "please|could"), or is close to a model answer. A known
// poor answer ("I want a coffee") is recognised first, with its reason.
import { norm, scoreSpeech } from './score.js';

// Slips that are never right, whatever the scene.
const SLIPS = [
  [/\bi call me\b/, 'Pour se présenter : « My name is… » ou « I’m… », jamais « I call me ».'],
  [/\bsince (a|an|one|two|three|four|five|six|seven|eight|nine|ten|many|several)\b.*\b(hours?|days?|weeks?|months?|years?)\b/, 'Une durée prend « for » : « for six months ». « Since » va avec une date de départ.'],
  [/\bi (am|do not|am not) agree\b(?<!do not agree)/, '« Agree » est un verbe : « I agree », « I don’t agree ».'],
  [/\bi have (\w+ ){1,2}years( old)?$/, 'L’âge prend « be » : « I’m thirty ».'],
  [/\bi search (the|a|an|my)\b/, '« Chercher » = « look for » : « I’m looking for… ».'],
  [/\bexplain (me|him|her|us|them)\b/, '« Explain » prend « to » : « explain it to me ».'],
  [/\b(discuss|discussing|discussed) about\b/, '« Discuss » se passe de « about » : « discuss my pay ».'],
  [/\blisten (music|the|me|you|to me music)\b/, 'On dit « listen to » : « listen to music ».'],
  [/\b(informations|advices|furnitures|luggages|homeworks)\b/, 'Ce mot n’a pas de pluriel en anglais : « information », « advice », « luggage »…'],
  [/\bdepends? of\b/, '« Dépendre de » = « depend on » : « it depends on the price ».'],
  [/\bi want that (you|he|she|they|we)\b/, '« Je veux que tu… » = « I want you to… ».'],
  [/\b(more better|more good|more easy|more cheap)\b/, 'Comparatif : « better », « easier », « cheaper ».'],
  [/\bi am born\b/, 'Au passé en anglais : « I was born ».'],
  [/\bi have (hungry|thirsty|cold|hot|fear|sleep)(?= (and|but|because|today|now|so)\b|$)/, 'Ces sensations prennent « be » : « I’m hungry », « I’m cold ».'],
  [/\b(he|she|it) (have|do|want|need|work|live)\b(?<!\b(does|did|do|can|cannot|will|should|could|would|must|may|might|shall|make|makes|made|let|help|see|saw|want|like) (he|she|it) \w+)/, 'Avec « he », « she » ou « it », le verbe prend un s : « she works », « he has ».'],
];

export function judge(turn, heard) {
  const words = new Set(norm(heard || ''));
  if (!words.size) return { r: 'none' };
  const best = (list, get) => list.map((x) => ({ x, s: scoreSpeech(get(x), heard).score })).sort((a, b) => b.s - a.s)[0];
  const model = best(turn.ok, (x) => x);
  const said = norm(heard).join(' ');
  const slip = SLIPS.find(([re]) => re.test(said));
  const met = turn.need.filter((g) => g.includes('*') || g.some((w) => norm(w).every((t) => words.has(t))));
  const does = model.s >= 70 || met.length === turn.need.length; // the message gets through
  if (slip) return { r: 'poor', why: slip[1], model: model.x, score: model.s, does };
  const poor = best(turn.no, (x) => x.s);
  // Blame it only if its own words (absent from the good answers) were said:
  // "I have a meeting" is one word away from "I have a rendezvous", and fine.
  const fine = new Set(turn.ok.flatMap(norm).concat(turn.need.flat().flatMap(norm)));
  const faulty = norm(poor.x.s).filter((w) => !fine.has(w));
  if (poor.s >= 85 && poor.s > model.s && faulty.every((w) => words.has(w))) return { r: 'poor', why: poor.x.why, model: model.x, score: model.s, does: true };
  const r = does ? 'good' : met.length ? 'almost' : 'off';
  return { r, model: model.x, score: model.s };
}
export const starsOf = (good, n) => (good >= n ? 3 : good >= n * 0.75 ? 2 : good >= n * 0.5 ? 1 : 0);
