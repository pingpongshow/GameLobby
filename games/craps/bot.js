// Craps computer players. No strategy beats the dice, so they differ in style:
// 'easy' (Cautious) bets the Pass Line (2-3% of its stack) and backs it with single or double odds;
// 'normal' (High roller) also places the 6 and 8 (sometimes 5 and 9), and plays the Field and the one-roll props.
// Bots act only from the view, one bet per action, and press Done when they have what they want.
import { MIN_CHIP, oddsRoom } from './rules.js';

// A stable 0..1 value for this seat, roll and purpose, so repeated calls in one betting turn agree.
function coin(s, seat, salt) {
  let h = (s.rollsDone * 2654435761 + seat * 40503 + salt * 97) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const steps = (x, step) => Math.floor(x / step) * step;

export function chooseAction(s, seat, level = 'normal') {
  if (s.phase === 'over' || s.turn !== seat) return null;
  if (s.phase === 'roll') return { type: 'roll' };
  const chips = s.chips[seat];
  const mine = s.bets[seat] ?? [];
  const has = (kind, n) => mine.some((b) => b.kind === kind && (n === undefined || b.n === n));
  const done = { type: 'done' };
  const bet = (kind, amount, n) => {
    const a = steps(Math.min(amount, chips), MIN_CHIP);
    return a >= MIN_CHIP ? { type: 'bet', bet: n === undefined ? { kind } : { kind, n }, amount: a } : null;
  };
  const on = s.point !== null;
  const unit = Math.max(10, steps(chips * ((level === 'easy' ? 0.015 : 0.025) + 0.02 * coin(s, seat, 7)), 10));

  if (level === 'easy') {
    if (!on && !has('pass')) return bet('pass', unit) ?? done;
    if (on && has('pass')) {
      const base = mine.find((b) => b.kind === 'pass');
      const want = Math.min(oddsRoom(s, seat, 0), base.amount * (coin(s, seat, 8) < 0.5 ? 1 : 2) - (base.odds ?? 0));
      const a = steps(Math.min(want, chips), 10);
      if (a >= 10) return { type: 'bet', bet: { kind: 'odds', n: 0 }, amount: a };
    }
    return done;
  }

  // High roller.
  if (!on && !has('pass') && coin(s, seat, 1) < 0.6) { const a = bet('pass', unit); if (a) return a; }
  if (on) {
    for (const n of [6, 8]) if (!has('place', n) && n !== s.point) { const a = bet('place', Math.max(30, steps(unit, 30)) , n); if (a && a.amount % 30 === 0) return a; }
    if (coin(s, seat, 2) < 0.4) for (const n of [5, 9]) if (!has('place', n) && n !== s.point) { const a = bet('place', Math.max(10, steps(unit, 10)), n); if (a && a.amount % 10 === 0) return a; }
    if (has('pass') && oddsRoom(s, seat, 0) >= 10 && coin(s, seat, 3) < 0.5) {
      const a = steps(Math.min(oddsRoom(s, seat, 0), chips), 10);
      if (a >= 10) return { type: 'bet', bet: { kind: 'odds', n: 0 }, amount: a };
    }
  }
  if (!has('field') && coin(s, seat, 4) < 0.4) { const a = bet('field', unit); if (a) return a; }
  if (!has('any7') && coin(s, seat, 5) < 0.12) { const a = bet('any7', Math.max(5, steps(unit / 2, 5))); if (a) return a; }
  if (!has('anycraps') && coin(s, seat, 6) < 0.15) { const a = bet('anycraps', Math.max(5, steps(unit / 2, 5))); if (a) return a; }
  return done;
}
