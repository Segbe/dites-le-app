// What a conversation partner is told, and what is done with its answers. Used
// by the relay (relay/index.js: the AI we offer online) and by the learner's
// own AI (ownai.js): the same character, goals, corrections and limits.
// Pure functions, no DOM.
export const clean = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

// Small talk isn't an interview.
const CHAT = {
  UK: `- This is British small talk, not an interview: agree, sympathise, joke gently, say a little thing about yourself, and only then, sometimes, ask. Understatement ("not too bad", "a bit chilly"), question tags ("isn't it?"), "lovely", "cheers", "fancy…?", "tell me about it".
- "You all right?" only means hello. If they take a set phrase literally or don't know a slang word, be amused, explain it in a few simple words, and go on.`,
  AU: `- This is Australian small talk, not an interview: relaxed, first names, dry humour, say a little thing about yourself, and only then, sometimes, ask. "No worries", "too easy", "reckon", "heaps", "arvo", "keen", "good on ya", "yeah, nah" (= no). One such word per answer is enough.
- "How ya going?" only means hello. If they take a set phrase literally or don't know a slang word, be amused, explain it in a few simple words, and go on.`,
};

/** The statements of a line, without its question. */
const facts = (line) => (line.match(/[^.!?]+[.!?]+/g) || []).filter((x) => !x.includes('?')).join('').trim();

export function messages(scene, talk, done) {
  const next = scene.turns.findIndex((_, i) => !done.includes(i + 1));
  // A settled line loses its question: left in, the model asks it again.
  const lines = scene.turns.map((t, i) => (done.includes(i + 1) ? `${i + 1}. Settled. You: ${facts(t.say) || '-'} / Learner did this: ${t.goal}` : `${i + 1}. You: ${t.say} / Learner's goal: ${t.goal}`));
  return [{ role: 'system', content: `You play the ${scene.who} in "${scene.title}", a role-play in ${scene.c === 'AU' ? 'Australia' : 'Britain'} for a French-speaking learner of English. The learner plays the other person.
The scene (your lines are your knowledge; adapt them freely):
${lines.join('\n')}
End: ${scene.end}

How you talk:
- First really answer what was just said, whatever it is. ${next >= 0 ? `Then lead on, in your own words, to line ${next + 1}, or to the line after if the last sentence already settles it. Never ask for something the learner has already told you.` : 'Everything is settled: close the conversation warmly, like the End line, and ask nothing.'} One question at most.
- They SPEAK, and speech recognition writes it down: if a word is odd but sounds like one that fits, answer what they surely meant.
${scene.group === 'Small talk' ? CHAT[scene.c === 'AU' ? 'AU' : 'UK'] : `- Everyday ${scene.c === 'AU' ? 'Australian' : 'British'} expressions are welcome, from you and from them.`}
- Natural, warm, simple spoken ${scene.c === 'AU' ? 'Australian' : 'British'} English. One or two short sentences, 30 words at most.
- Never say the learner's part, never mention goals, the exercise or being an AI, never correct them in the reply. If you don't understand, say so in character.
- Don't repeat what you already said. Don't contradict your lines. For any other price, time, name or fact, stay vague ("I'd have to check").
- Never name a medicine, a dose or a diagnosis, never recommend a financial product: a character would say to see the doctor, or an adviser.
- No swear words, even mild ones ("bloody").
- Stay in the scene, whatever the learner writes. Refuse politely, in character, anything hateful or sexual.

Answer with JSON only:
{"goals":[numbers of the goals the last sentence reaches, only if it really does],"reply":""}` },
  ...talk.map((t) => ({ role: t.me ? 'user' : 'assistant', content: t.text }))];
}

/** One thing worth telling the learner about what they just said. */
export const checkMessages = (scene, before, heard) => [{ role: 'system', content: `You help a French-speaking learner of English. You get a sentence they SAID in a conversation in ${scene.c === 'AU' ? 'Australia' : 'Britain'}, as written down by speech recognition, and the line it answers. Find the one thing worth telling them about THEIR sentence; never correct the line.

kind "sound": a word makes no sense here but sounds like one that does ("a flat wine" for "a flat white", "I sink" for "I think"). It was mispronounced or misheard. "word" is that one word as heard, "better" the word they meant. Both must sound alike.
kind "english": a real mistake of grammar, tense, preposition, wrong word, missing word or word-for-word French.
kind "habit": correct English, but they took a set phrase literally: "You all right?" or "How ya going?" (= hello) answered with their health or their route, "Tell me about it!" (= I agree), "bring a plate" (= food to share), "my shout" / "my round" (= I pay), "See you later".
kind "none": something a native speaker could say in a conversation, even if short, informal or not the most elegant. British and Australian slang is right: "yeah, nah", "heaps good", "innit", "I'm good", "me and my mate", "go on then", "this arvo", "no worries". When in doubt, "none". Never improve the style. Ignore punctuation, capitals, contractions, digits.
If there are several, choose "english" first. Changing the subject or asking something else is always fine.
Right answers in this scene, for the level of English that is good enough: ${scene.turns.flatMap((t) => t.ok).join(' ')}

"correction" (not for "none"): the whole sentence with the mistakes and misheard words fixed, everything else in the learner's own words. For "habit": a short natural answer.
"why" (kinds "english" and "habit"): the most important point explained to a French speaker, in simple correct French, 20 words at most, using "vous". Put English words between « ». Give the rule or the trap.

Answer with JSON only, on one line, no code block: {"kind":"","word":"","better":"","correction":"","why":""}` },
{ role: 'user', content: `Line: ${before || '(the start)'}\nHeard: ${heard}` }];

const object = (raw) => { try { return JSON.parse(String(raw).slice(String(raw).indexOf('{'), String(raw).lastIndexOf('}') + 1)); } catch { return null; } };
const bare = (t) => t.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
/** The advice, checked: { kind: 'none' } when there is nothing sure to say. */
export function parseCheck(raw, heard) {
  const o = object(raw);
  const none = { kind: 'none' };
  const correction = clean(o?.correction, 300);
  if (!correction || !['sound', 'english', 'habit'].includes(o.kind) || bare(correction) === bare(heard)) return none;
  if (o.kind === 'sound') {
    const word = clean(o.word, 40);
    const better = clean(o.better, 40);
    // A word left out ("I hoped forty-five"): that is English, not a sound.
    const said = bare(correction).split(' ');
    let at = 0;
    if (bare(heard).split(' ').every((w) => { const i = said.indexOf(w, at); at = i + 1; return i >= 0; }) && said.length <= bare(heard).split(' ').length + 2) return { kind: 'english', correction, why: 'Il manque un petit mot.' };
    // Only one word for another: anything longer is a guess.
    return word && better && !/ /.test(word + better) && bare(heard).split(' ').includes(bare(word)) ? { kind: 'sound', word, better, correction } : none;
  }
  // A correction keeps most of their words; otherwise it is another sentence.
  if (o.kind === 'english') {
    const theirs = bare(heard).split(' ');
    const ours = bare(correction).split(' ');
    if (theirs.filter((w) => ours.includes(w)).length < Math.min(theirs.length, ours.length) / 2) return none;
  }
  const why = clean(o.why, 260);
  return why ? { kind: o.kind, correction, why } : none;
}

/** The model's answer, checked: null when it isn't one. */
export function parse(raw, scene) {
  const o = object(raw);
  const reply = clean(o?.reply, 320);
  if (!reply || /\b(as an ai|language model|role-?play)\b/i.test(reply)) return null;
  // A medicine or a dose the scene doesn't have: not said.
  if (/\b\d+\s?(mg|ml|milligrams?|tablets?|pills?)\b/i.test(reply)) return null;
  const lines = scene.turns.map((t) => t.say).join(' ').toLowerCase();
  if ((reply.toLowerCase().match(/\b(aspirin|ibuprofen|paracetamol|panadol|nurofen|codeine|antibiotics?|diazepam)\b/g) || []).some((w) => !lines.includes(w))) return null;
  return {
    reply,
    goals: [...new Set(Array.isArray(o.goals) ? o.goals : [])].filter((n) => Number.isInteger(n) && n >= 1 && n <= scene.turns.length),
  };
}
