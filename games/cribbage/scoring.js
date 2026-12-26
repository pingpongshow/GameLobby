// Cribbage scoring: the show (hand + starter) and pegging.
export const ORDER = 'A23456789TJQK';
export const rank = (c) => ORDER.indexOf(c[0]) + 1;     // ace 1 .. king 13
export const value = (c) => Math.min(rank(c), 10);       // for counting to 15 and 31

// Score a 4-card hand (or crib) with the starter: { fifteens, pairs, runs, flush, nobs, total }.
export function scoreHand(hand, starter, crib = false) {
  const all = [...hand, starter];
  let fifteens = 0;
  for (let mask = 1; mask < 32; mask++) {
    let sum = 0;
    for (let i = 0; i < 5; i++) if (mask & (1 << i)) sum += value(all[i]);
    if (sum === 15) fifteens += 2;
  }
  let pairs = 0;
  for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) if (all[i][0] === all[j][0]) pairs += 2;
  const counts = Array(15).fill(0);
  for (const c of all) counts[rank(c)]++;
  let runs = 0;
  for (let r = 1; r <= 13;) {
    if (!counts[r]) { r++; continue; }
    let len = 0, mult = 1;
    while (r + len <= 13 && counts[r + len]) { mult *= counts[r + len]; len++; }
    if (len >= 3) runs += len * mult;
    r += len;
  }
  let flush = 0;
  if (hand.every((c) => c[1] === hand[0][1])) {
    if (starter[1] === hand[0][1]) flush = 5;
    else if (!crib) flush = 4;
  }
  const nobs = hand.some((c) => c[0] === 'J' && c[1] === starter[1]) ? 1 : 0;
  return { fifteens, pairs, runs, flush, nobs, total: fifteens + pairs + runs + flush + nobs };
}

// Points for the card just added to the pegging pile: [{ pts, why }].
export function pegPoints(pile, count) {
  const out = [];
  if (count === 15) out.push({ pts: 2, why: 'fifteen' });
  if (count === 31) out.push({ pts: 2, why: 'thirty-one' });
  const last = pile.at(-1);
  let same = 1;
  for (let i = pile.length - 2; i >= 0 && pile[i][0] === last[0]; i--) same++;
  if (same >= 2) out.push({ pts: { 2: 2, 3: 6, 4: 12 }[same], why: { 2: 'pair', 3: 'three of a kind', 4: 'four of a kind' }[same] });
  for (let len = pile.length; len >= 3; len--) {
    const rs = pile.slice(-len).map(rank).sort((a, b) => a - b);
    if (rs.every((r, i) => i === 0 || r === rs[i - 1] + 1)) { out.push({ pts: len, why: `run of ${len}` }); break; }
  }
  return out;
}
