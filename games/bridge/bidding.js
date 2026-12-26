// How the computer bids: a small natural system, described in the rules ("How the computer bids").
//
// Points: high-card points (A 4, K 3, Q 2, J 1) plus 1 for each card over four in a suit; with a fit for
// partner, shortness counts instead (void 3, singleton 2, doubleton 1).
// Openings: 1NT 15-17 balanced, 2NT 20-22 balanced, 2♣ 22+ (artificial, partner relays 2♦, then opener
// bids 2NT with 22-24 balanced or names a suit); otherwise 1 of a suit with 12+ (or 10-11 with the
// rule of 20): the longest suit, 5-card majors, the longer minor (1♣ with 3-3, 1♦ with 4-4). Weak two
// (2♦/2♥/2♠) or three-level preempt with a good 6- or 7-card suit and 6-10.
// Responses: raise partner's major with 3+ cards (2 = 6-9, 3 = 10-12, 4 = 13+); a new suit at the 1-level
// (6+) or the 2-level (10+) is forcing for one round; 1NT 6-10, 2NT 11-12, 3NT 13-15 balanced. Over 1NT:
// Stayman 2♣ (8+ with a 4-card major), 2♦/2♥/2♠ to play, 2NT invites, 3♥/3♠ five cards and game values,
// 3NT/4♥/4♠ to play. Opener's rebid shows shape and strength (1NT 12-14, 2NT 18-19, a jump 16-18,
// a new higher suit at the 2-level 17+, a jump in a new suit 19+).
// After that both players add up the partnership's points: 25+ bids game (a major with an 8-card fit,
// else 3NT, else 5 of a minor), 33+ with a fit or balanced hands bids a small slam, 37+ a grand.
// Competition: overcall with 8-16 and a good 5-card suit (11+ at the 2-level), 1NT overcall 15-18 with
// a stopper, takeout double with 12+ and shortness in their suit (or 17+), compete to the level of the
// fit (eight cards: the 2-level, nine: the 3-level), and double them when the defence is clearly strong.
// Easy only opens, raises, bids notrump games and passes, and doubles very rarely.
import { team, partner, isBid, bidLevel, bidStrain, bidRank, legalCalls, auctionInfo, hcp, STRAINS } from './core.js';

const SUITS4 = ['S', 'H', 'D', 'C'];
const isMajor = (x) => x === 'H' || x === 'S';
const isMinor = (x) => x === 'C' || x === 'D';
const lower = (x) => x.toLowerCase();

export function shape(hand) {
  const L = { S: 0, H: 0, D: 0, C: 0 };
  for (const c of hand) L[c[1].toUpperCase()]++;
  return L;
}
export function isBalanced(hand) {
  const ls = Object.values(shape(hand)).sort((a, b) => a - b);
  return ls[0] >= 2 && ls[1] >= 3; // 4-3-3-3, 4-4-3-2, 5-3-3-2
}
const lengthPoints = (L) => SUITS4.reduce((a, x) => a + Math.max(0, L[x] - 4), 0);
const shortPoints = (L, trump) => SUITS4.reduce((a, x) => a + (x === trump ? 0 : L[x] === 0 ? 3 : L[x] === 1 ? 2 : L[x] === 2 ? 1 : 0), 0);
const honours = (hand, x) => hand.filter((c) => c[1] === lower(x) && 'AKQJT'.includes(c[0]));
// A good suit: at least two of the top five honours including the ace, king or queen.
const goodSuit = (hand, x) => { const h = honours(hand, x).map((c) => c[0]); return h.length >= 2 && h.some((r) => 'AKQ'.includes(r)); };
export function stopper(hand, x) {
  const cs = hand.filter((c) => c[1] === lower(x)).map((c) => c[0]);
  return cs.includes('A') || (cs.includes('K') && cs.length >= 2) || (cs.includes('Q') && cs.length >= 3) || (cs.includes('J') && cs.length >= 4);
}

// ---------- Reading the auction ----------

// What each seat has shown: { min, max, len: {S,H,D,C}, bal }.
export function readAuction(auction) {
  const info = [0, 1, 2, 3].map(() => ({ min: 0, max: 37, len: { S: 0, H: 0, D: 0, C: 0 }, bal: false }));
  const bidsOf = (seat, before) => auction.slice(0, before).filter((a) => a.seat === seat && isBid(a.call)).map((a) => a.call);
  const showLen = (i, x, n) => { if (x !== 'N') i.len[x] = Math.max(i.len[x], n); };
  const range = (i, lo, hi) => {
    const min = Math.max(i.min, lo), max = Math.min(i.max, hi);
    if (min <= max) { i.min = min; i.max = max; }
  };
  let opener = null, openCall = null;
  auction.forEach(({ seat, call }, idx) => {
    const me = info[seat];
    const prior = auction.slice(0, idx);
    const anyBid = prior.some((a) => isBid(a.call));
    const mine = bidsOf(seat, idx);
    const partnerBids = bidsOf(partner(seat), idx);
    const oppBid = prior.some((a) => isBid(a.call) && team(a.seat) !== team(seat));
    if (call === 'P') {
      if (!anyBid) range(me, 0, 11);
      else if (opener === partner(seat) && !mine.length && partnerBids.length === 1 && !oppBid) range(me, 0, 5);
      return;
    }
    if (call === 'X') {
      const lb = auctionInfo(prior).lastBid;
      if (lb && !mine.length && !partnerBids.length && bidLevel(lb.call) <= 2) {
        if (bidStrain(lb.call) === 'N') { range(me, 16, 37); return; }
        range(me, 12, 37);
        const theirs = new Set(prior.filter((a) => isBid(a.call) && team(a.seat) !== team(seat)).map((a) => bidStrain(a.call)));
        for (const x of SUITS4) if (!theirs.has(x)) showLen(me, x, 3);
      }
      return;
    }
    if (call === 'XX') return;
    const L = bidLevel(call), X = bidStrain(call);
    if (!anyBid) { // the opening bid
      opener = seat; openCall = call;
      if (call === '2C') range(me, 22, 37);
      else if (X === 'N') { if (L === 1) range(me, 15, 17); else if (L === 2) range(me, 20, 22); else range(me, 23, 37); me.bal = true; }
      else if (L === 1) { range(me, 12, 21); showLen(me, X, isMajor(X) ? 5 : 3); }
      else { range(me, 6, 10); showLen(me, X, L === 2 ? 6 : 7); }
      return;
    }
    const pOpened = opener === partner(seat) && partnerBids.length >= 1;
    const openIdx = auction.findIndex((a) => isBid(a.call));
    const spokeSince = auction.slice(openIdx + 1, idx).some((a) => a.seat === seat);
    if (pOpened && !mine.length && !spokeSince) { // first response to partner's opening
      const oc = openCall;
      if (oc === '1N') {
        if (call === '2C') range(me, 8, 37);
        else if (['2D', '2H', '2S'].includes(call)) { range(me, 0, 7); showLen(me, X, 5); }
        else if (call === '2N') range(me, 8, 9);
        else if (call === '3N') range(me, 10, 15);
        else if (call === '3H' || call === '3S') { range(me, 10, 37); showLen(me, X, 5); }
        else if (call === '4H' || call === '4S') { range(me, 10, 15); showLen(me, X, 6); }
        else if (call === '4N') range(me, 16, 17);
        else if (call === '6N') range(me, 18, 21);
        else if (call === '7N') range(me, 22, 37);
        return;
      }
      if (oc === '2N') { if (X === 'N') range(me, L === 3 ? 4 : 12, L === 3 ? 11 : 37); else showLen(me, X, 5); return; }
      if (bidLevel(oc) === 1) {
        const O = bidStrain(oc);
        if (X === O) { showLen(me, X, isMajor(X) ? 3 : 4); if (L <= 2) range(me, 6, 9); else if (L === 3) range(me, 10, 12); else range(me, 13, 37); }
        else if (X === 'N') { if (L === 1) range(me, 6, 10); else if (L === 2) range(me, 11, 12); else if (L === 3) range(me, 13, 20); else range(me, 21, 37); me.bal = L > 1; }
        else { showLen(me, X, L === 2 && X === 'H' && O === 'S' ? 5 : 4); range(me, L === 1 ? 6 : 10, 37); }
        return;
      }
      if (L >= 4 || X === 'N') range(me, 16, 37);
      return;
    }
    if (opener === seat && mine.length === 1 && openCall === '2C') { // after 2♣ - 2♦
      if (X === 'N') { me.bal = true; range(me, L <= 2 ? 22 : 25, L <= 2 ? 24 : 27); } else showLen(me, X, 5);
      return;
    }
    const pDoubledAt = prior.findLastIndex((a) => a.seat === partner(seat) && a.call === 'X');
    if (pDoubledAt >= 0 && !mine.length && !partnerBids.length && opener !== null && team(opener) !== team(seat)) { // advancing a takeout double
      const jump = L > cheapestLevel(prior, X);
      const game = X === 'N' ? L >= 3 : L >= (isMajor(X) ? 4 : 5);
      if (game) range(me, 12, 37); else if (jump) range(me, 9, 11); else if (X === 'N') range(me, 6, 8); else range(me, 0, 8);
      if (X !== 'N') showLen(me, X, 4); else me.bal = true;
      return;
    }
    if (opener === seat && mine.length === 1 && bidLevel(openCall) === 1 && bidStrain(openCall) !== 'N') { // opener's rebid
      const O = bidStrain(openCall);
      const cheapest = cheapestLevel(prior, X);
      const jump = L > cheapest;
      const pFirst = partnerBids[0] ?? null;
      if (X === O && pFirst && bidStrain(pFirst) === O) { // re-raise after partner's raise
        if (bidLevel(pFirst) >= 3) range(me, 14, 21); else if (L === 3) range(me, 16, 18); else range(me, 19, 21);
      } else if (X === O) { showLen(me, X, 6); if (L >= 4 && isMajor(X)) range(me, 19, 21); else if (jump) range(me, 16, 18); else range(me, 12, 15); }
      else if (X === 'N' && pFirst === '1N') { me.bal = true; range(me, L === 2 ? 18 : 20, L === 2 ? 19 : 21); }
      else if (X === 'N') { me.bal = true; if (L === 1) range(me, 12, 14); else if (L === 2) range(me, jump ? 18 : 12, jump ? 19 : 14); else range(me, 15, 21); }
      else if (partnerBids.length && bidStrain(partnerBids[0]) === X) {
        showLen(me, X, 4);
        if (L >= 4) range(me, oppBid ? 14 : isMajor(X) && L === 4 ? 19 : 16, 21); else if (jump) range(me, 16, 18); else range(me, 12, 15);
      }
      else {
        showLen(me, X, 4);
        const reverse = L === 2 && STRAINS.indexOf(X) > STRAINS.indexOf(O);
        if (jump) range(me, 19, 21); else if (reverse) range(me, 17, 21); else range(me, 12, 18);
      }
      return;
    }
    const oppOpened = opener !== null && team(opener) !== team(seat);
    if (oppOpened && !mine.length && !partnerBids.length && !prior.some((a) => a.seat === partner(seat) && a.call === 'X')) { // overcall
      if (X === 'N') { range(me, 15, 18); me.bal = true; } else { range(me, L === 1 ? 8 : 11, 16); showLen(me, X, 5); }
      return;
    }
    // Anything else: a new suit shows four cards, a repeat one more.
    const pTimes = X !== 'N' ? partnerBids.filter((c) => bidStrain(c) === X).length : 0;
    if (X !== 'N') {
      const times = mine.filter((c) => bidStrain(c) === X).length;
      showLen(me, X, times ? Math.min(6, me.len[X] + 1) : pTimes ? 3 : 4);
    }
    if (pTimes && !mine.length) range(me, oppBid ? 4 : 6, 10); // a raise, maybe just competing
    else if (partnerBids.length && !mine.length) range(me, 6, 37);
  });
  return info;
}

// The cheapest level at which strain x can be bid after these calls.
export function cheapestLevel(auction, x) {
  const lb = auctionInfo(auction).lastBid;
  if (!lb) return 1;
  const r = bidRank(lb.call);
  for (let l = 1; l <= 7; l++) if ((l - 1) * 5 + STRAINS.indexOf(x) > r) return l;
  return 8;
}

// ---------- Choosing a call ----------

export function chooseCall(view, seat, level = 'normal') {
  const hand = Array.isArray(view.hands?.[seat]) ? view.hands[seat] : [];
  const auction = view.auction ?? [];
  const legal = legalCalls(auction, seat);
  if (!legal.length) return 'P';
  let call;
  try { call = level === 'easy' ? easyCall(view, seat, hand, auction) : normalCall(view, seat, hand, auction); } catch { call = 'P'; }
  return legal.includes(call) ? call : 'P';
}

function context(view, seat, hand, auction) {
  const L = shape(hand);
  const H = hcp(hand);
  const bal = isBalanced(hand);
  const legal = new Set(legalCalls(auction, seat));
  const info = readAuction(auction);
  const bids = auction.filter((a) => isBid(a.call));
  const opening = bids[0] ?? null;
  const myBids = bids.filter((a) => a.seat === seat).map((a) => a.call);
  const pBids = bids.filter((a) => a.seat === partner(seat)).map((a) => a.call);
  const oppBids = bids.filter((a) => team(a.seat) !== team(seat)).map((a) => a.call);
  const pCalls = auction.filter((a) => a.seat === partner(seat)).map((a) => a.call);
  const myCalls = auction.filter((a) => a.seat === seat).map((a) => a.call);
  const ai = auctionInfo(auction);
  const cheap = (x) => cheapestLevel(auction, x);
  const at = (x) => `${cheap(x)}${x}`;
  const vulSide = !!view.vul?.[team(seat)];
  return { L, H, bal, legal, info, bids, opening, myBids, pBids, oppBids, pCalls, myCalls, ai, cheap, at, vulSide, hand, seat, auction };
}

const ok = (ctx, call) => (call && ctx.legal.has(call) ? call : null);

function normalCall(view, seat, hand, auction) {
  const c = context(view, seat, hand, auction);
  const { opening, myBids, pBids, myCalls, pCalls } = c;
  if (!opening) return openingCall(c, seat, auction);
  const pDoubled = pCalls.includes('X') && !pBids.length;
  const weOpened = team(opening.seat) === team(seat);
  const openIdx = auction.findIndex((a) => isBid(a.call));
  const spokeSince = auction.slice(openIdx + 1).some((a) => a.seat === seat);
  if (weOpened && opening.seat === partner(seat) && !spokeSince) return ok(c, response(c)) ?? generic(c);
  if (weOpened && opening.seat === seat && myBids.length === 1) {
    const r = openerSecond(c);
    if (r) return ok(c, r) ?? generic(c);
  }
  if (weOpened && opening.seat === seat && opening.call === '1N' && myBids.length === 2) {
    const r = openerThird(c);
    if (r) return ok(c, r) ?? generic(c);
  }
  if (weOpened && opening.seat === partner(seat) && myBids.length === 1) {
    const r = responderSecond(c);
    if (r) return ok(c, r) ?? generic(c);
  }
  if (!weOpened && !myBids.length && !myCalls.includes('X') && !pBids.length && !pDoubled) return ok(c, competitive(c)) ?? 'P';
  const xJustNow = auction.length >= 2 && auction.at(-2).seat === partner(seat) && auction.at(-2).call === 'X';
  if (!weOpened && pDoubled && xJustNow && !myBids.length && !myCalls.includes('X')) return ok(c, advanceDouble(c)) ?? generic(c);
  return generic(c);
}

function openingCall(c, seat, auction) {
  const { H, L, bal } = c;
  const position = auction.length; // 0..3 passes before
  if (bal && H >= 15 && H <= 17) return '1N';
  if (H >= 23 || (H >= 22 && !bal)) return '2C';
  if (bal && H >= 20 && H <= 22) return '2N';
  const two = [...SUITS4].sort((a, b) => L[b] - L[a]);
  const rule20 = H + L[two[0]] + L[two[1]] >= 20;
  if (H >= 12 || (H >= 10 && rule20 && position < 3)) return `1${openingSuit(L)}`;
  if (position < 3 && H >= 6 && H <= 10) {
    for (const x of ['S', 'H', 'D']) {
      if (L[x] === 6 && goodSuit(c.hand, x) && !(x === 'D' && (L.H >= 4 || L.S >= 4))) return `2${x}`;
    }
    for (const x of SUITS4) if (L[x] >= 7 && goodSuit(c.hand, x)) return `3${x}`;
  }
  return 'P';
}

export function openingSuit(L) {
  const max = Math.max(...SUITS4.map((x) => L[x]));
  if (max >= 5) return SUITS4.find((x) => L[x] === max); // longest; the higher of equal suits
  if (L.D > L.C) return 'D';
  if (L.C > L.D) return 'C';
  return L.C === 3 ? 'C' : 'D';
}

function response(c) {
  const { H, L, bal, hand, opening } = c;
  const oc = opening.call, O = bidStrain(oc), ol = bidLevel(oc);
  const interfered = c.oppBids.length > 0;
  if (oc === '1N' && !interfered) {
    const m = L.S >= L.H ? 'S' : 'H';
    if (L[m] >= 6 && H >= 10 && H <= 15) return `4${m}`;
    if (L[m] >= 5 && H >= 10 && H <= 15) return `3${m}`;
    if (L[m] >= 5 && H <= 7) return `2${m}`;
    if (L.D >= 6 && H <= 7) return '2D';
    if (H >= 22) return '7N';
    if (H >= 18) return '6N';
    if (H >= 8 && H <= 15 && (L.H === 4 || L.S === 4) && !(bal && Math.min(...Object.values(L)) === 3)) return '2C';
    if (H >= 16) return '4N';
    if (H >= 10) return '3N';
    if (H >= 8) return '2N';
    return 'P';
  }
  if (oc === '2C' && !interfered) return '2D';
  if (oc === '2N' && !interfered) {
    const m = L.S >= L.H ? 'S' : 'H';
    if (H < 4) return 'P';
    if (L[m] >= 6) return `4${m}`;
    if (L[m] >= 5) return `3${m}`;
    if (H >= 12) return '6N';
    return '3N';
  }
  if (ol >= 2 && O !== 'N') { // partner preempted
    if (isMajor(O) && L[O] >= 3 && H + shortPoints(L, O) >= 16) return ol <= 3 ? `4${O}` : 'P';
    if (H >= 17 && bal && stopperAll(c)) return ol <= 2 ? '3N' : 'P';
    return 'P';
  }
  if (ol !== 1 || O === 'N') return generic(c);
  // Partner opened one of a suit.
  const passed = c.myCalls.length > 0; // a passed hand: at most 11
  const support = L[O] >= (isMajor(O) ? 3 : O === 'D' ? 4 : 5);
  const sp = H + shortPoints(L, O);
  if (H < 6 && sp < 7) return 'P';
  if (isMajor(O) && support) {
    if (sp >= 21 && H >= 18) return `6${O}`;
    if (sp >= 13 && !passed) return `4${O}`;
    if (sp >= 10) return ok(c, `3${O}`) ?? `4${O}`;
    const two = `${c.cheap(O)}${O}`;
    return c.cheap(O) <= 2 || (L[O] >= 4 && c.cheap(O) <= 3) ? two : 'P';
  }
  // A new major at the 1-level.
  const ones = [];
  if (isMinor(O)) {
    if (L.S >= 5 && L.S > L.H) ones.push('S');
    if (L.H >= 4) ones.push('H');
    if (L.S >= 4) ones.push('S');
    if (O === 'C' && L.D >= 4 && L.H < 4 && L.S < 4 && !(bal && H >= 13)) ones.push('D');
  } else if (O === 'H' && L.S >= 4) ones.push('S');
  for (const x of ones) if (c.legal.has(`1${x}`)) return `1${x}`;
  if (isMinor(O) && support) {
    if (sp >= 13 && H >= 13) return bal || stopperAll(c) ? '3N' : `${Math.max(3, c.cheap(O))}${O}`;
    if (sp >= 10) return `3${O}`;
    return c.cheap(O) <= 2 ? `2${O}` : 'P';
  }
  if (H >= 10) {
    const cands = SUITS4.filter((x) => x !== O && L[x] >= (x === 'H' && O === 'S' ? 5 : 4) && c.cheap(x) === 2)
      .sort((a, b) => L[b] - L[a] || STRAINS.indexOf(a) - STRAINS.indexOf(b));
    if (cands.length && (!interfered || H >= 11)) return `2${cands[0]}`;
  }
  if (H >= 21 && bal) return '6N';
  if (H >= 13) return c.cheap('N') <= 3 ? '3N' : 'P';
  if (H >= 11) return c.cheap('N') <= 2 ? '2N' : 'P';
  if (c.cheap('N') === 1) return '1N';
  if (H >= 10 && L[O] >= 2 && c.cheap(O) <= 2 && support) return `2${O}`;
  return 'P';
}

const stopperAll = (c) => {
  const theirs = new Set(c.oppBids.map(bidStrain).filter((x) => x !== 'N'));
  return [...theirs].every((x) => stopper(c.hand, x));
};

// Opener's second call. Returns null to leave it to the general rules.
function openerSecond(c) {
  const { H, L, bal, opening, pBids, auction } = c;
  const oc = opening.call, O = bidStrain(oc);
  const lastP = [...auction].reverse().find((a) => a.seat === partner(c.seat));
  if (!lastP || !isBid(lastP.call) || pBids.length !== 1) return null;
  if (auction.at(-1).call !== 'P' || auction.at(-2) !== lastP) return null; // they bid over partner: no longer forcing
  const pc = lastP.call, Y = bidStrain(pc), pl = bidLevel(pc);
  if (oc === '1N') {
    if (pc === '2C') return L.H >= 4 ? '2H' : L.S >= 4 ? '2S' : '2D';
    if (pc === '2N') return H >= 16 ? '3N' : 'P';
    if (pc === '3H' || pc === '3S') return L[Y] >= 3 ? `4${Y}` : '3N';
    if (pc === '4N') return H >= 17 ? '6N' : 'P';
    return 'P';
  }
  if (oc === '2N') {
    if (pc === '3H' || pc === '3S') return L[Y] >= 3 ? `4${Y}` : '3N';
    return 'P';
  }
  if (oc === '2C') {
    if (bal) return H >= 25 ? '3N' : '2N';
    const x = openingSuit(L);
    return `${c.cheap(x)}${x}`;
  }
  if (bidLevel(oc) !== 1) return 'P';
  const pts = H + lengthPoints(L);
  const game = (x) => (isMajor(x) ? `4${x}` : bal || H >= 15 ? '3N' : `5${x}`);
  if (Y === O) { // partner raised
    if (pl >= 4) return 'P';
    if (pl === 3) return pts >= (isMajor(O) || bal ? 14 : 16) ? game(O) : 'P';
    if (pts >= 19) return game(O);
    if (pts >= 16) return c.cheap(O) <= 3 ? `3${O}` : 'P';
    return 'P';
  }
  if (Y === 'N') {
    if (pl >= 3) {
      if (H >= 20) return '6N';
      return isMajor(O) && L[O] >= 6 ? `4${O}` : 'P';
    }
    if (pl === 2) return pts >= 14 ? (isMajor(O) && L[O] >= 6 ? `4${O}` : '3N') : 'P';
    // 1NT response (6-10).
    if (L[O] >= 6) return pts >= 19 ? game(O) : pts >= 16 ? `3${O}` : `2${O}`;
    if (bal) return H >= 20 ? '3N' : H >= 18 ? '2N' : 'P';
    const second = secondSuit(c, O, H >= 17);
    if (second) return pts >= 19 ? jumpOf(second) : second;
    return L[O] >= 5 ? `2${O}` : 'P';
  }
  // Partner bid a new suit: forcing.
  const fit = L[Y] >= 4 || (L[Y] >= 3 && pl === 2 && Y === 'H' && O === 'S');
  if (fit) {
    const sp = H + shortPoints(L, Y);
    if (pl === 1) {
      if (sp >= 19) return isMajor(Y) ? `4${Y}` : '3N';
      if (sp >= 16) return `3${Y}`;
      return `2${Y}`;
    }
    if (isMajor(Y)) return sp >= 15 ? `4${Y}` : `3${Y}`;
  }
  if (pl === 1) {
    const ones = SUITS4.filter((x) => x !== O && x !== Y && L[x] >= 4 && c.cheap(x) === 1);
    if (ones.length && !(bal && H >= 18)) return `1${ones[0]}`;
    if (bal) return H >= 20 ? '3N' : H >= 18 ? '2N' : c.cheap('N') === 1 ? '1N' : '2N';
    if (L[O] >= 6) return pts >= 19 ? game(O) : pts >= 16 ? `3${O}` : `2${O}`;
    const second = secondSuit(c, O, H >= 17, Y);
    if (second) return pts >= 19 ? jumpOf(second) : second;
    return `${c.cheap(O)}${O}`;
  }
  // Two-level response (10+).
  if (L[O] >= 6) return pts >= 16 ? `3${O}` : `${c.cheap(O)}${O}`;
  if (bal) return H >= 15 ? '3N' : '2N';
  if (L[Y] >= 3 && isMinor(Y)) return `3${Y}`;
  const second = secondSuit(c, O, H >= 17, Y);
  if (second && bidLevel(second) === 2) return second;
  return `${c.cheap(O)}${O}`;
}

const jumpOf = (call) => `${Number(call[0]) + 1}${call[1]}`;

// A second suit of four or more at the two-level; a higher-ranking one (a reverse) only with extra values.
function secondSuit(c, O, strong, Y = null) {
  const cands = SUITS4.filter((x) => x !== O && x !== Y && c.L[x] >= 4 && c.cheap(x) <= 2)
    .sort((a, b) => c.L[b] - c.L[a]);
  for (const x of cands) {
    const reverse = STRAINS.indexOf(x) > STRAINS.indexOf(O) && c.cheap(x) === 2;
    if (!reverse || strong) return `${c.cheap(x)}${x}`;
  }
  return null;
}

// Responder's second call after 1NT - 2♣ (Stayman) and the like. Null leaves it to the general rules.
function responderSecond(c) {
  const { H, L, opening, myBids, pBids, auction } = c;
  if (opening.call !== '1N' || myBids[0] !== '2C' || pBids.length !== 2 || c.oppBids.length) return null;
  const reply = pBids[1];
  const lastP = [...auction].reverse().find((a) => a.seat === partner(c.seat));
  if (!lastP || lastP.call !== reply) return null;
  const nt = () => (H >= 18 ? '6N' : H >= 10 ? '3N' : '2N');
  if (reply === '2H' || reply === '2S') {
    const M = reply[1];
    if (L[M] >= 4) return H >= 18 ? `6${M}` : H >= 10 ? `4${M}` : `3${M}`;
    return nt();
  }
  return nt();
}

// 1NT - 2♣ - 2♥/2♠/2♦ - (2NT, 3NT, 3 of our major): opener corrects to spades or accepts an invitation.
function openerThird(c) {
  const { H, L, myBids, pBids, auction } = c;
  if (pBids[0] !== '2C' || pBids.length !== 2 || c.oppBids.length) return null;
  const last = [...auction].reverse().find((a) => a.seat === partner(c.seat));
  if (!last || last.call !== pBids[1]) return null;
  const reply = myBids[1], p2 = pBids[1];
  const max = H >= 16;
  if (p2 === '2N' || p2 === '3N') {
    if (reply === '2H' && L.S >= 4) return p2 === '3N' || max ? '4S' : '3S';
    return p2 === '2N' && max ? '3N' : 'P';
  }
  if ((p2 === '3H' || p2 === '3S') && reply === `2${p2[1]}`) return max ? `4${p2[1]}` : 'P';
  return 'P';
}

// Opponents opened and our side has said nothing yet.
function competitive(c) {
  const { H, L, bal, hand, ai, oppBids, vulSide } = c;
  const lb = ai.lastBid;
  if (!lb || team(lb.seat) === team(c.seat)) return 'P';
  const theirs = new Set(oppBids.map(bidStrain).filter((x) => x !== 'N'));
  const level = bidLevel(lb.call);
  if (level >= 3) return H >= 16 && SUITS4.every((x) => theirs.has(x) || L[x] >= 3) && [...theirs].every((x) => L[x] <= 2) && level <= 3 ? 'X' : 'P';
  if (bal && H >= 15 && H <= 18 && [...theirs].every((x) => stopper(hand, x)) && c.cheap('N') === 1) return '1N';
  if (bidStrain(lb.call) === 'N') return H >= 16 ? 'X' : 'P';
  const takeout = H >= 12 && [...theirs].every((x) => L[x] <= 2) && SUITS4.every((x) => theirs.has(x) || L[x] >= 3);
  if (takeout || H >= 17) return 'X';
  const suits = SUITS4.filter((x) => !theirs.has(x) && L[x] >= 5 && goodSuit(hand, x)).sort((a, b) => L[b] - L[a]);
  for (const x of suits) {
    const l = c.cheap(x);
    if (l === 1 && H >= 8 && H <= 16) return `1${x}`;
    if (l === 2 && H >= (vulSide ? 12 : 11) && H <= 16) return `2${x}`;
  }
  return 'P';
}

// Partner made a takeout double.
function advanceDouble(c) {
  const { H, L, bal, hand, oppBids, ai } = c;
  const theirs = new Set(oppBids.map(bidStrain).filter((x) => x !== 'N'));
  const xAt = c.auction.findIndex((a) => a.seat === partner(c.seat) && a.call === 'X');
  const doubled = c.auction.slice(0, xAt).reverse().find((a) => isBid(a.call));
  if (doubled && bidStrain(doubled.call) === 'N') return 'P';
  const rhoBid = c.auction.at(-1).call !== 'P';
  const free = SUITS4.filter((x) => !theirs.has(x));
  const best = [...free].sort((a, b) => (L[b] + (isMajor(b) ? 0.5 : 0)) - (L[a] + (isMajor(a) ? 0.5 : 0)))[0];
  const stop = [...theirs].every((x) => stopper(hand, x));
  if (rhoBid) return H >= 6 && c.cheap(best) <= 2 && L[best] >= 4 ? `${c.cheap(best)}${best}` : 'P';
  if (H >= 12) {
    if (isMajor(best) && L[best] >= 4) return `4${best}`;
    if (stop) return '3N';
    return `${Math.min(c.cheap(best) + 1, 3)}${best}`;
  }
  if (H >= 9) {
    if (bal && stop && !(isMajor(best) && L[best] >= 4)) return `${c.cheap('N')}N`;
    return `${c.cheap(best) + 1}${best}`;
  }
  if (H >= 6 && bal && stop && !(isMajor(best) && L[best] >= 4) && c.cheap('N') === 1) return '1N';
  return `${c.cheap(best)}${best}`;
}

// The general rules for every later call: add up the partnership's points and place the contract.
function generic(c) {
  const { H, L, bal, info, ai, hand, seat } = c;
  const pi = info[partner(seat)];
  const lb = ai.lastBid;
  const ours = lb && team(lb.seat) === team(seat);
  const pBid = c.pBids.length > 0 || c.pCalls.includes('X');
  const width = Math.min(pi.max, pi.min + 10) - pi.min;
  const pEst = !pBid && pi.max >= 37 ? Math.min(pi.max, 8) : pi.min + width * (width <= 4 ? 0.5 : 0.4);
  // Best fit: majors first, then the longest.
  const fits = SUITS4.filter((x) => L[x] + pi.len[x] >= 8 && pi.len[x] > 0)
    .sort((a, b) => (isMajor(b) - isMajor(a)) || (L[b] + pi.len[b]) - (L[a] + pi.len[a]));
  const fit = fits[0] ?? null;
  const fitLen = fit ? L[fit] + pi.len[fit] : 0;
  const myPts = fit ? H + shortPoints(L, fit) : H + SUITS4.reduce((a, x) => a + Math.max(0, L[x] - 5), 0);
  const T = myPts + pEst;
  const Tmin = myPts + pi.min;
  const ourBids = c.bids.filter((a) => team(a.seat) === team(seat));
  const curRank = lb ? bidRank(lb.call) : -1;
  const rankOf = (call) => bidRank(call);
  const bidIf = (call) => (c.legal.has(call) ? call : null);

  let target = null;
  if (pBid && Tmin >= 33 && H + pi.min >= 32 && (fit || (bal && pi.bal))) target = `${Tmin >= 37 && H + pi.min >= 36 ? 7 : 6}${fit && !(bal && pi.bal && isMinor(fit)) ? fit : 'N'}`;
  else if (pBid && T >= 25) {
    if (fit && isMajor(fit)) target = `4${fit}`;
    else if (fit && isMinor(fit) && !bal && T >= 28 && !stopperAll(c)) target = `5${fit}`;
    else target = '3N';
  }
  if (target) {
    if (ours && curRank >= rankOf(target)) return 'P';
    const inGame = bidLevel(lb.call) >= 4 || lb.call === '3N';
    if (ours && inGame && bidLevel(target) < 6) return 'P'; // already in game
    if (ours && bidLevel(lb.call) >= 6) return 'P';
    if (curRank < rankOf(target)) {
      // Don't bid 3NT over our own suit game; and don't jump to a slam twice.
      return bidIf(target) ?? 'P';
    }
    // The opponents outbid our game: double them.
    if (!ours && ai.doubled === 0 && T >= 25 && bidLevel(lb.call) >= 4) return bidIf('X') ?? 'P';
    return 'P';
  }
  // Part score.
  if (!lb) return 'P';
  if (ours) {
    const X = bidStrain(lb.call);
    if (team(lb.seat) === team(seat) && ai.doubled === 1) return 'P';
    if (fit && X !== fit && !(X === 'N' && bal) && bidLevel(lb.call) <= 2 && lb.seat === partner(seat)) {
      const l = c.cheap(fit);
      if (l <= 2 || (l <= 3 && fitLen >= 9)) return bidIf(`${l}${fit}`) ?? 'P';
    }
    if (!fit && lb.seat === partner(seat) && X !== 'N') {
      const own = SUITS4.find((x) => L[x] >= 6 && c.myBids.some((b) => bidStrain(b) === x) && c.cheap(x) <= 2);
      if (own) return bidIf(`${c.cheap(own)}${own}`) ?? 'P';
    }
    return 'P';
  }
  // The opponents hold the contract.
  if (ai.doubled === 0 && penaltyDouble(c, pEst, bidLevel(lb.call), bidStrain(lb.call))) return bidIf('X') ?? 'P';
  if (fit && ourBids.length && T >= 17) {
    const l = c.cheap(fit);
    if (l <= Math.min(3, fitLen - 6)) return bidIf(`${l}${fit}`) ?? 'P';
  }
  // Our own good long suit, cheaply.
  const long = SUITS4.filter((x) => L[x] >= 6 && goodSuit(hand, x) && c.cheap(x) <= 2 && pi.len[x] === 0);
  if (long.length && H >= 10 && ourBids.length) return bidIf(`${c.cheap(long[0])}${long[0]}`) ?? 'P';
  return 'P';
}

// Defensive tricks we expect against the opponents' contract.
function penaltyDouble(c, pEst, level, strain) {
  const { hand, L, info, seat } = c;
  if (level < 2) return false;
  let tricks = 0;
  for (const x of SUITS4) {
    const cs = hand.filter((k) => k[1] === lower(x)).map((k) => k[0]);
    if (x === strain) {
      tricks += (cs.includes('A') ? 1 : 0) + (cs.includes('K') && cs.length >= 2 ? 1 : 0) + (cs.includes('Q') && cs.length >= 3 ? 1 : 0);
      if (cs.length >= 4) tricks += 1;
      continue;
    }
    if (cs.includes('A')) tricks += 1;
    if (cs.includes('K') && (cs.includes('A') || cs.includes('Q'))) tricks += cs.includes('A') ? 1 : 0.5;
    else if (cs.includes('K') && cs.length >= 2) tricks += 0.5;
  }
  tricks += pEst / 6;
  const need = 8 - level; // tricks to beat them by one
  const theirMin = info[(seat + 1) % 4].min + info[(seat + 3) % 4].min;
  return tricks >= need + 1 && (level >= 4 || pEst + c.H >= 21) && theirMin < 30 && (strain === 'N' || L[strain] >= 3);
}

function easyCall(view, seat, hand, auction) {
  const c = context(view, seat, hand, auction);
  const { H, L, bal, opening, myBids, pBids, ai } = c;
  if (!opening) {
    if (bal && H >= 15 && H <= 17) return '1N';
    if (H >= 13) return `1${[...SUITS4].sort((a, b) => L[b] - L[a])[0]}`;
    return 'P';
  }
  const lb = ai.lastBid;
  if (lb && team(lb.seat) !== team(seat)) {
    return bidLevel(lb.call) >= 4 && H >= 16 && ai.doubled === 0 && !pBids.length ? 'X' : 'P';
  }
  if (opening.seat === partner(seat) && !myBids.length) {
    const O = bidStrain(opening.call);
    if (O === 'N') {
      const m = L.S >= L.H ? 'S' : 'H';
      if (H >= 10 && L[m] >= 6) return `4${m}`;
      return H >= 10 ? '3N' : 'P';
    }
    const support = L[O] >= (isMajor(O) ? 3 : 4);
    if (support) {
      const sp = H + shortPoints(L, O);
      if (sp >= 13) return isMajor(O) ? `4${O}` : '3N';
      if (sp >= 6) return `${c.cheap(O)}${O}`;
      return 'P';
    }
    return H >= 13 && c.cheap('N') <= 3 ? '3N' : 'P';
  }
  if (opening.seat === seat && myBids.length === 1 && pBids.length === 1) {
    const O = bidStrain(opening.call);
    if (bidStrain(pBids[0]) === O && bidLevel(pBids[0]) === 2 && H + lengthPoints(L) >= 18) return isMajor(O) ? `4${O}` : '3N';
  }
  return 'P';
}
