// Seeded random numbers for games with dice or cards. The seed lives in the game
// state (never in what browsers see), so a saved game carries on where it left off
// and tests can replay a game exactly.

export const newSeed = () => (Math.random() * 2 ** 32) >>> 0;

// mulberry32: advances s.seed and returns a number in [0, 1).
export function rand(s) {
  let t = (s.seed = (s.seed + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const randInt = (s, n) => Math.floor(rand(s) * n);

// Fisher-Yates shuffle in place, using the state's seed.
export function shuffle(s, arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randInt(s, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
