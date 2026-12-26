// Canasta computer player. Works only from its seat's view (its own hand, every meld, the pile top and size).
// Normal: makes its first meld as soon as it can, adds naturals to its melds, spends wild cards to finish
// canastas, takes the pile whenever it can (unless that costs a wild card for a tiny pile), freezes a big
// pile with a 2 when the next opponent could take it, throws black threes and cards the opponents can't use,
// and goes out when it is ahead or the hand is nearly over. Easy: melds natural sets, takes the pile only
// with natural cards, discards a random card that isn't wild, and goes out whenever it can.
import { RANKS, isWild, isJoker, isBlackThree, cardValue, sumValues, sideOf, seatsOf, sideMelded, frozenFor, minimumFor,
  checkMelds, checkTake, pileTop, pileSize, canastaCount, canastasNeeded, meldBonus, defaultAction } from './rules.js';

const byRank = (cards) => {
  const m = new Map();
  for (const c of cards) if (!isWild(c) && RANKS.includes(c[0])) m.set(c[0], [...(m.get(c[0]) ?? []), c]);
  return m;
};
// Cheapest wild cards first (2s before jokers).
const wildsOf = (cards) => cards.filter(isWild).sort((a, b) => isJoker(a) - isJoker(b));

// Groups from `cards` worth at least `need` (card values), for a side's first meld. Returns groups or null.
function initialGroups(cards, need, level) {
  const nat = byRank(cards);
  const wilds = wildsOf(cards);
  const groups = [];
  let value = 0;
  for (const [, cs] of nat) if (cs.length >= 3) { groups.push({ cards: cs.slice() }); value += sumValues(cs); }
  if (value >= need) return groups;
  const pairs = [...nat.values()].filter((cs) => cs.length === 2).sort((a, b) => sumValues(b) - sumValues(a));
  for (const p of pairs) {
    if (value >= need || !wilds.length) break;
    const w = wilds.shift();
    groups.push({ cards: [...p, w] }); value += sumValues(p) + cardValue(w);
  }
  if (value < need && level !== 'easy') {
    for (const g of groups) {
      while (value < need && wilds.length && g.cards.filter(isWild).length < 3) {
        const w = wilds.pop(); // jokers count most
        g.cards.push(w); value += cardValue(w);
      }
    }
  }
  return value >= need && groups.length ? groups : null;
}

// Rough worth of a side's table this hand (for deciding whether to go out).
function tableWorth(s, side) {
  const melds = s.melds[side];
  const reds = s.redThrees[side].length * 100 * (melds.length ? 1 : -1);
  const inHand = seatsOf(s, side).reduce((a, i) => a + (Array.isArray(s.hands[i]) ? sumValues(s.hands[i]) : (s.handCounts?.[i] ?? s.hands[i]) * 8), 0);
  return melds.reduce((a, m) => a + sumValues(m.cards) + meldBonus(m), 0) + reds - inHand;
}

function takeOption(s, seat, level) {
  const top = pileTop(s);
  if (!top || isWild(top) || isBlackThree(top) || !RANKS.includes(top[0])) return null;
  const hand = s.hands[seat];
  const side = sideOf(s, seat);
  const nat = hand.filter((c) => !isWild(c) && c[0] === top[0]);
  const wilds = wildsOf(hand);
  const tries = [];
  if (frozenFor(s, side)) {
    if (nat.length < 2) return null;
    if (!sideMelded(s, side)) {
      const need = minimumFor(s.scores[side]) - sumValues([top, ...nat]);
      const restCards = hand.filter((c) => !nat.includes(c));
      if (need <= 0) tries.push({ cards: nat, melds: [] });
      else if (level !== 'easy') {
        const extra = initialGroups(restCards, need, level);
        if (extra) tries.push({ cards: nat, melds: extra });
        // Or put wild cards with the top card.
        const add = [];
        let v = 0;
        for (const w of [...wilds].reverse()) { if (v >= need || add.length >= 3) break; add.push(w); v += cardValue(w); }
        if (v >= need) tries.push({ cards: [...nat, ...add], melds: [] });
      }
    } else tries.push({ cards: nat, melds: [] });
  } else {
    if (s.melds[side].some((m) => m.rank === top[0])) tries.push({ cards: nat, melds: [] });
    else if (nat.length >= 2) tries.push({ cards: nat, melds: [] });
    else if (nat.length === 1 && wilds.length && level !== 'easy') tries.push({ cards: [nat[0], wilds[0]], melds: [] });
  }
  for (const t of tries) {
    if (checkTake(s, seat, t.cards, t.melds).ok) {
      const usesWild = t.cards.some(isWild) || t.melds.some((g) => g.cards.some(isWild));
      if (level === 'easy' && usesWild) continue;
      if (usesWild && pileSize(s) < 3) continue;
      return { type: 'take', cards: t.cards, melds: t.melds };
    }
  }
  return null;
}

// Melds to make now (after the side has melded), or null.
function laterGroups(s, seat, level) {
  const hand = s.hands[seat];
  const side = sideOf(s, seat);
  const nat = byRank(hand);
  const wilds = wildsOf(hand);
  const have = new Map(s.melds[side].map((m) => [m.rank, m.cards.length]));
  const groups = [];
  for (const [r, cs] of nat) {
    if (have.has(r)) groups.push({ cards: cs.slice(), rank: r });
    else if (cs.length >= 3) groups.push({ cards: cs.slice(), rank: r });
    else if (cs.length === 2 && level !== 'easy' && wilds.length >= 2) groups.push({ cards: [...cs, wilds.shift()], rank: r, w: true });
  }
  if (level !== 'easy') {
    // Finish canastas with wild cards.
    for (const m of s.melds[side]) {
      const g = groups.find((x) => x.rank === m.rank);
      const size = m.cards.length + (g ? g.cards.length : 0);
      const wildIn = m.cards.filter(isWild).length + (g ? g.cards.filter(isWild).length : 0);
      const need = 7 - size;
      if (size < 7 && need > 0 && need <= wilds.length && wildIn + need <= 3 && size >= 4) {
        const ws = wilds.splice(0, need);
        if (g) g.cards.push(...ws); else groups.push({ cards: ws, rank: m.rank, w: true });
      }
    }
  }
  return groups.filter((g) => g.cards.length);
}

function chooseDiscard(s, seat, level, rnd) {
  const hand = s.hands[seat];
  if (level === 'easy') {
    const pool = hand.filter((c) => !isWild(c));
    const from = pool.length ? pool : hand;
    return from[Math.floor(rnd() * from.length)];
  }
  const side = sideOf(s, seat);
  const n = s.players;
  const opps = [...new Set([...Array(n).keys()].map((i) => sideOf(s, i)).filter((k) => k !== side))];
  const nextSide = sideOf(s, (seat + 1) % n);
  const nat = byRank(hand);
  const size = pileSize(s);
  const wilds = hand.filter(isWild);
  const score = (c) => {
    if (isWild(c)) {
      // Freeze a big pile the next opponent could take.
      if (!s.pileFrozen && size >= 7 && sideMelded(s, nextSide) && c[0] === '2' && wilds.length < hand.length) return 5;
      return 1000 + cardValue(c);
    }
    if (isBlackThree(c)) return size >= 3 ? -40 : -15;
    let v = cardValue(c) / 5;
    const k = nat.get(c[0])?.length ?? 1;
    if (k >= 2) v += 40 * (k - 1);
    if (s.melds[side].some((m) => m.rank === c[0])) v += 30;
    for (const o of opps) {
      if (frozenFor(s, o)) continue;
      if (s.melds[o].some((m) => m.rank === c[0])) v += o === nextSide ? 80 : 50;
      else if (o === nextSide) v += 6 + Math.min(size, 10);
    }
    return v;
  };
  return [...hand].sort((a, b) => score(a) - score(b) || (a < b ? -1 : 1))[0];
}

function decide(s, seat, level, rnd) {
  const hand = s.hands[seat];
  const side = sideOf(s, seat);
  if (s.phase === 'draw') {
    if (pileSize(s) && (level !== 'easy' || pileSize(s) >= 2)) {
      const t = takeOption(s, seat, level);
      if (t) return t;
    }
    return { type: 'draw' };
  }
  // Play phase: meld, then discard.
  if (!sideMelded(s, side)) {
    const g = initialGroups(hand, minimumFor(s.scores[side]), level);
    if (g && checkMelds(s, seat, g).ok) return { type: 'meld', melds: g };
  } else {
    let groups = laterGroups(s, seat, level);
    // Black threes go down only when going out.
    const b3 = hand.filter(isBlackThree);
    const others = groups.reduce((a, g) => a + g.cards.length, 0);
    if (b3.length >= 3 && hand.length - others - b3.length <= 1) groups = [...groups, { cards: b3, rank: '3' }];
    if (groups.length) {
      const full = checkMelds(s, seat, groups);
      let goOut = full.ok && full.handAfter <= 1;
      if (goOut && level !== 'easy') {
        const mine = tableWorth({ ...s, melds: s.melds.map((m, k) => (k === side ? full.melds : m)) }, side);
        const n = s.players;
        const oppSides = [...new Set([...Array(n).keys()].map((i) => sideOf(s, i)).filter((k) => k !== side))];
        const best = Math.max(...oppSides.map((k) => tableWorth(s, k)));
        const oppLow = [...Array(n).keys()].some((i) => sideOf(s, i) !== side && (s.handCounts?.[i] ?? 9) <= 3);
        goOut = mine + 100 >= best || (s.stockLeft ?? 99) < 16 || oppLow || s.scores[side] + mine >= s.target;
      }
      if (full.ok && (goOut || full.handAfter >= 2)) return { type: 'meld', melds: groups };
      // Keep at least two cards: drop wild-card groups first, then the smallest groups.
      const order = [...groups].filter((g) => g.rank !== '3').sort((a, b) => (b.w ? 1 : 0) - (a.w ? 1 : 0) || a.cards.length - b.cards.length);
      for (let i = 1; i <= order.length; i++) {
        const keep = order.slice(i);
        if (!keep.length) break;
        const r = checkMelds(s, seat, keep);
        if (r.ok && r.handAfter >= 2) return { type: 'meld', melds: keep };
      }
    }
  }
  const card = chooseDiscard(s, seat, level, rnd);
  if (hand.length === 1 && canastaCount(s.melds[side]) < canastasNeeded(s)) return defaultAction(s, seat);
  return { type: 'discard', card };
}

export function chooseAction(s, seat, level = 'normal', rnd = Math.random) {
  if (!s || s.phase === 'over' || s.turn !== seat || !Array.isArray(s.hands?.[seat])) return null;
  try {
    return decide(s, seat, level, rnd);
  } catch {
    return defaultAction(s, seat);
  }
}
