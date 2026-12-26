import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const act = (s, a) => ok(R.applyAction(s, 0, a));
const count = (s) => s.stock.length + s.waste.length + R.homeCount(s) + s.tableau.reduce((a, c) => a + c.down.length + c.up.length, 0);

test('deal: 7 columns of 1..7 with one face-up card, 24 in the stock', () => {
  const s = R.createGame(1, { seed: 1 });
  assert.deepEqual(s.tableau.map((c) => c.down.length + c.up.length), [1, 2, 3, 4, 5, 6, 7]);
  assert.ok(s.tableau.every((c) => c.up.length === 1));
  assert.equal(s.stock.length, 24);
  assert.equal(new Set([...s.stock, ...s.tableau.flatMap((c) => [...c.down, ...c.up])]).size, 52);
  assert.throws(() => R.createGame(2));
});

test('drawing 1 or 3, and turning the waste back over', () => {
  let s = R.createGame(1, { seed: 2, draw: 3 });
  s = act(s, { type: 'draw' });
  assert.equal(s.waste.length, 3);
  for (let i = 0; i < 7; i++) s = act(s, { type: 'draw' });
  assert.equal(s.stock.length, 0);
  s = act(s, { type: 'draw' });
  assert.equal(s.waste.length, 0);
  assert.equal(s.stock.length, 24);
  assert.equal(s.recycles, 1);
});

test('building rules: alternate colours, kings to empty columns, foundations in order', () => {
  const s = R.createGame(1, { seed: 3 });
  s.tableau = [{ down: [], up: ['9s'] }, { down: ['2c'], up: ['8h'] }, { down: [], up: ['8c'] }, { down: [], up: [] },
    { down: [], up: ['Kd', 'Qs'] }, { down: [], up: ['Ah'] }, { down: [], up: ['5d'] }];
  assert.equal(R.checkMove(s, 't1', 1, 't0'), null);           // red 8 on black 9
  assert.match(R.checkMove(s, 't2', 1, 't0'), /alternating/);   // black on black
  assert.match(R.checkMove(s, 't0', 1, 't3'), /king/);
  assert.equal(R.checkMove(s, 't4', 2, 't3'), null);           // K + Q into the empty column
  assert.match(R.checkMove(s, 't6', 1, 'f'), /not go/);
  let t = act(s, { type: 'move', from: 't1', to: 't0' });
  assert.deepEqual(t.tableau[1].up, ['2c'], 'the next card turns over');
  t = act(t, { type: 'move', from: 't5', to: 'f' });
  assert.deepEqual(t.foundations[R.foundationOf('Ah')], ['Ah']);
  assert.equal(R.applyAction(t, 0, { type: 'move', from: 't4', count: 3, to: 't3' }).ok, false);
  assert.equal(R.applyAction(t, 0, { type: 'move', from: 'x', to: 'f' }).ok, false);
});

test('auto sends every playable card home; finishing all 52 wins', () => {
  const s = R.createGame(1, { seed: 4 });
  s.stock = []; s.waste = [];
  s.foundations = [[], [], [], []];
  // Four columns holding each suit king-down-to-ace (ace on top).
  const ranks = [...R.ORDER].reverse();
  s.tableau = ['s', 'h', 'd', 'c'].map((suit) => ({ down: [], up: ranks.map((r) => r + suit) }))
    .concat([{ down: [], up: [] }, { down: [], up: [] }, { down: [], up: [] }]);
  const t = act(s, { type: 'auto' });
  assert.equal(R.homeCount(t), 52);
  assert.equal(t.phase, 'over');
  assert.deepEqual(t.result.winners, [0]);
});

test('giving up scores the cards home; hidden cards stay hidden', () => {
  const s = R.createGame(1, { seed: 5 });
  const v = R.viewFor(s);
  assert.equal(v.stock, undefined);
  assert.equal(v.stockLeft, 24);
  assert.deepEqual(v.tableau.map((c) => c.down), [0, 1, 2, 3, 4, 5, 6]);
  const t = act(s, { type: 'resign' });
  assert.equal(t.phase, 'over');
  assert.deepEqual(t.result.winners, []);
});

test('a simple greedy player keeps all 52 cards accounted for', () => {
  let wins = 0;
  for (let g = 0; g < 30; g++) {
    let s = R.createGame(1, { seed: 900 + g });
    let idle = 0;
    while (s.phase === 'play' && idle < 60) {
      let a = R.foundationMoves(s)[0];
      if (!a) {
        // Any column move that turns a card over, or a waste move.
        const cands = [];
        for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) {
          const k = s.tableau[i].up.length;
          if (k && (s.tableau[i].down.length || R.rank(s.tableau[i].up[0]) !== 13) && !R.checkMove(s, `t${i}`, k, `t${j}`)) cands.push({ type: 'move', from: `t${i}`, count: k, to: `t${j}` });
        }
        for (let j = 0; j < 7; j++) if (!R.checkMove(s, 'waste', 1, `t${j}`)) cands.push({ type: 'move', from: 'waste', to: `t${j}` });
        a = cands[0];
      }
      if (a) idle = 0; else { a = { type: 'draw' }; idle++; }
      const r = R.applyAction(s, 0, a);
      if (!r.ok) break;
      s = r.state;
      assert.equal(count(s), 52);
    }
    if (s.phase === 'over') wins++;
  }
  assert.ok(wins >= 1, `greedy won ${wins} of 30`);
});
