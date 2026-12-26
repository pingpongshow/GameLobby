// Blackjack against the house, for 1-5 players with play chips. Pure functions shared by the
// server and the browser.
//
// Each round: every player bets in seat order, then cards are dealt, players act in seat order
// (hit, stand, double, split once), the dealer draws to 17 (standing on soft 17), and bets settle.
// The game runs for a set number of rounds; most chips at the end wins.
// Chips are taken from a player's stack when bet; winnings (bet included) are paid back in.
import { newSeed, shuffle } from '../_lib/rng.js';
import { newDeck } from '../_lib/cards.js';

export const DECKS = 6;
export const MIN_BET = 10;
export const BET_STEP = 5;
const RESHUFFLE_AT = 75;

export const cardValue = (c) => (c[0] === 'A' ? 11 : 'TJQK'.includes(c[0]) ? 10 : Number(c[0]));
export function handTotal(cards) {
  let t = 0, aces = 0;
  for (const c of cards) { t += cardValue(c); if (c[0] === 'A') aces++; }
  while (t > 21 && aces) { t -= 10; aces--; }
  return { total: t, soft: aces > 0 };
}
export const isBlackjack = (cards, split = false) => !split && cards.length === 2 && handTotal(cards).total === 21;

export function createGame(players = 1, { rounds = 10, chips = 1000, seed = newSeed() } = {}) {
  if (players < 1 || players > 5) throw new Error('Blackjack takes 1-5 players');
  const s = {
    players, rounds, startChips: chips, chips: Array(players).fill(chips), seed, shoe: [],
    phase: 'bet', round: 0, turn: 0, bets: [], hands: [], handIdx: 0, dealer: [], dealerHidden: true,
    out: Array(players).fill(false), resigned: Array(players).fill(false),
    moves: 0, last: null, lastRound: null, reshuffled: false, result: null,
  };
  startRound(s);
  return s;
}

const active = (s, seat) => !s.out[seat];
const draw = (s) => s.shoe.pop();

function startRound(s) {
  s.round++;
  s.reshuffled = false;
  if (s.shoe.length < RESHUFFLE_AT) { s.shoe = shuffle(s, newDeck(DECKS)); s.reshuffled = true; }
  s.phase = 'bet';
  s.bets = Array(s.players).fill(null);
  s.hands = Array.from({ length: s.players }, () => []);
  s.dealer = [];
  s.dealerHidden = true;
  s.handIdx = 0;
  s.turn = s.out.findIndex((o) => !o);
}

// What a seat may do right now.
export function legalActions(s, seat) {
  if (s.phase === 'over' || s.turn !== seat) return [];
  if (s.phase === 'bet') return [{ type: 'bet', amount: Math.floor(Math.min(s.chips[seat], 50) / BET_STEP) * BET_STEP }];
  const h = s.hands[seat][s.handIdx];
  if (!h || h.done) return [];
  const out = [{ type: 'hit' }, { type: 'stand' }];
  if (canDouble(s, seat, h)) out.push({ type: 'double' });
  if (canSplit(s, seat)) out.push({ type: 'split' });
  return out;
}

export const canDouble = (s, seat, h) => h.cards.length === 2 && s.chips[seat] >= h.bet;
export function canSplit(s, seat) {
  const hs = s.hands[seat];
  if (hs.length !== 1) return false;
  const h = hs[0];
  return h.cards.length === 2 && cardValue(h.cards[0]) === cardValue(h.cards[1]) && s.chips[seat] >= h.bet;
}

const fail = (error) => ({ ok: false, error });

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  const s = structuredClone(state);
  if (action.type === 'resign') {
    if (s.out[seat] && s.resigned[seat]) return fail('You have already left');
    s.resigned[seat] = true;
    s.out[seat] = true;
    s.last = { seat, type: 'resign' };
    s.moves++;
    // Bets already on the table are lost; the seat simply stops playing.
    for (const h of s.hands[seat]) { h.done = true; h.forfeit = true; }
    if (s.turn === seat) advance(s);
    else if (s.phase === 'bet' && s.bets.every((b, i) => b !== null || s.out[i])) advance(s);
    return { ok: true, state: s };
  }
  if (seat !== s.turn) return fail('It is not your turn');
  if (s.phase === 'bet') {
    if (action.type !== 'bet') return fail('Place your bet first');
    const a = action.amount;
    if (!Number.isInteger(a) || a < MIN_BET || a % BET_STEP) return fail(`Bets are at least ${MIN_BET}, in steps of ${BET_STEP}`);
    if (a > s.chips[seat]) return fail('You do not have that many chips');
    s.bets[seat] = a;
    s.chips[seat] -= a;
    s.moves++;
    s.last = { seat, type: 'bet', amount: a };
    advance(s);
    return { ok: true, state: s };
  }
  const h = s.hands[seat][s.handIdx];
  switch (action.type) {
    case 'hit':
      h.cards.push(draw(s));
      if (handTotal(h.cards).total >= 21) h.done = true;
      break;
    case 'stand':
      h.done = true;
      break;
    case 'double':
      if (!canDouble(s, seat, h)) return fail(h.cards.length !== 2 ? 'You can only double on your first two cards' : 'Not enough chips to double');
      s.chips[seat] -= h.bet;
      h.bet *= 2;
      h.doubled = true;
      h.cards.push(draw(s));
      h.done = true;
      break;
    case 'split': {
      if (!canSplit(s, seat)) return fail('You can only split a first pair of equal value, once, with chips to match');
      s.chips[seat] -= h.bet;
      const [a, b] = h.cards;
      const aces = a[0] === 'A';
      s.hands[seat] = [{ cards: [a, draw(s)], bet: h.bet, done: aces, split: true }, { cards: [b, draw(s)], bet: h.bet, done: aces, split: true }];
      for (const x of s.hands[seat]) if (handTotal(x.cards).total === 21) x.done = true;
      break;
    }
    default: return fail('Unknown action');
  }
  s.moves++;
  s.last = { seat, type: action.type, hand: s.handIdx };
  advance(s);
  return { ok: true, state: s };
}

// Move the turn on to whoever acts next, dealing or finishing the round when everyone is done.
function advance(s) {
  if (s.phase === 'bet') {
    for (let i = 0; i < s.players; i++) {
      if (active(s, i) && s.bets[i] === null) { s.turn = i; return; }
    }
    if (s.out.every(Boolean)) return finish(s);
    return deal(s);
  }
  for (let i = 0; i < s.players; i++) {
    const k = s.hands[i].findIndex((h) => !h.done);
    if (k >= 0) { s.turn = i; s.handIdx = k; return; }
  }
  dealerPlays(s);
}

function deal(s) {
  s.phase = 'play';
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < s.players; i++) {
      if (s.bets[i] === null || s.out[i]) continue; // a player who left forfeits their bet
      if (!round) s.hands[i] = [{ cards: [], bet: s.bets[i], done: false }];
      s.hands[i][0].cards.push(draw(s));
    }
    s.dealer.push(draw(s));
  }
  for (const hs of s.hands) for (const h of hs) if (handTotal(h.cards).total === 21) h.done = true;
  // The dealer checks for blackjack under an ace or ten; if it's there, the round ends now.
  if (isBlackjack(s.dealer) && cardValue(s.dealer[0]) >= 10) {
    for (const hs of s.hands) for (const h of hs) h.done = true;
    return settle(s);
  }
  advance(s);
}

function dealerPlays(s) {
  s.dealerHidden = false;
  const live = s.hands.some((hs) => hs.some((h) => !h.forfeit && handTotal(h.cards).total <= 21 && !isBlackjack(h.cards, h.split)));
  if (live) while (handTotal(s.dealer).total < 17) s.dealer.push(draw(s));
  settle(s);
}

function settle(s) {
  s.dealerHidden = false;
  const d = handTotal(s.dealer).total;
  const dealerBJ = isBlackjack(s.dealer);
  const results = [];
  for (let i = 0; i < s.players; i++) {
    const hands = s.hands[i].map((h) => {
      const t = handTotal(h.cards).total;
      const bj = isBlackjack(h.cards, h.split);
      let outcome, paid = 0;
      if (h.forfeit) outcome = 'forfeit';
      else if (t > 21) outcome = 'bust';
      else if (bj && !dealerBJ) { outcome = 'blackjack'; paid = h.bet + Math.floor(h.bet * 1.5); }
      else if (dealerBJ && !bj) outcome = 'lose';
      else if (bj && dealerBJ) { outcome = 'push'; paid = h.bet; }
      else if (d > 21 || t > d) { outcome = 'win'; paid = h.bet * 2; }
      else if (t === d) { outcome = 'push'; paid = h.bet; }
      else outcome = 'lose';
      s.chips[i] += paid;
      return { cards: h.cards, bet: h.bet, total: t, outcome, net: paid - h.bet };
    });
    results.push({ seat: i, hands });
  }
  s.lastRound = { round: s.round, dealer: s.dealer.slice(), dealerTotal: d, dealerBJ, results };
  for (let i = 0; i < s.players; i++) if (!s.out[i] && s.chips[i] < MIN_BET) s.out[i] = true;
  if (s.round >= s.rounds || s.out.every(Boolean)) return finish(s);
  startRound(s);
}

function finish(s) {
  s.phase = 'over';
  s.turn = null;
  s.dealerHidden = false;
  const seats = [...Array(s.players).keys()];
  const score = (i) => (s.resigned[i] ? -1 : s.chips[i]);
  const best = Math.max(...seats.map(score));
  const winners = seats.filter((i) => !s.resigned[i] && s.chips[i] === best);
  const order = seats.sort((a, b) => score(b) - score(a) || a - b);
  const ranking = order.map((seat) => ({
    seat, place: 1 + order.filter((o) => score(o) > score(seat)).length, score: s.chips[seat], resigned: s.resigned[seat],
    detail: s.resigned[seat] ? 'left the table' : `${s.chips[seat]} chips (${s.chips[seat] >= s.startChips ? '+' : ''}${s.chips[seat] - s.startChips})`,
  }));
  s.result = { winners, ranking, draw: winners.length > 1 && winners.length === s.players, reason: 'rounds' };
}

// What a seat may see: the dealer's hole card stays hidden until the dealer plays.
export function viewFor(s) {
  return { ...s, seed: undefined, shoe: undefined, shoeLeft: s.shoe.length,
    dealer: s.dealerHidden && s.dealer.length ? [s.dealer[0], '??'] : s.dealer };
}
