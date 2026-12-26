// Pachisi: a cross-and-circle race game for 2-4 players. Pure functions shared by the server and the browser.
//
// The shared track has 52 squares (0..51, clockwise). Seat i plays from quarter QUARTERS[players][i] (0 left, 1 top,
// 2 right, 3 bottom); its start square is 1 + 13 * quarter.
// A pawn's position is its progress along its own route: -1 in the yard, 0..50 on the track (0 = its start square),
// 51..55 up its home column, 56 = home (the centre).
// State: { players, quarter:[q], pawns:[[p,p,p,p]], turn, phase:'roll'|'move'|'over', die, sixes, moves, rolls,
//          maxRolls, last, skipped, resigned, seed, result }
// Actions: { type:'roll' }, { type:'move', pawn:0..3 }, { type:'resign' }.
import { newSeed, randInt } from '../_lib/rng.js';

export const TRACK = 52;
export const LAST_TRACK = 50;
export const HOME = 56;
export const QUARTERS = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] };
export const startSquare = (quarter) => 1 + 13 * quarter;
// Safe squares: every start square and the square eight further on.
export const SAFE = new Set([0, 1, 2, 3].flatMap((q) => [startSquare(q), (startSquare(q) + 8) % TRACK]));
export const PAWN_CHOICES = [2, 4];
export const MAX_ROLLS = 4000; // safety net; real games end long before this

export function createGame(players = 4, { pawns = 4, seed = newSeed() } = {}) {
  if (!QUARTERS[players]) throw new Error('Pachisi is for 2 to 4 players');
  const n = PAWN_CHOICES.includes(Number(pawns)) ? Number(pawns) : 4;
  return {
    players, quarter: QUARTERS[players].slice(), pawns: [...Array(players)].map(() => Array(n).fill(-1)),
    turn: 0, phase: 'roll', die: null, sixes: 0, moves: 0, rolls: 0, maxRolls: MAX_ROLLS, last: null, skipped: null,
    resigned: Array(players).fill(false), resignOrder: [], seed, result: null,
  };
}

// Track square (0..51) of a pawn at progress p, or null when it is in the yard, its home column or home.
export const squareOf = (s, seat, p) => (p >= 0 && p <= LAST_TRACK ? (startSquare(s.quarter[seat]) + p) % TRACK : null);

// Pawns of each seat on a track square.
export function occupants(s, sq) {
  const out = [];
  s.pawns.forEach((list, seat) => {
    if (s.resigned[seat]) return;
    list.forEach((p, i) => { if (squareOf(s, seat, p) === sq) out.push({ seat, pawn: i }); });
  });
  return out;
}

// A block: two or more pawns of one player on the same track square.
export function blockOwner(s, sq) {
  const per = {};
  for (const o of occupants(s, sq)) per[o.seat] = (per[o.seat] ?? 0) + 1;
  const k = Object.keys(per).find((seat) => per[seat] >= 2);
  return k === undefined ? null : Number(k);
}

// Where pawn i of seat would go with this die, or null if it can't move.
export function target(s, seat, i, die) {
  const p = s.pawns[seat][i];
  if (p === HOME) return null;
  if (p === -1) {
    if (die !== 6) return null;
    const sq = startSquare(s.quarter[seat]);
    const b = blockOwner(s, sq);
    return b !== null && b !== seat ? null : 0;
  }
  const t = p + die;
  if (t > HOME) return null; // home needs an exact roll
  // No one may pass a block (your own included), and no one may land on an opponent's block.
  for (let q = p + 1; q <= Math.min(t, LAST_TRACK); q++) {
    const b = blockOwner(s, squareOf(s, seat, q));
    if (b === null) continue;
    if (q < t || b !== seat) return null;
  }
  return t;
}

export function legalPawns(s, seat) {
  if (s.phase !== 'move' || s.turn !== seat) return [];
  return s.pawns[seat].map((_, i) => i).filter((i) => target(s, seat, i, s.die) !== null);
}

export function legalActions(s, seat) {
  if (s.phase === 'over' || s.turn !== seat) return [];
  if (s.phase === 'roll') return [{ type: 'roll' }];
  return legalPawns(s, seat).map((pawn) => ({ type: 'move', pawn }));
}

export const homeCount = (s, seat) => s.pawns[seat].filter((p) => p === HOME).length;
export const progress = (s, seat) => s.pawns[seat].reduce((a, p) => a + p + 1, 0); // 0 in the yard .. 57 home

const fail = (error) => ({ ok: false, error });
const active = (s) => [...Array(s.players).keys()].filter((i) => !s.resigned[i]);

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  if (!Number.isInteger(seat) || seat < 0 || seat >= state.players) return fail('You are not playing');
  if (action.type === 'resign') {
    if (state.resigned[seat]) return fail('You have already resigned');
    const s = structuredClone(state);
    s.resigned[seat] = true;
    s.resignOrder = [...(s.resignOrder ?? []), seat];
    s.moves++;
    s.last = { seat, type: 'resign' };
    if (active(s).length < 2) finish(s, 'resigned');
    else if (s.turn === seat) nextPlayer(s);
    return { ok: true, state: s };
  }
  if (seat !== state.turn) return fail('It is not your turn');
  if (action.type === 'roll') {
    if (state.phase !== 'roll') return fail('Move a pawn first');
    const s = structuredClone(state);
    const die = randInt(s, 6) + 1;
    s.moves++;
    s.rolls++;
    s.die = die;
    s.sixes = die === 6 ? s.sixes + 1 : 0;
    s.skipped = null;
    s.last = { seat, type: 'roll', die };
    if (s.sixes === 3) {
      s.skipped = { seat, die, why: 'three sixes' };
      nextPlayer(s);
    } else if (!legalPawns({ ...s, phase: 'move' }, seat).length) {
      s.skipped = { seat, die, why: 'no move' };
      if (die === 6) { s.phase = 'roll'; s.die = null; } else nextPlayer(s);
    } else s.phase = 'move';
    if (s.phase !== 'over' && s.rolls >= s.maxRolls) finish(s, 'limit');
    return { ok: true, state: s };
  }
  if (action.type !== 'move') return fail('Unknown action');
  if (state.phase !== 'move') return fail('Roll the die first');
  const i = action.pawn;
  if (!Number.isInteger(i) || i < 0 || i >= state.pawns[seat].length) return fail('No such pawn');
  const to = target(state, seat, i, state.die);
  if (to === null) return fail(state.pawns[seat][i] === -1 ? 'You need a 6 to bring a pawn out' : 'That pawn cannot move that far');
  const s = structuredClone(state);
  const from = s.pawns[seat][i];
  s.pawns[seat][i] = to;
  s.moves++;
  const captured = [];
  const sq = squareOf(s, seat, to);
  if (sq !== null && !SAFE.has(sq)) {
    const per = {};
    for (const o of occupants(s, sq)) if (o.seat !== seat) (per[o.seat] ??= []).push(o.pawn);
    for (const [k, list] of Object.entries(per)) if (list.length === 1) { s.pawns[k][list[0]] = -1; captured.push({ seat: Number(k), pawn: list[0] }); }
  }
  s.last = { seat, type: 'move', pawn: i, from, to, die: s.die, captured, entered: from === -1, home: to === HOME };
  s.skipped = null;
  if (homeCount(s, seat) === s.pawns[seat].length) { finish(s, 'home', seat); return { ok: true, state: s }; }
  if (s.die === 6) { s.phase = 'roll'; s.die = null; } else nextPlayer(s);
  return { ok: true, state: s };
}

function nextPlayer(s) {
  s.die = null;
  s.sixes = 0;
  s.phase = 'roll';
  let i = s.turn;
  for (let k = 0; k < s.players; k++) {
    i = (i + 1) % s.players;
    if (!s.resigned[i]) { s.turn = i; return; }
  }
}

function finish(s, reason, winner = null) {
  s.phase = 'over';
  s.turn = null;
  s.die = null;
  const seats = [...Array(s.players).keys()];
  // Winner, then pawns home, then total progress; resigned players last (the first to resign places lowest).
  const key = (i) => (s.resigned[i] ? [2, -(s.resignOrder ?? []).indexOf(i), 0] : i === winner ? [0, 0, 0] : [1, -homeCount(s, i), -progress(s, i)]);
  const cmp = (a, b) => { const x = key(a), y = key(b); for (let k = 0; k < 3; k++) if (x[k] !== y[k]) return x[k] - y[k]; return 0; };
  const order = seats.slice().sort((a, b) => cmp(a, b) || a - b);
  const n = s.pawns[0].length;
  const ranking = order.map((seat) => ({
    seat, place: 1 + order.filter((o) => cmp(o, seat) < 0).length, score: homeCount(s, seat), resigned: s.resigned[seat],
    detail: s.resigned[seat] ? 'resigned' : seat === winner ? `all ${n} pawns home` : `${homeCount(s, seat)} of ${n} home`,
  }));
  const winners = ranking.filter((r) => r.place === 1 && !r.resigned).map((r) => r.seat);
  s.result = { winners, ranking, draw: winners.length > 1, reason };
}

// Everything is public except the random seed.
export function viewFor(s) {
  const { seed, ...rest } = s;
  return rest;
}
