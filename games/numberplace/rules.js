// Number Place: fill the 9x9 grid so every row, column and 3x3 box holds 1-9 once. Pure functions shared by the server
// and the browser.
//
// Puzzles come from the seed: a random full grid, then cells are taken away in symmetric pairs while the puzzle keeps
// exactly one solution (checked by a backtracking counter) and stays solvable by the techniques its level allows:
//   easy   - singles only (naked and hidden), about 36 givens;
//   medium - singles only, as few givens as that allows (usually 26-31);
//   hard   - needs more than singles: locked candidates (pointing / claiming) and naked or hidden pairs and triples.
//
// Solo (1 player) is a plain puzzle against the clock. Race (2-4 players): everyone gets the same puzzle on their own grid
// and the first correct full grid wins; the rest rank by cells correctly filled.
// Actions: { type: 'place', r, c, d }, { type: 'clear', r, c }, { type: 'think' } (a computer player's pause),
// { type: 'ready' } (race only: a person sits here, so leave the seat out of the bots' turn rotation), { type: 'resign' }.
// Turn order is as in Mine Sweep: currentSeat rotates through racing seats not known to be people; null when none.
// Pencil marks never reach the server: the browser keeps them.
import { newSeed, shuffle } from '../_lib/rng.js';

export const LEVELS = ['easy', 'medium', 'hard'];
export const ROW = (i) => Math.floor(i / 9), COL = (i) => i % 9, BOX = (i) => Math.floor(i / 27) * 3 + Math.floor((i % 9) / 3);
export const UNITS = [];
for (let k = 0; k < 9; k++) {
  UNITS.push([...Array(9).keys()].map((j) => k * 9 + j));
  UNITS.push([...Array(9).keys()].map((j) => j * 9 + k));
  UNITS.push([...Array(9).keys()].map((j) => (Math.floor(k / 3) * 3 + Math.floor(j / 3)) * 9 + (k % 3) * 3 + (j % 3)));
}
export const PEERS = [...Array(81).keys()].map((i) => {
  const set = new Set();
  for (let j = 0; j < 81; j++) if (j !== i && (ROW(j) === ROW(i) || COL(j) === COL(i) || BOX(j) === BOX(i))) set.add(j);
  return [...set];
});
const UNITS_OF = [...Array(81).keys()].map((i) => UNITS.filter((u) => u.includes(i)));
const ALL = 0x3fe; // bits 1..9
const bit = (d) => 1 << d;
const popcount = (m) => { let n = 0; while (m) { m &= m - 1; n++; } return n; };
const digitsOf = (m) => { const out = []; for (let d = 1; d <= 9; d++) if (m & bit(d)) out.push(d); return out; };

// Candidate masks for a grid of 0/1-9 (null if a placed digit clashes).
export function candidates(grid) {
  const cand = Array(81).fill(ALL);
  for (let i = 0; i < 81; i++) {
    if (!grid[i]) continue;
    cand[i] = 0;
  }
  for (let i = 0; i < 81; i++) {
    const d = grid[i];
    if (!d) continue;
    for (const j of PEERS[i]) {
      if (grid[j] === d) return null;
      cand[j] &= ~bit(d);
    }
  }
  return cand;
}

// Number of solutions, up to `limit`; `out` receives the first one found.
export function countSolutions(grid, limit = 2, out = null) {
  const g = [...grid];
  const cand = candidates(g);
  if (!cand) return 0;
  let count = 0;
  const rec = () => {
    let best = -1, bestN = 10;
    for (let i = 0; i < 81; i++) {
      if (g[i]) continue;
      // Recompute this cell's mask from peers (cheap with 20 peers).
      let m = ALL;
      for (const j of PEERS[i]) if (g[j]) m &= ~bit(g[j]);
      const n = popcount(m);
      if (n === 0) return false;
      if (n < bestN) { bestN = n; best = i; cand[i] = m; if (n === 1) break; } else cand[i] = m;
    }
    if (best < 0) { count++; if (out && count === 1) out.splice(0, 81, ...g); return count >= limit; }
    for (const d of digitsOf(cand[best])) {
      g[best] = d;
      if (rec()) return true;
    }
    g[best] = 0;
    return false;
  };
  rec();
  return count;
}

export function solve(grid) {
  const out = [];
  return countSolutions(grid, 1, out) ? out : null;
}

// A random complete grid from the seed.
function fullGrid(s) {
  const g = Array(81).fill(0);
  const rec = (i) => {
    if (i === 81) return true;
    let m = ALL;
    for (const j of PEERS[i]) if (g[j]) m &= ~bit(g[j]);
    for (const d of shuffle(s, digitsOf(m))) {
      g[i] = d;
      if (rec(i + 1)) return true;
    }
    g[i] = 0;
    return false;
  };
  rec(0);
  return g;
}

// Human-style solver. level 1: naked and hidden singles. level 2: also locked candidates and naked/hidden pairs and
// triples. Returns { solved, advanced (needed level 2), grid, steps: cells in the order they were found }.
export function logicSolve(grid, level = 2) {
  const g = [...grid];
  const cand = candidates(g);
  if (!cand) return { solved: false, advanced: false, grid: g, steps: [] };
  let advanced = false;
  const steps = [];
  const place = (i, d) => {
    g[i] = d; cand[i] = 0; steps.push(i);
    for (const j of PEERS[i]) cand[j] &= ~bit(d);
  };
  for (;;) {
    if (singles(g, cand, place)) continue;
    if (level < 2) break;
    if (eliminate(cand)) { advanced = true; continue; }
    break;
  }
  return { solved: g.every((x) => x), advanced, grid: g, steps };
}

// Place every single available now (one pass); true if anything was placed.
function singles(g, cand, place) {
  let any = false;
  for (let i = 0; i < 81; i++) {
    if (!g[i] && popcount(cand[i]) === 1) { place(i, digitsOf(cand[i])[0]); any = true; }
  }
  for (const u of UNITS) {
    for (let d = 1; d <= 9; d++) {
      let where = -1, n = 0, placed = false;
      for (const i of u) {
        if (g[i] === d) { placed = true; break; }
        if (!g[i] && cand[i] & bit(d)) { n++; where = i; }
      }
      if (!placed && n === 1) { place(where, d); any = true; }
    }
  }
  return any;
}

// The cells that are singles right now (for the bot and hints), as [{ i, d }].
export function singlesNow(grid, cand) {
  const out = new Map();
  for (let i = 0; i < 81; i++) if (!grid[i] && popcount(cand[i]) === 1) out.set(i, digitsOf(cand[i])[0]);
  for (const u of UNITS) for (let d = 1; d <= 9; d++) {
    const spots = u.filter((i) => !grid[i] && cand[i] & bit(d));
    if (spots.length === 1 && !u.some((i) => grid[i] === d)) out.set(spots[0], d);
  }
  return [...out].map(([i, d]) => ({ i, d }));
}

// One round of advanced eliminations; true if any candidate was removed.
export function eliminate(cand) {
  let changed = false;
  const drop = (i, mask) => { if (cand[i] & mask) { cand[i] &= ~mask; changed = true; } };
  // Locked candidates: a digit confined to one box-row/column (pointing) or one row/col within a box (claiming).
  for (const u of UNITS) {
    for (let d = 1; d <= 9; d++) {
      const spots = u.filter((i) => cand[i] & bit(d));
      if (spots.length < 2) continue;
      for (const v of UNITS_OF[spots[0]]) {
        if (v === u || !spots.every((i) => v.includes(i))) continue;
        for (const j of v) if (!u.includes(j)) drop(j, bit(d));
      }
    }
  }
  if (changed) return true;
  // Naked pairs/triples: k cells in a unit whose candidates together are k digits.
  for (const u of UNITS) {
    const open = u.filter((i) => cand[i]);
    for (const k of [2, 3]) {
      for (const combo of combos(open.filter((i) => popcount(cand[i]) <= k), k)) {
        const m = combo.reduce((a, i) => a | cand[i], 0);
        if (popcount(m) !== k) continue;
        for (const j of open) if (!combo.includes(j)) drop(j, m);
      }
    }
  }
  if (changed) return true;
  // Hidden pairs/triples: k digits that fit only in the same k cells of a unit.
  for (const u of UNITS) {
    const where = {};
    for (let d = 1; d <= 9; d++) where[d] = u.filter((i) => cand[i] & bit(d));
    const ds = Object.keys(where).map(Number).filter((d) => where[d].length >= 2 && where[d].length <= 3);
    for (const k of [2, 3]) {
      for (const combo of combos(ds, k)) {
        const cells = new Set(combo.flatMap((d) => where[d]));
        if (cells.size !== k) continue;
        const keep = combo.reduce((a, d) => a | bit(d), 0);
        for (const i of cells) drop(i, ~keep & ALL);
      }
    }
  }
  return changed;
}

function combos(arr, k, start = 0, pre = [], out = []) {
  if (pre.length === k) { out.push([...pre]); return out; }
  for (let i = start; i < arr.length; i++) { pre.push(arr[i]); combos(arr, k, i + 1, pre, out); pre.pop(); }
  return out;
}

const TARGET = { easy: 36, medium: 24, hard: 22 };

// Take cells away from a full grid, keeping one solution and the level's techniques enough.
function carve(s, solution, level) {
  const g = [...solution];
  const order = shuffle(s, [...Array(41).keys()]); // pairs (i, 80 - i); 40 is the centre
  let givens = 81;
  const tech = level === 'hard' ? 2 : 1;
  for (const i of order) {
    if (givens <= TARGET[level]) break;
    const j = 80 - i;
    const keep = [g[i], g[j]];
    g[i] = 0; g[j] = 0;
    const ok = countSolutions(g, 2) === 1 && logicSolve(g, tech).solved;
    if (ok) givens -= i === j ? 1 : 2;
    else { g[i] = keep[0]; g[j] = keep[1]; }
  }
  return g;
}

// A puzzle for the level: { givens, solution }. Hard keeps trying until a puzzle needs more than singles. About one try
// in eight does and a try takes about 3 ms, so it usually takes 10-50 ms. Tries are counted, not timed: a busy computer
// must not get an easier puzzle, and a seed must always give the same one. Running out of tries is all but impossible.
const HARD_TRIES = 250;
export function makePuzzle(s, level = 'easy') {
  for (let attempt = 1; ; attempt++) {
    const solution = fullGrid(s);
    const givens = carve(s, solution, level);
    if (level !== 'hard' || attempt >= HARD_TRIES || !logicSolve(givens, 1).solved) return { givens, solution };
  }
}

export function createGame(players = 1, options = {}, now = Date.now()) {
  if (!Number.isInteger(players) || players < 1 || players > 4) throw new Error('Number Place is for 1 to 4 players');
  const difficulty = LEVELS.includes(options.difficulty) ? options.difficulty : 'easy';
  const s = { seed: options.seed ?? newSeed() };
  const { givens, solution } = makePuzzle(s, difficulty);
  return {
    players, difficulty, check: !!options.check, seed: s.seed, givens, solution,
    grids: Array.from({ length: players }, () => Array(81).fill(0)),
    status: Array(players).fill('racing'), finishedAt: Array(players).fill(null), free: Array(players).fill(false),
    resigned: Array(players).fill(false), mistakes: Array(players).fill(0),
    turn: 0, phase: 'play', moves: 0, last: null, result: null, startedAt: now, endedAt: null,
  };
}

export const racing = (s, p) => s.status[p] === 'racing';
const eligible = (s, p) => racing(s, p) && !s.free[p];
export const toFill = (s) => s.givens.filter((x) => !x).length;
export const filled = (s, p) => s.grids[p].filter((x) => x).length;
export const correct = (s, p) => s.grids[p].reduce((a, x, i) => a + (x && x === s.solution[i] ? 1 : 0), 0);

export function currentSeat(s) {
  if (s.phase === 'over') return null;
  if (s.players === 1) return 0;
  for (let k = 0; k < s.players; k++) {
    const p = (s.turn + k) % s.players;
    if (eligible(s, p)) return p;
  }
  return null;
}

// Cells of `grid` (placed digits over `givens`) that clash with another digit in their row, column or box.
export function conflicts(givens, grid) {
  const all = givens.map((g, i) => g || grid[i] || 0);
  const out = new Set();
  for (let i = 0; i < 81; i++) {
    if (!all[i]) continue;
    for (const j of PEERS[i]) if (all[j] === all[i]) { out.add(i); break; }
  }
  return out;
}

const fail = (error) => ({ ok: false, error });

export function applyAction(state, seat, action, now = Date.now()) {
  if (state.phase === 'over') return fail('The game is over');
  if (!Number.isInteger(seat) || seat < 0 || seat >= state.players) return fail('Not a player');
  if (!action || typeof action !== 'object') return fail('Bad action');
  const s = structuredClone(state);
  const cur = currentSeat(s);

  if (action.type === 'resign') {
    if (!racing(s, seat)) return fail('You are no longer racing');
    s.status[seat] = 'resigned';
    s.resigned[seat] = true;
    s.finishedAt[seat] = now;
    return done(s, seat, cur, { seat, type: 'resign' }, now);
  }
  if (!racing(s, seat)) return fail(s.status[seat] === 'won' ? 'You have finished' : 'You are out of this game');
  if (action.type === 'think') return done(s, seat, cur, { seat, type: 'think' }, now);
  if (action.type === 'ready') {
    if (s.players === 1) return fail('Nothing to get ready for');
    if (s.free[seat]) return fail('Already ready');
    s.free[seat] = true;
    return done(s, seat, cur, { seat, type: 'ready' }, now);
  }
  if (action.type !== 'place' && action.type !== 'clear') return fail('Unknown action');
  const { r, c } = action;
  if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || c < 0 || r > 8 || c > 8) return fail('Pick a cell in the grid');
  const i = r * 9 + c;
  if (s.givens[i]) return fail('That number is part of the puzzle');
  const grid = s.grids[seat];
  if (action.type === 'clear') {
    if (!grid[i]) return fail('That cell is already empty');
    grid[i] = 0;
    return done(s, seat, cur, { seat, type: 'clear', r, c }, now);
  }
  const d = action.d;
  if (!Number.isInteger(d) || d < 1 || d > 9) return fail('Digits are 1 to 9');
  if (grid[i] === d) return fail('That digit is already there');
  grid[i] = d;
  if (d !== s.solution[i]) s.mistakes[seat]++;
  const last = { seat, type: 'place', r, c, d };
  if (grid.every((x, k) => s.givens[k] || x === s.solution[k])) {
    s.status[seat] = 'won';
    s.finishedAt[seat] = now;
    last.solved = true;
  }
  return done(s, seat, cur, last, now);
}

function done(s, seat, cur, last, now) {
  s.moves++;
  s.last = last;
  if (seat === cur) s.turn = (seat + 1) % s.players;
  else if (s.players > 1 && last.type !== 'resign' && last.type !== 'ready') s.free[seat] = true; // moved out of turn: a person
  if (s.status.includes('won') || !s.status.includes('racing')) {
    s.phase = 'over';
    s.endedAt = now;
    s.result = scoreGame(s);
  }
  return { ok: true, state: s };
}

export const clock = (ms) => {
  const t = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

export function scoreGame(s) {
  const total = toFill(s);
  const seats = [...Array(s.players).keys()];
  const took = (p) => clock((s.finishedAt[p] ?? s.endedAt) - s.startedAt);
  const key = (p) => [s.status[p] === 'won' ? 1 : 0, s.status[p] === 'resigned' ? 0 : 1, correct(s, p)];
  const better = (a, b) => { const x = key(a), y = key(b); for (let k = 0; k < 3; k++) if (x[k] !== y[k]) return x[k] > y[k]; return false; };
  const detail = (p) => {
    if (s.status[p] === 'won') return `Solved in ${took(p)}`;
    const cells = `${correct(s, p)}/${total} correct`;
    return s.status[p] === 'resigned' ? `Resigned · ${cells}` : cells;
  };
  const ranking = seats.map((p) => ({ seat: p, place: 1 + seats.filter((q) => better(q, p)).length, score: correct(s, p),
    detail: detail(p), resigned: s.status[p] === 'resigned' })).sort((a, b) => a.place - b.place || a.seat - b.seat);
  const winners = seats.filter((p) => s.status[p] === 'won');
  const out = { winners, ranking };
  if (s.players === 1) out.title = winners.length ? `Solved in ${took(0)}!` : `Given up: ${correct(s, 0)} of ${total} cells correct`;
  else if (!winners.length) out.title = 'Nobody finished the puzzle';
  return out;
}

// What a seat may see: the givens, its own digits (and, with "check mistakes", which of them are wrong), and everyone's
// progress as a count of filled cells. Never the solution or the seed. Spectators (-1) and everyone after the game see all
// grids.
export function viewFor(s, seat = -1) {
  const me = seat >= 0 && seat < s.players ? seat : -1;
  const over = s.phase === 'over';
  const last = s.last && (me < 0 || s.last.seat === me || over) ? s.last : s.last && { seat: s.last.seat, type: s.last.type, solved: s.last.solved };
  const v = {
    players: s.players, difficulty: s.difficulty, check: s.check, givens: [...s.givens], toFill: toFill(s),
    phase: s.phase, moves: s.moves, last, you: me, turn: currentSeat(s), startedAt: s.startedAt, endedAt: s.endedAt,
    progress: s.status.map((st, p) => ({ status: st, filled: filled(s, p), free: s.free[p], finishedAt: s.finishedAt[p],
      correct: over ? correct(s, p) : undefined })),
    resigned: s.status.map((st) => st !== 'racing'), // "no longer racing": the hub hides the Resign button
    grid: me >= 0 ? [...s.grids[me]] : null,
    grids: me < 0 || over ? s.grids.map((g) => [...g]) : null,
    result: s.result,
  };
  if (s.check && me >= 0) v.wrong = s.grids[me].flatMap((x, i) => (x && x !== s.solution[i] ? [i] : []));
  return v;
}
