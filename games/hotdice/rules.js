// Hot Dice for 1-6 players: a push-your-luck game with six dice. Pure functions shared by the server and the browser.
//
// A turn: roll the dice, set aside at least one scoring die (every die set aside must score), then roll the rest
// again or bank the turn's points. A roll with nothing that scores is a bust and the turn's points are lost.
// When all six dice have been set aside (hot dice), the player may roll all six again.
// Scoring: single 1 = 100, single 5 = 50; three of a kind = face x 100 (three 1s = 1000); four, five and six of a
// kind are 2x, 4x and 8x the three-of-a-kind value; a 1-6 straight or three pairs (six dice) = 1500.
// Optionally a player must bank at least ENTRY points in one turn to get on the board.
// When someone banks to the target, every other player gets one last turn; the highest score wins.
import { newSeed, randInt } from '../_lib/rng.js';

export const ENTRY = 500;
const BIG = 1500;

const counts = (vals) => { const c = [0, 0, 0, 0, 0, 0, 0]; for (const v of vals) c[v]++; return c; };

// Points for a set of dice set aside together, or null if any die in it doesn't score.
export function scoreSet(vals) {
  if (!Array.isArray(vals) || !vals.length) return null;
  const c = counts(vals);
  if (vals.length === 6 && c.slice(1).every((n) => n === 1)) return BIG;      // straight
  if (vals.length === 6 && c.filter((n) => n === 2).length === 3) return BIG;  // three pairs
  let total = 0;
  for (let f = 1; f <= 6; f++) {
    const n = c[f];
    if (!n) continue;
    if (n >= 3) total += (f === 1 ? 1000 : f * 100) * 2 ** (n - 3);
    else if (f === 1) total += 100 * n;
    else if (f === 5) total += 50 * n;
    else return null;
  }
  return total;
}

// Every way to set aside scoring dice from a roll: [{ idx: [indices], vals, score }], one per distinct set of values.
export function keepOptions(dice) {
  const out = [], seen = new Set();
  for (let m = 1; m < 1 << dice.length; m++) {
    const idx = [];
    for (let i = 0; i < dice.length; i++) if (m & (1 << i)) idx.push(i);
    const vals = idx.map((i) => dice[i]);
    const key = vals.slice().sort().join('');
    if (seen.has(key)) continue;
    seen.add(key);
    const score = scoreSet(vals);
    if (score !== null) out.push({ idx, vals, score });
  }
  return out;
}

export const hasScore = (dice) => {
  const c = counts(dice);
  return c[1] > 0 || c[5] > 0 || c.some((n) => n >= 3) || scoreSet(dice) !== null;
};

export function createGame(players = 2, { target = 10000, entry = true, seed = newSeed() } = {}) {
  if (players < 1 || players > 6) throw new Error('Hot Dice takes 1-6 players');
  return {
    players, target, entry: entry ? ENTRY : 0, seed,
    phase: 'roll', turn: 0, scores: Array(players).fill(0), onBoard: Array(players).fill(!entry),
    turns: Array(players).fill(0), resigned: Array(players).fill(false),
    dice: [], kept: [], turnPts: 0, diceLeft: 6, hot: false, finalFrom: null,
    moves: 0, last: null, log: [], result: null,
  };
}

// May this seat bank the points it has this turn?
export const canBank = (s, seat) => s.phase === 'roll' && s.turn === seat && s.turnPts > 0 && (s.onBoard[seat] || s.turnPts >= s.entry);

export function legalActions(s, seat) {
  if (s.phase === 'over' || s.turn !== seat) return [];
  if (s.phase === 'keep') return keepOptions(s.dice).map((o) => ({ type: 'keep', dice: o.idx }));
  return [{ type: 'roll' }, ...(canBank(s, seat) ? [{ type: 'bank' }] : [])];
}

const fail = (error) => ({ ok: false, error });
const note = (s, e) => { s.log = [e, ...s.log].slice(0, 8); };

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
    note(s, s.last);
    const active = s.resigned.filter((r) => !r).length;
    if (active === 0 || (s.players > 1 && active === 1)) finish(s);
    else if (s.turn === seat) endTurn(s);
    return { ok: true, state: s };
  }
  if (s.resigned[seat]) return fail('You have left this game');
  if (seat !== s.turn) return fail('It is not your turn');
  switch (action.type) {
    case 'roll': {
      if (s.phase !== 'roll') return fail('Set aside at least one scoring die first');
      s.dice = Array.from({ length: s.diceLeft }, () => 1 + randInt(s, 6));
      s.hot = false;
      s.moves++;
      if (!hasScore(s.dice)) {
        s.last = { seat, type: 'bust', dice: s.dice.slice(), lost: s.turnPts };
        note(s, s.last);
        endTurn(s);
      } else {
        s.phase = 'keep';
        s.last = { seat, type: 'roll', dice: s.dice.slice() };
      }
      return { ok: true, state: s };
    }
    case 'keep': {
      if (s.phase !== 'keep') return fail('Roll the dice first');
      const idx = action.dice;
      if (!Array.isArray(idx) || !idx.length || idx.some((i) => !Number.isInteger(i) || i < 0 || i >= s.dice.length) || new Set(idx).size !== idx.length) {
        return fail('Choose which dice to set aside');
      }
      const vals = idx.map((i) => s.dice[i]);
      const score = scoreSet(vals);
      if (score === null) return fail('Every die you set aside must score');
      s.turnPts += score;
      s.kept.push(...vals);
      s.diceLeft -= vals.length;
      s.dice = s.dice.filter((_, i) => !idx.includes(i));
      if (s.diceLeft === 0) { s.diceLeft = 6; s.hot = true; s.kept = []; s.dice = []; }
      s.phase = 'roll';
      s.moves++;
      s.last = { seat, type: 'keep', dice: vals, score, hot: s.hot };
      return { ok: true, state: s };
    }
    case 'bank': {
      if (!canBank(s, seat)) {
        if (s.phase !== 'roll') return fail('Set aside at least one scoring die first');
        if (!s.turnPts) return fail('You have nothing to bank yet');
        return fail(`You need ${s.entry} in one turn to get on the board`);
      }
      s.scores[seat] += s.turnPts;
      s.onBoard[seat] = true;
      s.moves++;
      s.last = { seat, type: 'bank', points: s.turnPts, total: s.scores[seat] };
      note(s, s.last);
      if (s.scores[seat] >= s.target && s.finalFrom === null) { s.finalFrom = seat; s.last.reached = true; }
      endTurn(s);
      return { ok: true, state: s };
    }
    default: return fail('Unknown action');
  }
}

function endTurn(s) {
  s.turns[s.turn]++;
  s.turnPts = 0; s.diceLeft = 6; s.dice = []; s.kept = []; s.hot = false; s.phase = 'roll';
  // Walk round the table. Coming back to the player who reached the target ends the game:
  // everyone else has had their last turn (with one player, that is at once).
  for (let k = 1; k <= s.players; k++) {
    const i = (s.turn + k) % s.players;
    if (i === s.finalFrom) return finish(s);
    if (!s.resigned[i]) { s.turn = i; return; }
  }
  finish(s);
}

function finish(s) {
  s.phase = 'over';
  s.turn = null;
  const seats = [...Array(s.players).keys()];
  const key = (i) => (s.resigned[i] ? -1 : s.scores[i]);
  const best = Math.max(...seats.map(key));
  const winners = best < 0 ? [] : seats.filter((i) => key(i) === best);
  const order = seats.sort((a, b) => key(b) - key(a) || a - b);
  const ranking = order.map((seat) => ({
    seat, place: 1 + order.filter((o) => key(o) > key(seat)).length, score: s.scores[seat], resigned: s.resigned[seat],
    detail: s.resigned[seat] ? `left (${s.scores[seat]} points)` : `${s.scores[seat]} points in ${s.turns[seat]} turns`,
  }));
  s.result = { winners, ranking };
  if (s.players === 1) {
    s.result.title = s.resigned[0] ? `Gave up with ${s.scores[0]} points after ${s.turns[0]} turns`
      : `Reached ${s.target} in ${s.turns[0]} turns`;
  } else if (winners.length > 1) s.result.draw = winners.length === s.resigned.filter((r) => !r).length;
}

export const viewFor = (s) => ({ ...s, seed: undefined });
