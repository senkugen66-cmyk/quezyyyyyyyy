// A ready-made example quiz so you can see how everything fits together.
import { randomHex, now } from './util.js';

export async function sampleQuiz(store) {
  const q = (text, a, b, c, d) => ({ q: text, options: [a, b, c, d] });
  const data = {
    option_count: 4,
    questions: [
      q("The Hunter Exam just started. What's your move?", 'Speedrun it, zero thoughts', 'Find the scariest kid and befriend them', 'Read the rules twice. Plan everything.', 'Ask how much the license sells for'),
      q('Someone betrays your crew. What now?', 'Forgive them. Everyone gets a redemption arc', 'Act normal. Never bring it up. Ever.', 'Revenge. Slowly. Over three seasons.', 'Ask what they got paid. Maybe I want in'),
      q('Pick your snack for a 3-day stakeout:', 'Whatever I can catch', 'Chocolate robots, obviously', 'Nothing. Snacks are a distraction.', 'Something expensive that I expense'),
      q('Your group chat is fighting. You:', 'Send a voice note that fixes everything', 'Leave them on read, show up at 2am', 'Screenshot everything for later', 'Charge a fee to mediate'),
      q('Your nen ability would be:', 'Just punching. Really hard.', "Lightning, because I'm fast and slightly feral", 'Chains with very specific rules', 'Something that makes me money'),
    ],
    results: {
      A: { name: 'Gon Freecss', desc: 'Pure chaos with a heart of gold. You run on vibes, snacks and zero fear, and somehow it always works out.', image: '', alt: '' },
      B: { name: 'Killua Zoldyck', desc: 'Loyal to like three people. Dangerous when bored. Would leave the chat on read and then show up at 2am with snacks.', image: '', alt: '' },
      C: { name: 'Kurapika', desc: "You hold a grudge like it's a full-time job, and you're employee of the month. Terrifyingly organized.", image: '', alt: '' },
      D: { name: 'Leorio', desc: "Says he's in it for the money. Is actually the most caring person in the room. Everyone's favorite older brother.", image: '', alt: '' },
    },
  };
  const t = now();
  const r = await store.run(
    `INSERT INTO quizzes (slug, title, category, intro, seo_title, seo_desc, timer_minutes, ref_needed, unlock_code, tiebreak, published, featured, data, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 120, 6, '1234', 'first', 0, 1, ?, ?, ?)`,
    `sample-hunter-x-hunter-quiz-${randomHex(2)}`,
    'Who were you in a past life? (Hunter x Hunter)',
    'Hunter x Hunter',
    'This is a sample quiz so you can see how everything works. Edit it, or delete it and make your own.\n\nAnswer 5 chaotic questions and the deck decides which Hunter x Hunter character you were in a past life.',
    'Which Hunter x Hunter Character Are You? Unhinged Quiz',
    'Answer 5 chaotic questions and find out if you are Gon, Killua, Kurapika or Leorio. The deck already knows. Your result might hurt.',
    JSON.stringify(data), t, t,
  );
  return r.meta.last_row_id;
}
