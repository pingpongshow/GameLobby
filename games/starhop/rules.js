// Star Hop: a hop-and-race game on a six-pointed star of 121 holes. Pure functions shared by the server and the browser.
//
// Holes are cube coordinates (q, r, s) with q + r + s = 0: the 61-hole hexagon (every |coordinate| <= 4) plus six
// points of 10 holes. CELLS[i] = { q, r, x, y, point } where point is -1 for the hexagon or 0..5 (0 at the bottom,
// numbered clockwise on screen). The opposite of point k is (k + 3) % 6.
// board[i] is the seat whose marble sits in hole i, or -1.
// State: { players, home:[point], target:[point], board, turn, phase:'play'|'over', moves, turns, maxTurns,
//          last, passes, resigned, result }
// Action: { type: 'move', from, to } (the server works out the step or hop chain) or { type: 'resign' }.

export const MARBLES = 10;
export const SEAT_POINTS = { 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5] };
// 5 is not a standard count, but the lobby can seat 5, so it is supported: the sixth point stays empty.
export const PLAYER_COUNTS = [2, 3, 4, 5, 6];
export const ROUND_CHOICES = [30, 100, 150];
export const DEFAULT_ROUNDS = 150;
// A player still wins with opponents' marbles left in their target point, as long as this many holes there are theirs.
export const WIN_MIN_OWN = 8;

const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
const SQ3 = Math.sqrt(3);

const inStar = (q, r) => {
  const s = -q - r;
  return (q <= 4 && r <= 4 && s <= 4) || (q >= -4 && r >= -4 && s >= -4);
};

function build() {
  const raw = [];
  for (let r = -8; r <= 8; r++) for (let q = -8; q <= 8; q++) if (inStar(q, r)) raw.push({ q, r });
  // Point of a hole: which coordinate lies beyond 4 and in which direction.
  const pointKey = ({ q, r }) => {
    const s = -q - r;
    if (q > 4) return 'q+'; if (q < -4) return 'q-';
    if (r > 4) return 'r+'; if (r < -4) return 'r-';
    if (s > 4) return 's+'; if (s < -4) return 's-';
    return null;
  };
  const px = ({ q, r }) => ({ x: q + r / 2, y: (r * SQ3) / 2 });
  // Order the six points clockwise on screen (y grows downward), starting from the bottom.
  const keys = ['q+', 'q-', 'r+', 'r-', 's+', 's-'];
  const angle = {};
  for (const k of keys) {
    const cells = raw.filter((c) => pointKey(c) === k).map(px);
    const cx = cells.reduce((a, c) => a + c.x, 0), cy = cells.reduce((a, c) => a + c.y, 0);
    angle[k] = ((Math.atan2(cy, cx) * 180) / Math.PI - 90 + 720) % 360;
  }
  const order = keys.slice().sort((a, b) => angle[a] - angle[b]);
  const cells = raw.map((c) => { const k = pointKey(c); return { q: c.q, r: c.r, ...px(c), point: k ? order.indexOf(k) : -1 }; });
  const index = new Map(cells.map((c, i) => [`${c.q},${c.r}`, i]));
  const nbr = cells.map((c) => DIRS.map(([dq, dr]) => index.get(`${c.q + dq},${c.r + dr}`) ?? -1));
  const pointCells = [0, 1, 2, 3, 4, 5].map((k) => cells.map((c, i) => (c.point === k ? i : -1)).filter((i) => i >= 0));
  const hexDist = (a, b) => (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2;
  // Tip of each point: the hole furthest from the centre.
  const tips = pointCells.map((list) => list.reduce((best, i) => (hexDist(cells[i], { q: 0, r: 0 }) > hexDist(cells[best], { q: 0, r: 0 }) ? i : best)));
  const toTip = tips.map((t) => cells.map((c) => hexDist(c, cells[t])));
  const toPoint = pointCells.map((list) => cells.map((c) => Math.min(...list.map((j) => hexDist(c, cells[j])))));
  return { cells, nbr, pointCells, tips, toTip, toPoint };
}

const G = build();
export const CELLS = G.cells;
export const NEIGHBOURS = G.nbr;
export const POINT_CELLS = G.pointCells;
export const TIPS = G.tips;
export const TO_TIP = G.toTip;     // TO_TIP[point][cell]: steps from the cell to that point's tip
export const TO_POINT = G.toPoint; // TO_POINT[point][cell]: steps from the cell into that point (0 inside it)
export const opposite = (k) => (k + 3) % 6;

export function createGame(players = 2, { maxRounds = DEFAULT_ROUNDS } = {}) {
  if (!SEAT_POINTS[players]) throw new Error('Star Hop is for 2 to 6 players');
  const home = SEAT_POINTS[players].slice();
  const board = Array(CELLS.length).fill(-1);
  home.forEach((k, seat) => { for (const i of POINT_CELLS[k]) board[i] = seat; });
  const rounds = ROUND_CHOICES.includes(Number(maxRounds)) ? Number(maxRounds) : DEFAULT_ROUNDS;
  return {
    players, home, target: home.map(opposite), board, turn: 0, phase: 'play', moves: 0, turns: 0,
    maxRounds: rounds, maxTurns: rounds * players, last: null, passes: [], resigned: Array(players).fill(false), resignOrder: [], result: null,
  };
}

// May a marble of `seat` that started its move in `from` finish in hole `to`?
function mayEnd(s, seat, from, to) {
  const p = CELLS[to].point;
  if (CELLS[from].point === s.target[seat] && p !== s.target[seat]) return false; // once in, it stays in
  return p === -1 || p === s.home[seat] || p === s.target[seat];
}

// Every hole the marble in `from` can finish in, with the path that gets there: Map(to -> [from, ..., to]).
// A step goes to an adjacent empty hole; a hop jumps one adjacent marble (any colour) into the empty hole beyond,
// and hops may be chained, never landing twice in the same hole.
export function destinations(s, from) {
  const out = new Map();
  const seat = s.board[from];
  if (seat === undefined || seat < 0) return out;
  const board = s.board.slice();
  board[from] = -1;
  for (const n of NEIGHBOURS[from]) if (n >= 0 && board[n] === -1 && mayEnd(s, seat, from, n)) out.set(n, [from, n]);
  const seen = new Map([[from, [from]]]);
  const queue = [from];
  while (queue.length) {
    const c = queue.shift();
    for (let d = 0; d < 6; d++) {
      const over = NEIGHBOURS[c][d];
      if (over < 0 || board[over] === -1) continue;
      const land = NEIGHBOURS[over][d];
      if (land < 0 || board[land] !== -1 || seen.has(land)) continue;
      const path = [...seen.get(c), land];
      seen.set(land, path);
      queue.push(land);
      if (!out.has(land) && mayEnd(s, seat, from, land)) out.set(land, path);
    }
  }
  return out;
}

export function legalMoves(s, seat) {
  if (s.phase !== 'play' || s.turn !== seat) return [];
  const out = [];
  s.board.forEach((v, from) => {
    if (v !== seat) return;
    for (const [to, path] of destinations(s, from)) out.push({ from, to, path });
  });
  return out;
}

export function legalActions(s, seat) {
  return legalMoves(s, seat).map(({ from, to }) => ({ type: 'move', from, to }));
}

const hasMove = (s, seat) => s.board.some((v, from) => v === seat && destinations(s, from).size > 0);

export function inTarget(s, seat) {
  return POINT_CELLS[s.target[seat]].filter((i) => s.board[i] === seat).length;
}

// Holes still to travel: each marble's distance into the target point.
export function distanceLeft(s, seat) {
  let n = 0;
  s.board.forEach((v, i) => { if (v === seat) n += TO_POINT[s.target[seat]][i]; });
  return n;
}

// Filled the target: every hole occupied, and at least WIN_MIN_OWN of them (all 10 if no one else is there) are yours.
export function hasWon(s, seat) {
  const holes = POINT_CELLS[s.target[seat]];
  if (holes.some((i) => s.board[i] === -1)) return false;
  return inTarget(s, seat) >= WIN_MIN_OWN;
}

const fail = (error) => ({ ok: false, error });
const active = (s) => [...Array(s.players).keys()].filter((i) => !s.resigned[i]);

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  if (!Number.isInteger(seat) || seat < 0 || seat >= state.players) return fail('You are not playing');
  if (action.type === 'resign') {
    if (state.resigned[seat]) return fail('You have already resigned');
    const s = structuredClone(state);
    s.resigned[seat] = true;
    s.resignOrder = [...(s.resignOrder ?? []), seat];
    s.board = s.board.map((v) => (v === seat ? -1 : v)); // their marbles leave the board
    s.moves++;
    s.last = { seat, type: 'resign' };
    s.passes = [];
    if (active(s).length < 2) finish(s, 'resigned');
    else if (s.turn === seat) advance(s);
    return { ok: true, state: s };
  }
  if (action.type !== 'move') return fail('Unknown action');
  if (seat !== state.turn) return fail('It is not your turn');
  const { from, to } = action;
  if (!Number.isInteger(from) || !Number.isInteger(to) || !CELLS[from] || !CELLS[to]) return fail('No such hole');
  if (state.board[from] !== seat) return fail('That is not your marble');
  const path = destinations(state, from).get(to);
  if (!path) return fail('That marble cannot reach that hole');
  const s = structuredClone(state);
  s.board[from] = -1;
  s.board[to] = seat;
  s.moves++;
  s.turns++;
  s.last = { seat, type: 'move', from, to, path, hop: path.length > 2 || !NEIGHBOURS[from].includes(to) };
  s.passes = [];
  // Usually the mover; rarely a squatter shuffling inside its own start point completes someone else's target.
  for (let k = 0; k < s.players; k++) {
    const i = (seat + k) % s.players;
    if (!s.resigned[i] && hasWon(s, i)) { finish(s, 'filled', i); return { ok: true, state: s }; }
  }
  advance(s);
  return { ok: true, state: s };
}

// Next player who can move; players with no legal move are skipped (and noted in s.passes).
function advance(s) {
  if (s.turns >= s.maxTurns) return finish(s, 'limit');
  const order = active(s);
  let i = s.turn;
  for (let k = 0; k < s.players; k++) {
    i = (i + 1) % s.players;
    if (s.resigned[i]) continue;
    if (hasMove(s, i)) { s.turn = i; return; }
    s.passes.push(i);
    s.turns++;
    if (s.turns >= s.maxTurns) return finish(s, 'limit');
  }
  if (order.length) finish(s, 'stuck');
}

function finish(s, reason, winner = null) {
  s.phase = 'over';
  s.turn = null;
  const seats = [...Array(s.players).keys()];
  // Winner first, then by distance still to go (less is better), then marbles in the target; resigned players last (the first to resign places lowest).
  const key = (i) => (s.resigned[i] ? [2, -(s.resignOrder ?? []).indexOf(i), 0] : i === winner ? [0, 0, 0] : [1, distanceLeft(s, i), -inTarget(s, i)]);
  const cmp = (a, b) => { const x = key(a), y = key(b); for (let k = 0; k < 3; k++) if (x[k] !== y[k]) return x[k] - y[k]; return 0; };
  const order = seats.slice().sort((a, b) => cmp(a, b) || a - b);
  const ranking = order.map((seat) => ({
    seat, place: 1 + order.filter((o) => cmp(o, seat) < 0).length, score: s.resigned[seat] ? 0 : inTarget(s, seat), resigned: s.resigned[seat],
    detail: s.resigned[seat] ? 'resigned' : seat === winner ? 'filled the target point'
      : `${inTarget(s, seat)} of ${MARBLES} home, ${distanceLeft(s, seat)} to go`,
  }));
  const winners = ranking.filter((r) => r.place === 1 && !r.resigned).map((r) => r.seat);
  s.result = { winners, ranking, draw: winners.length > 1, reason };
}

// Everything in Star Hop is public.
export const viewFor = (s) => s;
