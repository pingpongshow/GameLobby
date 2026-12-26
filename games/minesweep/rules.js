// Mine Sweep: clear a minefield without touching a mine. Pure functions shared by the server and the browser.
//
// Solo (1 player): the mines are placed after your first reveal, never within one cell of it, so the first tap opens an area.
// Race (2-4 players): everyone gets the same field (from the seed, with no mine in the centre 3x3) on their own board, and the
// centre is opened for everyone at the start. First to clear every safe cell wins; a mine knocks you out; the rest rank by
// cells cleared.
//
// Cells on a board: HIDDEN (-1), FLAG (-2), BOOM (-3, the mine you hit), or 0..8 = revealed with that many mines around it.
// Actions: { type: 'reveal', r, c }, { type: 'flag', r, c } (toggles), { type: 'chord', r, c } (open around a number whose
// mines are all flagged), { type: 'think' } (a computer player's pause; does nothing), { type: 'ready' } (race only: the
// browser says a person sits here, so the seat is left out of the bots' turn rotation), { type: 'resign' }.
//
// Turn order: players act whenever they like, but the lobby only runs a computer player when currentSeat is its seat. So
// currentSeat rotates through the racing seats that have not said they are people ('ready', or by moving out of turn);
// a person-driven seat is never waited for. With no such seats left it is null.
import { newSeed, randInt } from '../_lib/rng.js';

export const HIDDEN = -1, FLAG = -2, BOOM = -3;
export const SIZES = {
  beginner: { rows: 9, cols: 9, mines: 10, label: 'Beginner 9×9, 10 mines' },
  intermediate: { rows: 16, cols: 16, mines: 40, label: 'Intermediate 16×16, 40 mines' },
  expert: { rows: 16, cols: 30, mines: 99, label: 'Expert 16×30, 99 mines' },
};

export function neighbours(rows, cols, i) {
  const r = Math.floor(i / cols), c = i % cols, out = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const y = r + dr, x = c + dc;
    if (y >= 0 && x >= 0 && y < rows && x < cols) out.push(y * cols + x);
  }
  return out;
}

// Mines at random from the seed, none on the 3x3 block around `safe`.
function layMines(s, safe) {
  const keep = new Set([safe, ...neighbours(s.rows, s.cols, safe)]);
  const pool = [];
  for (let i = 0; i < s.rows * s.cols; i++) if (!keep.has(i)) pool.push(i);
  const mine = Array(s.rows * s.cols).fill(0);
  for (let k = 0; k < s.mines; k++) {
    const j = k + randInt(s, pool.length - k);
    [pool[k], pool[j]] = [pool[j], pool[k]];
    mine[pool[k]] = 1;
  }
  s.layout = mine;
}

const countAround = (s, i) => neighbours(s.rows, s.cols, i).reduce((a, j) => a + s.layout[j], 0);
export const safeTotal = (s) => s.rows * s.cols - s.mines;

export function createGame(players = 1, options = {}, now = Date.now()) {
  if (!Number.isInteger(players) || players < 1 || players > 4) throw new Error('Mine Sweep is for 1 to 4 players');
  const size = SIZES[options.size] ? options.size : 'beginner';
  const { rows, cols, mines } = SIZES[size];
  const s = {
    players, size, rows, cols, mines, seed: options.seed ?? newSeed(), layout: null,
    boards: Array.from({ length: players }, () => Array(rows * cols).fill(HIDDEN)),
    revealed: Array(players).fill(0), status: Array(players).fill('racing'), // racing | won | out | resigned
    finishedAt: Array(players).fill(null), free: Array(players).fill(false), resigned: Array(players).fill(false),
    turn: 0, phase: 'play', moves: 0, last: null, result: null,
    startedAt: players > 1 ? now : null, endedAt: null,
  };
  if (players > 1) {
    const centre = Math.floor(rows / 2) * cols + Math.floor(cols / 2);
    layMines(s, centre);
    for (let p = 0; p < players; p++) open(s, p, centre);
  }
  return s;
}

// Reveal cell i on seat p's board (flood-filling zeros). Returns false if it was a mine.
function open(s, p, i) {
  const b = s.boards[p];
  if (s.layout[i]) { b[i] = BOOM; return false; }
  const stack = [i];
  while (stack.length) {
    const j = stack.pop();
    if (b[j] >= 0) continue;
    const n = countAround(s, j);
    b[j] = n; // a flagged safe cell opened by the flood loses its flag
    s.revealed[p]++;
    if (n === 0) for (const k of neighbours(s.rows, s.cols, j)) if (b[k] < 0) stack.push(k);
  }
  return true;
}

export const racing = (s, p) => s.status[p] === 'racing';
const eligible = (s, p) => racing(s, p) && !s.free[p];

// The seat the lobby should run next (see the header), or null.
export function currentSeat(s) {
  if (s.phase === 'over') return null;
  if (s.players === 1) return 0;
  for (let k = 0; k < s.players; k++) {
    const p = (s.turn + k) % s.players;
    if (eligible(s, p)) return p;
  }
  return null;
}

const fail = (error) => ({ ok: false, error });
const cellOf = (s, a) => {
  if (!Number.isInteger(a.r) || !Number.isInteger(a.c) || a.r < 0 || a.c < 0 || a.r >= s.rows || a.c >= s.cols) return null;
  return a.r * s.cols + a.c;
};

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

  const i = cellOf(s, action);
  if (i === null) return fail('Pick a cell on the board');
  const b = s.boards[seat];

  if (action.type === 'flag') {
    if (b[i] >= 0) return fail('That cell is already open');
    b[i] = b[i] === FLAG ? HIDDEN : FLAG;
    return done(s, seat, cur, { seat, type: 'flag', r: action.r, c: action.c, on: b[i] === FLAG }, now);
  }

  let targets;
  if (action.type === 'reveal') {
    if (b[i] === FLAG) return fail('That cell is flagged: remove the flag first');
    if (b[i] !== HIDDEN) return fail('That cell is already open');
    if (!s.layout) { layMines(s, i); s.startedAt = now; } // solo: the first reveal is always safe
    targets = [i];
  } else if (action.type === 'chord') {
    if (b[i] < 1) return fail('Chord on an open number');
    const around = neighbours(s.rows, s.cols, i);
    const flags = around.filter((j) => b[j] === FLAG).length;
    if (flags !== b[i]) return fail(`Flag exactly ${b[i]} mine${b[i] === 1 ? '' : 's'} around it first`);
    targets = around.filter((j) => b[j] === HIDDEN);
    if (!targets.length) return fail('Nothing left to open around it');
  } else return fail('Unknown action');

  const before = s.revealed[seat];
  let boom = null;
  for (const j of targets) if (b[j] === HIDDEN && !open(s, seat, j)) boom = boom ?? j;
  const last = { seat, type: action.type, r: action.r, c: action.c, opened: s.revealed[seat] - before };
  if (boom !== null) {
    s.status[seat] = 'out';
    s.finishedAt[seat] = now;
    last.boom = true;
  } else if (s.revealed[seat] === safeTotal(s)) {
    s.status[seat] = 'won';
    s.finishedAt[seat] = now;
    last.cleared = true;
  }
  return done(s, seat, cur, last, now);
}

// Bookkeeping after every applied action: move counter, rotation, end of game.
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
  const total = safeTotal(s);
  const took = (p) => clock((s.finishedAt[p] ?? s.endedAt) - (s.startedAt ?? s.endedAt));
  const rank = (p) => [s.status[p] === 'won' ? 1 : 0, s.status[p] === 'resigned' ? 0 : 1, s.revealed[p]];
  const better = (a, b) => { const x = rank(a), y = rank(b); for (let k = 0; k < 3; k++) if (x[k] !== y[k]) return x[k] > y[k]; return false; };
  const seats = [...Array(s.players).keys()];
  const detail = (p) => {
    if (s.status[p] === 'won') return `Cleared in ${took(p)}`;
    const cells = `${s.revealed[p]}/${total} cells`;
    if (s.status[p] === 'out') return `Hit a mine · ${cells}`;
    if (s.status[p] === 'resigned') return `Resigned · ${cells}`;
    return cells;
  };
  const ranking = seats.map((p) => ({ seat: p, place: 1 + seats.filter((q) => better(q, p)).length, score: s.revealed[p], detail: detail(p),
    resigned: s.status[p] === 'resigned' }))
    .sort((a, b) => a.place - b.place || a.seat - b.seat);
  const winners = seats.filter((p) => s.status[p] === 'won');
  const out = { winners, ranking };
  if (s.players === 1) {
    out.title = winners.length ? `Cleared in ${took(0)}!` : s.status[0] === 'out' ? `Boom! ${s.revealed[0]} of ${total} cells cleared`
      : `Given up: ${s.revealed[0]} of ${total} cells cleared`;
  } else if (!winners.length) out.title = 'Nobody cleared the field';
  return out;
}

// What a seat may see: its own board (only opened cells carry numbers), everyone's progress, never the mine layout while
// the game runs. Spectators (-1) see every board. Once the game is over the mines are shown.
export function viewFor(s, seat = -1) {
  const me = seat >= 0 && seat < s.players ? seat : -1;
  const over = s.phase === 'over';
  const last = s.last && (me < 0 || s.last.seat === me || over) ? s.last
    : s.last && { seat: s.last.seat, type: s.last.type, boom: s.last.boom, cleared: s.last.cleared };
  const v = {
    players: s.players, size: s.size, rows: s.rows, cols: s.cols, mines: s.mines, safeTotal: safeTotal(s),
    phase: s.phase, moves: s.moves, last, you: me, turn: currentSeat(s),
    startedAt: s.startedAt, endedAt: s.endedAt,
    progress: s.status.map((st, p) => ({ status: st, revealed: s.revealed[p], flags: s.boards[p].filter((x) => x === FLAG).length,
      free: s.free[p], finishedAt: s.finishedAt[p] })),
    resigned: s.status.map((st) => st !== 'racing'), // "no longer racing": the hub hides the Resign button
    cells: me >= 0 ? [...s.boards[me]] : null,
    boards: me < 0 || over ? s.boards.map((b) => [...b]) : null,
    result: s.result,
  };
  if (over && s.layout) v.mineCells = s.layout.flatMap((m, i) => (m ? [i] : []));
  return v;
}
