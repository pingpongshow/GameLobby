// Roulette (single zero) for 1-6 players with play chips. Pure functions shared by the server and the browser.
//
// Each round, players place their bets in seat order and press Spin when done; once everyone is
// done the wheel spins and every bet is settled. After the chosen number of rounds, most chips wins.
// Bets: { kind: 'straight', n: 0..36 } pays 35:1; 'dozen' / 'column' with n 1..3 pay 2:1;
// 'red' 'black' 'odd' 'even' 'low' (1-18) 'high' (19-36) pay 1:1. Zero loses every outside bet.
import { newSeed, randInt } from '../_lib/rng.js';

export const MIN_CHIP = 5;
export const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const colorOf = (n) => (n === 0 ? 'green' : RED.has(n) ? 'red' : 'black');
// Order of the pockets around a single-zero wheel.
export const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];

const PAYS = { straight: 35, dozen: 2, column: 2, red: 1, black: 1, odd: 1, even: 1, low: 1, high: 1 };
export const payout = (kind) => PAYS[kind];

export function betWins(bet, n) {
  switch (bet.kind) {
    case 'straight': return n === bet.n;
    case 'dozen': return n >= 1 && Math.ceil(n / 12) === bet.n;
    case 'column': return n >= 1 && ((n - 1) % 3) + 1 === bet.n;
    case 'red': return RED.has(n);
    case 'black': return n >= 1 && !RED.has(n);
    case 'odd': return n >= 1 && n % 2 === 1;
    case 'even': return n >= 1 && n % 2 === 0;
    case 'low': return n >= 1 && n <= 18;
    case 'high': return n >= 19;
    default: return false;
  }
}

export function validBet(b) {
  if (!b || typeof b !== 'object' || !(b.kind in PAYS)) return null;
  if (b.kind === 'straight') return Number.isInteger(b.n) && b.n >= 0 && b.n <= 36 ? { kind: 'straight', n: b.n } : null;
  if (b.kind === 'dozen' || b.kind === 'column') return Number.isInteger(b.n) && b.n >= 1 && b.n <= 3 ? { kind: b.kind, n: b.n } : null;
  return { kind: b.kind };
}
export const betKey = (b) => (b.n === undefined ? b.kind : `${b.kind}:${b.n}`);

export function createGame(players = 1, { rounds = 10, chips = 1000, seed = newSeed() } = {}) {
  if (players < 1 || players > 6) throw new Error('Roulette takes 1-6 players');
  const s = {
    players, rounds, startChips: chips, chips: Array(players).fill(chips), seed,
    phase: 'bet', round: 0, turn: 0, bets: [], done: [],
    out: Array(players).fill(false), resigned: Array(players).fill(false),
    moves: 0, last: null, lastSpin: null, history: [], result: null,
  };
  startRound(s);
  return s;
}

function startRound(s) {
  s.round++;
  s.phase = 'bet';
  s.bets = Array.from({ length: s.players }, () => []);
  s.done = s.out.slice();
  s.turn = s.done.findIndex((d) => !d);
}

export function legalActions(s, seat) {
  if (s.phase !== 'bet' || s.turn !== seat) return [];
  return [{ type: 'spin' }, ...(s.chips[seat] >= MIN_CHIP ? [{ type: 'bet', bet: { kind: 'red' }, amount: MIN_CHIP }] : [])];
}

const fail = (error) => ({ ok: false, error });

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  const s = structuredClone(state);
  if (action.type === 'resign') {
    if (s.resigned[seat]) return fail('You have already left');
    s.resigned[seat] = true;
    s.out[seat] = true;
    // Chips on the layout come back; the player just leaves.
    s.chips[seat] += s.bets[seat].reduce((a, b) => a + b.amount, 0);
    s.bets[seat] = [];
    s.done[seat] = true;
    s.moves++;
    s.last = { seat, type: 'resign' };
    advance(s);
    return { ok: true, state: s };
  }
  if (seat !== s.turn) return fail('It is not your turn to bet');
  switch (action.type) {
    case 'bet': {
      const b = validBet(action.bet);
      if (!b) return fail('Unknown bet');
      const a = action.amount;
      if (!Number.isInteger(a) || a < MIN_CHIP || a % MIN_CHIP) return fail(`Chips come in steps of ${MIN_CHIP}`);
      if (a > s.chips[seat]) return fail('You do not have that many chips');
      s.chips[seat] -= a;
      const mine = s.bets[seat];
      const k = betKey(b);
      const have = mine.find((x) => betKey(x) === k);
      if (have) have.amount += a; else mine.push({ ...b, amount: a });
      s.moves++;
      s.last = { seat, type: 'bet', bet: b, amount: a };
      return { ok: true, state: s };
    }
    case 'clear': {
      s.chips[seat] += s.bets[seat].reduce((a, b) => a + b.amount, 0);
      s.bets[seat] = [];
      s.moves++;
      s.last = { seat, type: 'clear' };
      return { ok: true, state: s };
    }
    case 'spin':
      s.done[seat] = true;
      s.moves++;
      s.last = { seat, type: 'done' };
      advance(s);
      return { ok: true, state: s };
    default: return fail('Unknown action');
  }
}

function advance(s) {
  if (s.phase !== 'bet') return;
  const next = s.done.findIndex((d) => !d);
  if (next >= 0) { s.turn = next; return; }
  if (s.out.every(Boolean)) return finish(s);
  spin(s);
}

function spin(s) {
  const n = randInt(s, 37);
  const results = s.bets.map((bets, seat) => {
    let back = 0, staked = 0;
    const out = bets.map((b) => {
      const win = betWins(b, n);
      staked += b.amount;
      const paid = win ? b.amount * (PAYS[b.kind] + 1) : 0;
      back += paid;
      return { ...b, win, paid };
    });
    s.chips[seat] += back;
    return { seat, bets: out, staked, net: back - staked };
  });
  s.lastSpin = { round: s.round, number: n, color: colorOf(n), results };
  s.history = [n, ...s.history].slice(0, 12);
  for (let i = 0; i < s.players; i++) if (!s.out[i] && s.chips[i] < MIN_CHIP) s.out[i] = true;
  if (s.round >= s.rounds || s.out.every(Boolean)) return finish(s);
  startRound(s);
}

function finish(s) {
  s.phase = 'over';
  s.turn = null;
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

export const viewFor = (s) => ({ ...s, seed: undefined });
