// Backgammon (single game, no doubling cube). Pure functions shared by the server and the browser.
//
// pts[0..23] are the 24 points as signed counts: positive = seat 0's checkers, negative = seat 1's.
// Seat 0 moves from high to low index and bears off below point 0 (home = 0..5).
// Seat 1 moves from low to high index and bears off above point 23 (home = 18..23).
// A move is one checker by one die: { type: 'move', from: 0..23 | 'bar', to: 0..23 | 'off' }.
// State: { pts, bar:[n,n], off:[n,n], turn, dice (left to play), rolled, phase, moves, last, turnSteps,
//          passes, opening, seed, resigned, result }
import { newSeed, randInt } from '../_lib/rng.js';

export const CHECKERS = 15;
const sign = (seat) => (seat === 0 ? 1 : -1);
const mine = (seat, v) => (seat === 0 ? v > 0 : v < 0);
const theirs = (seat, v) => (seat === 0 ? v < 0 : v > 0);
const abs = Math.abs;

export function createGame(players = 2, { seed = newSeed() } = {}) {
  if (players !== 2) throw new Error('Backgammon is a 2-player game');
  const pts = Array(24).fill(0);
  pts[23] = 2; pts[12] = 5; pts[7] = 3; pts[5] = 5;
  pts[0] = -2; pts[11] = -5; pts[16] = -3; pts[18] = -5;
  const s = { pts, bar: [0, 0], off: [0, 0], turn: 0, dice: [], rolled: [], phase: 'play', moves: 0, last: null,
    turnSteps: [], prevSteps: [], passes: [], opening: null, seed, resigned: [false, false], result: null };
  // Opening roll: one die each, re-rolled on a tie; the higher die moves first with both dice.
  let a, b;
  do { a = randInt(s, 6) + 1; b = randInt(s, 6) + 1; } while (a === b);
  s.opening = [a, b];
  s.turn = a > b ? 0 : 1;
  s.rolled = [a, b];
  s.dice = [a, b];
  settleTurn(s);
  return s;
}

const posOf = (s) => ({ pts: s.pts, bar: s.bar, off: s.off });
const clonePos = (p) => ({ pts: p.pts.slice(), bar: p.bar.slice(), off: p.off.slice() });

export function allHome(p, seat) {
  if (p.bar[seat]) return false;
  for (let i = 0; i < 24; i++) {
    if (!mine(seat, p.pts[i])) continue;
    if (seat === 0 ? i > 5 : i < 18) return false;
  }
  return true;
}

// Single-checker moves available with one die (ignoring the use-both-dice rule).
export function stepsFor(p, seat, die) {
  const out = [];
  const open = (i) => !theirs(seat, p.pts[i]) || abs(p.pts[i]) === 1;
  if (p.bar[seat]) {
    const to = seat === 0 ? 24 - die : die - 1;
    if (open(to)) out.push({ from: 'bar', to, die });
    return out;
  }
  const home = allHome(p, seat);
  for (let i = 0; i < 24; i++) {
    if (!mine(seat, p.pts[i])) continue;
    const to = seat === 0 ? i - die : i + die;
    if (to >= 0 && to <= 23) { if (open(to)) out.push({ from: i, to, die }); continue; }
    if (!home) continue;
    const exact = seat === 0 ? to === -1 : to === 24;
    // Overshooting bears off only from the highest occupied point.
    const higher = seat === 0 ? p.pts.slice(i + 1, 6).some((v) => mine(0, v)) : p.pts.slice(18, i).some((v) => mine(1, v));
    if (exact || !higher) out.push({ from: i, to: 'off', die });
  }
  return out;
}

export function applyStep(p, seat, st) {
  const q = clonePos(p);
  if (st.from === 'bar') q.bar[seat]--; else q.pts[st.from] -= sign(seat);
  let hit = false;
  if (st.to === 'off') q.off[seat]++;
  else {
    if (theirs(seat, q.pts[st.to])) { q.pts[st.to] = 0; q.bar[1 - seat]++; hit = true; }
    q.pts[st.to] += sign(seat);
  }
  return { pos: q, hit };
}

const removeDie = (dice, d) => { const i = dice.indexOf(d); return dice.slice(0, i).concat(dice.slice(i + 1)); };
const keyOf = (p, dice) => p.pts.join(',') + '|' + p.bar + '|' + p.off + '|' + [...dice].sort().join('');

// Most dice that can be played from this position.
function maxDepth(p, seat, dice, memo = new Map()) {
  if (!dice.length || p.off[seat] === CHECKERS) return 0;
  const k = keyOf(p, dice);
  if (memo.has(k)) return memo.get(k);
  let best = 0;
  for (const d of new Set(dice)) {
    for (const st of stepsFor(p, seat, d)) {
      best = Math.max(best, 1 + maxDepth(applyStep(p, seat, st).pos, seat, removeDie(dice, d), memo));
      if (best === dice.length) break;
    }
    if (best === dice.length) break;
  }
  memo.set(k, best);
  return best;
}

// Legal single-checker moves now, honouring "use as many dice as possible" and
// "if only one die can be used, use the larger".
export function legalSteps(p, seat, dice) {
  if (!dice.length) return [];
  const memo = new Map();
  const want = maxDepth(p, seat, dice, memo);
  if (!want) return [];
  let out = [];
  for (const d of new Set(dice)) {
    for (const st of stepsFor(p, seat, d)) {
      if (1 + maxDepth(applyStep(p, seat, st).pos, seat, removeDie(dice, d), memo) === want) out.push(st);
    }
  }
  if (want === 1 && dice.length === 2 && dice[0] !== dice[1]) {
    const hi = Math.max(...dice);
    if (out.some((st) => st.die === hi)) out = out.filter((st) => st.die === hi);
  }
  return out;
}

export function legalActions(s, seat) {
  if (s.phase !== 'play' || s.turn !== seat) return [];
  return legalSteps(posOf(s), seat, s.dice).map(({ from, to }) => ({ type: 'move', from, to }));
}

export const pipCount = (p, seat) => {
  let n = p.bar[seat] * 25;
  for (let i = 0; i < 24; i++) if (mine(seat, p.pts[i])) n += abs(p.pts[i]) * (seat === 0 ? i + 1 : 24 - i);
  return n;
};

const fail = (error) => ({ ok: false, error });

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  if (action.type === 'resign') {
    const s = structuredClone(state);
    s.resigned[seat] = true;
    s.last = { seat, type: 'resign' };
    finish(s, 1 - seat, 'resigned');
    return { ok: true, state: s };
  }
  if (action.type !== 'move') return fail('Unknown action');
  if (seat !== state.turn) return fail('It is not your turn');
  const steps = legalSteps(posOf(state), seat, state.dice);
  // Several dice can make the same move (e.g. bearing off); use the smallest that works.
  const matches = steps.filter((st) => st.from === action.from && st.to === action.to).sort((a, b) => a.die - b.die);
  if (!matches.length) {
    if (state.bar[seat] && action.from !== 'bar') return fail('You must bring your checker in from the bar first');
    return fail('That move is not allowed with your dice');
  }
  const st = matches[0];
  const s = structuredClone(state);
  const { pos, hit } = applyStep(posOf(s), seat, st);
  Object.assign(s, pos);
  s.dice = removeDie(s.dice, st.die);
  s.moves++;
  s.last = { seat, type: 'move', from: st.from, to: st.to, die: st.die, hit };
  s.turnSteps.push(s.last);
  if (s.off[seat] === CHECKERS) { finish(s, seat, 'bore-off'); return { ok: true, state: s }; }
  if (!legalSteps(posOf(s), seat, s.dice).length) { s.dice = []; nextTurn(s); }
  return { ok: true, state: s };
}

// Hand the dice to the other player and roll for them.
function nextTurn(s) {
  s.prevTurn = { seat: s.turn, rolled: s.rolled };
  s.turn = 1 - s.turn;
  roll(s);
  s.prevSteps = s.turnSteps;
  s.turnSteps = [];
  s.passes = [];
  settleTurn(s);
}

function roll(s) {
  const a = randInt(s, 6) + 1, b = randInt(s, 6) + 1;
  s.rolled = [a, b];
  s.dice = a === b ? [a, a, a, a] : [a, b];
}

// A player who can't use their roll loses the turn; keep rolling until someone can move.
function settleTurn(s) {
  for (let guard = 0; guard < 100 && !legalSteps(posOf(s), s.turn, s.dice).length; guard++) {
    s.passes.push({ seat: s.turn, rolled: s.rolled });
    s.turn = 1 - s.turn;
    roll(s);
  }
}

function finish(s, winner, reason) {
  s.phase = 'over';
  const loser = 1 - winner;
  let kind = 'single', points = 1;
  if (reason !== 'resigned' && s.off[loser] === 0) {
    const inWinnersHome = s.pts.some((v, i) => mine(loser, v) && (winner === 0 ? i <= 5 : i >= 18));
    if (s.bar[loser] || inWinnersHome) { kind = 'backgammon'; points = 3; } else { kind = 'gammon'; points = 2; }
  }
  s.turn = null;
  s.dice = [];
  const label = { single: 'wins', gammon: 'wins a gammon (2 points)', backgammon: 'wins a backgammon (3 points)' };
  s.result = {
    winners: [winner], reason, kind, points, draw: false,
    ranking: [winner, loser].map((seat, i) => ({ seat, place: i + 1, score: i ? 0 : points, resigned: s.resigned[seat],
      detail: s.resigned[seat] ? 'resigned' : i ? `${s.off[seat]} borne off` : label[kind] })),
  };
}
