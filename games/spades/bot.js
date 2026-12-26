// Spades computer player. Normal bids from its high cards and spade length, bids nil with a very weak
// hand, then plays to its partnership's contract: duck when partner is winning, win cheaply otherwise,
// and as a nil bidder keep under every trick. Easy bids its sure cards and plays any legal card.
import { playable, partner } from './rules.js';
import { rankValue } from '../_lib/cards.js';
import { suitOf, trickWinner } from '../_lib/tricks.js';

export function estimateTricks(hand) {
  let est = 0;
  const bySuit = { s: [], h: [], d: [], c: [] };
  for (const c of hand) bySuit[suitOf(c)].push(rankValue(c));
  const spades = bySuit.s.length;
  for (const [suit, ranks] of Object.entries(bySuit)) {
    const n = ranks.length;
    if (suit === 's') {
      for (const r of ranks) est += r === 14 ? 1 : r === 13 ? (n >= 2 ? 1 : 0.5) : r === 12 ? (n >= 3 ? 0.8 : 0.3) : 0;
      est += Math.max(0, n - 3) * 0.8;
    } else {
      if (ranks.includes(14)) est += n <= 5 ? 1 : 0.6;
      if (ranks.includes(13) && n >= 2 && n <= 5) est += 0.7;
      if (n <= 1 && spades >= 3) est += n === 0 ? 0.7 : 0.4; // ruffing a short suit
    }
  }
  return est;
}

export function chooseAction(s, seat, level = 'normal', rnd = Math.random) {
  if (s.phase === 'over' || s.turn !== seat) return null;
  const hand = s.hands[seat];
  if (s.phase === 'bid') {
    const est = estimateTricks(hand);
    if (level === 'easy') return { type: 'bid', n: Math.max(1, Math.floor(est)) };
    const highSpade = hand.some((c) => suitOf(c) === 's' && rankValue(c) >= 11);
    const partnerBid = s.bids[partner(seat)];
    if (est < 1.3 && !highSpade && partnerBid !== 0 && !hand.some((c) => rankValue(c) === 14)) return { type: 'bid', n: 0 };
    return { type: 'bid', n: Math.max(1, Math.min(13, Math.round(est))) };
  }
  const ok = playable(s, seat);
  if (level === 'easy') return { type: 'play', card: ok[Math.floor(rnd() * ok.length)] };
  const low = [...ok].sort((a, b) => rankValue(a) - rankValue(b) || (suitOf(a) === 's') - (suitOf(b) === 's'));
  const winsNow = (c) => trickWinner([...s.trick, { seat, card: c }], 's') === seat;
  const nil = s.bids[seat] === 0;
  if (!s.trick.length) {
    if (nil) return { type: 'play', card: low[0] };
    const aces = ok.filter((c) => suitOf(c) !== 's' && rankValue(c) === 14);
    if (aces.length) return { type: 'play', card: aces[0] };
    const plain = low.filter((c) => suitOf(c) !== 's');
    return { type: 'play', card: plain[0] ?? low[0] };
  }
  if (nil) {
    const losers = low.filter((c) => !winsNow(c));
    return { type: 'play', card: losers.at(-1) ?? low[0] };
  }
  const leader = trickWinner(s.trick, 's');
  const partnerWinning = leader === partner(seat) && s.bids[partner(seat)] !== 0;
  if (partnerWinning) {
    const losers = low.filter((c) => !winsNow(c));
    return { type: 'play', card: losers[0] ?? low[0] };
  }
  const winners = low.filter(winsNow);
  if (winners.length) return { type: 'play', card: winners[0] };
  // Can't win: throw the cheapest card, keeping spades.
  return { type: 'play', card: low.find((c) => suitOf(c) !== 's') ?? low[0] };
}
