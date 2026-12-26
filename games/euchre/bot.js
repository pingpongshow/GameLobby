// Euchre computer player. Normal values a hand for a trump suit (bowers, trumps, off-suit aces, voids), orders up or
// calls when it is strong enough, goes alone with a very strong hand, and plays sensibly: lead trumps when it made
// trumps and holds the right bower, otherwise off-suit aces; win as cheaply as it can, don't overtake a partner who
// is already winning, and throw its lowest card when it can't win. Easy bids on trump length and plays any legal card.
// Works on the view a seat receives (rules.viewFor).
import { SUITS, partner, effSuit, isTrump, isRight, isLeft, power, playable, beats, trickWinnerEff } from './rules.js';
import { suitOf } from '../_lib/tricks.js';

// Rough value of a hand with the given trump suit.
export function handValue(hand, trump) {
  let v = 0;
  const trumps = hand.filter((c) => isTrump(c, trump));
  for (const c of trumps) v += isRight(c, trump) ? 3 : isLeft(c, trump) ? 2.5 : c[0] === 'A' ? 2 : c[0] === 'K' ? 1.6 : c[0] === 'Q' ? 1.3 : 1;
  for (const c of hand) if (!isTrump(c, trump) && c[0] === 'A') v += 1;
  if (trumps.length >= 2) for (const s of SUITS) if (s !== trump && !hand.some((c) => !isTrump(c, trump) && effSuit(c, trump) === s)) v += 0.5;
  return v;
}

// Should this hand go alone? Needs at least 4 trumps headed by the right bower, and nothing but aces outside.
export function strongAlone(hand, trump) {
  const trumps = hand.filter((c) => isTrump(c, trump));
  const others = hand.filter((c) => !isTrump(c, trump));
  return trumps.length >= 4 && trumps.some((c) => isRight(c, trump)) && (trumps.length >= 5 || trumps.some((c) => isLeft(c, trump) || c[0] === 'A'))
    && others.every((c) => c[0] === 'A');
}

// The dealer's best five cards after picking up `card`: discard the weakest.
export function bestDiscard(hand, trump) {
  const nonTrump = hand.filter((c) => !isTrump(c, trump));
  if (!nonTrump.length) return [...hand].sort((a, b) => power(a, trump) - power(b, trump))[0];
  const cnt = (c) => nonTrump.filter((x) => suitOf(x) === suitOf(c)).length;
  // Prefer non-aces, short suits (to make a void), then low rank.
  return [...nonTrump].sort((a, b) => (a[0] === 'A') - (b[0] === 'A') || cnt(a) - cnt(b) || power(a, trump) - power(b, trump))[0];
}

const ORDER_AT = 6.5;
const CALL_AT = 6.5;

export function chooseAction(s, seat, level = 'normal', rnd = Math.random) {
  if (!s || s.phase === 'over' || s.turn !== seat) return null;
  const hand = s.hands[seat];
  const upSuit = s.upcard ? suitOf(s.upcard) : null;
  const easy = level === 'easy';

  if (s.phase === 'bid1') {
    if (easy) return hand.filter((c) => isTrump(c, upSuit)).length >= 3 ? { type: 'order', alone: false } : { type: 'pass' };
    let h = hand;
    if (seat === s.dealer) { h = [...hand, s.upcard]; h = h.filter((c) => c !== bestDiscard(h, upSuit)); }
    let v = handValue(h, upSuit);
    if (seat !== s.dealer) v += partner(seat) === s.dealer ? 1 : -1; // the dealer's side gains the upcard
    if (v < ORDER_AT) return { type: 'pass' };
    return { type: 'order', alone: strongAlone(h, upSuit) };
  }
  if (s.phase === 'discard') {
    if (easy) return { type: 'discard', card: hand[Math.floor(rnd() * hand.length)] };
    return { type: 'discard', card: bestDiscard(hand, s.trump) };
  }
  if (s.phase === 'bid2') {
    const opts = SUITS.filter((x) => x !== upSuit);
    const mustCall = seat === s.dealer;
    if (easy) {
      const count = (suit) => hand.filter((c) => isTrump(c, suit)).length;
      const best = opts.reduce((a, b) => (count(b) > count(a) ? b : a));
      return mustCall || count(best) >= 3 ? { type: 'call', suit: best, alone: false } : { type: 'pass' };
    }
    const best = opts.reduce((a, b) => (handValue(hand, b) > handValue(hand, a) ? b : a));
    if (!mustCall && handValue(hand, best) < CALL_AT) return { type: 'pass' };
    return { type: 'call', suit: best, alone: strongAlone(hand, best) };
  }

  const ok = playable(s, seat);
  if (!ok.length) return null;
  if (easy) return { type: 'play', card: ok[Math.floor(rnd() * ok.length)] };
  const trump = s.trump;
  const low = [...ok].sort((a, b) => isTrump(a, trump) - isTrump(b, trump) || power(a, trump) - power(b, trump));
  const byPower = (cards) => [...cards].sort((a, b) => (isTrump(a, trump) - isTrump(b, trump)) || power(a, trump) - power(b, trump));
  const weMade = s.maker === seat || s.maker === partner(seat);

  if (!s.trick.length) {
    const trumps = ok.filter((c) => isTrump(c, trump));
    if (weMade && trumps.some((c) => isRight(c, trump))) return { type: 'play', card: trumps.find((c) => isRight(c, trump)) };
    if (weMade && s.maker === seat && trumps.length >= 3) return { type: 'play', card: byPower(trumps).at(-1) };
    const aces = ok.filter((c) => !isTrump(c, trump) && c[0] === 'A');
    if (aces.length) return { type: 'play', card: aces[0] };
    const plain = low.filter((c) => !isTrump(c, trump));
    return { type: 'play', card: plain[0] ?? low[0] };
  }

  const led = effSuit(s.trick[0].card, trump);
  const leader = trickWinnerEff(s.trick, trump);
  const leadCard = s.trick.find((p) => p.seat === leader).card;
  const winsNow = (c) => beats(c, leadCard, led, trump);
  // Seats still to play after us this trick.
  const active = s.sitter === null ? 4 : 3;
  const lastToPlay = s.trick.length === active - 1;
  const partnerWinning = leader === partner(seat);
  if (partnerWinning) {
    const losers = low.filter((c) => !winsNow(c));
    return { type: 'play', card: losers[0] ?? low[0] };
  }
  const winners = byPower(ok.filter(winsNow));
  if (winners.length) {
    // Win cheaply; if others still to play and we follow suit, a higher card holds better.
    if (!lastToPlay && !isTrump(winners[0], trump) && winners.length > 1) return { type: 'play', card: winners.at(-1) };
    return { type: 'play', card: winners[0] };
  }
  return { type: 'play', card: low[0] };
}
