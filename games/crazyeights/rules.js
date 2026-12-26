// Crazy Eights for 2-6 players. Pure functions shared by the server and the browser.
//
// Deal 7 cards each (5 with 3 or more players) and turn one card up. On your turn play a card that
// matches the top card's suit or rank, or any 8 (and name the next suit). You may draw one card from
// the stock instead; after drawing you may play a matching card or pass. The first to empty their
// hand wins the hand and scores the cards left in everyone else's hand (8 = 50, K Q J 10 = 10,
// ace = 1, others face value). If the stock and discards run out and everyone passes, the hand is
// blocked and the lowest hand wins it. Play one hand, or to a target score.
import { newSeed, shuffle, randInt } from '../_lib/rng.js';
import { newDeck } from '../_lib/cards.js';
import { removeCard } from '../_lib/tricks.js';

export const SUITS = ['s', 'h', 'd', 'c'];
export const penalty = (c) => (c[0] === '8' ? 50 : 'TJQK'.includes(c[0]) ? 10 : c[0] === 'A' ? 1 : Number(c[0]));
export const handPoints = (h) => h.reduce((a, c) => a + penalty(c), 0);

export function createGame(players = 2, { target = 0, seed = newSeed() } = {}) {
  if (players < 2 || players > 6) throw new Error('Crazy Eights takes 2-6 players');
  const s = { players, target, seed, hand: 0, dealer: players - 1, phase: 'play', hands: [], stock: [], discard: [], suit: null,
    turn: 0, drawn: false, passes: 0, scores: Array(players).fill(0), moves: 0, last: null, lastHand: null,
    resigned: Array(players).fill(false), result: null };
  startHand(s);
  return s;
}

const activeSeats = (s) => [...Array(s.players).keys()].filter((i) => !s.resigned[i]);
const nextSeat = (s, from) => { for (let k = 1; k <= s.players; k++) { const i = (from + k) % s.players; if (!s.resigned[i]) return i; } return from; };

function startHand(s) {
  s.hand++;
  s.dealer = nextSeat(s, s.dealer);
  const deck = shuffle(s, newDeck());
  const n = activeSeats(s).length === 2 ? 7 : 5;
  s.hands = Array.from({ length: s.players }, () => []);
  for (let r = 0; r < n; r++) for (const i of activeSeats(s)) s.hands[i].push(deck.pop());
  // The starter can't be an 8: bury it in the stock and turn another.
  let top = deck.pop();
  while (top[0] === '8') { deck.splice(randInt(s, deck.length), 0, top); top = deck.pop(); }
  s.discard = [top];
  s.stock = deck;
  s.suit = top[1];
  s.turn = nextSeat(s, s.dealer);
  s.drawn = false;
  s.passes = 0;
  s.phase = 'play';
}

export const top = (s) => s.discard.at(-1);
export const canPlay = (s, c) => c[0] === '8' || c[1] === s.suit || c[0] === top(s)[0];
export const playable = (s, seat) => (s.phase === 'play' && s.turn === seat ? s.hands[seat].filter((c) => canPlay(s, c)) : []);
const stockAvailable = (s) => s.stock.length > 0 || s.discard.length > 1;

export function legalActions(s, seat) {
  if (s.phase !== 'play' || s.turn !== seat) return [];
  const out = playable(s, seat).map((card) => (card[0] === '8' ? { type: 'play', card, suit: card[1] } : { type: 'play', card }));
  if (!s.drawn && stockAvailable(s)) out.push({ type: 'draw' });
  else out.push({ type: 'pass' });
  return out;
}

const fail = (error) => ({ ok: false, error });

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  const s = structuredClone(state);
  if (action.type === 'resign') {
    if (s.resigned[seat]) return fail('You have already left');
    s.resigned[seat] = true;
    s.stock.unshift(...s.hands[seat]); // their cards go to the bottom of the stock
    s.hands[seat] = [];
    s.moves++;
    s.last = { seat, type: 'resign' };
    if (activeSeats(s).length < 2) return { ok: true, state: (finish(s), s) };
    if (s.turn === seat) { s.turn = nextSeat(s, seat); s.drawn = false; }
    return { ok: true, state: s };
  }
  if (seat !== s.turn) return fail('It is not your turn');
  switch (action.type) {
    case 'play': {
      const c = action.card;
      if (!s.hands[seat].includes(c)) return fail('That card is not in your hand');
      if (!canPlay(s, c)) return fail(`Play a ${suitName(s.suit)}, a ${rankName(top(s)[0])} or an 8`);
      if (c[0] === '8' && !SUITS.includes(action.suit)) return fail('Name a suit for your 8');
      removeCard(s.hands[seat], c);
      s.discard.push(c);
      s.suit = c[0] === '8' ? action.suit : c[1];
      s.moves++;
      s.passes = 0;
      s.last = { seat, type: 'play', card: c, suit: s.suit };
      if (!s.hands[seat].length) return { ok: true, state: (endHand(s, seat, 'out'), s) };
      s.turn = nextSeat(s, seat);
      s.drawn = false;
      return { ok: true, state: s };
    }
    case 'draw': {
      if (s.drawn) return fail('You have already drawn this turn: play or pass');
      if (!s.stock.length) {
        if (s.discard.length < 2) return fail('There are no cards left to draw: pass');
        const keep = s.discard.pop();
        s.stock = shuffle(s, s.discard);
        s.discard = [keep];
      }
      s.hands[seat].push(s.stock.pop());
      s.drawn = true;
      s.moves++;
      s.last = { seat, type: 'draw' };
      return { ok: true, state: s };
    }
    case 'pass': {
      if (!s.drawn && stockAvailable(s)) return fail('Draw a card before passing');
      s.moves++;
      s.passes++;
      s.last = { seat, type: 'pass' };
      if (!stockAvailable(s) && s.passes >= activeSeats(s).length) {
        // Blocked: the lowest hand wins.
        const low = Math.min(...activeSeats(s).map((i) => handPoints(s.hands[i])));
        return { ok: true, state: (endHand(s, activeSeats(s).find((i) => handPoints(s.hands[i]) === low), 'blocked'), s) };
      }
      s.turn = nextSeat(s, seat);
      s.drawn = false;
      return { ok: true, state: s };
    }
    default: return fail('Unknown action');
  }
}

const NAMES = { s: 'spade', h: 'heart', d: 'diamond', c: 'club' };
export const suitName = (x) => NAMES[x];
const rankName = (r) => ({ T: '10', J: 'jack', Q: 'queen', K: 'king', A: 'ace' }[r] ?? r);

function endHand(s, winner, how) {
  const points = s.hands.map((h, i) => (i === winner || s.resigned[i] ? 0 : handPoints(h)));
  const won = points.reduce((a, b) => a + b, 0) - (how === 'blocked' ? handPoints(s.hands[winner]) * (activeSeats(s).length - 1) : 0);
  s.scores[winner] += Math.max(0, won);
  s.lastHand = { hand: s.hand, winner, how, won: Math.max(0, won), left: s.hands.map((h) => h.slice()) };
  if (!s.target || s.scores.some((x) => x >= s.target)) return finish(s);
  startHand(s);
}

function finish(s) {
  s.phase = 'over';
  s.turn = null;
  const seats = [...Array(s.players).keys()];
  // One-hand games rank by the cards left; longer games by score.
  const key = (i) => (s.resigned[i] ? -1e9 : s.target ? s.scores[i] : -handPoints(s.hands[i]) + (s.lastHand?.winner === i ? 1e6 : 0));
  const order = seats.sort((a, b) => key(b) - key(a) || a - b);
  const ranking = order.map((seat) => ({ seat, place: 1 + order.filter((o) => key(o) > key(seat)).length, score: s.scores[seat], resigned: s.resigned[seat],
    detail: s.resigned[seat] ? 'left' : s.target ? `${s.scores[seat]} points` : s.lastHand?.winner === seat ? `won (+${s.scores[seat]})` : `${handPoints(s.hands[seat])} points in hand` }));
  s.result = { winners: ranking.filter((r) => r.place === 1 && !r.resigned).map((r) => r.seat), ranking, draw: false, reason: s.lastHand?.how ?? 'left' };
}

export function viewFor(s, seat) {
  return { ...s, seed: undefined, stock: undefined, stockLeft: s.stock.length,
    hands: s.hands.map((h, i) => (i === seat || s.phase === 'over' ? h : h.length)) };
}
