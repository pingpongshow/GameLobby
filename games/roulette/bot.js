// Roulette computer players. There is no winning strategy, so they differ in style:
// 'easy' (Cautious) puts small bets on even-money chances; 'normal' (High roller) spreads
// bigger bets over numbers, dozens and colours.
import { MIN_CHIP } from './rules.js';

const OUTSIDE = ['red', 'black', 'odd', 'even', 'low', 'high'];
const chip = (x) => Math.max(MIN_CHIP, Math.round(x / MIN_CHIP) * MIN_CHIP);

export function chooseAction(s, seat, level = 'normal', rnd = Math.random) {
  if (s.phase !== 'bet' || s.turn !== seat) return null;
  const placed = s.bets[seat].length;
  const chips = s.chips[seat];
  const want = level === 'easy' ? 1 + Math.floor(rnd() * 2) : 2 + Math.floor(rnd() * 3);
  if (placed >= want || chips < MIN_CHIP) return { type: 'spin' };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  let bet;
  if (level === 'easy') bet = { kind: pick(OUTSIDE) };
  else {
    const r = rnd();
    bet = r < 0.4 ? { kind: 'straight', n: Math.floor(rnd() * 37) } : r < 0.7 ? { kind: pick(['dozen', 'column']), n: 1 + Math.floor(rnd() * 3) } : { kind: pick(OUTSIDE) };
  }
  const size = level === 'easy' ? chips * 0.02 : bet.kind === 'straight' ? chips * 0.01 : chips * 0.04;
  return { type: 'bet', bet, amount: Math.min(chip(size), chips - (chips % MIN_CHIP)) };
}
