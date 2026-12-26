// A fast best-hand score for 5-7 cards, for the bot's simulations. It gives exactly the same number as
// bestHand(cards).score in ../holdem/hands.js (checked in the tests), without trying every five.
const RV = { 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, T: 10, J: 11, Q: 12, K: 13, A: 14 };
const SI = { s: 0, h: 1, d: 2, c: 3 };

const pack = (cat, ties) => {
  let score = cat;
  for (let i = 0; i < 5; i++) score = score * 15 + (ties[i] ?? 0);
  return score;
};

// Highest straight in a bit mask of ranks (bit r set for rank r, ace also as 1), or 0.
function straightHigh(mask) {
  if (mask & (1 << 14)) mask |= 2; // ace low
  for (let h = 14; h >= 5; h--) {
    const need = 0b11111 << (h - 4);
    if ((mask & need) === need) return h;
  }
  return 0;
}

export function score7(cards) {
  const counts = new Array(15).fill(0);
  const suitMask = [0, 0, 0, 0];
  const suitCount = [0, 0, 0, 0];
  let mask = 0;
  for (const c of cards) {
    const r = RV[c[0]], su = SI[c[1]];
    counts[r]++;
    mask |= 1 << r;
    suitMask[su] |= 1 << r;
    suitCount[su]++;
  }
  let flushSuit = -1;
  for (let i = 0; i < 4; i++) if (suitCount[i] >= 5) flushSuit = i;
  if (flushSuit >= 0) {
    const sf = straightHigh(suitMask[flushSuit]);
    if (sf) return pack(8, [sf]);
  }
  const quads = [], trips = [], pairs = [], singles = [];
  for (let r = 14; r >= 2; r--) {
    const n = counts[r];
    if (n === 4) quads.push(r); else if (n === 3) trips.push(r); else if (n === 2) pairs.push(r); else if (n === 1) singles.push(r);
  }
  const highestExcept = (...skip) => { for (let r = 14; r >= 2; r--) if (counts[r] && !skip.includes(r)) return r; return 0; };
  if (quads.length) return pack(7, [quads[0], highestExcept(quads[0])]);
  if (trips.length && (trips.length > 1 || pairs.length)) {
    const pair = Math.max(trips[1] ?? 0, pairs[0] ?? 0);
    return pack(6, [trips[0], pair]);
  }
  if (flushSuit >= 0) {
    const ties = [];
    for (let r = 14; r >= 2 && ties.length < 5; r--) if (suitMask[flushSuit] & (1 << r)) ties.push(r);
    return pack(5, ties);
  }
  const st = straightHigh(mask);
  if (st) return pack(4, [st]);
  if (trips.length) return pack(3, [trips[0], ...singles.slice(0, 2)]);
  if (pairs.length >= 2) return pack(2, [pairs[0], pairs[1], highestExcept(pairs[0], pairs[1])]);
  if (pairs.length) return pack(1, [pairs[0], ...singles.slice(0, 3)]);
  return pack(0, singles.slice(0, 5));
}
