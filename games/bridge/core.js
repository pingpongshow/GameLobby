// Bridge basics shared by the rules, the computer players and the browser: seats, calls, the auction,
// the contract, trick play and duplicate scoring. Pure functions, no state of their own.
//
// Seats 0..3 are North, East, South, West (clockwise). North/South (0 & 2) play East/West (1 & 3).
// Calls are strings: '1C'..'7N' for bids (C D H S N = clubs, diamonds, hearts, spades, no trumps),
// 'P' pass, 'X' double, 'XX' redouble. Cards are 'As', 'Td', '7h' as in games/_lib/cards.js.
import { rankValue } from '../_lib/cards.js';
import { followable, trickWinner } from '../_lib/tricks.js';

export const SEAT_NAMES = ['North', 'East', 'South', 'West'];
export const SEAT_LETTERS = 'NESW';
export const STRAINS = ['C', 'D', 'H', 'S', 'N'];
export const STRAIN_SYMBOL = { C: '♣', D: '♦', H: '♥', S: '♠', N: 'NT' };
export const SIDE_NAMES = ['N/S', 'E/W'];

export const team = (seat) => seat % 2;
export const partner = (seat) => (seat + 2) % 4;
export const nextSeat = (seat) => (seat + 1) % 4;

export const isBid = (call) => typeof call === 'string' && /^[1-7][CDHSN]$/.test(call);
export const bidLevel = (call) => Number(call[0]);
export const bidStrain = (call) => call[1];
export const bidRank = (call) => (bidLevel(call) - 1) * 5 + STRAINS.indexOf(bidStrain(call)); // 0 (1C) .. 34 (7N)
export const bidFromRank = (r) => `${Math.floor(r / 5) + 1}${STRAINS[r % 5]}`;
export const trumpOf = (strain) => (strain === 'N' ? null : strain.toLowerCase());
export const callLabel = (call) => (call === 'P' ? 'Pass' : call === 'X' ? 'X' : call === 'XX' ? 'XX' : `${call[0]}${STRAIN_SYMBOL[call[1]]}`);

// Vulnerability for a Chicago deal (1-based): deal 1 none, 2 and 3 the dealer's side, 4 both; then again.
// Returns [nsVulnerable, ewVulnerable]. The dealer of deal n is seat (n - 1) % 4.
export function vulnerability(dealNo) {
  const k = (dealNo - 1) % 4;
  const dealer = k;
  if (k === 0) return [false, false];
  if (k === 3) return [true, true];
  return [team(dealer) === 0, team(dealer) === 1];
}

// What the auction so far adds up to.
export function auctionInfo(auction) {
  let lastBid = null, doubled = 0, trailingPasses = 0;
  auction.forEach(({ seat, call }, idx) => {
    if (call === 'P') { trailingPasses++; return; }
    trailingPasses = 0;
    if (isBid(call)) { lastBid = { call, seat, idx }; doubled = 0; } else if (call === 'X') doubled = 1; else if (call === 'XX') doubled = 2;
  });
  const passedOut = !lastBid && auction.length >= 4;
  const over = passedOut || (!!lastBid && trailingPasses >= 3);
  return { lastBid, doubled, trailingPasses, passedOut, over };
}

// Every call `seat` may make now (assuming it is their turn).
export function legalCalls(auction, seat) {
  const { lastBid, doubled, over } = auctionInfo(auction);
  if (over) return [];
  const out = ['P'];
  if (lastBid && doubled === 0 && team(lastBid.seat) !== team(seat)) out.push('X');
  if (lastBid && doubled === 1 && team(lastBid.seat) === team(seat)) out.push('XX');
  for (let r = lastBid ? bidRank(lastBid.call) + 1 : 0; r < 35; r++) out.push(bidFromRank(r));
  return out;
}

// The final contract once the auction is over: { level, strain, doubled, declarer } or null (passed out / not over).
export function contractOf(auction) {
  const { lastBid, doubled, over } = auctionInfo(auction);
  if (!over || !lastBid) return null;
  const strain = bidStrain(lastBid.call);
  const side = team(lastBid.seat);
  const first = auction.find((a) => isBid(a.call) && bidStrain(a.call) === strain && team(a.seat) === side);
  return { level: bidLevel(lastBid.call), strain, doubled, declarer: first.seat };
}

export const contractLabel = (c) => (c ? `${c.level}${STRAIN_SYMBOL[c.strain]}${c.doubled === 2 ? 'XX' : c.doubled === 1 ? 'X' : ''}` : 'Passed out');

// ---------- Scoring (duplicate; Chicago uses the same table) ----------

// Trick score for the first n tricks over six in a strain, undoubled.
function baseTrickScore(strain, n) {
  if (n <= 0) return 0;
  if (strain === 'N') return 40 + 30 * (n - 1);
  return (strain === 'C' || strain === 'D' ? 20 : 30) * n;
}

// Score of a played contract for the declaring side: positive if made, negative (the defenders' score) if not.
// contract: { level, strain, doubled: 0|1|2 }; vul: declarer's side vulnerable; tricks: tricks won by the declaring side.
export function scoreContract({ level, strain, doubled = 0 }, vul, tricks) {
  const need = 6 + level;
  const mult = doubled === 2 ? 4 : doubled === 1 ? 2 : 1;
  if (tricks >= need) {
    const trickScore = baseTrickScore(strain, level) * mult;
    let score = trickScore;
    score += trickScore >= 100 ? (vul ? 500 : 300) : 50;
    if (level === 6) score += vul ? 750 : 500;
    if (level === 7) score += vul ? 1500 : 1000;
    if (doubled) score += doubled === 2 ? 100 : 50; // the "insult"
    const over = tricks - need;
    if (over > 0) {
      if (!doubled) score += over * (strain === 'C' || strain === 'D' ? 20 : 30);
      else score += over * (vul ? 200 : 100) * (doubled === 2 ? 2 : 1);
    }
    return score;
  }
  const down = need - tricks;
  if (!doubled) return -down * (vul ? 100 : 50);
  let pen = 0;
  for (let k = 1; k <= down; k++) {
    if (vul) pen += k === 1 ? 200 : 300;
    else pen += k === 1 ? 100 : k <= 3 ? 200 : 300;
  }
  return -pen * (doubled === 2 ? 2 : 1);
}

// Short explanation of a score, e.g. "4♠ made with 1 over", "3NTX down 2".
export function resultLabel(contract, tricks) {
  if (!contract) return 'Passed out';
  const d = tricks - (6 + contract.level);
  return `${contractLabel(contract)} ${d >= 0 ? (d ? `made +${d}` : 'made') : `down ${-d}`}`;
}

// ---------- Play ----------

// The seat that chooses the card for `toPlay`: the declarer plays dummy's cards.
export const actorFor = (toPlay, contract) => (contract && toPlay === partner(contract.declarer) ? contract.declarer : toPlay);

export const legalCards = (hand, trick) => followable(hand, trick);
export const winnerOf = (trick, strain) => trickWinner(trick, trumpOf(strain));

// High-card points.
export const HCP = { A: 4, K: 3, Q: 2, J: 1 };
export const hcp = (cards) => cards.reduce((a, c) => a + (HCP[c[0]] ?? 0), 0);
export const suitCards = (cards, suit) => cards.filter((c) => c[1] === suit).sort((a, b) => rankValue(b) - rankValue(a));
