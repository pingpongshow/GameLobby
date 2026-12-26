// Poker hand ranking: best five cards out of any number.
import { rankValue } from '../_lib/cards.js';

export const HAND_NAMES = ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];

// A number that orders five-card hands: higher is better, equal is a tie.
export function eval5(cs) {
  const v = cs.map(rankValue).sort((a, b) => b - a);
  const flush = cs.every((c) => c[1] === cs[0][1]);
  const uniq = [...new Set(v)];
  let straight = 0;
  if (uniq.length === 5) {
    if (v[0] - v[4] === 4) straight = v[0];
    else if (v[0] === 14 && v[1] === 5) straight = 5; // A-2-3-4-5
  }
  const counts = new Map();
  for (const x of v) counts.set(x, (counts.get(x) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const shape = groups.map((g) => g[1]).join('');
  let cat, ties;
  if (straight && flush) { cat = 8; ties = [straight]; }
  else if (shape === '41') { cat = 7; ties = groups.map((g) => g[0]); }
  else if (shape === '32') { cat = 6; ties = groups.map((g) => g[0]); }
  else if (flush) { cat = 5; ties = v; }
  else if (straight) { cat = 4; ties = [straight]; }
  else if (shape === '311') { cat = 3; ties = groups.map((g) => g[0]); }
  else if (shape === '221') { cat = 2; ties = groups.map((g) => g[0]); }
  else if (shape === '2111') { cat = 1; ties = groups.map((g) => g[0]); }
  else { cat = 0; ties = v; }
  let score = cat;
  for (let i = 0; i < 5; i++) score = score * 15 + (ties[i] ?? 0);
  return score;
}

export const categoryOf = (score) => Math.floor(score / 15 ** 5);

// Best hand from 5-7 cards: { score, name, cards }.
export function bestHand(cards) {
  let best = null;
  const n = cards.length;
  const pick = [];
  const rec = (start) => {
    if (pick.length === 5) {
      const cs = pick.map((i) => cards[i]);
      const sc = eval5(cs);
      if (!best || sc > best.score) best = { score: sc, cards: cs };
      return;
    }
    for (let i = start; i <= n - (5 - pick.length); i++) { pick.push(i); rec(i + 1); pick.pop(); }
  };
  rec(0);
  best.name = HAND_NAMES[categoryOf(best.score)];
  return best;
}
