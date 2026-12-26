// Euchre for 4 players in two partnerships (seats 1 & 3 against seats 2 & 4). Pure functions shared by the
// server and the browser.
//
// A 24-card deck (9 to ace). Five cards each and one card turned up. Round 1: each player in turn may order
// the dealer to pick up the turned card (its suit becomes trumps; the dealer then discards one card) or pass.
// Round 2: each player may name any other suit or pass, but the dealer must name one (stick the dealer).
// The maker may go alone: their partner sits out and tricks have three cards. The jack of trumps (right bower)
// is the highest trump, then the other jack of the same colour (left bower, which counts as a trump), then
// A K Q 10 9. Makers who take 3 or 4 tricks score 1, all 5 score 2 (4 alone); if they take fewer than 3 they
// are euchred and the defenders score 2. First partnership to the target wins.
import { newSeed, shuffle } from '../_lib/rng.js';
import { rankValue, isRed } from '../_lib/cards.js';
import { removeCard, suitOf } from '../_lib/tricks.js';

export const SUITS = ['s', 'h', 'd', 'c'];
export const team = (seat) => seat % 2;
export const partner = (seat) => (seat + 2) % 4;
export const sameColour = (a, b) => (a === 'h' || a === 'd') === (b === 'h' || b === 'd');

export function newEuchreDeck() {
  const out = [];
  for (const s of SUITS) for (const r of '9TJQKA') out.push(r + s);
  return out;
}

// Effective suit: the left bower belongs to the trump suit.
export function effSuit(card, trump) {
  if (trump && card[0] === 'J' && suitOf(card) !== trump && sameColour(suitOf(card), trump)) return trump;
  return suitOf(card);
}
export const isTrump = (card, trump) => !!trump && effSuit(card, trump) === trump;
export const isRight = (card, trump) => card === 'J' + trump;
export const isLeft = (card, trump) => card[0] === 'J' && suitOf(card) !== trump && sameColour(suitOf(card), trump);
// Strength within its effective suit: right bower 30, left 29, then normal rank (9..14).
export function power(card, trump) {
  if (isRight(card, trump)) return 30;
  if (isLeft(card, trump)) return 29;
  return rankValue(card);
}

// Cards that may be played: follow the effective suit led if you can.
export function followableEff(hand, trick, trump) {
  if (!trick.length) return hand.slice();
  const led = effSuit(trick[0].card, trump);
  const same = hand.filter((c) => effSuit(c, trump) === led);
  return same.length ? same : hand.slice();
}

// True if card a beats card b (b already on the trick), given the suit led.
export function beats(a, b, led, trump) {
  const ta = isTrump(a, trump), tb = isTrump(b, trump);
  if (ta !== tb) return ta;
  const sa = effSuit(a, trump), sb = effSuit(b, trump);
  if (sa === sb) return power(a, trump) > power(b, trump);
  return sa === led && sb !== led;
}

export function trickWinnerEff(trick, trump) {
  const led = effSuit(trick[0].card, trump);
  let best = trick[0];
  for (const p of trick.slice(1)) if (beats(p.card, best.card, led, trump)) best = p;
  return best.seat;
}

export function createGame(players = 4, { target = 10, seed = newSeed() } = {}) {
  if (players !== 4) throw new Error('Euchre is a 4-player game');
  const s = { players, target, seed, hand: 0, dealer: 3, phase: 'bid1', hands: [], kitty: [], upcard: null, upcardTaken: false,
    turn: 0, trump: null, maker: null, alone: false, sitter: null, trick: [], lastTrick: null, trickNo: 0,
    tricksWon: [0, 0, 0, 0], teamScores: [0, 0], history: [], moves: 0, last: null, lastHand: null,
    resigned: [false, false, false, false], result: null };
  startHand(s);
  return s;
}

function startHand(s) {
  s.hand++;
  s.dealer = (s.dealer + 1) % 4;
  const deck = shuffle(s, newEuchreDeck());
  s.hands = [0, 1, 2, 3].map((i) => deck.slice(i * 5, i * 5 + 5));
  s.upcard = deck[20];
  s.kitty = deck.slice(21);
  s.upcardTaken = false;
  s.trump = null; s.maker = null; s.alone = false; s.sitter = null;
  s.trick = []; s.lastTrick = null; s.trickNo = 0; s.tricksWon = [0, 0, 0, 0];
  s.phase = 'bid1';
  s.turn = (s.dealer + 1) % 4;
}

export const nextSeat = (s, seat) => { let n = (seat + 1) % 4; if (n === s.sitter) n = (n + 1) % 4; return n; };
export const activeCount = (s) => (s.sitter === null ? 4 : 3);

export function playable(s, seat) {
  if (s.phase !== 'play' || s.turn !== seat || !Array.isArray(s.hands[seat])) return [];
  return followableEff(s.hands[seat], s.trick, s.trump);
}

export function legalActions(s, seat) {
  if (s.phase === 'over' || s.turn !== seat) return [];
  if (s.phase === 'bid1') return [{ type: 'pass' }, { type: 'order', alone: false }, { type: 'order', alone: true }];
  if (s.phase === 'bid2') {
    const out = seat === s.dealer ? [] : [{ type: 'pass' }];
    for (const suit of SUITS) if (suit !== suitOf(s.upcard)) out.push({ type: 'call', suit, alone: false }, { type: 'call', suit, alone: true });
    return out;
  }
  if (s.phase === 'discard') return s.hands[seat].map((card) => ({ type: 'discard', card }));
  return playable(s, seat).map((card) => ({ type: 'play', card }));
}

const fail = (error) => ({ ok: false, error });

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  if (!Number.isInteger(seat) || seat < 0 || seat > 3) return fail('You are not playing');
  const s = structuredClone(state);
  if (action.type === 'resign') {
    if (s.resigned[seat]) return fail('You have already left');
    s.resigned[seat] = true;
    s.moves++;
    s.last = { seat, type: 'resign' };
    if (s.resigned.every(Boolean)) finish(s);
    else autoplay(s);
    return { ok: true, state: s };
  }
  if (seat !== s.turn) return fail('It is not your turn');
  const err = act(s, seat, action);
  if (err) return fail(err);
  autoplay(s);
  return { ok: true, state: s };
}

function makeTrump(s, seat, suit, alone) {
  s.trump = suit;
  s.maker = seat;
  s.alone = !!alone;
  s.sitter = alone ? partner(seat) : null;
}

function startPlay(s) {
  s.phase = 'play';
  s.turn = nextSeat(s, s.dealer);
}

// Apply one action in place; returns an error string or null.
function act(s, seat, action) {
  if (s.phase === 'bid1') {
    if (action.type === 'pass') {
      s.moves++;
      s.last = { seat, type: 'pass', round: 1 };
      if (seat === s.dealer) { s.phase = 'bid2'; s.turn = (s.dealer + 1) % 4; }
      else s.turn = (seat + 1) % 4;
      return null;
    }
    if (action.type !== 'order') return 'Order up the turned card, or pass';
    makeTrump(s, seat, suitOf(s.upcard), action.alone);
    s.moves++;
    s.last = { seat, type: 'order', suit: s.trump, alone: s.alone, card: s.upcard };
    if (s.sitter === s.dealer) { s.kitty.push(s.upcard); startPlay(s); return null; } // the dealer sits out: card stays down
    s.hands[s.dealer].push(s.upcard);
    s.upcardTaken = true;
    s.phase = 'discard';
    s.turn = s.dealer;
    return null;
  }
  if (s.phase === 'discard') {
    if (action.type !== 'discard') return 'Discard one card first';
    if (!removeCard(s.hands[seat], action.card)) return 'That card is not in your hand';
    s.kitty.push(action.card);
    s.moves++;
    s.last = { seat, type: 'discard' };
    startPlay(s);
    return null;
  }
  if (s.phase === 'bid2') {
    if (action.type === 'pass') {
      if (seat === s.dealer) return 'The dealer must name trumps';
      s.moves++;
      s.last = { seat, type: 'pass', round: 2 };
      s.turn = (seat + 1) % 4;
      return null;
    }
    if (action.type !== 'call') return 'Name a trump suit, or pass';
    if (!SUITS.includes(action.suit)) return 'Pick a suit';
    if (action.suit === suitOf(s.upcard)) return 'That suit was turned down';
    makeTrump(s, seat, action.suit, action.alone);
    s.moves++;
    s.last = { seat, type: 'call', suit: s.trump, alone: s.alone };
    startPlay(s);
    return null;
  }
  if (action.type !== 'play') return 'Play a card';
  if (!playable(s, seat).includes(action.card)) {
    if (!s.hands[seat].includes(action.card)) return 'That card is not in your hand';
    return 'You must follow suit (the left bower counts as a trump)';
  }
  removeCard(s.hands[seat], action.card);
  s.trick.push({ seat, card: action.card });
  s.moves++;
  s.last = { seat, type: 'play', card: action.card };
  if (s.trick.length < activeCount(s)) { s.turn = nextSeat(s, seat); return null; }
  const winner = trickWinnerEff(s.trick, s.trump);
  s.tricksWon[winner]++;
  s.lastTrick = { cards: s.trick, winner };
  s.last.trickWinner = winner;
  s.trick = [];
  s.trickNo++;
  s.turn = winner;
  if (s.trickNo === 5) endHand(s);
  return null;
}

// Points for one hand: { team, points, detail } — the team that scores.
export function scoreHand(makerTeam, makerTricks, alone) {
  if (makerTricks >= 5) return { team: makerTeam, points: alone ? 4 : 2, detail: alone ? 'alone, all 5 tricks' : 'all 5 tricks (march)' };
  if (makerTricks >= 3) return { team: makerTeam, points: 1, detail: `made it (${makerTricks} tricks)` };
  return { team: 1 - makerTeam, points: 2, detail: `euchred (makers took ${makerTricks})` };
}

function endHand(s) {
  const mt = team(s.maker);
  const taken = s.tricksWon[mt] + s.tricksWon[mt + 2];
  const r = scoreHand(mt, taken, s.alone);
  s.teamScores[r.team] += r.points;
  const points = [0, 0]; points[r.team] = r.points;
  s.lastHand = { hand: s.hand, maker: s.maker, trump: s.trump, alone: s.alone, tricks: s.tricksWon.slice(), points, detail: r.detail,
    lastTrick: s.lastTrick };
  s.history.push({ maker: s.maker, trump: s.trump, alone: s.alone, points });
  s.sitter = null;
  if (s.teamScores.some((x) => x >= s.target)) return finish(s);
  startHand(s);
}

// For a seat whose player has left (and the turn timer): pass, call the longest suit when stuck,
// discard the lowest non-trump, play the lowest legal card.
export function defaultAction(s, seat) {
  const hand = s.hands[seat];
  if (s.phase === 'bid1') return { type: 'pass' };
  if (s.phase === 'bid2') {
    if (seat !== s.dealer) return { type: 'pass' };
    const opts = SUITS.filter((x) => x !== suitOf(s.upcard));
    const count = (suit) => hand.filter((c) => effSuit(c, suit) === suit).length;
    return { type: 'call', suit: opts.reduce((a, b) => (count(b) > count(a) ? b : a)), alone: false };
  }
  const low = (cards) => [...cards].sort((a, b) => isTrump(a, s.trump) - isTrump(b, s.trump) || power(a, s.trump) - power(b, s.trump));
  if (s.phase === 'discard') return { type: 'discard', card: low(hand)[0] };
  return { type: 'play', card: low(playable(s, seat))[0] };
}

function autoplay(s) {
  for (let guard = 0; guard < 200 && s.phase !== 'over' && s.resigned[s.turn]; guard++) act(s, s.turn, defaultAction(s, s.turn));
}

function finish(s) {
  s.phase = 'over';
  s.turn = null;
  s.sitter = null;
  const [a, b] = s.teamScores;
  const winTeam = a === b ? null : a > b ? 0 : 1;
  const place = (i) => (s.resigned[i] ? 3 : winTeam === null || team(i) === winTeam ? 1 : 2);
  const order = [0, 1, 2, 3].sort((x, y) => place(x) - place(y) || x - y);
  const ranking = order.map((seat) => ({ seat, place: place(seat), score: s.teamScores[team(seat)], resigned: s.resigned[seat],
    detail: `${s.resigned[seat] ? 'left · ' : ''}team ${s.teamScores[team(seat)]}` }));
  s.result = { winners: order.filter((i) => place(i) === 1), ranking, draw: winTeam === null, reason: 'target' };
}

// What a seat may see: its own hand only (counts for others); never the kitty or the seed.
export function viewFor(s, seat) {
  const { seed, kitty, ...rest } = s;
  return { ...rest, hands: s.hands.map((h, i) => (i === seat ? h.slice() : h.length)) };
}
