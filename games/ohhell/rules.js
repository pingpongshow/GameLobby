// Oh Hell for 3 to 7 players. Pure functions shared by the server and the browser.
//
// Each round deals a set number of cards (1 card, then 2, ... up to the most, then back down to 1). The next
// card of the deck is turned up and its suit is trumps for the round. Starting left of the dealer, everyone bids
// how many tricks they will take; the dealer bids last and may not make the bids add up to the number of tricks
// (the "hook"), so someone must miss. Follow suit if you can; the highest trump, else the highest card of the suit
// led, wins. Taking exactly your bid scores 10 plus the bid; anything else scores 0. Highest total wins.
import { newSeed, shuffle } from '../_lib/rng.js';
import { newDeck, rankValue } from '../_lib/cards.js';
import { followable, trickWinner, removeCard, suitOf } from '../_lib/tricks.js';

export const maxCards = (n) => Math.min(10, Math.floor(51 / n));

// Cards per hand for each round. 'short' climbs to 5 (or the most possible) and back; 'full' to the maximum.
export function roundSizes(n, length = 'full') {
  const top = length === 'short' ? Math.min(5, maxCards(n)) : maxCards(n);
  const up = Array.from({ length: top }, (_, i) => i + 1);
  return [...up, ...up.slice(0, -1).reverse()];
}

export function createGame(players = 4, { length = 'full', seed = newSeed() } = {}) {
  if (!Number.isInteger(players) || players < 3 || players > 7) throw new Error('Oh Hell needs 3 to 7 players');
  const s = { players, length, seed, rounds: roundSizes(players, length), round: 0, dealer: players - 1, phase: 'bid',
    cards: 0, hands: [], deck: [], trumpCard: null, trump: null, bids: [], tricksWon: [], turn: 0, trick: [], lastTrick: null,
    trickNo: 0, scores: Array(players).fill(0), history: [], moves: 0, last: null, lastRound: null,
    resigned: Array(players).fill(false), result: null };
  startRound(s);
  return s;
}

function startRound(s) {
  const n = s.players;
  s.cards = s.rounds[s.round];
  s.round++;
  s.dealer = (s.dealer + 1) % n;
  const deck = shuffle(s, newDeck());
  s.hands = Array.from({ length: n }, (_, i) => deck.slice(i * s.cards, (i + 1) * s.cards));
  s.deck = deck.slice(n * s.cards);
  s.trumpCard = s.deck.length ? s.deck.shift() : null;
  s.trump = s.trumpCard ? suitOf(s.trumpCard) : null;
  s.bids = Array(n).fill(null);
  s.tricksWon = Array(n).fill(0);
  s.trick = []; s.lastTrick = null; s.trickNo = 0;
  s.phase = 'bid';
  s.turn = (s.dealer + 1) % n;
}

// The bid the dealer may not make (or null when nothing is barred / it's not the dealer bidding).
export function hookedBid(s, seat) {
  if (s.phase !== 'bid' || seat !== s.dealer) return null;
  const others = s.bids.reduce((a, b, i) => a + (i === seat || b === null ? 0 : b), 0);
  const barred = s.cards - others;
  return barred >= 0 && barred <= s.cards ? barred : null;
}

export function allowedBids(s, seat) {
  if (s.phase !== 'bid' || s.turn !== seat) return [];
  const barred = hookedBid(s, seat);
  return Array.from({ length: s.cards + 1 }, (_, k) => k).filter((k) => k !== barred);
}

export function playable(s, seat) {
  if (s.phase !== 'play' || s.turn !== seat || !Array.isArray(s.hands[seat])) return [];
  return followable(s.hands[seat], s.trick);
}

export function legalActions(s, seat) {
  if (s.phase === 'bid') return allowedBids(s, seat).map((n) => ({ type: 'bid', n }));
  return playable(s, seat).map((card) => ({ type: 'play', card }));
}

const fail = (error) => ({ ok: false, error });

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  if (!Number.isInteger(seat) || seat < 0 || seat >= state.players) return fail('You are not playing');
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

function act(s, seat, action) {
  const n = s.players;
  if (s.phase === 'bid') {
    if (action.type !== 'bid') return 'Make your bid first';
    if (!Number.isInteger(action.n) || action.n < 0 || action.n > s.cards) return `Bid 0 to ${s.cards}`;
    if (action.n === hookedBid(s, seat)) return `The dealer can't bid ${action.n}: the bids would add up to ${s.cards}`;
    s.bids[seat] = action.n;
    s.moves++;
    s.last = { seat, type: 'bid', n: action.n };
    s.turn = (seat + 1) % n;
    if (s.bids.every((b) => b !== null)) { s.phase = 'play'; s.turn = (s.dealer + 1) % n; }
    return null;
  }
  if (action.type !== 'play') return 'Play a card';
  if (!playable(s, seat).includes(action.card)) {
    if (!s.hands[seat].includes(action.card)) return 'That card is not in your hand';
    return 'You must follow suit';
  }
  removeCard(s.hands[seat], action.card);
  s.trick.push({ seat, card: action.card });
  s.moves++;
  s.last = { seat, type: 'play', card: action.card };
  if (s.trick.length < n) { s.turn = (seat + 1) % n; return null; }
  const winner = trickWinner(s.trick, s.trump);
  s.tricksWon[winner]++;
  s.lastTrick = { cards: s.trick, winner };
  s.last.trickWinner = winner;
  s.trick = [];
  s.trickNo++;
  s.turn = winner;
  if (s.trickNo === s.cards) endRound(s);
  return null;
}

export const scoreBid = (bid, took) => (bid === took ? 10 + bid : 0);

function endRound(s) {
  const points = s.bids.map((b, i) => scoreBid(b, s.tricksWon[i]));
  points.forEach((p, i) => { s.scores[i] += p; });
  s.lastRound = { round: s.round, cards: s.cards, trumpCard: s.trumpCard, bids: s.bids.slice(), tricks: s.tricksWon.slice(), points,
    lastTrick: s.lastTrick };
  s.history.push({ cards: s.cards, trump: s.trump, bids: s.bids.slice(), tricks: s.tricksWon.slice(), points });
  if (s.round >= s.rounds.length) return finish(s);
  startRound(s);
}

// For a seat whose player has left (and the turn timer): bid 0 (or 1 if 0 is barred), play the lowest legal card.
export function defaultAction(s, seat) {
  if (s.phase === 'bid') return { type: 'bid', n: allowedBids(s, seat)[0] };
  const ok = [...playable(s, seat)].sort((a, b) => rankValue(a) - rankValue(b) || (suitOf(a) === s.trump) - (suitOf(b) === s.trump));
  return { type: 'play', card: ok[0] };
}

function autoplay(s) {
  for (let guard = 0; guard < 500 && s.phase !== 'over' && s.resigned[s.turn]; guard++) act(s, s.turn, defaultAction(s, s.turn));
}

function finish(s) {
  s.phase = 'over';
  s.turn = null;
  const n = s.players;
  const key = (i) => (s.resigned[i] ? -1e9 + s.scores[i] : s.scores[i]);
  const order = [...Array(n).keys()].sort((a, b) => key(b) - key(a) || a - b);
  const ranking = order.map((seat) => ({ seat, place: 1 + order.filter((o) => key(o) > key(seat)).length, score: s.scores[seat],
    resigned: s.resigned[seat], detail: `${s.resigned[seat] ? 'left · ' : ''}${s.scores[seat]} points` }));
  s.result = { winners: ranking.filter((r) => r.place === 1 && !r.resigned).map((r) => r.seat), ranking, draw: false, reason: 'rounds' };
}

// What a seat may see: its own hand (counts for others) and the turned-up card; never the deck or the seed.
export function viewFor(s, seat) {
  const { seed, deck, ...rest } = s;
  return { ...rest, hands: s.hands.map((h, i) => (i === seat ? h.slice() : h.length)) };
}
