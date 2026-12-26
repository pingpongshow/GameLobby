// Domino tiles as strings 'a-b' with the low end first, e.g. '0-0', '3-5', '6-6'.
// Pure helpers shared by the server and the browser (Dominoes, Train Dominoes).
import { shuffle as rngShuffle } from './rng.js';

export const tileId = (a, b) => (a <= b ? `${a}-${b}` : `${b}-${a}`);
export const pips = (t) => t.split('-').map(Number);           // [low, high]
export const isDouble = (t) => { const [a, b] = pips(t); return a === b; };
export const total = (t) => { const [a, b] = pips(t); return a + b; };
export const matches = (t, n) => { const [a, b] = pips(t); return a === n || b === n; };
// The pip on the other half from n (n must be on the tile).
export const otherEnd = (t, n) => { const [a, b] = pips(t); return a === n ? b : a; };
export const handPips = (tiles) => tiles.reduce((s, t) => s + total(t), 0);
export const isTile = (t, maxPip) => typeof t === 'string' && /^\d{1,2}-\d{1,2}$/.test(t) && pips(t)[0] <= pips(t)[1] && pips(t)[1] <= maxPip;

// Every tile of a double-maxPip set (28 for double six, 55 for double nine, 91 for double twelve).
export function makeSet(maxPip = 6) {
  const out = [];
  for (let a = 0; a <= maxPip; a++) for (let b = a; b <= maxPip; b++) out.push(`${a}-${b}`);
  return out;
}

// A shuffled set, using the seed kept in the game state s (see rng.js).
export const shuffledSet = (s, maxPip = 6) => rngShuffle(s, makeSet(maxPip));
export const shuffle = rngShuffle;

// Heaviest first: by total, then by the higher half.
export const byWeight = (a, b) => total(b) - total(a) || pips(b)[1] - pips(a)[1];
