// Cribbage computer player. Normal discards the two cards that leave the best average hand over every
// possible starter (counting the crib for or against it), and pegs for immediate points while avoiding
// counts of 5 and 21. Easy discards and plays at random.
import { scoreHand, pegPoints, value } from './scoring.js';
import { newDeck } from '../_lib/cards.js';
import { playable } from './rules.js';

function cribGuess(two) {
  const [a, b] = two;
  let g = 0;
  if (a[0] === b[0]) g += 2;
  if (value(a) + value(b) === 15) g += 2;
  if (a[0] === '5') g += 1.5;
  if (b[0] === '5') g += 1.5;
  return g + 3.5;
}

export function chooseAction(s, seat, level = 'normal', rnd = Math.random) {
  if (s.phase === 'over' || s.turn !== seat) return null;
  const hand = s.hands[seat];
  if (s.phase === 'discard') {
    if (level === 'easy') { const h = [...hand].sort(() => rnd() - 0.5); return { type: 'discard', cards: h.slice(0, 2) }; }
    const unseen = newDeck().filter((c) => !hand.includes(c));
    let best = null, bestV = -Infinity;
    for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) {
      const keep = hand.filter((_, k) => k !== i && k !== j);
      let sum = 0;
      for (const st of unseen) sum += scoreHand(keep, st).total;
      const crib = cribGuess([hand[i], hand[j]]);
      const v = sum / unseen.length + (s.dealer === seat ? crib : -crib);
      if (v > bestV) { bestV = v; best = [hand[i], hand[j]]; }
    }
    return { type: 'discard', cards: best };
  }
  const ok = playable(s, seat);
  if (!ok.length) return null;
  if (level === 'easy') return { type: 'play', card: ok[Math.floor(rnd() * ok.length)] };
  let best = null, bestV = -Infinity;
  for (const c of ok) {
    const count = s.count + value(c);
    let v = pegPoints([...s.pile, c], count).reduce((a, p) => a + p.pts, 0) * 10;
    if (count === 5 || count === 21) v -= 4;
    if (s.pile.length === 0 && c[0] === '5') v -= 3;
    if (s.pile.length && Math.abs(value(c) - value(s.pile.at(-1))) <= 2 && count < 31) v -= 1; // invites a run
    v += value(c) * 0.1; // keep low cards for the end of the count
    if (v > bestV) { bestV = v; best = c; }
  }
  return { type: 'play', card: best };
}
