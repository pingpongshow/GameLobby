// Checkers (American / English draughts). Pure functions shared by server and browser.
//
// board: 64 numbers, index r*8+c, playable squares are those with (r+c) odd.
//   0 empty, 1 dark man, 2 dark king, 3 light man, 4 light king.
// Seat 0 plays dark, starts on rows 5-7, moves up (towards row 0) and moves first.
// Seat 1 plays light, starts on rows 0-2 and moves down.
// State: { board, turn, phase: 'play'|'over', moves, quiet, history, last, resigned, result }

export const N = 8;
export const DRAW_QUIET_PLIES = 80; // 40 moves by each side with no capture and no man moved
export const REPEAT_LIMIT = 3;

export const owner = (v) => (v === 1 || v === 2 ? 0 : v === 3 || v === 4 ? 1 : -1);
export const isKing = (v) => v === 2 || v === 4;
const FORWARD = [-1, 1]; // row direction for each seat's men
const CROWN_ROW = [0, 7];
const inside = (r, c) => r >= 0 && c >= 0 && r < N && c < N;
export const idx = (r, c) => r * N + c;

export function createGame(players = 2) {
  if (players !== 2) throw new Error('Checkers is a 2-player game');
  const board = Array(64).fill(0);
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    if ((r + c) % 2 === 0) continue;
    if (r <= 2) board[idx(r, c)] = 3;
    if (r >= 5) board[idx(r, c)] = 1;
  }
  const s = { board, turn: 0, phase: 'play', moves: 0, quiet: 0, history: {}, last: null, resigned: [false, false], result: null };
  s.history[posKey(s)] = 1;
  return s;
}

export const posKey = (s) => s.board.join('') + s.turn;

function dirsFor(v) {
  if (isKing(v)) return [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  const f = FORWARD[owner(v)];
  return [[f, -1], [f, 1]];
}

// All legal moves for `seat`: [{ path: [[r,c],...], captures: [[r,c],...], crown }].
// If any capture exists only captures are legal, and every capture runs until no
// further jump is possible (or the man is crowned, which ends the move).
export function legalMoves(board, seat) {
  const jumps = [];
  const steps = [];
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const v = board[idx(r, c)];
    if (owner(v) !== seat) continue;
    const b = board.slice();
    b[idx(r, c)] = 0; // the moving piece leaves its square (a king may jump back through it)
    collectJumps(b, v, seat, [[r, c]], [], jumps);
    for (const [dr, dc] of dirsFor(v)) {
      const nr = r + dr, nc = c + dc;
      if (inside(nr, nc) && board[idx(nr, nc)] === 0) {
        steps.push({ path: [[r, c], [nr, nc]], captures: [], crown: !isKing(v) && nr === CROWN_ROW[seat] });
      }
    }
  }
  return jumps.length ? jumps : steps;
}

function collectJumps(b, v, seat, path, caps, out) {
  const [r, c] = path[path.length - 1];
  let extended = false;
  for (const [dr, dc] of dirsFor(v)) {
    const mr = r + dr, mc = c + dc, lr = r + 2 * dr, lc = c + 2 * dc;
    if (!inside(lr, lc)) continue;
    const mid = b[idx(mr, mc)];
    if (owner(mid) !== 1 - seat) continue;
    if (caps.some(([a, d]) => a === mr && d === mc)) continue; // each piece is jumped once
    if (b[idx(lr, lc)] !== 0) continue;
    extended = true;
    const p2 = [...path, [lr, lc]];
    const c2 = [...caps, [mr, mc]];
    if (!isKing(v) && lr === CROWN_ROW[seat]) out.push({ path: p2, captures: c2, crown: true }); // crowning ends the move
    else collectJumps(b, v, seat, p2, c2, out);
  }
  if (!extended && caps.length) out.push({ path, captures: caps, crown: false });
}

export function legalActions(s, seat) {
  if (s.phase !== 'play' || s.turn !== seat) return [];
  return legalMoves(s.board, seat).map((m) => ({ type: 'move', path: m.path }));
}

const fail = (error) => ({ ok: false, error });
const samePath = (a, b) => a.length === b.length && a.every(([r, c], i) => b[i][0] === r && b[i][1] === c);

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
  const path = action.path;
  if (!Array.isArray(path) || path.length < 2 || !path.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isInteger))) {
    return fail('Bad move');
  }
  const moves = legalMoves(state.board, seat);
  const move = moves.find((m) => samePath(m.path, path));
  if (!move) {
    const [fr, fc] = path[0];
    if (!inside(fr, fc) || owner(state.board[idx(fr, fc)]) !== seat) return fail('Pick one of your own pieces');
    if (moves[0].captures.length) {
      const prefix = moves.some((m) => m.path.length > path.length && samePath(m.path.slice(0, path.length), path));
      return fail(prefix ? 'You must finish the jump: keep capturing while you can' : 'A capture is available, and capturing is compulsory');
    }
    return fail('That is not a legal move');
  }
  const s = structuredClone(state);
  play(s, move);
  return { ok: true, state: s };
}

// Apply a legal move and the end-of-game checks. Mutates s.
export function play(s, move) {
  const seat = s.turn;
  const [fr, fc] = move.path[0];
  const [tr, tc] = move.path[move.path.length - 1];
  const v = s.board[idx(fr, fc)];
  s.board[idx(fr, fc)] = 0;
  for (const [r, c] of move.captures) s.board[idx(r, c)] = 0;
  s.board[idx(tr, tc)] = move.crown ? (seat === 0 ? 2 : 4) : v;
  s.moves++;
  s.last = { seat, type: 'move', path: move.path, captures: move.captures, crown: move.crown };
  s.turn = 1 - seat;

  // Captures and man moves can't be undone, so they reset the draw counters.
  if (move.captures.length || !isKing(v)) { s.quiet = 0; s.history = {}; }
  else s.quiet++;
  const key = posKey(s);
  s.history[key] = (s.history[key] ?? 0) + 1;

  if (legalMoves(s.board, s.turn).length === 0) return finish(s, seat, 'no-moves');
  if (s.history[key] >= REPEAT_LIMIT) return finish(s, null, 'repetition');
  if (s.quiet >= DRAW_QUIET_PLIES) return finish(s, null, 'forty-moves');
}

export function count(board, seat) {
  let men = 0, kings = 0;
  for (const v of board) if (owner(v) === seat) isKing(v) ? kings++ : men++;
  return { men, kings, total: men + kings };
}

function finish(s, winner, reason) {
  s.phase = 'over';
  s.turn = null;
  const winners = winner === null ? [0, 1] : [winner];
  const ranking = [0, 1]
    .sort((a, b) => winners.includes(b) - winners.includes(a) || a - b)
    .map((seat) => {
      const k = count(s.board, seat);
      return {
        seat, place: winners.includes(seat) ? 1 : 2, score: k.total, resigned: s.resigned[seat],
        detail: s.resigned[seat] ? 'resigned' : `${k.men} ${k.men === 1 ? 'man' : 'men'}, ${k.kings} king${k.kings === 1 ? '' : 's'} left`,
      };
    });
  s.result = { winners, ranking, reason, draw: winner === null };
}
