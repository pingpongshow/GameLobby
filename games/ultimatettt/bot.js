// Nine-Board Noughts and Crosses computer player: Monte Carlo tree search.
//
// Each iteration walks down the tree by UCB1, adds one new position, then plays the game out at random (taking a move
// that wins the whole game whenever one turns up) and backs the result up the path. Normal searches for 300 ms and
// plays the most-visited move; Easy runs only a couple of hundred iterations and sometimes plays a random move.
import { LINES } from './rules.js';

const BUDGET_MS = 300;
const EASY_ITERS = 200;
const C_UCT = 1.2;

// Fast game core on typed arrays.
function lineIn(get) {
  for (const l of LINES) {
    const v = get(l[0]);
    if (v && v !== 3 && v === get(l[1]) && v === get(l[2])) return v;
  }
  return 0;
}

class Pos {
  constructor(board, boards, forced, toMove, countBoards) {
    this.board = board; this.boards = boards; this.forced = forced; this.toMove = toMove; // toMove: 1 or 2
    this.countBoards = countBoards; this.winner = -1; // -1 running, 0 draw, 1/2
  }
  clone() {
    const p = new Pos(this.board.slice(), this.boards.slice(), this.forced, this.toMove, this.countBoards);
    p.winner = this.winner;
    return p;
  }
  moves() {
    const out = [];
    if (this.forced >= 0 && this.boards[this.forced] === 0) {
      const o = this.forced * 9;
      for (let c = 0; c < 9; c++) if (!this.board[o + c]) out.push(o + c);
      return out;
    }
    for (let b = 0; b < 9; b++) {
      if (this.boards[b]) continue;
      for (let c = 0; c < 9; c++) if (!this.board[b * 9 + c]) out.push(b * 9 + c);
    }
    return out;
  }
  play(i) {
    const v = this.toMove, b = (i / 9) | 0, c = i % 9;
    this.board[i] = v;
    const bd = this.board, o = b * 9;
    let st = lineIn((k) => bd[o + k]);
    if (!st) { st = 3; for (let k = 0; k < 9; k++) if (!bd[o + k]) { st = 0; break; } }
    this.boards[b] = st;
    if (st === v) {
      const w = lineIn((k) => this.boards[k]);
      if (w) { this.winner = w; return; }
    }
    if (st) {
      let any = false;
      for (let k = 0; k < 9; k++) if (!this.boards[k]) { any = true; break; }
      if (!any) {
        let x = 0, y = 0;
        for (let k = 0; k < 9; k++) { if (this.boards[k] === 1) x++; else if (this.boards[k] === 2) y++; }
        this.winner = this.countBoards && x !== y ? (x > y ? 1 : 2) : 0;
        return;
      }
    }
    this.forced = this.boards[c] === 0 ? c : -1;
    this.toMove = 3 - v;
  }
  // Would playing i win the whole game for the side to move?
  winsGame(i) {
    const v = this.toMove, b = (i / 9) | 0, o = b * 9;
    const bd = this.board;
    bd[i] = v;
    const smallWin = lineIn((k) => bd[o + k]) === v;
    bd[i] = 0;
    if (!smallWin) return false;
    const prev = this.boards[b];
    this.boards[b] = v;
    const w = lineIn((k) => this.boards[k]) === v;
    this.boards[b] = prev;
    return w;
  }
}

function fromState(s) {
  return new Pos(Int8Array.from(s.board), Int8Array.from(s.boards), s.forced, s.turn + 1, !!s.countBoards);
}

function rollout(p, rnd) {
  while (p.winner < 0) {
    const ms = p.moves();
    let pick = -1;
    // Take a game-winning move if a quick look finds one.
    for (let k = 0; k < ms.length && k < 12; k++) {
      const m = ms[(k * 7) % ms.length];
      if (p.winsGame(m)) { pick = m; break; }
    }
    if (pick < 0) pick = ms[Math.floor(rnd() * ms.length)];
    p.play(pick);
  }
  return p.winner;
}

class Node {
  constructor(parent, move, mover, untried) {
    this.parent = parent; this.move = move; this.mover = mover; // mover: 1/2, who played `move`
    this.children = []; this.untried = untried; this.n = 0; this.w = 0;
  }
}

function mcts(root, rnd, { iters = Infinity, deadline = Infinity }) {
  const tree = new Node(null, -1, 3 - root.toMove, root.moves());
  for (let it = 0; it < iters; it++) {
    if ((it & 63) === 0 && Date.now() > deadline) break;
    let node = tree;
    const p = root.clone();
    while (!node.untried.length && node.children.length) {
      let best = null, bv = -Infinity;
      const ln = Math.log(node.n);
      for (const ch of node.children) {
        const v = ch.w / ch.n + C_UCT * Math.sqrt(ln / ch.n);
        if (v > bv) { bv = v; best = ch; }
      }
      node = best;
      p.play(node.move);
    }
    if (node.untried.length && p.winner < 0) {
      const k = Math.floor(rnd() * node.untried.length);
      const m = node.untried[k];
      node.untried[k] = node.untried[node.untried.length - 1];
      node.untried.pop();
      const mover = p.toMove;
      p.play(m);
      const child = new Node(node, m, mover, p.winner < 0 ? p.moves() : []);
      node.children.push(child);
      node = child;
    }
    const w = p.winner >= 0 ? p.winner : rollout(p, rnd);
    for (let x = node; x; x = x.parent) {
      x.n++;
      x.w += w === 0 ? 0.5 : w === x.mover ? 1 : 0;
    }
  }
  return tree;
}

const toAction = (i) => ({ type: 'place', b: (i / 9) | 0, c: i % 9 });

export function chooseAction(state, seat, level = 'normal', rnd = Math.random, budget = BUDGET_MS) {
  try {
    if (!state || state.phase !== 'play' || state.turn !== seat) return null;
    const p = fromState(state);
    const ms = p.moves();
    if (!ms.length) return null;
    if (ms.length === 1) return toAction(ms[0]);
    const win = ms.find((m) => p.winsGame(m));
    if (level === 'easy') {
      if (win !== undefined && rnd() < 0.8) return toAction(win);
      if (rnd() < 0.25) return toAction(ms[Math.floor(rnd() * ms.length)]);
      const tree = mcts(p, rnd, { iters: EASY_ITERS, deadline: Date.now() + budget });
      return toAction(bestChild(tree, rnd).move);
    }
    if (win !== undefined) return toAction(win);
    const tree = mcts(p, rnd, { deadline: Date.now() + budget });
    return toAction(bestChild(tree, rnd).move);
  } catch {
    const i = state?.board?.findIndex((v, k) => !v && state.boards[(k / 9) | 0] === 0 && (state.forced < 0 || state.boards[state.forced] !== 0 || ((k / 9) | 0) === state.forced));
    return i >= 0 ? toAction(i) : null;
  }
}

function bestChild(tree, rnd) {
  let best = null;
  for (const ch of tree.children) {
    if (!best || ch.n > best.n || (ch.n === best.n && rnd() < 0.5)) best = ch;
  }
  return best;
}
