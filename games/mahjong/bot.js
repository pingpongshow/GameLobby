// Mahjong computer player. It sees only its own view (its tiles, everyone's discards and exposed melds).
// Normal: always takes a win; discards the tile that leaves the fewest tiles to ready (shanten), breaking
// ties by how many unseen tiles would then improve the hand, then by throwing isolated honours and
// terminals first. Pungs dragons and its own/round wind, and claims other pungs, chows and kongs only
// when they bring the hand closer to ready. Easy: always wins, otherwise discards loosely (half the time
// at random) and rarely claims.
import { counts, shanten, isWinning, kongOptions, claimOptions, tileIndex, isHonour, isTerminal,
  isDragon, seatWind, roundWindOf, legalActions } from './rules.js';

const without = (hand, ...tiles) => {
  const h = hand.slice();
  for (const t of tiles) { const i = h.indexOf(t); if (i >= 0) h.splice(i, 1); }
  return h;
};
const sh = (tiles, nMelds) => shanten(counts(tiles), nMelds);

// How well a tile fits with the rest of the hand (lower = better to throw).
function usefulness(hand, t) {
  const same = hand.filter((x) => x === t).length;
  if (isHonour(t)) return same >= 2 ? 6 + same : 0;
  let v = same >= 2 ? 6 : 1;
  const n = +t[1];
  for (const [d, w] of [[1, 3], [2, 1.5]]) {
    if (hand.includes(t[0] + (n - d))) v += w;
    if (hand.includes(t[0] + (n + d))) v += w;
  }
  if (isTerminal(t)) v -= 0.5;
  return v;
}

// Tiles this seat can't see anywhere yet (per type, 0-4).
function unseen(s, seat) {
  const seen = new Array(34).fill(0);
  const mark = (t) => { seen[tileIndex(t)]++; };
  s.hands[seat].forEach(mark);
  s.discards.forEach((d) => d.forEach(mark));
  s.melds.forEach((ms) => ms.forEach((m) => m.tiles.forEach(mark)));
  return seen.map((x) => Math.max(0, 4 - x));
}

function bestDiscard(s, seat, hand, nMelds) {
  const left = unseen(s, seat);
  let best = null;
  for (const t of new Set(hand)) {
    const rest = without(hand, t);
    const c = counts(rest);
    const base = shanten(c, nMelds);
    if (best && base > best.sh) continue;
    let ukeire = 0;
    for (let i = 0; i < 34; i++) {
      if (!left[i] || c[i] >= 4) continue;
      c[i]++;
      if (shanten(c, nMelds) < base) ukeire += left[i];
      c[i]--;
    }
    const cand = { tile: t, sh: base, uk: ukeire, use: usefulness(hand, t) };
    if (!best || cand.sh < best.sh || (cand.sh === best.sh && (cand.uk > best.uk || (cand.uk === best.uk && cand.use < best.use)))) best = cand;
  }
  return best;
}

// Shanten after taking a set out of the hand and discarding the best tile.
function shantenAfterClaim(hand, remove, nMelds) {
  const rest = without(hand, ...remove);
  let best = 9;
  for (const t of new Set(rest)) best = Math.min(best, sh(without(rest, t), nMelds + 1));
  return best;
}

function decide(s, seat, level, rnd) {
  const hand = s.hands[seat];
  const melds = s.melds[seat];
  const nm = melds.length;
  if (s.phase === 'claim') {
    const { tile, from } = s.claim;
    const o = claimOptions(hand, melds, tile, seat, from);
    if (o.win) return { type: 'win' };
    if (level === 'easy') {
      if ((o.pung && isHonour(tile) && rnd() < 0.3) || (o.pung && rnd() < 0.08)) return { type: 'pung' };
      return { type: 'pass' };
    }
    const now = sh(hand, nm);
    const valued = isDragon(tile) || tile === 'w' + seatWind(s, seat) || tile === 'w' + roundWindOf(s);
    if (o.kong && (valued || sh(without(hand, tile, tile, tile), nm + 1) <= now)) return { type: 'kong' };
    if (o.pung && (valued || shantenAfterClaim(hand, [tile, tile], nm) < now)) return { type: 'pung' };
    let chow = null, chowSh = now;
    for (const st of o.chows) {
      const n = +st[1];
      const need = [n, n + 1, n + 2].map((k) => st[0] + k).filter((x) => x !== tile);
      const after = shantenAfterClaim(hand, need, nm);
      if (after < chowSh) { chowSh = after; chow = st; }
    }
    if (chow) return { type: 'chow', start: chow };
    return { type: 'pass' };
  }
  if (s.selfDraw && isWinning(hand, nm)) return { type: 'win' };
  if (level === 'easy') {
    const kinds = [...new Set(hand)];
    if (rnd() < 0.5) return { type: 'discard', tile: kinds[Math.floor(rnd() * kinds.length)] };
    const sorted = kinds.sort((a, b) => usefulness(hand, a) - usefulness(hand, b));
    return { type: 'discard', tile: sorted[0] };
  }
  const now = sh(hand, nm);
  for (const t of kongOptions(hand, melds)) {
    const four = hand.filter((x) => x === t).length === 4;
    if (sh(four ? without(hand, t, t, t, t) : without(hand, t), nm + (four ? 1 : 0)) <= now) return { type: 'kong', tile: t };
  }
  return { type: 'discard', tile: bestDiscard(s, seat, hand, nm).tile };
}

export function chooseAction(s, seat, level = 'normal', rnd = Math.random) {
  if (!s || s.phase === 'over' || s.turn !== seat || !Array.isArray(s.hands?.[seat])) return null;
  const legal = legalActions(s, seat);
  try {
    const a = decide(s, seat, level, rnd);
    if (a && legal.some((l) => JSON.stringify(l) === JSON.stringify(a))) return a;
  } catch { /* fall through to a safe move */ }
  return legal.find((l) => l.type === 'win') ?? legal.find((l) => l.type === 'pass') ?? legal[0] ?? null;
}

