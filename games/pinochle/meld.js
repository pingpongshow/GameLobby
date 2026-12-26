// Pinochle meld for one hand and a trump suit. Three classes; a card may count once in each class.
//   Class 1 (sequence): run A-10-K-Q-J of trumps 150 (double run 1500); royal marriage K-Q of trumps 40
//     (a run's own K-Q doesn't also count); marriage K-Q of another suit 20; dix (9 of trumps) 10 each.
//   Class 2 (around): one of each suit: aces 100, kings 80, queens 60, jacks 40; all eight (double) ×10:
//     1000, 800, 600, 400.
//   Class 3: pinochle (Q♠ + J♦) 40; double pinochle 300.
import { SUITS } from './deck.js';

export const AROUND = { A: ['aces', 100], K: ['kings', 80], Q: ['queens', 60], J: ['jacks', 40] };

const NAMES = { s: '♠', h: '♥', d: '♦', c: '♣' };

// { total, items: [{ name, points, cards }] }
export function meldFor(hand, trump) {
  const items = [];
  const of = (r, s) => hand.filter((c) => c[0] === r && c[1] === s);
  const count = (r, s) => of(r, s).length;
  // Class 1
  if (trump) {
    const runs = Math.min(...['A', 'T', 'K', 'Q', 'J'].map((r) => count(r, trump)));
    if (runs) items.push({ name: runs === 2 ? 'Double run' : 'Run', points: runs === 2 ? 1500 : 150,
      cards: ['A', 'T', 'K', 'Q', 'J'].flatMap((r) => of(r, trump).slice(0, runs)) });
    const royal = Math.min(count('K', trump), count('Q', trump)) - runs;
    for (let i = 0; i < royal; i++) items.push({ name: 'Royal marriage', points: 40, cards: [of('K', trump)[runs + i], of('Q', trump)[runs + i]] });
    for (const d of of('9', trump)) items.push({ name: 'Dix', points: 10, cards: [d] });
  }
  for (const s of SUITS) {
    if (s === trump) continue;
    const m = Math.min(count('K', s), count('Q', s));
    for (let i = 0; i < m; i++) items.push({ name: `Marriage ${NAMES[s]}`, points: 20, cards: [of('K', s)[i], of('Q', s)[i]] });
  }
  // Class 2
  for (const [r, [name, pts]] of Object.entries(AROUND)) {
    const m = Math.min(...SUITS.map((s) => count(r, s)));
    if (m) items.push({ name: m === 2 ? `Double ${name} around` : `${name[0].toUpperCase()}${name.slice(1)} around`, points: m === 2 ? pts * 10 : pts,
      cards: SUITS.flatMap((s) => of(r, s).slice(0, m)) });
  }
  // Class 3
  const p = Math.min(count('Q', 's'), count('J', 'd'));
  if (p) items.push({ name: p === 2 ? 'Double pinochle' : 'Pinochle', points: p === 2 ? 300 : 40, cards: [...of('Q', 's').slice(0, p), ...of('J', 'd').slice(0, p)] });
  return { total: items.reduce((a, i) => a + i.points, 0), items };
}
