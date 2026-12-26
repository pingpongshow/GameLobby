// Hearts computer player. Normal passes its most dangerous cards, ducks under the winning card
// when it can, unloads the queen of spades and high hearts when void, and leads low from safe suits.
// Easy plays any legal card.
import { playable, legalActions, cardPoints, QS } from './rules.js';
import { rankValue } from '../_lib/cards.js';
import { suitOf } from '../_lib/tricks.js';

export function chooseAction(s, seat, level = 'normal', rnd = Math.random) {
  if (s.phase === 'over' || s.turn !== seat) return null;
  const hand = s.hands[seat];
  if (s.phase === 'pass') {
    if (level === 'easy') return { type: 'pass', cards: [...hand].sort(() => rnd() - 0.5).slice(0, 3) };
    const spades = hand.filter((c) => suitOf(c) === 's').length;
    const danger = (c) => {
      let d = rankValue(c);
      if (c === QS) d += spades >= 5 ? 0 : 60;
      if ((c === 'As' || c === 'Ks') && !hand.includes(QS) && spades < 5) d += 40;
      if (suitOf(c) === 'h') d += 4;
      if (suitOf(c) === 'c' && c !== '2c') d -= 1;
      return d;
    };
    return { type: 'pass', cards: [...hand].sort((a, b) => danger(b) - danger(a)).slice(0, 3) };
  }
  const ok = playable(s, seat);
  if (level === 'easy') return { type: 'play', card: ok[Math.floor(rnd() * ok.length)] };
  const byRank = (a, b) => rankValue(a) - rankValue(b);
  const low = [...ok].sort(byRank);
  if (!s.trick.length) {
    // Lead low, preferring suits where the queen of spades can't land on us.
    const safe = low.filter((c) => suitOf(c) !== 'h' && !(suitOf(c) === 's' && rankValue(c) >= 12));
    return { type: 'play', card: (safe[0] ?? low[0]) };
  }
  const led = suitOf(s.trick[0].card);
  const following = suitOf(ok[0]) === led;
  if (!following) {
    // Void: dump the queen of spades, then high spades, then the highest heart, then the highest card.
    const pick = ok.includes(QS) ? QS : ok.find((c) => c === 'As' || c === 'Ks')
      ?? [...ok].filter((c) => suitOf(c) === 'h').sort(byRank).at(-1) ?? low.at(-1);
    return { type: 'play', card: pick };
  }
  const top = s.trick.filter((p) => suitOf(p.card) === led).map((p) => rankValue(p.card)).sort((a, b) => b - a)[0];
  const under = low.filter((c) => rankValue(c) < top);
  const points = s.trick.reduce((a, p) => a + cardPoints(p.card), 0);
  if (under.length) return { type: 'play', card: under.at(-1) }; // highest card that still loses
  // We'll win it: if last to play and no points, win with the highest (but never with the queen).
  if (s.trick.length === 3 && !points) return { type: 'play', card: low.filter((c) => c !== QS).at(-1) ?? low.at(-1) };
  return { type: 'play', card: low.filter((c) => c !== QS)[0] ?? low[0] };
}

export { legalActions };
