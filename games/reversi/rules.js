// Reversi on an 8x8 board. Pure functions shared by the server and the browser.
//
// board[r*8+c]: 0 empty, 1 = seat 0 (Black, moves first), 2 = seat 1 (White).
// State: { board, turn, phase: 'play'|'over', moves, last, resigned, result }
// A player with no legal placement passes automatically; when neither can play the game ends.

export const N = 8;
export const idx = (r, c) => r * N + c;
const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const disc = (seat) => seat + 1;

export function createGame(players = 2) {
  if (players !== 2) throw new Error('Reversi is a 2-player game');
  const board = Array(N * N).fill(0);
  board[idx(3, 3)] = 2; board[idx(4, 4)] = 2;
  board[idx(3, 4)] = 1; board[idx(4, 3)] = 1;
  return { board, turn: 0, phase: 'play', moves: 0, last: null, resigned: [false, false], result: null };
}

// Discs flipped by placing at (r, c) for seat, or [] if the placement is illegal.
export function flipsFor(board, seat, r, c) {
  if (r < 0 || c < 0 || r >= N || c >= N || board[idx(r, c)] !== 0) return [];
  const me = disc(seat), them = disc(1 - seat);
  const out = [];
  for (const [dr, dc] of DIRS) {
    const line = [];
    let y = r + dr, x = c + dc;
    while (y >= 0 && x >= 0 && y < N && x < N && board[idx(y, x)] === them) { line.push([y, x]); y += dr; x += dc; }
    if (line.length && y >= 0 && x >= 0 && y < N && x < N && board[idx(y, x)] === me) out.push(...line);
  }
  return out;
}

export function legalMoves(board, seat) {
  const out = [];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (board[idx(r, c)] === 0 && flipsFor(board, seat, r, c).length) out.push([r, c]);
  return out;
}

export function legalActions(s, seat) {
  if (s.phase !== 'play' || s.turn !== seat) return [];
  return legalMoves(s.board, seat).map(([r, c]) => ({ type: 'place', r, c }));
}

export const count = (board, seat) => board.reduce((a, v) => a + (v === disc(seat) ? 1 : 0), 0);

const fail = (error) => ({ ok: false, error });

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  if (action.type === 'resign') {
    const s = structuredClone(state);
    s.resigned[seat] = true;
    s.last = { seat, type: 'resign' };
    finish(s, 'resigned');
    return { ok: true, state: s };
  }
  if (action.type !== 'place') return fail('Unknown action');
  if (seat !== state.turn) return fail('It is not your turn');
  const { r, c } = action;
  if (!Number.isInteger(r) || !Number.isInteger(c)) return fail('Bad square');
  const flips = flipsFor(state.board, seat, r, c);
  if (!flips.length) return fail('That square does not outflank any discs');
  const s = structuredClone(state);
  place(s, seat, r, c, flips);
  return { ok: true, state: s };
}

// Place, flip, and hand the turn on (passing when the opponent has no move). Mutates s.
export function place(s, seat, r, c, flips = flipsFor(s.board, seat, r, c)) {
  s.board[idx(r, c)] = disc(seat);
  for (const [y, x] of flips) s.board[idx(y, x)] = disc(seat);
  s.moves++;
  s.last = { seat, type: 'place', r, c, flips, passed: null };
  const other = 1 - seat;
  if (legalMoves(s.board, other).length) s.turn = other;
  else if (legalMoves(s.board, seat).length) { s.turn = seat; s.last.passed = other; }
  else finish(s, 'no-moves');
}

function finish(s, reason) {
  s.phase = 'over';
  s.turn = null;
  const scores = [count(s.board, 0), count(s.board, 1)];
  let winners;
  if (s.resigned[0] || s.resigned[1]) winners = [s.resigned[0] ? 1 : 0];
  else if (scores[0] === scores[1]) winners = [0, 1];
  else winners = [scores[0] > scores[1] ? 0 : 1];
  const ranking = [0, 1]
    .sort((a, b) => (winners.includes(b) - winners.includes(a)) || scores[b] - scores[a] || a - b)
    .map((seat) => ({ seat, place: winners.includes(seat) ? 1 : 2, score: scores[seat], resigned: s.resigned[seat],
      detail: s.resigned[seat] ? 'resigned' : `${scores[seat]} discs` }));
  s.result = { scores, winners, ranking, reason, draw: winners.length === 2 };
}
