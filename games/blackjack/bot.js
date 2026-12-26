// Blackjack computer player. Normal follows basic strategy (dealer stands on soft 17);
// Easy bets at random and simply hits below 15.
import { handTotal, cardValue, canDouble, canSplit, MIN_BET, BET_STEP } from './rules.js';

const roundBet = (x) => Math.max(MIN_BET, Math.floor(x / BET_STEP) * BET_STEP);

export function chooseAction(s, seat, level = 'normal', rnd = Math.random) {
  if (s.phase === 'over' || s.turn !== seat) return null;
  const chips = s.chips[seat];
  if (s.phase === 'bet') {
    const want = level === 'easy' ? MIN_BET + BET_STEP * Math.floor(rnd() * 9) : roundBet(chips * 0.05);
    return { type: 'bet', amount: Math.min(roundBet(want), Math.floor(chips / BET_STEP) * BET_STEP) };
  }
  const h = s.hands[seat][s.handIdx];
  const { total, soft } = handTotal(h.cards);
  if (level === 'easy') return { type: total < 15 ? 'hit' : 'stand' };
  const up = cardValue(s.dealer[0]); // 2..11
  const dbl = canDouble(s, seat, h);
  if (canSplit(s, seat)) {
    const v = cardValue(h.cards[0]);
    if (v === 11 || v === 8) return { type: 'split' };
    if ((v === 2 || v === 3 || v === 7) && up <= 7) return { type: 'split' };
    if (v === 6 && up <= 6) return { type: 'split' };
    if (v === 9 && up <= 9 && up !== 7) return { type: 'split' };
  }
  if (soft && total <= 21) {
    if (total >= 19) return { type: 'stand' };
    if (total === 18) {
      if (dbl && up >= 3 && up <= 6) return { type: 'double' };
      return { type: up >= 9 ? 'hit' : 'stand' };
    }
    if (dbl && ((total >= 15 && up >= 4 && up <= 6) || (total >= 13 && up >= 5 && up <= 6) || (total === 17 && up === 3))) return { type: 'double' };
    return { type: 'hit' };
  }
  if (total >= 17) return { type: 'stand' };
  if (total >= 13) return { type: up <= 6 ? 'stand' : 'hit' };
  if (total === 12) return { type: up >= 4 && up <= 6 ? 'stand' : 'hit' };
  if (dbl && (total === 11 || (total === 10 && up <= 9) || (total === 9 && up >= 3 && up <= 6))) return { type: 'double' };
  return { type: 'hit' };
}
