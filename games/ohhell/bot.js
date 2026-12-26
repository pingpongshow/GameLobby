// Oh Hell computer player. Normal estimates its tricks from trumps and high cards (allowing for the number of
// players and the hand size), keeps clear of the dealer's barred bid, and then plays to hit its bid exactly:
// while short it wins cheaply (or leads its strongest card); once it has made its bid it ducks with the highest
// card that still loses. Easy bids its aces and high trumps, roughly, and plays any legal card.
// Works on the view a seat receives (rules.viewFor).
import { allowedBids, playable } from './rules.js';
import { rankValue } from '../_lib/cards.js';
import { suitOf, trickWinner } from '../_lib/tricks.js';

// Expected tricks for a hand, a trump suit (or null), the number of players and the cards per hand.
export function estimateTricks(hand, trump, players, cards) {
  let est = 0;
  const bySuit = {};
  for (const c of hand) (bySuit[suitOf(c)] ??= []).push(rankValue(c));
  const crowd = Math.max(0, players - 3) * 0.05;   // more players: more chance a side card gets trumped or beaten
  const trumps = trump ? (bySuit[trump] ?? []).length : 0;
  for (const [suit, ranks] of Object.entries(bySuit)) {
    const len = ranks.length;
    for (const r of ranks) {
      if (suit === trump) {
        est += r === 14 ? 1 : r === 13 ? 0.85 : r === 12 ? 0.65 : r === 11 ? 0.45 : r >= 9 ? 0.3 : 0.2;
      } else if (r === 14) est += Math.max(0.35, 0.85 - crowd - (len >= 4 ? 0.2 : 0));
      else if (r === 13) est += len >= 2 && len <= 4 ? Math.max(0.15, 0.5 - crowd) : 0.1;
      else if (r === 12 && cards >= 6 && len >= 3 && len <= 4) est += 0.15;
    }
  }
  if (trumps >= 3) est += (trumps - 2) * 0.25;  // long trumps take extra tricks by ruffing or length
  if (cards <= 2) est *= 0.9;
  est += cards * ({ 3: 0.15, 4: 0.08, 5: 0.035 }[players] ?? 0); // fewer players: middling cards win more often
  return est;
}

function pickBid(est, options) {
  return options.reduce((best, k) => (Math.abs(k - est) < Math.abs(best - est) ? k : best), options[0]);
}

export function chooseAction(s, seat, level = 'normal', rnd = Math.random) {
  if (!s || s.phase === 'over' || s.turn !== seat) return null;
  const hand = s.hands[seat];
  const trump = s.trump;
  if (s.phase === 'bid') {
    const options = allowedBids(s, seat);
    if (!options.length) return null;
    if (level === 'easy') {
      const rough = hand.filter((c) => rankValue(c) === 14 || (suitOf(c) === trump && rankValue(c) >= 12)).length;
      return { type: 'bid', n: pickBid(rough + (rnd() < 0.3 ? 1 : 0), options) };
    }
    return { type: 'bid', n: pickBid(estimateTricks(hand, trump, s.players, s.cards), options) };
  }
  const ok = playable(s, seat);
  if (!ok.length) return null;
  if (level === 'easy') return { type: 'play', card: ok[Math.floor(rnd() * ok.length)] };

  const isT = (c) => suitOf(c) === trump;
  // Order cards by "strength": non-trumps by rank, then trumps by rank.
  const strength = (c) => (isT(c) ? 100 : 0) + rankValue(c);
  const low = [...ok].sort((a, b) => strength(a) - strength(b));
  const need = s.bids[seat] - s.tricksWon[seat];
  const winsNow = (c) => trickWinner([...s.trick, { seat, card: c }], trump) === seat;
  const lastToPlay = s.trick.length === s.players - 1;

  if (need > 0) {
    if (!s.trick.length) {
      // Lead a likely winner: an off-suit ace, else the top trump, else something low to keep strength.
      const ace = ok.find((c) => !isT(c) && rankValue(c) === 14);
      if (ace) return { type: 'play', card: ace };
      const trumps = low.filter(isT);
      if (trumps.length && (rankValue(trumps.at(-1)) >= 12 || trumps.length >= need)) return { type: 'play', card: trumps.at(-1) };
      return { type: 'play', card: low.find((c) => !isT(c)) ?? low[0] };
    }
    const winners = low.filter(winsNow);
    if (winners.length) {
      if (lastToPlay) return { type: 'play', card: winners[0] };
      // Not last: a following card high enough to hold, else the cheapest trump.
      const follow = winners.filter((c) => !isT(c) || isT(s.trick[0].card));
      return { type: 'play', card: (follow.length ? follow.at(-1) : winners[0]) };
    }
    return { type: 'play', card: low[0] }; // can't win: throw the weakest
  }
  // Bid made (or overshot): avoid tricks.
  if (!s.trick.length) return { type: 'play', card: low.find((c) => !isT(c)) ?? low[0] };
  const losers = low.filter((c) => !winsNow(c));
  if (losers.length) return { type: 'play', card: losers.at(-1) }; // shed the highest card that still loses
  return { type: 'play', card: lastToPlay ? low.at(-1) : low[0] };
}
