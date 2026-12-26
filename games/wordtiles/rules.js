// Word Tiles. Pure functions shared by the server and the browser (no node-only imports here;
// the word list is loaded by dict.js on the server and handed in as a checker function).
//
// board[r*15+c]: '' empty, 'A'..'Z' a lettered tile, 'a'..'z' a blank tile played as that letter (worth 0).
// Racks hold 'A'..'Z' and '?' (blank).
// State: { players, length, board, bag, racks, scores, turn, phase:'play'|'over', moves, scoreless,
//          last, history, resigned, seed, result }
//   scoreless: consecutive scoreless turns (passes, exchanges, plays worth 0); 6 in a row ends the game.

import { newSeed, shuffle } from '../_lib/rng.js';

export const N = 15;
export const CENTRE = 7 * N + 7;
export const RACK = 7;
export const ALL_SEVEN_BONUS = 50;
export const SCORELESS_LIMIT = 6;

// Our own letter values and tile counts (98 letters + 2 blanks = 100; the short game uses 50).
export const VALUES = {
  A: 1, B: 4, C: 3, D: 2, E: 1, F: 4, G: 3, H: 3, I: 1, J: 8, K: 5, L: 1, M: 3,
  N: 1, O: 1, P: 3, Q: 9, R: 1, S: 1, T: 1, U: 2, V: 5, W: 4, X: 7, Y: 4, Z: 9, '?': 0,
};
export const COUNTS = {
  full: { A: 8, B: 2, C: 3, D: 4, E: 11, F: 2, G: 3, H: 3, I: 8, J: 1, K: 1, L: 5, M: 3,
    N: 6, O: 7, P: 2, Q: 1, R: 6, S: 5, T: 6, U: 4, V: 1, W: 2, X: 1, Y: 2, Z: 1, '?': 2 },
  short: { A: 4, B: 1, C: 1, D: 2, E: 6, F: 1, G: 2, H: 2, I: 4, J: 0, K: 1, L: 3, M: 1,
    N: 3, O: 4, P: 1, Q: 0, R: 3, S: 3, T: 3, U: 2, V: 0, W: 1, X: 0, Y: 1, Z: 0, '?': 1 },
};
export const LENGTHS = ['full', 'short'];

// Premium squares: our own pattern, the same in all eight symmetries of the board.
// Each entry is a representative square (r <= c <= 7) after folding the board onto its top-left corner.
export const PREMIUM_NAMES = { dl: '2× letter', tl: '3× letter', dw: '2× word', tw: '3× word' };
const PREMIUM_REPS = {
  tw: [[0, 4]],
  dw: [[2, 2], [5, 5], [3, 6], [7, 7]],
  tl: [[0, 0], [4, 4], [1, 7]],
  dl: [[6, 7], [1, 3], [2, 5], [4, 7]],
};
const fold = (x) => Math.min(x, N - 1 - x);
export const PREMIUM = (() => {
  const key = {};
  for (const [kind, reps] of Object.entries(PREMIUM_REPS)) for (const [a, b] of reps) key[`${a},${b}`] = kind;
  const out = [];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const [a, b] = [fold(r), fold(c)].sort((x, y) => x - y);
    out.push(key[`${a},${b}`] || '');
  }
  return out;
})();
export const LETTER_MULT = { dl: 2, tl: 3 };
export const WORD_MULT = { dw: 2, tw: 3 };

const fail = (error) => ({ ok: false, error });
const isUpper = (ch) => ch >= 'A' && ch <= 'Z';
export const tileValue = (ch) => (ch && isUpper(ch) ? VALUES[ch] : 0); // blanks (lowercase or '?') are 0
export const rackValue = (rack) => rack.reduce((a, t) => a + VALUES[t], 0);

// A word is good if it is in the list (which already holds plurals and verb forms).
export function isWordIn(has, word) {
  return has(word.toLowerCase());
}

let registeredChecker = null;
// dict.js registers the server's word checker here. Without one (the browser), words are not checked.
export function setWordChecker(fn) { registeredChecker = fn; }

export function makeBag(length, s) {
  const bag = [];
  for (const [l, n] of Object.entries(COUNTS[length] || COUNTS.full)) for (let i = 0; i < n; i++) bag.push(l);
  return shuffle(s, bag);
}

export function createGame(players = 2, options = {}) {
  if (!Number.isInteger(players) || players < 2 || players > 4) throw new Error('Word Tiles is for 2 to 4 players');
  const length = LENGTHS.includes(options.length) ? options.length : 'full';
  const s = { players, length, board: Array(N * N).fill(''), bag: [], racks: [], scores: Array(players).fill(0),
    turn: 0, phase: 'play', moves: 0, scoreless: 0, last: null, history: [], resigned: Array(players).fill(false),
    seed: options.seed ?? newSeed(), result: null };
  s.bag = makeBag(length, s);
  for (let i = 0; i < players; i++) s.racks.push(s.bag.splice(-RACK).reverse());
  return s;
}

export const activeSeats = (s) => [...Array(s.players).keys()].filter((i) => !s.resigned[i]);
const nextSeat = (s, from) => { for (let k = 1; k <= s.players; k++) { const i = (from + k) % s.players; if (!s.resigned[i]) return i; } return from; };
export const bagCount = (s) => (Array.isArray(s.bag) ? s.bag.length : s.bagCount);

// Works out what a set of new tiles [{r, c, letter, blank}] would make on `board`.
// Returns { ok:true, words:[{word, score, cells:[[r,c]...]}], score, main, dir } or { ok:false, error }.
// Checks placement only (line, gaps, connection, centre); words are checked by the caller.
export function analyzePlay(board, tiles) {
  if (!Array.isArray(tiles) || !tiles.length) return fail('Place at least one tile');
  if (tiles.length > RACK) return fail('Too many tiles');
  const nb = board.slice();
  const fresh = new Set();
  for (const t of tiles) {
    if (!t || !Number.isInteger(t.r) || !Number.isInteger(t.c) || t.r < 0 || t.c < 0 || t.r >= N || t.c >= N) return fail('Bad square');
    if (typeof t.letter !== 'string' || !/^[A-Z]$/.test(t.letter)) return fail('Bad letter');
    const i = t.r * N + t.c;
    if (board[i]) return fail('That square is taken');
    if (fresh.has(i)) return fail('Two tiles on one square');
    fresh.add(i);
    nb[i] = t.blank ? t.letter.toLowerCase() : t.letter;
  }
  const rows = new Set(tiles.map((t) => t.r)), cols = new Set(tiles.map((t) => t.c));
  if (rows.size > 1 && cols.size > 1) return fail('Tiles must be in one row or one column');
  const empty = board.every((x) => !x);
  if (empty && !fresh.has(CENTRE)) return fail('The first word must cover the centre square');
  if (empty && tiles.length < 2) return fail('A word needs at least two letters');
  // Direction of the main word: along the line of tiles; for one tile, across if it has a neighbour across.
  let dir;
  if (tiles.length > 1) dir = rows.size === 1 ? 'across' : 'down';
  else {
    const { r, c } = tiles[0];
    dir = (c > 0 && nb[r * N + c - 1]) || (c < N - 1 && nb[r * N + c + 1]) ? 'across' : 'down';
  }
  const [dr, dc] = dir === 'across' ? [0, 1] : [1, 0];
  const at = (r, c) => (r >= 0 && c >= 0 && r < N && c < N ? nb[r * N + c] : '');
  // No gaps along the line.
  const along = tiles.map((t) => (dir === 'across' ? t.c : t.r));
  const lo = Math.min(...along), hi = Math.max(...along);
  const fixed = dir === 'across' ? tiles[0].r : tiles[0].c;
  for (let k = lo; k <= hi; k++) {
    const [r, c] = dir === 'across' ? [fixed, k] : [k, fixed];
    if (!nb[r * N + c]) return fail('Tiles in a word must be next to each other, with no gaps');
  }
  // The word through (r, c) along (dr, dc).
  const wordAt = (r, c, dr, dc) => {
    while (at(r - dr, c - dc)) { r -= dr; c -= dc; }
    const cells = [];
    while (at(r, c)) { cells.push([r, c]); r += dr; c += dc; }
    return cells;
  };
  const scoreCells = (cells) => {
    let sum = 0, mult = 1;
    for (const [r, c] of cells) {
      const i = r * N + c;
      let v = tileValue(nb[i]);
      if (fresh.has(i)) { v *= LETTER_MULT[PREMIUM[i]] || 1; mult *= WORD_MULT[PREMIUM[i]] || 1; }
      sum += v;
    }
    return sum * mult;
  };
  const words = [];
  const add = (cells) => {
    if (cells.length < 2) return;
    words.push({ word: cells.map(([r, c]) => nb[r * N + c].toUpperCase()).join(''), score: scoreCells(cells), cells });
  };
  const main = wordAt(tiles[0].r, tiles[0].c, dr, dc);
  add(main);
  for (const t of tiles) add(wordAt(t.r, t.c, dc, dr));
  if (!words.length) return fail('A word needs at least two letters');
  if (!empty) {
    const touches = main.some(([r, c]) => !fresh.has(r * N + c)) || words.length > (main.length > 1 ? 1 : 0);
    if (!touches) return fail('Your word must join the tiles already on the board');
  }
  let score = words.reduce((a, w) => a + w.score, 0);
  const bonus = tiles.length === RACK ? ALL_SEVEN_BONUS : 0;
  score += bonus;
  return { ok: true, words, score, bonus, dir, main: main.length > 1 ? words[0].word : null };
}

// Takes `letters` out of `rack` (as a multiset); returns the rest or null if the rack lacks them.
export function removeFromRack(rack, letters) {
  const rest = rack.slice();
  for (const l of letters) {
    const k = rest.indexOf(l);
    if (k < 0) return null;
    rest.splice(k, 1);
  }
  return rest;
}

export function applyAction(state, seat, action, isWord = registeredChecker) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  if (!Number.isInteger(seat) || seat < 0 || seat >= state.players) return fail('You are not playing');
  if (state.resigned[seat]) return fail('You have left this game');
  if (action.type === 'resign') {
    const s = structuredClone(state);
    s.resigned[seat] = true;
    s.bag.push(...s.racks[seat]);
    shuffle(s, s.bag);
    s.racks[seat] = [];
    s.moves++;
    s.last = { seat, type: 'resign' };
    s.history.push({ seat, type: 'resign' });
    if (activeSeats(s).length < 2) finish(s, 'left');
    else if (s.turn === seat) s.turn = nextSeat(s, seat);
    return { ok: true, state: s };
  }
  if (seat !== state.turn) return fail('It is not your turn');
  const rack = state.racks[seat];
  switch (action.type) {
    case 'pass': {
      const s = structuredClone(state);
      s.moves++;
      s.last = { seat, type: 'pass' };
      s.history.push({ seat, type: 'pass' });
      return { ok: true, state: endTurn(s, seat, 0) };
    }
    case 'exchange': {
      const tiles = action.tiles;
      if (!Array.isArray(tiles) || !tiles.length || tiles.length > RACK) return fail('Choose the tiles to exchange');
      if (state.bag.length < RACK) return fail(`You can only exchange while at least ${RACK} tiles are left in the bag`);
      const rest = removeFromRack(rack, tiles);
      if (!rest) return fail('Those tiles are not on your rack');
      const s = structuredClone(state);
      const drawn = s.bag.splice(-tiles.length).reverse();
      s.bag.push(...tiles);
      shuffle(s, s.bag);
      s.racks[seat] = [...rest, ...drawn];
      s.moves++;
      s.last = { seat, type: 'exchange', count: tiles.length };
      s.history.push({ seat, type: 'exchange', count: tiles.length });
      return { ok: true, state: endTurn(s, seat, 0) };
    }
    case 'play': {
      const tiles = action.tiles;
      if (!Array.isArray(tiles)) return fail('Place at least one tile');
      const a = analyzePlay(state.board, tiles);
      if (!a.ok) return a;
      const rest = removeFromRack(rack, tiles.map((t) => (t.blank ? '?' : t.letter)));
      if (!rest) return fail('Those tiles are not on your rack');
      if (isWord) {
        const bad = [...new Set(a.words.map((w) => w.word).filter((w) => !isWord(w)))];
        if (bad.length) return fail(`Not in the word list: ${bad.join(', ')}`);
      }
      const s = structuredClone(state);
      for (const t of tiles) s.board[t.r * N + t.c] = t.blank ? t.letter.toLowerCase() : t.letter;
      const drawn = s.bag.splice(-Math.min(tiles.length, s.bag.length)).reverse();
      s.racks[seat] = [...rest, ...drawn];
      s.scores[seat] += a.score;
      s.moves++;
      const cells = tiles.map((t) => [t.r, t.c]);
      const words = a.words.map((w) => w.word);
      s.last = { seat, type: 'play', cells, words, score: a.score, bonus: a.bonus };
      s.history.push({ seat, type: 'play', words, score: a.score, bonus: a.bonus });
      if (!s.racks[seat].length && !s.bag.length) return { ok: true, state: (goOut(s, seat), s) };
      return { ok: true, state: endTurn(s, seat, a.score) };
    }
    default:
      return fail('Unknown action');
  }
}

function endTurn(s, seat, score) {
  s.scoreless = score > 0 ? 0 : s.scoreless + 1;
  if (s.scoreless >= SCORELESS_LIMIT) {
    s.final = { how: 'stuck', adjust: s.racks.map((r, i) => (s.resigned[i] ? 0 : -rackValue(r))) };
    s.final.adjust.forEach((d, i) => { s.scores[i] += d; });
    finish(s, 'stuck');
  } else s.turn = nextSeat(s, seat);
  return s;
}

// `seat` played out with the bag empty: they gain everyone else's rack values, the others lose their own.
function goOut(s, seat) {
  const adjust = s.racks.map((r, i) => (s.resigned[i] ? 0 : -rackValue(r)));
  adjust[seat] = -adjust.reduce((a, d) => a + d, 0);
  adjust.forEach((d, i) => { s.scores[i] += d; });
  s.final = { how: 'out', seat, adjust };
  finish(s, 'out');
}

function finish(s, reason) {
  s.phase = 'over';
  s.turn = null;
  const key = (i) => (s.resigned[i] ? -1e9 + s.scores[i] : s.scores[i]);
  const order = [...Array(s.players).keys()].sort((a, b) => key(b) - key(a) || a - b);
  const ranking = order.map((seat) => ({ seat, place: 1 + order.filter((o) => key(o) > key(seat)).length,
    score: s.scores[seat], resigned: s.resigned[seat],
    detail: s.resigned[seat] ? 'left' : `${s.scores[seat]} point${Math.abs(s.scores[seat]) === 1 ? '' : 's'}${s.final?.how === 'out' && s.final.seat === seat ? ', went out' : ''}` }));
  const winners = ranking.filter((r) => r.place === 1 && !r.resigned).map((r) => r.seat);
  s.result = { winners, ranking, reason, draw: winners.length > 1 };
}

// What `seat` may see: never the bag order, the seed or other players' racks (counts only) while the game runs.
export function viewFor(s, seat) {
  const over = s.phase === 'over';
  const v = structuredClone({ ...s, seed: undefined, bag: undefined });
  delete v.seed;
  delete v.bag;
  v.bagCount = s.bag.length;
  v.racks = s.racks.map((r, i) => (i === seat || over ? r.slice() : r.length));
  return v;
}
