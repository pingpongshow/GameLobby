// Train Dominoes (hub and trains) for 2-8 players with a double-twelve (or double-nine) set.
// Pure functions shared by the server and the browser.
//
// Round 1 starts from the 12-12 in the hub, round 2 from the 11-11, and so on down to 0-0 (or just
// 3 rounds in a short game). Everyone builds a personal train out of the hub, and there is one public
// train. On your turn play one tile on your own train, the public train, or any train with a marker.
// If you can't, draw one tile and play it if you can; otherwise pass, and a marker goes on your train
// (anyone may play on it until you play on it again). A double must be satisfied: whoever plays it
// plays again, and the next tile anybody plays must go on that double. A player who can't satisfy it
// draws one, then passes and puts out a marker, and the next player must try. The round ends when
// someone plays their last tile, or when the boneyard is empty and nobody can play. Everyone scores
// the pips left in hand (the double blank counts 50). Lowest total after the last round wins.
import { newSeed } from '../_lib/rng.js';
import { shuffledSet, pips, isDouble, total, matches, otherEnd, isTile, tileId } from '../_lib/dominoes.js';

export const PUBLIC = 'public';
export const tilePoints = (t) => (t === '0-0' ? 50 : total(t));
export const handPoints = (h) => h.reduce((a, t) => a + tilePoints(t), 0);

// Tiles dealt to each player.
export function tilesEach(players, maxPip = 12) {
  if (maxPip === 12) return players <= 4 ? 15 : players <= 6 ? 12 : 10;
  return players <= 4 ? 10 : players <= 6 ? 8 : 6;
}

export function createGame(players = 4, { maxPip = 12, rounds = 0, seed = newSeed() } = {}) {
  if (players < 2 || players > 8) throw new Error('Train Dominoes takes 2-8 players');
  if (maxPip !== 12 && maxPip !== 9) throw new Error('Use a double-twelve or double-nine set');
  const total = rounds ? Math.min(rounds, maxPip + 1) : maxPip + 1;
  const s = { players, maxPip, rounds: total, round: 0, seed, phase: 'play', engine: maxPip, hands: [], boneyard: [],
    trains: [], pub: { tiles: [], open: true }, pending: null, turn: 0, drawn: false, passes: 0,
    scores: Array(players).fill(0), roundScores: [], moves: 0, last: null, lastRound: null,
    resigned: Array(players).fill(false), result: null };
  startRound(s);
  return s;
}

export const activeSeats = (s) => [...Array(s.players).keys()].filter((i) => !s.resigned[i]);
const nextSeat = (s, from) => { for (let k = 1; k <= s.players; k++) { const i = (from + k) % s.players; if (!s.resigned[i]) return i; } return from; };

function startRound(s) {
  s.round++;
  s.engine = s.maxPip - (s.round - 1);
  const set = shuffledSet(s, s.maxPip).filter((t) => t !== tileId(s.engine, s.engine));
  const n = tilesEach(activeSeats(s).length, s.maxPip);
  s.hands = Array.from({ length: s.players }, () => []);
  for (let r = 0; r < n; r++) for (const i of activeSeats(s)) s.hands[i].push(set.pop());
  s.boneyard = set;
  s.trains = Array.from({ length: s.players }, (_, i) => ({ tiles: [], open: !!s.resigned[i] }));
  s.pub = { tiles: [], open: true };
  s.pending = null;
  s.drawn = false;
  s.passes = 0;
  s.phase = 'play';
  const first = (s.round - 1) % s.players;
  s.turn = s.resigned[first] ? nextSeat(s, first) : first;
}

export const trainOf = (s, k) => (k === PUBLIC ? s.pub : s.trains[k]);
export const trainKeys = (s) => [...Array(s.players).keys(), PUBLIC];
export const endOf = (s, k) => { const t = trainOf(s, k); return t.tiles.length ? t.tiles.at(-1).b : s.engine; };

// May seat play on train k at all (ignoring which tiles fit)?
export function mayUse(s, seat, k) {
  if (s.pending != null) return k === s.pending;
  return k === PUBLIC || k === seat || !!s.trains[k]?.open;
}

// Every legal tile placement for seat: [{ tile, train }].
export function plays(s, seat) {
  if (s.phase !== 'play' || s.turn !== seat || !Array.isArray(s.hands[seat])) return [];
  const out = [];
  const keys = trainKeys(s).filter((k) => mayUse(s, seat, k));
  for (const tile of s.hands[seat]) for (const k of keys) if (matches(tile, endOf(s, k))) out.push({ tile, train: k });
  return out;
}

const boneyardCount = (s) => (Array.isArray(s.boneyard) ? s.boneyard.length : s.boneyardLeft ?? 0);
export const canDraw = (s, seat) => s.phase === 'play' && s.turn === seat && !s.drawn && boneyardCount(s) > 0 && !plays(s, seat).length;
export const canPass = (s, seat) => s.phase === 'play' && s.turn === seat && !plays(s, seat).length && (s.drawn || boneyardCount(s) === 0);

export function legalActions(s, seat) {
  const out = plays(s, seat).map((p) => ({ type: 'play', ...p }));
  if (canDraw(s, seat)) out.push({ type: 'draw' });
  if (canPass(s, seat)) out.push({ type: 'pass' });
  return out;
}

export const trainName = (k) => (k === PUBLIC ? 'the public train' : `train ${k + 1}`);
const fail = (error) => ({ ok: false, error });

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  if (!Number.isInteger(seat) || seat < 0 || seat >= state.players) return fail('You are not playing');
  const s = structuredClone(state);
  if (action.type === 'resign') {
    if (s.resigned[seat]) return fail('You have already left');
    s.resigned[seat] = true;
    s.boneyard.unshift(...s.hands[seat]); // their tiles go to the bottom of the boneyard
    s.hands[seat] = [];
    s.trains[seat].open = true;           // and anyone may play on their train
    s.moves++;
    s.passes = 0;
    s.last = { seat, type: 'resign' };
    if (activeSeats(s).length < 2) return { ok: true, state: (finish(s), s) };
    if (s.turn === seat) { s.turn = nextSeat(s, seat); s.drawn = false; }
    return { ok: true, state: s };
  }
  if (s.resigned[seat]) return fail('You have left this game');
  if (seat !== s.turn) return fail('It is not your turn');
  switch (action.type) {
    case 'play': {
      const t = action.tile, k = action.train;
      if (!isTile(t, s.maxPip) || !s.hands[seat].includes(t)) return fail('That tile is not in your hand');
      if (!(k === PUBLIC || (Number.isInteger(k) && k >= 0 && k < s.players))) return fail('Choose a train');
      if (!mayUse(s, seat, k)) {
        if (s.pending != null) return fail(`The double on ${s.pending === seat ? 'your train' : trainName(s.pending)} must be satisfied first`);
        return fail("You can't play on that train: it has no marker");
      }
      const end = endOf(s, k);
      if (!matches(t, end)) return fail(`That tile doesn't match the ${end} at the end of ${k === seat ? 'your train' : trainName(k)}`);
      s.hands[seat].splice(s.hands[seat].indexOf(t), 1);
      trainOf(s, k).tiles.push({ t, a: end, b: otherEnd(t, end), seat });
      if (k === seat) s.trains[seat].open = false;
      if (s.pending === k) s.pending = null;
      s.moves++;
      s.passes = 0;
      s.drawn = false;
      s.last = { seat, type: 'play', tile: t, train: k };
      if (!s.hands[seat].length) return { ok: true, state: (endRound(s, 'out', seat), s) };
      if (isDouble(t)) { s.pending = k; s.last.double = true; return { ok: true, state: s }; } // play again
      s.turn = nextSeat(s, seat);
      return { ok: true, state: s };
    }
    case 'draw': {
      if (plays(s, seat).length) return fail('You have a tile that fits: play it');
      if (s.drawn) return fail('You have already drawn this turn: pass');
      if (!s.boneyard.length) return fail('The boneyard is empty: pass');
      s.hands[seat].push(s.boneyard.pop());
      s.drawn = true;
      s.moves++;
      s.last = { seat, type: 'draw' };
      return { ok: true, state: s };
    }
    case 'pass': {
      if (plays(s, seat).length) return fail('You have a tile that fits: play it');
      if (!s.drawn && s.boneyard.length) return fail('Draw a tile before passing');
      const opened = !s.trains[seat].open;
      s.trains[seat].open = true;
      // A newly opened train gives the others something new, so count passes afresh.
      s.passes = opened ? 1 : s.passes + 1;
      s.moves++;
      s.drawn = false;
      s.last = { seat, type: 'pass', opened };
      if (!s.boneyard.length && s.passes >= activeSeats(s).length) return { ok: true, state: (endRound(s, 'blocked', null), s) };
      s.turn = nextSeat(s, seat);
      return { ok: true, state: s };
    }
    default: return fail('Unknown action');
  }
}

function endRound(s, how, out) {
  const pts = s.hands.map((h, i) => (s.resigned[i] ? 0 : handPoints(h)));
  pts.forEach((p, i) => { s.scores[i] += p; });
  s.roundScores.push(pts);
  s.lastRound = { round: s.round, engine: s.engine, how, out, points: pts, left: s.hands.map((h) => h.slice()) };
  if (s.round >= s.rounds) return finish(s);
  startRound(s);
}

function finish(s) {
  s.phase = 'over';
  s.turn = null;
  s.pending = null;
  const seats = [...Array(s.players).keys()];
  const key = (i) => (s.resigned[i] ? 1e9 : s.scores[i]); // lowest wins
  const order = seats.sort((a, b) => key(a) - key(b) || a - b);
  const ranking = order.map((seat) => ({ seat, place: 1 + order.filter((o) => key(o) < key(seat)).length, score: s.scores[seat], resigned: s.resigned[seat],
    detail: s.resigned[seat] ? 'left' : `${s.scores[seat]} points` }));
  const winners = ranking.filter((r) => r.place === 1 && !r.resigned).map((r) => r.seat);
  s.result = { winners, ranking, draw: winners.length > 1, reason: s.lastRound?.how ?? 'left' };
}

export function viewFor(s, seat) {
  const over = s.phase === 'over';
  return { ...s, seed: undefined, boneyard: undefined, boneyardLeft: s.boneyard.length,
    hands: s.hands.map((h, i) => (i === seat || over ? h.slice() : h.length)) };
}

export { pips };
