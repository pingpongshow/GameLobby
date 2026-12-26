// Five in a Row. Pure functions shared by the server and the browser.
//
// board[r*size+c]: 0 empty, 1 = seat 0 (Black, moves first), 2 = seat 1 (White).
// State: { size, exact, board, turn, phase:'play'|'over', moves, last, line, resigned, result }
//   exact: only a line of exactly five wins (six or more does not).
//   line: the winning stones [[r,c],...] once the game is won.

export const SIZES = [15, 19];
export const SIZE = 15;
export const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];
const fail = (error) => ({ ok: false, error });

export function createGame(players = 2, options = {}) {
  if (players !== 2) throw new Error('Five in a Row is a 2-player game');
  const size = SIZES.includes(options.size) ? options.size : SIZE;
  return { size, exact: !!options.exact, board: Array(size * size).fill(0), turn: 0, phase: 'play', moves: 0,
    last: null, line: null, resigned: [false, false], result: null };
}

// The run of `v` stones through (r, c) along (dr, dc), as a list of points (includes (r, c)).
export function runThrough(board, size, r, c, dr, dc, v) {
  const out = [[r, c]];
  for (const s of [1, -1]) {
    let y = r + dr * s, x = c + dc * s;
    while (y >= 0 && x >= 0 && y < size && x < size && board[y * size + x] === v) {
      if (s > 0) out.push([y, x]); else out.unshift([y, x]);
      y += dr * s; x += dc * s;
    }
  }
  return out;
}

// The winning line made by the stone at (r, c), or null.
export function winningLine(board, size, r, c, exact) {
  const v = board[r * size + c];
  if (!v) return null;
  for (const [dr, dc] of DIRS) {
    const run = runThrough(board, size, r, c, dr, dc, v);
    if (exact ? run.length === 5 : run.length >= 5) return run;
  }
  return null;
}

export function legalActions(s, seat) {
  if (s.phase !== 'play' || s.turn !== seat) return [];
  const out = [];
  for (let i = 0; i < s.board.length; i++) if (!s.board[i]) out.push({ type: 'place', r: Math.floor(i / s.size), c: i % s.size });
  return out;
}

export const stones = (board, seat) => board.reduce((a, v) => a + (v === seat + 1 ? 1 : 0), 0);

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  if (seat !== 0 && seat !== 1) return fail('Not a player');
  if (action.type === 'resign') {
    const s = structuredClone(state);
    s.resigned[seat] = true;
    s.moves++;
    s.last = { seat, type: 'resign' };
    finish(s, [1 - seat], 'resigned');
    return { ok: true, state: s };
  }
  if (action.type !== 'place') return fail('Unknown action');
  if (seat !== state.turn) return fail('It is not your turn');
  const { r, c } = action;
  if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || c < 0 || r >= state.size || c >= state.size) return fail('Bad point');
  if (state.board[r * state.size + c]) return fail('That point is taken');
  const s = structuredClone(state);
  s.board[r * s.size + c] = seat + 1;
  s.moves++;
  s.last = { seat, type: 'place', r, c };
  const line = winningLine(s.board, s.size, r, c, s.exact);
  if (line) { s.line = line; finish(s, [seat], 'five'); }
  else if (s.board.every((v) => v)) finish(s, [0, 1], 'full');
  else s.turn = 1 - seat;
  return { ok: true, state: s };
}

function finish(s, winners, reason) {
  s.phase = 'over';
  s.turn = null;
  const scores = [stones(s.board, 0), stones(s.board, 1)];
  const ranking = [0, 1]
    .sort((a, b) => (winners.includes(b) - winners.includes(a)) || a - b)
    .map((seat) => ({ seat, place: winners.includes(seat) ? 1 : 2, score: winners.length === 1 && winners[0] === seat ? 1 : 0,
      resigned: s.resigned[seat],
      detail: s.resigned[seat] ? 'resigned' : reason === 'five' && winners[0] === seat ? 'five in a row' : `${scores[seat]} stones` }));
  s.result = { scores, winners, ranking, reason, draw: winners.length === 2 };
}

// Nothing is hidden in this game; every seat and spectators see the same.
export const viewFor = (s) => structuredClone(s);
