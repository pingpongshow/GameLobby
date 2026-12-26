// Word Tiles computer player. Runs on the server (it needs the word list from dict.js).
// Move generation: anchor squares + cross-checks over a trie of every acceptable word
// (the classic left-part / extend-right method), across and down, with a time cap.
// chooseAction(view, seat, level) works on the same view a person in that seat gets.
import { N, CENTRE, RACK, VALUES, PREMIUM, LETTER_MULT, WORD_MULT, ALL_SEVEN_BONUS, analyzePlay } from './rules.js';
import { getTrie, isWord } from './dict.js';

const A = 'A'.charCodeAt(0);
const BLANK = 26;
const ALL = (1 << 26) - 1;
const LM = PREMIUM.map((p) => LETTER_MULT[p] || 1);
const WM = PREMIUM.map((p) => WORD_MULT[p] || 1);
const VAL = Array.from({ length: 26 }, (_, i) => VALUES[String.fromCharCode(A + i)]);

// Every legal play for `rack` on `board`, as { tiles, score, keep } (keep: rack counts left over, index 26 = blank).
// Stops early when Date.now() passes `deadline`; onMove(move) is called for each play found.
export function generateMoves(board, rack, onMove, deadline = Infinity) {
  const T = getTrie();
  const { first, next, letter, term } = T;
  const counts = new Array(27).fill(0);
  for (const t of rack) counts[t === '?' ? BLANK : t.charCodeAt(0) - A]++;
  const tilesInRack = rack.length;
  const empty = board.every((x) => !x);
  let steps = 0, timedOut = false;
  const late = () => {
    if (timedOut) return true;
    if (++steps % 512 === 0 && Date.now() > deadline) timedOut = true;
    return timedOut;
  };
  const code = (ch) => ch.toUpperCase().charCodeAt(0) - A;
  const val = (ch) => (ch >= 'A' && ch <= 'Z' ? VAL[ch.charCodeAt(0) - A] : 0);

  for (const across of [true, false]) {
    const idx = across ? (L, k) => L * N + k : (L, k) => k * N + L;
    for (let L = 0; L < N && !timedOut; L++) {
      // Per-square info along this line.
      const fill = new Array(N), mask = new Array(N), csum = new Array(N), anchor = new Array(N);
      for (let k = 0; k < N; k++) {
        const i = idx(L, k);
        fill[k] = board[i] ? code(board[i]) : -1;
        anchor[k] = false; mask[k] = ALL; csum[k] = -1;
        if (board[i]) continue;
        // Perpendicular neighbours.
        let up = '', down = '', s = 0;
        for (let p = L - 1; p >= 0 && board[idx(p, k)]; p--) { up = board[idx(p, k)] + up; s += val(board[idx(p, k)]); }
        for (let p = L + 1; p < N && board[idx(p, k)]; p++) { down += board[idx(p, k)]; s += val(board[idx(p, k)]); }
        const leftOrRight = (k > 0 && board[idx(L, k - 1)]) || (k < N - 1 && board[idx(L, k + 1)]);
        anchor[k] = !!(up || down || leftOrRight) || (empty && i === CENTRE);
        if (up || down) {
          csum[k] = s;
          let m = 0;
          let u = 0;
          for (const ch of up) { u = T.child(u, code(ch)); if (!u) break; }
          if (u || !up) {
            for (let x = first[u]; x; x = next[x]) {
              let d = x;
              for (const ch of down) { d = T.child(d, code(ch)); if (!d) break; }
              if (d && term[d]) m |= 1 << letter[x];
            }
          }
          mask[k] = m;
        }
      }
      const cur = new Array(N).fill(-1), curBlank = new Array(N).fill(false);
      let placed = 0;

      const record = (start, end) => {
        let main = 0, wmul = 1, cross = 0;
        const tiles = [];
        for (let k = start; k < end; k++) {
          if (fill[k] >= 0) { main += val(board[idx(L, k)]); continue; }
          const i = idx(L, k);
          const lv = (curBlank[k] ? 0 : VAL[cur[k]]) * LM[i];
          main += lv; wmul *= WM[i];
          if (csum[k] >= 0) cross += (csum[k] + lv) * WM[i];
          const [r, c] = across ? [L, k] : [k, L];
          tiles.push({ r, c, letter: String.fromCharCode(A + cur[k]), blank: curBlank[k] });
        }
        if (end - start < 2) return;
        onMove({ tiles, score: main * wmul + cross + (tiles.length === RACK ? ALL_SEVEN_BONUS : 0), keep: counts.slice() });
      };

      const extendRight = (node, k, start, anchorK) => {
        if (late()) return;
        if (k < N && fill[k] >= 0) {
          const ch = T.child(node, fill[k]);
          if (ch) extendRight(ch, k + 1, start, anchorK);
          return;
        }
        if (k > anchorK && term[node]) record(start, k);
        if (k >= N || placed >= tilesInRack) return;
        const m = mask[k];
        for (let x = first[node]; x; x = next[x]) {
          const l = letter[x];
          if (!(m & (1 << l))) continue;
          if (counts[l]) {
            counts[l]--; placed++; cur[k] = l; curBlank[k] = false;
            extendRight(x, k + 1, start, anchorK);
            counts[l]++; placed--;
          }
          if (counts[BLANK]) {
            counts[BLANK]--; placed++; cur[k] = l; curBlank[k] = true;
            extendRight(x, k + 1, start, anchorK);
            counts[BLANK]++; placed--;
          }
        }
        cur[k] = -1;
      };

      const pre = [], preBlank = [];
      const leftPart = (node, limit, anchorK) => {
        if (late()) return;
        const start = anchorK - pre.length;
        for (let j = 0; j < pre.length; j++) { cur[start + j] = pre[j]; curBlank[start + j] = preBlank[j]; }
        extendRight(node, anchorK, start, anchorK);
        if (limit <= 0) return;
        for (let x = first[node]; x; x = next[x]) {
          const l = letter[x];
          for (const blank of [false, true]) {
            const slot = blank ? BLANK : l;
            if (!counts[slot]) continue;
            counts[slot]--; placed++; pre.push(l); preBlank.push(blank);
            leftPart(x, limit - 1, anchorK);
            counts[slot]++; placed--; pre.pop(); preBlank.pop();
          }
        }
      };

      for (let a = 0; a < N && !timedOut; a++) {
        if (!anchor[a]) continue;
        if (a > 0 && fill[a - 1] >= 0) {
          let start = a - 1;
          while (start > 0 && fill[start - 1] >= 0) start--;
          let node = 0;
          for (let k = start; k < a && node >= 0; k++) node = T.child(node, fill[k]) || -1;
          if (node > 0) extendRight(node, a, start, a);
        } else {
          let limit = 0;
          for (let k = a - 1; k >= 0 && fill[k] < 0 && !anchor[k]; k--) limit++;
          leftPart(0, Math.min(limit, tilesInRack - 1), a);
        }
      }
    }
  }
  return { timedOut };
}

const VOWELS = new Set([0, 4, 8, 14, 20]); // A E I O U
const LEAVE = { '?': 7, S: 3, E: 1.5, A: 0.5, R: 1, T: 0.5, N: 0.5, L: 0.5, I: 0, D: 0.5, O: -0.5, U: -2.5,
  C: 0, H: 0.5, M: 0, P: -0.5, G: -1.5, B: -1.5, F: -1.5, Y: -0.5, W: -2.5, K: -1.5, V: -4, X: 1, J: -2, Q: -6, Z: 1 };

// How good the tiles left on the rack are (rough; positive is good).
export function leaveValue(keep) {
  let v = 0, vowels = 0, cons = 0;
  for (let l = 0; l < 27; l++) {
    const n = keep[l];
    if (!n) continue;
    const ch = l === BLANK ? '?' : String.fromCharCode(A + l);
    v += LEAVE[ch] * n;
    if (n > 1) v -= (n - 1) * (VOWELS.has(l) ? 3 : 2);
    if (l !== BLANK) (VOWELS.has(l) ? vowels++ : cons++);
    if (l === 16 && keep[20]) v += 3; // Q with a U
  }
  const total = vowels + cons;
  if (total) v -= 1.5 * Math.abs(vowels - total * 0.4);
  return v;
}

function exchangeChoice(rack, rnd, level) {
  if (level === 'easy') {
    const n = 1 + Math.floor(rnd() * rack.length);
    const shuffled = rack.slice().sort(() => rnd() - 0.5);
    return shuffled.slice(0, n);
  }
  // Keep blanks, one S, and a few distinct good letters with at most two vowels.
  const keep = [];
  let vowels = 0;
  const order = rack.slice().sort((a, b) => LEAVE[b] - LEAVE[a]);
  for (const t of order) {
    if (keep.length >= 4) break;
    if (t !== '?' && (keep.includes(t) || LEAVE[t] < 0.5)) continue;
    const isV = 'AEIOU'.includes(t);
    if (isV && vowels >= 2) continue;
    if (isV) vowels++;
    keep.push(t);
  }
  const rest = rack.slice();
  for (const t of keep) rest.splice(rest.indexOf(t), 1);
  return rest.length ? rest : rack.slice();
}

const legalOn = (view, tiles) => {
  const a = analyzePlay(view.board, tiles);
  return a.ok && a.words.every((w) => isWord(w.word)) ? a : null;
};

export function chooseAction(view, seat, level = 'normal', rnd = Math.random, budgetMs = 450) {
  if (!view || view.phase !== 'play' || view.turn !== seat) return null;
  const rack = Array.isArray(view.racks?.[seat]) ? view.racks[seat] : [];
  const bag = view.bagCount ?? 0;
  const canExchange = bag >= RACK && rack.length > 0;
  try {
    const deadline = Date.now() + budgetMs;
    if (level === 'easy') {
      if (canExchange && rnd() < 0.1) return { type: 'exchange', tiles: exchangeChoice(rack, rnd, level) };
      const moves = [];
      generateMoves(view.board, rack, (m) => { if (moves.length < 20000) moves.push(m); }, deadline);
      if (moves.length) {
        moves.sort((a, b) => a.score - b.score);
        const lowHalf = Math.max(1, Math.ceil(moves.length / 2));
        for (let tries = 0; tries < 5; tries++) {
          const m = moves[Math.floor(rnd() * lowHalf)];
          if (legalOn(view, m.tiles)) return { type: 'play', tiles: m.tiles };
        }
      }
    } else {
      // Normal: best score plus a small value for the tiles kept.
      let best = null, bestVal = -Infinity;
      const ranked = [];
      generateMoves(view.board, rack, (m) => {
        let v = m.score;
        if (bag > 0) v += 0.8 * leaveValue(m.keep);
        else if (m.tiles.length === rack.length) v += 12; // going out with the bag empty
        else v -= 0.5 * m.keep.reduce((a, n, l) => a + (l < 26 ? n * VAL[l] : 0), 0);
        if (v > bestVal) { bestVal = v; best = m; }
        if (ranked.length < 50 || v > ranked[ranked.length - 1].v) {
          ranked.push({ v, m });
          ranked.sort((x, y) => y.v - x.v);
          if (ranked.length > 50) ranked.pop();
        }
      }, deadline);
      if (best && !(canExchange && best.score < 8 && bestVal < 6)) {
        for (const { m } of ranked) if (legalOn(view, m.tiles)) return { type: 'play', tiles: m.tiles };
      }
      if (canExchange) return { type: 'exchange', tiles: exchangeChoice(rack, rnd, level) };
      if (best) for (const { m } of ranked) if (legalOn(view, m.tiles)) return { type: 'play', tiles: m.tiles };
    }
    if (canExchange) return { type: 'exchange', tiles: exchangeChoice(rack, rnd, level) };
  } catch { /* fall through to a pass */ }
  return { type: 'pass' };
}
