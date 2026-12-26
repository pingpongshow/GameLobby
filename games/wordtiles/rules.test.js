import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import game from './index.js';
import { isWord, WORDS } from './dict.js';
import { chooseAction, generateMoves } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const N = R.N;
const at = (r, c) => r * N + c;
const word = (r, c, letters, dir = 'across') => [...letters].map((l, k) => ({
  r: dir === 'across' ? r : r + k, c: dir === 'across' ? c + k : c, letter: l.toUpperCase(), blank: l !== l.toUpperCase() }));
const play = (s, seat, tiles) => R.applyAction(s, seat, { type: 'play', tiles }, isWord);

// A 2-player game with chosen racks (and the bag left as dealt unless given).
function fixed(racks, { players = 2, bag } = {}) {
  const s = R.createGame(players, { seed: 12345 });
  racks.forEach((r, i) => { s.racks[i] = [...r]; });
  if (bag) s.bag = [...bag];
  return s;
}

test('setup: 100 tiles (50 short), racks of 7, symmetric premium squares', () => {
  for (const [len, total] of [['full', 100], ['short', 50]]) {
    assert.equal(Object.values(R.COUNTS[len]).reduce((a, b) => a + b), total);
    for (const n of [2, 3, 4]) {
      const s = game.setup(n, { length: len });
      assert.equal(s.racks.length, n);
      assert.ok(s.racks.every((r) => r.length === 7));
      assert.equal(s.bag.length + 7 * n, total);
      assert.equal(s.board.length, 225);
    }
  }
  assert.equal(R.COUNTS.full['?'], 2);
  assert.throws(() => R.createGame(1));
  assert.throws(() => R.createGame(5));
  const count = (k) => R.PREMIUM.filter((p) => p === k).length;
  assert.deepEqual([count('dl'), count('tl'), count('dw'), count('tw')], [24, 12, 17, 8]);
  assert.equal(R.PREMIUM[R.CENTRE], 'dw');
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const p = R.PREMIUM[at(r, c)];
    assert.equal(R.PREMIUM[at(c, r)], p);
    assert.equal(R.PREMIUM[at(N - 1 - r, c)], p);
    assert.equal(R.PREMIUM[at(r, N - 1 - c)], p);
  }
});

test('word list (ENABLE)', () => {
  assert.ok(WORDS.length > 150000);
  assert.ok(WORDS.every((w) => /^[a-z]{2,15}$/.test(w)));
  assert.ok(isWord('CAT') && isWord('cat'));
  for (const w of ['CATS', 'FOXES', 'FISHES', 'BOX', 'RAN', 'RUNNING', 'QUICKLY']) assert.ok(isWord(w), w);
  for (const w of ['XQZ', 'S', 'ST', 'TH', 'CATSES', 'QUICKLYS']) assert.ok(!isWord(w), w);
});

test('first move: covers the centre, two letters or more, premiums and the centre doubles', () => {
  const s = fixed([['C', 'A', 'T', 'S', 'O', 'E', 'R'], ['A', 'B', 'C', 'D', 'E', 'F', 'G']]);
  assert.match(play(s, 0, word(0, 0, 'CAT')).error, /centre/);
  assert.match(play(s, 0, word(7, 7, 'C')).error, /two letters/);
  assert.match(play(s, 0, [{ r: 7, c: 7, letter: 'C' }, { r: 8, c: 8, letter: 'A' }]).error, /one row or one column/);
  assert.match(play(s, 0, [{ r: 7, c: 6, letter: 'C' }, { r: 7, c: 7, letter: 'A' }, { r: 7, c: 9, letter: 'T' }]).error, /gaps/);
  // C on 2x letter (6), A on the centre, T on 2x letter (2): (6 + 1 + 2) x 2 = 18
  const a = R.analyzePlay(s.board, word(7, 6, 'CAT'));
  assert.equal(a.score, 18);
  const t = ok(play(s, 0, word(7, 6, 'CAT')));
  assert.equal(t.scores[0], 18);
  assert.deepEqual(t.last.words, ['CAT']);
  assert.equal(t.racks[0].length, 7);
  assert.equal(t.bag.length, s.bag.length - 3);
  assert.equal(t.turn, 1);
  assert.equal(t.board[at(7, 7)], 'A');
});

test('later plays: must connect, cross-words count, premiums only for new tiles, bad words listed', () => {
  let s = fixed([['C', 'A', 'T', 'S', 'O', 'E', 'R'], ['S', 'O', 'X', 'Q', 'Z', 'E', 'A']]);
  s = ok(play(s, 0, word(7, 6, 'CAT')));
  assert.match(play(s, 1, word(0, 0, 'SO')).error, /join/);
  // S at (7,9) and O at (8,9): SO (2) down + CATS (6; old tiles on premiums count face value) = 8
  const a = R.analyzePlay(s.board, word(7, 9, 'SO', 'down'));
  assert.deepEqual(a.words.map((w) => [w.word, w.score]), [['SO', 2], ['CATS', 6]]);
  const t = ok(play(s, 1, word(7, 9, 'SO', 'down')));
  assert.equal(t.scores[1], 8);
  // A bad main word and a bad cross-word are both reported.
  const bad = play(s, 1, word(8, 6, 'QZ'));
  assert.equal(bad.ok, false);
  assert.match(bad.error, /Not in the word list: .*QZ/);
  assert.match(bad.error, /CQ/);
  assert.match(bad.error, /AZ/);
  // Tiles not on the rack, a taken square, not your turn.
  assert.match(play(s, 1, word(8, 6, 'AT')).error, /not on your rack/);
  assert.match(play(s, 1, word(7, 8, 'TO')).error, /taken/);
  assert.match(play(s, 0, word(8, 9, 'SO')).error, /not your turn/);
  assert.equal(R.applyAction(s, 1, { type: 'fly' }).ok, false);
  assert.equal(R.applyAction(s, 1, null).ok, false);
  assert.equal(R.applyAction(s, 7, { type: 'pass' }).ok, false);
  assert.equal(play(s, 1, [{ r: 15, c: 0, letter: 'S' }]).ok, false);
  assert.equal(play(s, 1, [{ r: 8, c: 9, letter: 'sx' }]).ok, false);
});

test('blanks score 0 and are stored in lower case; all seven tiles earn +50', () => {
  let s = fixed([['?', 'A', 'T', 'P', 'I', 'N', 'E'], ['P', 'A', 'I', 'N', 'T', 'E', 'R']]);
  const t = ok(play(s, 0, word(7, 6, 'cAT')));
  assert.equal(t.scores[0], 6); // (0 + 1 + 2) x 2
  assert.equal(t.board[at(7, 6)], 'c');
  assert.ok(!t.racks[0].includes('?') || t.racks[0].filter((x) => x === '?').length < 2);
  // Blank used as a letter that is also on the rack: only the blank is taken.
  assert.match(play(s, 0, word(7, 6, 'Cat')).error, /not on your rack/);
  // PAINTER across the centre: P 3x2, A 1, I 1x2, N 1 (centre), T 1x2, E 1, R 1x2 = 15, x2 = 30, +50 = 80
  s = fixed([['P', 'A', 'I', 'N', 'T', 'E', 'R'], ['A', 'B', 'C', 'D', 'E', 'F', 'G']]);
  const u = ok(play(s, 0, word(7, 4, 'PAINTER')));
  assert.equal(u.scores[0], 80);
  assert.equal(u.last.bonus, 50);
});

test('exchange needs 7 in the bag; pass; input is never mutated', () => {
  const s = fixed([['Q', 'Q', 'A', 'B', 'C', 'D', 'E'], ['A', 'B', 'C', 'D', 'E', 'F', 'G']]);
  const before = JSON.stringify(s);
  const t = ok(R.applyAction(s, 0, { type: 'exchange', tiles: ['Q', 'Q'] }));
  assert.equal(t.racks[0].length, 7);
  assert.equal(t.bag.length, s.bag.length);
  assert.deepEqual(t.last, { seat: 0, type: 'exchange', count: 2 });
  assert.equal(t.scoreless, 1);
  assert.match(R.applyAction(s, 0, { type: 'exchange', tiles: ['Z'] }).error, /not on your rack/);
  assert.match(R.applyAction(s, 0, { type: 'exchange', tiles: ['Q', 'Q', 'Q'] }).error, /not on your rack/);
  assert.equal(R.applyAction(s, 0, { type: 'exchange', tiles: [] }).ok, false);
  const low = fixed([['Q', 'A', 'B', 'C', 'D', 'E', 'F'], ['A']], { bag: ['A', 'B', 'C', 'D', 'E', 'F'] });
  assert.match(R.applyAction(low, 0, { type: 'exchange', tiles: ['Q'] }).error, /at least 7/);
  const p = ok(R.applyAction(s, 0, { type: 'pass' }));
  assert.equal(p.turn, 1);
  assert.equal(p.moves, 1);
  ok(play(s, 0, word(7, 6, 'CAB')));
  assert.equal(JSON.stringify(s), before);
});

test('going out with the bag empty takes the others\' tile values', () => {
  let s = fixed([['C', 'A', 'T', 'S', 'E', 'E', 'E'], ['Q', 'Z', 'A', 'A', 'A', 'A', 'A']], { players: 3 });
  s.racks[2] = ['J', 'A', 'A', 'A', 'A', 'A', 'A'];
  s = ok(play(s, 0, word(7, 6, 'CAT'))); // 18
  s = ok(R.applyAction(s, 1, { type: 'pass' }));
  s = ok(R.applyAction(s, 2, { type: 'pass' }));
  s.bag = [];
  s.racks = [['S'], ['Q', 'Z'], ['J']];
  const t = ok(play(s, 0, word(7, 9, 'S')));
  assert.equal(t.phase, 'over');
  assert.equal(t.result.reason, 'out');
  assert.equal(t.scores[0], 18 + 6 + 18 + 8);
  assert.equal(t.scores[1], -18);
  assert.equal(t.scores[2], -8);
  assert.deepEqual(t.result.winners, [0]);
  assert.deepEqual(t.result.ranking.map((r) => [r.seat, r.place]), [[0, 1], [2, 2], [1, 3]]);
  assert.match(t.result.ranking[0].detail, /went out/);
  assert.equal(game.currentSeat(t), null);
  assert.equal(R.applyAction(t, 1, { type: 'pass' }).ok, false);
});

test('six scoreless turns in a row end the game; everyone loses their rack', () => {
  let s = fixed([['A', 'B'], ['Q']]);
  for (let i = 0; i < 5; i++) s = ok(R.applyAction(s, s.turn, { type: 'pass' }));
  assert.equal(s.phase, 'play');
  s = ok(R.applyAction(s, s.turn, { type: 'pass' }));
  assert.equal(s.phase, 'over');
  assert.equal(s.result.reason, 'stuck');
  assert.deepEqual(s.scores, [-5, -9]);
  assert.deepEqual(s.result.winners, [0]);
  // A scoring play resets the count.
  let t = fixed([['C', 'A', 'T', 'S', 'E', 'E', 'E'], ['A', 'B', 'C', 'D', 'E', 'F', 'G']]);
  for (let i = 0; i < 4; i++) t = ok(R.applyAction(t, t.turn, { type: 'pass' }));
  t = ok(play(t, 0, word(7, 6, 'CAT')));
  assert.equal(t.scoreless, 0);
});

test('views hide the bag, the seed and other racks; carry the move counter', () => {
  const s = ok(R.applyAction(game.setup(3, {}), 0, { type: 'pass' }));
  for (const seat of [-1, 0, 1, 2]) {
    const v = game.view(s, seat);
    assert.equal(v.moves, 1);
    assert.ok(!('seed' in v) && !('bag' in v));
    assert.equal(v.bagCount, s.bag.length);
    v.racks.forEach((r, i) => (i === seat ? assert.deepEqual(r, s.racks[i]) : assert.equal(r, 7)));
    assert.ok(!JSON.stringify(v).includes(String(s.seed)) || String(s.seed).length < 4);
  }
  const ex = ok(R.applyAction(s, 1, { type: 'exchange', tiles: s.racks[1].slice(0, 3) }));
  assert.deepEqual(game.view(ex, 0).last, { seat: 1, type: 'exchange', count: 3 });
});

test('resign: tiles go back to the bag; the game goes on with 3, ends with 2', () => {
  const s = game.setup(3, {});
  const t = ok(R.applyAction(s, 0, { type: 'resign' }));
  assert.equal(t.phase, 'play');
  assert.equal(t.turn, 1);
  assert.deepEqual(t.racks[0], []);
  assert.equal(t.bag.length, s.bag.length + 7);
  assert.equal(R.applyAction(t, 0, { type: 'pass' }).ok, false);
  const u = ok(R.applyAction(t, 2, { type: 'resign' })); // off-turn
  assert.equal(u.phase, 'over');
  assert.deepEqual(u.result.winners, [1]);
  assert.deepEqual(u.result.ranking.map((r) => r.seat)[0], 1);
  assert.ok(u.result.ranking.slice(1).every((r) => r.resigned && r.place > 1));
  // Turn order skips a resigned seat.
  let v = ok(R.applyAction(game.setup(3, {}), 1, { type: 'resign' }));
  v = ok(R.applyAction(v, 0, { type: 'pass' }));
  assert.equal(v.turn, 2);
});

test('move generator: scores match the rules and single-tile plays are complete', () => {
  let s = game.setup(2, { length: 'full' });
  for (let turn = 0; turn < 8 && !game.isOver(s); turn++) {
    const rack = s.racks[s.turn];
    const moves = [];
    generateMoves(s.board, rack, (m) => moves.push(m));
    for (const m of moves.slice(0, 2000)) {
      const a = R.analyzePlay(s.board, m.tiles);
      assert.ok(a.ok, a.error);
      assert.equal(a.score, m.score);
      assert.ok(a.words.every((w) => isWord(w.word)), JSON.stringify(a.words));
    }
    if (turn > 0) {
      const singles = new Set(moves.filter((m) => m.tiles.length === 1).map((m) => JSON.stringify(m.tiles[0])));
      for (let i = 0; i < N * N; i++) for (const l of new Set(rack.filter((x) => x !== '?'))) {
        const t = { r: Math.floor(i / N), c: i % N, letter: l, blank: false };
        const a = R.analyzePlay(s.board, [t]);
        if (a.ok && a.words.every((w) => isWord(w.word))) assert.ok(singles.has(JSON.stringify(t)), `missed ${JSON.stringify(t)}`);
      }
    }
    s = ok(game.applyAction(s, s.turn, game.bot(s, s.turn, 'normal')));
  }
});

test('bots: always legal, pass when stuck, quick', () => {
  const s = fixed([['Q', 'Q', 'Q', 'Q', 'Q', 'Q', 'Q'], ['A']], { bag: [] });
  assert.deepEqual(chooseAction(game.view(s, 0), 0, 'normal'), { type: 'pass' });
  assert.deepEqual(chooseAction(game.view(s, 0), 0, 'easy'), { type: 'pass' });
  assert.equal(chooseAction(game.view(s, 1), 1, 'normal'), null); // not its turn
  const q = fixed([['Q', 'Q', 'Q', 'Q', 'Q', 'Q', 'Q'], ['A']]);
  assert.equal(chooseAction(game.view(q, 0), 0, 'normal').type, 'exchange');
  const g = game.setup(2, {});
  const t0 = Date.now();
  const a = chooseAction(game.view(g, 0), 0, 'normal');
  assert.ok(Date.now() - t0 < 1500);
  assert.ok(a.type === 'play' || a.type === 'exchange');
});

function playGame(n, levels, length) {
  let s = game.setup(n, { length });
  let steps = 0;
  while (!game.isOver(s)) {
    assert.ok(++steps <= 400, 'game too long');
    const seat = game.currentSeat(s);
    const before = s.moves;
    const a = game.bot(s, seat, levels[seat]);
    const r = game.applyAction(s, seat, a);
    assert.ok(r.ok, `illegal bot action ${JSON.stringify(a)}: ${r.error}`);
    s = r.state;
    assert.equal(s.moves, before + 1);
  }
  const res = game.result(s);
  assert.equal(res.ranking.length, n);
  assert.deepEqual(res.ranking.map((r) => r.seat).sort(), [...Array(n).keys()]);
  assert.ok(res.winners.length >= 1);
  assert.ok(res.winners.every((w) => res.ranking.find((r) => r.seat === w).place === 1));
  assert.ok(res.ranking.every((r, i) => r.place >= 1 && (i === 0 || r.place >= res.ranking[i - 1].place)));
  return s;
}

test('bots play 20 complete games (2-4 players, easy and normal mixed), always legal', () => {
  for (let g = 0; g < 20; g++) {
    const n = 2 + (g % 3);
    const levels = Array.from({ length: n }, (_, i) => ((g + i) % 2 ? 'easy' : 'normal'));
    playGame(n, levels, g % 4 === 3 ? 'full' : 'short');
  }
});

test('normal beats easy most of the time', () => {
  let normal = 0;
  const G = 12;
  for (let g = 0; g < G; g++) {
    const levels = g % 2 ? ['easy', 'normal'] : ['normal', 'easy'];
    const s = playGame(2, levels, 'short');
    if (s.result.winners.length === 1 && levels[s.result.winners[0]] === 'normal') normal++;
  }
  assert.ok(normal >= 8, `normal won ${normal} of ${G}`);
});
