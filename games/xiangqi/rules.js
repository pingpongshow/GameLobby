// Chinese Chess (xiangqi). Pure functions shared by the server, the bot and the browser.
//
// The board has 10 rows of 9 points: index = r * 9 + c. Row 0 is Black's back rank (top), row 9 is Red's (bottom).
// board[i]: 0 empty; Red pieces are positive, Black negative:
//   1 general, 2 advisor, 3 elephant, 4 horse, 5 chariot, 6 cannon, 7 soldier.
// Seat 0 plays Red (moves first), seat 1 plays Black.
// State: { board, turn, phase:'play'|'over', moves, quiet, history, check, last, opts, resigned, result }
//   quiet: half-moves (either player's) since the last capture.
//   history: { positionKey: times seen } since the last capture (bookkeeping; left out of views).
//   check: the side to move is in check.
//   opts: { drawMoves }: a draw after this many moves EACH (2 x drawMoves half-moves) with no capture.

export const ROWS = 10, COLS = 9, N = 90;
export const K = 1, A = 2, E = 3, H = 4, R = 5, C = 6, P = 7;
export const NAMES = ['', 'General', 'Advisor', 'Elephant', 'Horse', 'Chariot', 'Cannon', 'Soldier'];
export const DRAW_CHOICES = [20, 60, 100];
export const DEFAULTS = { drawMoves: 60 };
const fail = (error) => ({ ok: false, error });

const BACK = [R, H, E, A, K, A, E, H, R];
export function startBoard() {
  const b = Array(N).fill(0);
  BACK.forEach((t, c) => { b[c] = -t; b[90 - 9 + c] = t; });
  for (const c of [1, 7]) { b[2 * 9 + c] = -C; b[7 * 9 + c] = C; }
  for (const c of [0, 2, 4, 6, 8]) { b[3 * 9 + c] = -P; b[6 * 9 + c] = P; }
  return b;
}

export const sideOf = (seat) => (seat === 0 ? 1 : -1);
export const crossed = (side, r) => (side > 0 ? r <= 4 : r >= 5);
const ownHalf = (side, r) => (side > 0 ? r >= 5 : r <= 4);
const inPalace = (side, r, c) => r >= 0 && r < 10 && c >= 3 && c <= 5 && (side > 0 ? r >= 7 : r <= 2);
const onB = (r, c) => r >= 0 && r < ROWS && c >= 0 && c < COLS;

const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

// Pseudo-legal moves (ignoring checks) for `side`, pushed onto `out` as from * 90 + to.
// With capturesOnly, only moves that take a piece.
export function pseudoMoves(b, side, out = [], capturesOnly = false) {
  for (let sq = 0; sq < N; sq++) {
    const p = b[sq];
    if (p * side <= 0) continue;
    const r = (sq / 9) | 0, c = sq % 9;
    const add = (rr, cc) => {
      const to = rr * 9 + cc, v = b[to];
      if (v * side > 0) return;
      if (capturesOnly && !v) return;
      out.push(sq * 90 + to);
    };
    switch (p * side) {
      case K:
        for (const [dr, dc] of ORTH) if (inPalace(side, r + dr, c + dc)) add(r + dr, c + dc);
        break;
      case A:
        for (const [dr, dc] of DIAG) if (inPalace(side, r + dr, c + dc)) add(r + dr, c + dc);
        break;
      case E:
        for (const [dr, dc] of DIAG) {
          const rr = r + 2 * dr, cc = c + 2 * dc;
          if (onB(rr, cc) && ownHalf(side, rr) && !b[(r + dr) * 9 + c + dc]) add(rr, cc);
        }
        break;
      case H:
        for (const [dr, dc] of ORTH) {
          const lr = r + dr, lc = c + dc;
          if (!onB(lr, lc) || b[lr * 9 + lc]) continue; // blocked at the leg
          for (const s of [-1, 1]) {
            const rr = r + 2 * dr + (dr ? 0 : s), cc = c + 2 * dc + (dc ? 0 : s);
            if (onB(rr, cc)) add(rr, cc);
          }
        }
        break;
      case R:
        for (const [dr, dc] of ORTH) {
          let rr = r + dr, cc = c + dc;
          while (onB(rr, cc)) {
            const v = b[rr * 9 + cc];
            if (v) { if (v * side < 0) add(rr, cc); break; }
            if (!capturesOnly) add(rr, cc);
            rr += dr; cc += dc;
          }
        }
        break;
      case C:
        for (const [dr, dc] of ORTH) {
          let rr = r + dr, cc = c + dc;
          while (onB(rr, cc) && !b[rr * 9 + cc]) { if (!capturesOnly) add(rr, cc); rr += dr; cc += dc; }
          rr += dr; cc += dc; // jump the screen
          while (onB(rr, cc)) {
            const v = b[rr * 9 + cc];
            if (v) { if (v * side < 0) add(rr, cc); break; }
            rr += dr; cc += dc;
          }
        }
        break;
      case P: {
        const f = side > 0 ? -1 : 1;
        if (onB(r + f, c)) add(r + f, c);
        if (crossed(side, r)) { if (c > 0) add(r, c - 1); if (c < 8) add(r, c + 1); }
        break;
      }
    }
  }
  return out;
}

// Is point sq attacked by side `by`? Used for the generals only (advisors and elephants never reach the other palace).
// A general "attacks" along an open file, which is how the flying-general rule is enforced.
export function attacked(b, sq, by) {
  const r = (sq / 9) | 0, c = sq % 9;
  for (const [dr, dc] of ORTH) {
    let rr = r + dr, cc = c + dc, screens = 0;
    while (onB(rr, cc)) {
      const v = b[rr * 9 + cc];
      if (v) {
        if (screens === 0) {
          if (v === by * R || v === by * K) return true;
          screens = 1;
        } else {
          if (v === by * C) return true;
          break;
        }
      }
      rr += dr; cc += dc;
    }
  }
  // Horses: from h = sq + (dr, dc), the leg is the point next to h on the long side of the L.
  for (const [dr, dc] of [[-2, -1], [-2, 1], [2, -1], [2, 1], [-1, -2], [1, -2], [-1, 2], [1, 2]]) {
    const hr = r + dr, hc = c + dc;
    if (!onB(hr, hc) || b[hr * 9 + hc] !== by * H) continue;
    const lr = Math.abs(dr) === 2 ? hr - dr / 2 : hr, lc = Math.abs(dc) === 2 ? hc - dc / 2 : hc;
    if (!b[lr * 9 + lc]) return true;
  }
  // Soldiers: one step forward, or sideways once across the river.
  const f = by > 0 ? -1 : 1;
  if (onB(r - f, c) && b[(r - f) * 9 + c] === by * P) return true;
  if (crossed(by, r)) for (const cc of [c - 1, c + 1]) if (cc >= 0 && cc < 9 && b[r * 9 + cc] === by * P) return true;
  return false;
}

export const findGeneral = (b, side) => b.indexOf(side * K);
export function inCheck(b, side) {
  const g = findGeneral(b, side);
  return g >= 0 && attacked(b, g, -side);
}

// Legal moves for `side` as [from, to] pairs.
export function legalMoves(b, side) {
  const out = [];
  const work = Array.isArray(b) ? b.slice() : Array.from(b);
  for (const m of pseudoMoves(work, side)) {
    const from = (m / 90) | 0, to = m % 90;
    const cap = work[to];
    work[to] = work[from]; work[from] = 0;
    if (!inCheck(work, side)) out.push([from, to]);
    work[from] = work[to]; work[to] = cap;
  }
  return out;
}

export function legalActions(s, seat) {
  if (s.phase !== 'play' || s.turn !== seat) return [];
  return legalMoves(s.board, sideOf(seat)).map(([from, to]) => ({ type: 'move', from, to }));
}

// Position key: the board plus the side to move.
const CH = '0123456789abcdefghijklmnop';
export const posKey = (b, turn) => Array.from(b, (v) => CH[v + 7]).join('') + turn;

export function createGame(players = 2, options = {}) {
  if (players !== 2) throw new Error('Chinese Chess is a 2-player game');
  const drawMoves = DRAW_CHOICES.includes(options.drawMoves) ? options.drawMoves : DEFAULTS.drawMoves;
  const board = startBoard();
  return { board, turn: 0, phase: 'play', moves: 0, quiet: 0, history: { [posKey(board, 0)]: 1 }, check: false,
    last: null, opts: { drawMoves }, resigned: [false, false], result: null };
}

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
  if (action.type !== 'move') return fail('Unknown action');
  if (seat !== state.turn) return fail('It is not your turn');
  const { from, to } = action;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= N || to >= N) return fail('Bad point');
  const side = sideOf(seat);
  if (state.board[from] * side <= 0) return fail('That is not your piece');
  const pseudo = pseudoMoves(state.board, side);
  if (!pseudo.includes(from * 90 + to)) return fail(`The ${NAMES[Math.abs(state.board[from])].toLowerCase()} cannot move there`);
  if (!legalMoves(state.board, side).some(([f, t]) => f === from && t === to)) {
    return fail(inCheck(state.board, side) ? 'You must get out of check' : 'That would leave your general in check (or facing the other general)');
  }
  const s = structuredClone(state);
  const piece = s.board[from], captured = s.board[to];
  s.board[to] = piece;
  s.board[from] = 0;
  s.moves++;
  s.last = { seat, type: 'move', from, to, piece, captured: captured || 0 };
  const other = 1 - seat;
  s.turn = other;
  if (captured) { s.quiet = 0; s.history = {}; } else s.quiet++;
  const k = posKey(s.board, other);
  s.history[k] = (s.history[k] || 0) + 1;
  s.check = inCheck(s.board, -side);
  if (!legalMoves(s.board, -side).length) finish(s, [seat], s.check ? 'checkmate' : 'stalemate');
  else if (s.history[k] >= 3) finish(s, [0, 1], 'repetition');
  else if (s.quiet >= 2 * s.opts.drawMoves) finish(s, [0, 1], 'quiet');
  return { ok: true, state: s };
}

export const pieceCount = (b, seat) => b.reduce((a, v) => a + (v * sideOf(seat) > 0 ? 1 : 0), 0);

function finish(s, winners, reason) {
  s.phase = 'over';
  s.turn = null;
  const scores = [pieceCount(s.board, 0), pieceCount(s.board, 1)];
  const lost = { checkmate: 'checkmated', stalemate: 'no legal move', resigned: 'resigned' }[reason];
  const ranking = [0, 1]
    .sort((a, b) => (winners.includes(b) - winners.includes(a)) || a - b)
    .map((seat) => ({ seat, place: winners.includes(seat) ? 1 : 2, score: scores[seat], resigned: s.resigned[seat],
      detail: s.resigned[seat] ? 'resigned' : !winners.includes(seat) && lost ? lost
        : reason === 'checkmate' && winners.includes(seat) ? 'checkmate' : `${scores[seat]} pieces left` }));
  s.result = { scores, winners, ranking, reason, draw: winners.length === 2 };
}

// Nothing is hidden. The repetition table is bookkeeping and stays on the server, but positions already seen twice
// (one more makes a draw) are listed in `repeats`, so the board and the bot can see a repetition coming.
export function viewFor(s) {
  const { history, ...rest } = s;
  const v = structuredClone(rest);
  v.repeats = Object.keys(history || {}).filter((k) => history[k] >= 2);
  return v;
}
