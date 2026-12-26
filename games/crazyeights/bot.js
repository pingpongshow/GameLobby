// Crazy Eights computer player. Normal keeps its 8s for when it's stuck, prefers cards that switch to
// its longest suit, and names its longest suit with an 8. Easy plays a random matching card.
import { playable } from './rules.js';

export function chooseAction(s, seat, level = 'normal', rnd = Math.random) {
  if (s.phase !== 'play' || s.turn !== seat) return null;
  const hand = s.hands[seat];
  const ok = playable(s, seat);
  const count = (suit) => hand.filter((c) => c[1] === suit && c[0] !== '8').length;
  const bestSuit = () => ['s', 'h', 'd', 'c'].sort((a, b) => count(b) - count(a))[0];
  if (!ok.length) return s.drawn || (!s.stockLeft && s.discard.length < 2) ? { type: 'pass' } : { type: 'draw' };
  if (level === 'easy') {
    const c = ok[Math.floor(rnd() * ok.length)];
    return c[0] === '8' ? { type: 'play', card: c, suit: ['s', 'h', 'd', 'c'][Math.floor(rnd() * 4)] } : { type: 'play', card: c };
  }
  const plain = ok.filter((c) => c[0] !== '8');
  // Opponents close to going out: dump high cards first.
  const danger = s.hands.some((h, i) => i !== seat && typeof h === 'number' && h <= 2);
  if (plain.length) {
    const val = (c) => count(c[1]) * 3 + (danger ? (c[0] === 'K' || c[0] === 'Q' || c[0] === 'J' || c[0] === 'T' ? 4 : 0) : 0);
    return { type: 'play', card: plain.sort((a, b) => val(b) - val(a))[0] };
  }
  return { type: 'play', card: ok[0], suit: bestSuit() };
}
