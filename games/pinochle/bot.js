// Pinochle computer player.
// Normal: values its hand for each possible trump as meld + an estimate of the counters its side will
// take (trump length and strength, aces, plus a share from its partner), names the best suit, and bids up
// to that value (it rarely overbids its partner). In play it cashes aces, pulls trumps when it has the
// bid and length, wins tricks as cheaply as it can, feeds counters to a partner who is winning, and throws
// its cheapest non-counter when it can't win. Easy: bids the minimum with big meld, names its longest
// suit, plays any legal card.
import { playable, partner, team, minNextBid, MIN_BID } from './rules.js';
import { meldFor } from './meld.js';
import { SUITS, suitOf, power, isCounter, trickWinner } from './deck.js';

// Estimated trick points (counters + last trick) for this hand's side with `trump`.
export function trickEstimate(hand, trump) {
  const n = (f) => hand.filter(f).length;
  const trumps = n((c) => suitOf(c) === trump);
  const trumpHigh = n((c) => suitOf(c) === trump && (c[0] === 'A' || c[0] === 'T'));
  const aces = n((c) => c[0] === 'A' && suitOf(c) !== trump);
  const voids = SUITS.filter((x) => x !== trump && !hand.some((c) => suitOf(c) === x)).length;
  return 70 + 14 * Math.max(0, trumps - 3) + 8 * trumpHigh + 10 * aces + (trumps >= 4 ? 10 * voids : 0);
}

export function handValue(hand, trump) {
  return meldFor(hand, trump).total + trickEstimate(hand, trump);
}

export function bestTrump(hand) {
  let best = SUITS[0], bestV = -Infinity;
  for (const t of SUITS) { const v = handValue(hand, t); if (v > bestV) { bestV = v; best = t; } }
  return { suit: best, value: bestV };
}

const PARTNER_MELD = 60; // what a partner usually adds in meld

export function chooseAction(s, seat, level = 'normal', rnd = Math.random) {
  if (s.phase === 'over' || s.turn !== seat || !Array.isArray(s.hands[seat])) return null;
  const hand = s.hands[seat];
  if (s.phase === 'bid') {
    const next = minNextBid(s);
    if (level === 'easy') {
      const meld = Math.max(...SUITS.map((t) => meldFor(hand, t).total));
      return meld >= 100 && next <= MIN_BID + 30 && s.highBidder !== partner(seat) ? { type: 'bid', amount: next } : { type: 'pass' };
    }
    const max = Math.floor((bestTrump(hand).value + PARTNER_MELD) / 10) * 10;
    const partnerHolds = s.highBidder === partner(seat);
    if (next <= max && (!partnerHolds || max >= next + 50)) return { type: 'bid', amount: next };
    return { type: 'pass' };
  }
  if (s.phase === 'trump') {
    if (level === 'easy') {
      const len = (t) => hand.filter((c) => suitOf(c) === t).length;
      return { type: 'trump', suit: [...SUITS].sort((a, b) => len(b) - len(a))[0] };
    }
    return { type: 'trump', suit: bestTrump(hand).suit };
  }
  const ok = playable(s, seat);
  if (!ok.length) return null;
  if (level === 'easy') return { type: 'play', card: ok[Math.floor(rnd() * ok.length)] };
  return { type: 'play', card: normalPlay(s, seat, ok) };
}

const cheap = (a, b) => isCounter(a) - isCounter(b) || power(a) - power(b);

function normalPlay(s, seat, ok) {
  const trump = s.trump;
  if (!s.trick.length) {
    // Cash plain-suit aces; with the bid and length, pull trumps from the top; else lead low.
    const aces = ok.filter((c) => c[0] === 'A' && suitOf(c) !== trump);
    if (aces.length) return aces[0];
    const trumps = ok.filter((c) => suitOf(c) === trump).sort((a, b) => power(b) - power(a));
    if (team(s.declarer) === team(seat) && trumps.length >= 4 && (trumps[0][0] === 'A' || trumps[0][0] === 'T')) return trumps[0];
    const plain = ok.filter((c) => suitOf(c) !== trump).sort(cheap);
    return plain[0] ?? [...ok].sort(cheap)[0];
  }
  const leader = trickWinner(s.trick, trump);
  const winsNow = (c) => trickWinner([...s.trick, { seat, card: c }], trump) === seat;
  const last = s.trick.length === 3;
  const leadCard = s.trick.find((p) => p.seat === leader).card;
  const pointsFirst = (a, b) => isCounter(b) - isCounter(a) || power(a) - power(b);
  if (leader === partner(seat)) {
    // Partner is winning: smear a counter if the trick looks safe.
    const safe = last || (leadCard[0] === 'A' && (suitOf(leadCard) === trump || !s.trick.some((p) => suitOf(p.card) === trump)) && s.trick.length === 2);
    const keep = ok.filter((c) => !winsNow(c) || safe);
    if (safe) return [...ok].sort(pointsFirst)[0];
    return (keep.length ? keep : ok).sort(cheap)[0];
  }
  const winners = ok.filter(winsNow);
  if (winners.length) {
    if (last) return winners.sort(cheap)[0];
    // Not last: play a card likely to hold (the highest plain card), or the cheapest trump.
    const trumpWins = winners.filter((c) => suitOf(c) === trump);
    if (trumpWins.length === winners.length) return trumpWins.sort((a, b) => power(a) - power(b))[0];
    const top = winners.filter((c) => suitOf(c) !== trump).sort((a, b) => power(b) - power(a))[0];
    if (top[0] === 'A') return top;
    return winners.sort(cheap)[0];
  }
  return [...ok].sort(cheap)[0];
}
