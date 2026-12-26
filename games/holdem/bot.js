// Hold'em computer player. Estimates its chance of winning by dealing out the unknown
// cards many times (Monte Carlo), then weighs that against the price of calling.
// It only sees what its seat may see (its own hole cards and the board).
import { newDeck } from '../_lib/cards.js';
import { bestHand } from './hands.js';
import { legalActions, potTotal } from './rules.js';

export function equity(hole, board, opponents, sims = 160, rnd = Math.random) {
  const known = new Set([...hole, ...board]);
  const rest = newDeck().filter((c) => !known.has(c));
  let score = 0;
  for (let k = 0; k < sims; k++) {
    // Partial shuffle: just enough cards for the opponents and the rest of the board.
    const need = opponents * 2 + (5 - board.length);
    for (let i = 0; i < need; i++) { const j = i + Math.floor(rnd() * (rest.length - i)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
    const full = board.concat(rest.slice(opponents * 2, need));
    const mine = bestHand([...hole, ...full]).score;
    let best = 0, ties = 0, beaten = false;
    for (let o = 0; o < opponents && !beaten; o++) {
      const sc = bestHand([rest[o * 2], rest[o * 2 + 1], ...full]).score;
      if (sc > mine) beaten = true;
      else if (sc === mine) ties++;
      best = Math.max(best, sc);
    }
    if (!beaten) score += 1 / (ties + 1);
  }
  return score / sims;
}

export function chooseAction(s, seat, level = 'normal', rnd = Math.random) {
  const acts = legalActions(s, seat);
  if (!acts.length) return null;
  const toCall = s.currentBet - s.bet[seat];
  const raise = acts.find((a) => a.type === 'raise');
  const opp = s.inHand.filter((x, i) => x && !s.folded[i] && i !== seat).length;
  const eq = equity(s.hole[seat], s.board, Math.max(1, opp), level === 'easy' ? 80 : 160, rnd);
  const pot = potTotal(s);
  const odds = toCall / (pot + toCall);
  const fair = 1 / (opp + 1);
  const sized = (frac) => {
    if (!raise) return null;
    const step = s.bb;
    const want = s.currentBet + Math.max(s.minRaise, Math.round((pot * frac) / step) * step);
    return { type: 'raise', to: Math.max(raise.min, Math.min(raise.max, want)) };
  };
  if (level === 'easy') {
    if (raise && eq > 0.8 && rnd() < 0.5) return sized(0.5);
    if (toCall === 0) return { type: 'check' };
    if (eq > odds - 0.08 || rnd() < 0.2) return { type: 'call' };
    return { type: 'fold' };
  }
  const strong = eq > Math.min(0.8, fair * 2);
  const good = eq > Math.min(0.6, fair * 1.45);
  if (toCall === 0) {
    if (strong) return sized(0.75) ?? { type: 'check' };
    if (good && rnd() < 0.6) return sized(0.5) ?? { type: 'check' };
    if (rnd() < 0.07) return sized(0.5) ?? { type: 'check' }; // the odd bluff
    return { type: 'check' };
  }
  if (strong && rnd() < 0.8) return sized(0.9) ?? { type: 'call' };
  if (eq > odds + 0.03) return { type: 'call' };
  return { type: 'fold' };
}
