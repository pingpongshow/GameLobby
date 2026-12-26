// 75-ball Bingo for 1-8 players. Pure functions shared by the server and the browser.
//
// Cards are 5x5 (row-major, 25 numbers): column B 1-15, I 16-30, N 31-45 (free centre, stored as 0), G 46-60, O 61-75.
// Players take turns to call the next ball. With auto-daub on, every card is marked by the server and after each call
// everyone who has completed the pattern wins together. With auto-daub off, players daub their own cards (any time,
// called numbers only) and claim "bingo" themselves (any time); a valid claim ends the game, and everyone whose daubed
// card shows the pattern at that moment shares the win.
import { newSeed, shuffle } from '../_lib/rng.js';

export const LETTERS = 'BINGO';
export const letterOf = (n) => LETTERS[Math.floor((n - 1) / 15)];
export const FREE = 12;

// Index sets for every winning line (5 rows, 5 columns, 2 diagonals) and for a full house.
export const LINES = [
  ...[0, 1, 2, 3, 4].map((r) => [0, 1, 2, 3, 4].map((c) => r * 5 + c)),
  ...[0, 1, 2, 3, 4].map((c) => [0, 1, 2, 3, 4].map((r) => r * 5 + c)),
  [0, 6, 12, 18, 24], [4, 8, 12, 16, 20],
];
const FULL = [...Array(25).keys()];
export const patterns = (pattern) => (pattern === 'full' ? [FULL] : LINES);

export function newCard(s) {
  const cols = [0, 1, 2, 3, 4].map((c) => shuffle(s, Array.from({ length: 15 }, (_, i) => c * 15 + i + 1)).slice(0, 5));
  const card = [];
  for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) card.push(r === 2 && c === 2 ? 0 : cols[c][r]);
  return card;
}

// The first winning pattern on a card whose squares are all marked (marks: 25 booleans), or null.
export function winningLine(marks, pattern) {
  return patterns(pattern).find((p) => p.every((i) => marks[i])) ?? null;
}
// Fewest squares still needed for the pattern, counting only numbers called so far.
export function needed(card, calledSet, pattern) {
  return Math.min(...patterns(pattern).map((p) => p.filter((i) => card[i] !== 0 && !calledSet.has(card[i])).length));
}

export function createGame(players = 2, { cards = 1, pattern = 'line', autoDaub = true, seed = newSeed() } = {}) {
  if (players < 1 || players > 8) throw new Error('Bingo takes 1-8 players');
  const s = {
    players, cardsEach: cards === 2 ? 2 : 1, pattern: pattern === 'full' ? 'full' : 'line', autoDaub: !!autoDaub, seed,
    phase: 'play', turn: 0, deck: [], called: [], cards: [], daubs: [], resigned: Array(players).fill(false),
    winners: [], wins: [], moves: 0, last: null, result: null,
  };
  s.deck = shuffle(s, Array.from({ length: 75 }, (_, i) => i + 1));
  for (let p = 0; p < players; p++) {
    s.cards.push([]);
    s.daubs.push([]);
    for (let k = 0; k < s.cardsEach; k++) {
      s.cards[p].push(newCard(s));
      s.daubs[p].push(Array.from({ length: 25 }, (_, i) => i === FREE));
    }
  }
  return s;
}

const fail = (error) => ({ ok: false, error });
const nextSeat = (s, from) => { for (let k = 1; k <= s.players; k++) { const i = (from + k) % s.players; if (!s.resigned[i]) return i; } return from; };

// Called numbers on this seat's cards that it hasn't daubed: [{ card, nums }].
export function undaubed(s, seat, upTo = s.called.length) {
  const called = new Set(s.called.slice(0, upTo));
  return s.cards[seat].map((card, k) => ({ card: k, nums: card.filter((n, i) => n && called.has(n) && !s.daubs[seat][k][i]) }))
    .filter((x) => x.nums.length);
}
// This seat's first completed (daubed) pattern: { card, line } or null.
export function claimable(s, seat) {
  for (let k = 0; k < s.cards[seat].length; k++) {
    const line = winningLine(s.daubs[seat][k], s.pattern);
    if (line) return { card: k, line };
  }
  return null;
}

export function legalActions(s, seat) {
  if (s.phase === 'over' || s.resigned[seat]) return [];
  const out = [];
  if (s.turn === seat) out.push({ type: 'call' });
  if (!s.autoDaub) {
    for (const u of undaubed(s, seat)) out.push({ type: 'daub', card: u.card, nums: u.nums });
    if (claimable(s, seat)) out.push({ type: 'bingo' });
  }
  return out;
}

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  if (!Number.isInteger(seat) || seat < 0 || seat >= state.players) return fail('Not a player');
  const s = structuredClone(state);
  if (action.type === 'resign') {
    if (s.resigned[seat]) return fail('You have already left');
    s.resigned[seat] = true;
    s.moves++;
    s.last = { seat, type: 'resign' };
    const active = s.resigned.filter((r) => !r).length;
    if (active === 0 || (s.players > 1 && active === 1)) finish(s, [...Array(s.players).keys()].filter((p) => !s.resigned[p]));
    else if (s.turn === seat) s.turn = nextSeat(s, seat);
    return { ok: true, state: s };
  }
  if (s.resigned[seat]) return fail('You have left this game');
  switch (action.type) {
    case 'call': {
      if (seat !== s.turn) return fail('It is not your turn to call');
      const n = s.deck.shift();
      s.called.push(n);
      s.moves++;
      s.last = { seat, type: 'call', n };
      if (s.autoDaub) {
        for (let p = 0; p < s.players; p++) {
          if (s.resigned[p]) continue;
          s.cards[p].forEach((card, k) => { const i = card.indexOf(n); if (i >= 0) s.daubs[p][k][i] = true; });
        }
        const won = [...Array(s.players).keys()].filter((p) => !s.resigned[p] && claimable(s, p));
        if (won.length) { s.last.bingo = true; return { ok: true, state: finish(s, won) }; }
      }
      if (!s.deck.length) {
        // Every ball is out: everyone still playing has every number, so they share the win.
        s.last.allOut = true;
        return { ok: true, state: finish(s, [...Array(s.players).keys()].filter((p) => !s.resigned[p])) };
      }
      s.turn = nextSeat(s, seat);
      return { ok: true, state: s };
    }
    case 'daub': {
      if (s.autoDaub) return fail('Daubing is automatic at this table');
      const k = action.card ?? 0;
      if (!Number.isInteger(k) || k < 0 || k >= s.cards[seat].length) return fail('No such card');
      const nums = Array.isArray(action.nums) ? action.nums : [action.n];
      if (!nums.length) return fail('Nothing to daub');
      const card = s.cards[seat][k];
      for (const n of nums) {
        const i = Number.isInteger(n) && n > 0 ? card.indexOf(n) : -1;
        if (i < 0) return fail(`${n} is not on that card`);
        if (!s.called.includes(n)) return fail(`${n} hasn't been called`);
        if (s.daubs[seat][k][i]) return fail(`${n} is already daubed`);
        s.daubs[seat][k][i] = true;
      }
      s.moves++;
      s.last = { seat, type: 'daub', card: k, nums: nums.slice() };
      return { ok: true, state: s };
    }
    case 'bingo': {
      if (s.autoDaub) return fail('Bingo is called for you at this table');
      if (!claimable(s, seat)) return fail('No complete line on your card yet');
      s.moves++;
      s.last = { seat, type: 'bingo' };
      return { ok: true, state: finish(s, [...Array(s.players).keys()].filter((p) => !s.resigned[p] && claimable(s, p))) };
    }
    default: return fail('Unknown action');
  }
}

function finish(s, winners) {
  s.phase = 'over';
  s.turn = null;
  s.winners = winners.slice().sort((a, b) => a - b);
  s.wins = s.winners.map((p) => ({ seat: p, ...(claimable(s, p) ?? {}) }));
  const calledSet = new Set(s.called);
  const need = (p) => (s.resigned[p] ? 99 : s.winners.includes(p) ? -1 : Math.min(...s.cards[p].map((c) => needed(c, calledSet, s.pattern))));
  const seats = [...Array(s.players).keys()];
  const order = seats.sort((a, b) => need(a) - need(b) || a - b);
  const ranking = order.map((seat) => ({
    seat, place: 1 + order.filter((o) => need(o) < need(seat)).length, score: s.winners.includes(seat) ? 1 : 0, resigned: s.resigned[seat],
    detail: s.resigned[seat] ? 'left the game' : s.winners.includes(seat) ? 'Bingo!' : `${need(seat)} away`,
  }));
  s.result = { winners: s.winners.slice(), ranking };
  if (s.players === 1) s.result.title = s.resigned[0] ? 'Gave up' : `Bingo after ${s.called.length} calls`;
  else if (s.winners.length > 1) s.result.draw = s.winners.length === s.resigned.filter((r) => !r).length;
  return s;
}

// Everything is public in bingo except the order of the balls still to come (and the seed).
export const viewFor = (s) => ({ ...s, seed: undefined, deck: undefined, left: s.deck.length });
