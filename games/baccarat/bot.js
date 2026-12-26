// Baccarat computer players. Nothing the bettor does changes the cards, so they differ in style:
// 'easy' bets at random; 'normal' (Cautious) mostly backs the Banker with small bets;
// 'high' (High roller) bets bigger on Player or Banker and sometimes adds a Tie or a Pair.
// Bots act only from the view, one bet per action, then press Done (the 'deal' action).
import { MIN_CHIP, KINDS } from './rules.js';

// A stable 0..1 value for this seat, round and purpose, so repeated calls in one betting turn agree.
function coin(s, seat, salt) {
  let h = (s.round * 2654435761 + seat * 40503 + salt * 977 + s.players * 7) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const steps = (x, step) => Math.floor(x / step) * step;

export function chooseAction(s, seat, level = 'normal') {
  if (s.phase !== 'bet' || s.turn !== seat) return null;
  const chips = s.chips[seat];
  const mine = s.bets[seat] ?? {};
  const done = { type: 'deal' };
  const bet = (kind, amount) => {
    const a = steps(Math.min(amount, chips), MIN_CHIP);
    return a >= MIN_CHIP && !mine[kind] ? { type: 'bet', kind, amount: a } : null;
  };
  if (level === 'easy') {
    if (Object.keys(mine).length) return done;
    const r = coin(s, seat, 1);
    const kind = r < 0.4 ? 'player' : r < 0.8 ? 'banker' : KINDS[2 + Math.floor(coin(s, seat, 2) * 3)];
    return bet(kind, 10 + 5 * Math.floor(coin(s, seat, 3) * 9)) ?? done;
  }
  if (level === 'high') {
    const main = coin(s, seat, 1) < 0.55 ? 'banker' : 'player';
    if (!mine.banker && !mine.player) { const a = bet(main, Math.max(20, steps(chips * (0.05 + 0.04 * coin(s, seat, 2)), 20))); if (a) return a; }
    if (coin(s, seat, 3) < 0.2) { const a = bet('tie', Math.max(10, steps(chips * 0.01, 5))); if (a) return a; }
    if (coin(s, seat, 4) < 0.15) { const a = bet(coin(s, seat, 5) < 0.5 ? 'ppair' : 'bpair', Math.max(10, steps(chips * 0.01, 5))); if (a) return a; }
    return done;
  }
  // Cautious: Banker nine times out of ten, 1-3% of the stack in steps of 20 (so the commission comes out even).
  if (mine.banker || mine.player) return done;
  const kind = coin(s, seat, 1) < 0.9 ? 'banker' : 'player';
  return bet(kind, Math.max(20, steps(chips * (0.01 + 0.02 * coin(s, seat, 2)), 20))) ?? bet(kind, chips) ?? done;
}
