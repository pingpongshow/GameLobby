// Shut the Box for 1-4 players. Pure functions shared by the server and the browser.
//
// Each player in turn gets a fresh box of tiles 1-9 (or 1-12). Roll two dice and shut any set of open tiles that adds
// up to the roll. Once every tile from 7 up is shut, you may roll one die instead. When no set of open tiles matches
// the roll, the turn ends and scores the sum of the open tiles. Shutting every tile ("shutting the box") scores 0 and
// ends the round at once: anyone who hadn't played yet that round scores a full box. Lowest total after the chosen
// number of rounds wins; the first player rotates each round.
import { newSeed, randInt } from '../_lib/rng.js';

export const boxSum = (max) => (max * (max + 1)) / 2;
export const sum = (a) => a.reduce((x, y) => x + y, 0);
export const oneDieAllowed = (open) => open.every((t) => t <= 6);

// Every set of open tiles adding up to total, each sorted ascending, in lexicographic order.
export function combos(open, total) {
  const tiles = open.slice().sort((a, b) => a - b);
  const out = [];
  const walk = (i, left, pick) => {
    if (left === 0) { out.push(pick.slice()); return; }
    for (let j = i; j < tiles.length && tiles[j] <= left; j++) { pick.push(tiles[j]); walk(j + 1, left - tiles[j], pick); pick.pop(); }
  };
  walk(0, total, []);
  return out;
}

export function createGame(players = 2, { tiles = 9, rounds = 1, seed = newSeed() } = {}) {
  if (players < 1 || players > 4) throw new Error('Shut the Box takes 1-4 players');
  if (tiles !== 9 && tiles !== 12) throw new Error('Tiles must be 9 or 12');
  const s = {
    players, max: tiles, rounds, seed, round: 0, phase: 'roll', turn: 0,
    open: [], dice: [], scores: [], shutBy: [], totals: Array(players).fill(0), resigned: Array(players).fill(false),
    moves: 0, last: null, log: [], result: null,
  };
  startRound(s);
  return s;
}

const fail = (error) => ({ ok: false, error });
const note = (s, e) => { s.log = [e, ...s.log].slice(0, 8); };

// Seats in this round's playing order (the first player moves one seat on each round).
const roundOrder = (s) => [...Array(s.players).keys()].map((k) => (k + s.round - 1) % s.players);

function startRound(s) {
  s.round++;
  s.scores.push(Array(s.players).fill(null));
  s.shutBy.push(null);
  const first = roundOrder(s).find((i) => !s.resigned[i]);
  if (first === undefined) return finish(s);
  startTurn(s, first);
}

function startTurn(s, seat) {
  s.turn = seat;
  s.phase = 'roll';
  s.open = Array.from({ length: s.max }, (_, i) => i + 1);
  s.dice = [];
}

export function legalActions(s, seat) {
  if (s.phase === 'over' || s.turn !== seat) return [];
  if (s.phase === 'roll') return [{ type: 'roll', dice: 2 }, ...(oneDieAllowed(s.open) ? [{ type: 'roll', dice: 1 }] : [])];
  return combos(s.open, sum(s.dice)).map((tiles) => ({ type: 'shut', tiles }));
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
    note(s, s.last);
    const active = s.resigned.filter((r) => !r).length;
    if (active === 0 || (s.players > 1 && active === 1)) finish(s);
    else if (s.turn === seat) nextTurn(s);
    return { ok: true, state: s };
  }
  if (s.resigned[seat]) return fail('You have left this game');
  if (seat !== s.turn) return fail('It is not your turn');
  switch (action.type) {
    case 'roll': {
      if (s.phase !== 'roll') return fail('Shut tiles adding up to your roll first');
      const n = action.dice ?? 2;
      if (n !== 1 && n !== 2) return fail('Roll one or two dice');
      if (n === 1 && !oneDieAllowed(s.open)) return fail('You may roll one die only once every tile from 7 up is shut');
      s.dice = Array.from({ length: n }, () => 1 + randInt(s, 6));
      s.moves++;
      const total = sum(s.dice);
      if (!combos(s.open, total).length) {
        const score = sum(s.open);
        s.last = { seat, type: 'stuck', dice: s.dice.slice(), score, open: s.open.slice() };
        note(s, s.last);
        endTurn(s, score);
      } else {
        s.phase = 'shut';
        s.last = { seat, type: 'roll', dice: s.dice.slice() };
      }
      return { ok: true, state: s };
    }
    case 'shut': {
      if (s.phase !== 'shut') return fail('Roll the dice first');
      const t = action.tiles;
      if (!Array.isArray(t) || !t.length || new Set(t).size !== t.length || t.some((x) => !s.open.includes(x))) return fail('Choose open tiles');
      if (sum(t) !== sum(s.dice)) return fail(`The tiles must add up to ${sum(s.dice)}`);
      s.open = s.open.filter((x) => !t.includes(x));
      s.moves++;
      s.last = { seat, type: 'shut', tiles: t.slice().sort((a, b) => a - b), dice: s.dice.slice() };
      s.dice = [];
      s.phase = 'roll';
      if (!s.open.length) {
        s.last.shutBox = true;
        note(s, { seat, type: 'shutBox', round: s.round });
        s.shutBy[s.round - 1] = seat;
        // The round ends at once: anyone yet to play scores a full box.
        const row = s.scores[s.round - 1];
        row[seat] = 0;
        for (let i = 0; i < s.players; i++) if (row[i] === null && !s.resigned[i]) row[i] = boxSum(s.max);
        endRound(s);
      }
      return { ok: true, state: s };
    }
    default: return fail('Unknown action');
  }
}

function endTurn(s, score) {
  s.scores[s.round - 1][s.turn] = score;
  nextTurn(s);
}

function nextTurn(s) {
  const row = s.scores[s.round - 1];
  const next = roundOrder(s).find((i) => row[i] === null && !s.resigned[i] && i !== s.turn);
  if (next === undefined) return endRound(s);
  startTurn(s, next);
}

function endRound(s) {
  const row = s.scores[s.round - 1];
  for (let i = 0; i < s.players; i++) if (row[i] !== null) s.totals[i] += row[i];
  if (s.round >= s.rounds) return finish(s);
  startRound(s);
}

function finish(s) {
  s.phase = 'over';
  s.turn = null;
  s.dice = [];
  const seats = [...Array(s.players).keys()];
  const key = (i) => (s.resigned[i] ? Infinity : s.totals[i]);
  const active = seats.filter((i) => !s.resigned[i]);
  const best = Math.min(...active.map(key));
  const winners = active.filter((i) => key(i) === best);
  const order = seats.sort((a, b) => key(a) - key(b) || a - b);
  const shut = (i) => s.shutBy.filter((x) => x === i).length;
  const ranking = order.map((seat) => ({
    seat, place: 1 + order.filter((o) => key(o) < key(seat)).length, score: s.totals[seat], resigned: s.resigned[seat],
    detail: s.resigned[seat] ? 'left the game'
      : `${s.totals[seat]} left open${s.rounds > 1 ? ` (${s.scores.map((r) => r[seat] ?? '–').join(' + ')})` : ''}${shut(seat) ? ` · shut the box${shut(seat) > 1 ? ` ×${shut(seat)}` : ''}` : ''}`,
  }));
  s.result = { winners, ranking };
  if (s.players === 1) {
    s.result.title = s.resigned[0] ? 'Gave up' : s.totals[0] === 0 ? 'You shut the box!' : `Final score: ${s.totals[0]}`;
  } else if (winners.length > 1) s.result.draw = winners.length === active.length;
}

export const viewFor = (s) => ({ ...s, seed: undefined });
