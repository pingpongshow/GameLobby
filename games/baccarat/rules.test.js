import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const act = (s, seat, a) => ok(R.applyAction(s, seat, a));
// Stack the shoe so the next cards drawn are `cards` in order (plenty of filler under them).
function rig(s, cards) { s.shoe = [...Array(200).fill('Kc'), ...cards.slice().reverse()]; return s; }
const coupOf = (cards) => { const q = cards.slice(); return R.playCoup(() => q.shift()); };

test('card points and totals', () => {
  assert.equal(R.cardPoints('As'), 1);
  assert.equal(R.cardPoints('9d'), 9);
  for (const c of ['Tc', 'Jh', 'Qs', 'Kd']) assert.equal(R.cardPoints(c), 0);
  assert.equal(R.handTotal(['7s', '8d']), 5);
  assert.equal(R.handTotal(['Ks', 'Qd']), 0);
  assert.equal(R.handTotal(['9s', '9d', '9c']), 7);
});

test("the Banker's third-card table, every case", () => {
  // Rows: Banker's two-card total 0-7. Columns: Player's third card 0-9. D = draw, S = stand.
  const TABLE = {
    0: 'DDDDDDDDDD', 1: 'DDDDDDDDDD', 2: 'DDDDDDDDDD',
    3: 'DDDDDDDDSD',
    4: 'SSDDDDDDSS',
    5: 'SSSSDDDDSS',
    6: 'SSSSSSDDSS',
    7: 'SSSSSSSSSS',
  };
  for (let b = 0; b <= 7; b++) for (let p = 0; p <= 9; p++) {
    assert.equal(R.bankerDraws(b, p), TABLE[b][p] === 'D', `banker ${b}, player third ${p}`);
  }
  // Player stood: Banker draws on 0-5, stands on 6-7.
  for (let b = 0; b <= 7; b++) assert.equal(R.bankerDraws(b, null), b <= 5);
});

test('coups: naturals, player draws, banker reacts', () => {
  // Player natural 9 beats 7; nobody draws.
  let c = coupOf(['9s', '5d', 'Kc', '2h', 'Ah', 'Ah']);
  assert.deepEqual([c.player.length, c.banker.length, c.natural, c.winner], [2, 2, true, 'player']);
  // Banker natural 8 against a Player 7: nobody draws.
  c = coupOf(['4s', '5c', '3d', '3h', 'Ah', 'Ah']);
  assert.deepEqual([c.player.length, c.banker.length, c.bankerTotal, c.winner], [2, 2, 8, 'banker']);
  // A natural stops a Player who would otherwise draw.
  c = coupOf(['2s', '4c', '3d', '4h', 'Ah']);
  assert.deepEqual([c.player.length, c.playerTotal, c.bankerTotal, c.winner], [2, 5, 8, 'banker']);
  // Player stands on 6; Banker 5 draws.
  c = coupOf(['Qs', '2c', '6d', '3c', '4h']);
  assert.deepEqual([c.player.length, c.banker.length, c.playerTotal, c.bankerTotal, c.winner], [2, 3, 6, 9, 'banker']);
  // Player stands on 7; Banker 6 stands.
  c = coupOf(['Qs', '2c', '7d', '4c', '4h']);
  assert.deepEqual([c.banker.length, c.winner], [2, 'player']);
  // Player 5 draws an 8; Banker 3 stands -> 3 v 3 tie.
  c = coupOf(['2s', 'Ad', '3c', '2d', '8h', '9h']);
  assert.deepEqual([c.player, c.banker, c.winner], [['2s', '3c', '8h'], ['Ad', '2d'], 'tie']);
  // Player draws a 6; Banker 6 draws. Both pairs.
  c = coupOf(['As', '3s', 'Ac', '3h', '6d', '2c']);
  assert.deepEqual([c.playerTotal, c.bankerTotal, c.banker.length, c.playerPair, c.bankerPair, c.winner], [8, 8, 3, true, true, 'tie']);
  // Player draws a picture (0); Banker 4 stands, Banker 3 draws.
  c = coupOf(['3s', '2s', '2c', '2h', 'Kd', '9c']);
  assert.deepEqual([c.playerTotal, c.bankerTotal, c.banker.length, c.winner], [5, 4, 2, 'player']);
  c = coupOf(['3s', '2s', '2c', 'Ah', 'Kd', '9c']);
  assert.deepEqual([c.bankerTotal, c.banker.length, c.winner], [2, 3, 'player']);
  // Different picture cards are not a pair.
  assert.equal(coupOf(['Ks', '2s', 'Qs', '3s', '9h', '9h']).playerPair, false);
});

test('odds over every 6-card sequence match the known baccarat odds', () => {
  // Infinite-deck enumeration: Banker ~45.86%, Player ~44.62%, Tie ~9.52%.
  const ranks = 'A23456789TJQK';
  const n = { player: 0, banker: 0, tie: 0 };
  const seq = Array(6);
  let total = 0;
  const rec = (k) => {
    if (k === 6) { let i = 0; n[R.playCoup(() => seq[i++] + 's').winner]++; total++; return; }
    for (const r of ranks) { seq[k] = r; rec(k + 1); }
  };
  rec(0);
  assert.ok(Math.abs(n.banker / total - 0.4586) < 0.002, `banker ${n.banker / total}`);
  assert.ok(Math.abs(n.player / total - 0.4462) < 0.002, `player ${n.player / total}`);
  assert.ok(Math.abs(n.tie / total - 0.0952) < 0.002, `tie ${n.tie / total}`);
});

test('payouts: commission, ties push, pairs 11:1', () => {
  const P = { winner: 'player', playerPair: true, bankerPair: false };
  const B = { winner: 'banker', playerPair: false, bankerPair: true };
  const T = { winner: 'tie', playerPair: false, bankerPair: false };
  assert.equal(R.settleBet('player', 100, P), 200);
  assert.equal(R.settleBet('banker', 100, P), 0);
  assert.equal(R.settleBet('banker', 100, B), 195);
  assert.equal(R.settleBet('banker', 20, B), 39);
  assert.equal(R.settleBet('banker', 10, B), 19);      // 9.5 rounded down
  assert.equal(R.settleBet('banker', 5, B), 9);
  assert.equal(R.settleBet('player', 50, T), 50);
  assert.equal(R.settleBet('banker', 50, T), 50);
  assert.equal(R.settleBet('tie', 10, T), 90);
  assert.equal(R.settleBet('tie', 10, P), 0);
  assert.equal(R.settleBet('ppair', 10, P), 120);
  assert.equal(R.settleBet('bpair', 10, P), 0);
  assert.equal(R.settleBet('bpair', 10, B), 120);
});

test('a round: bets in turn, merge, clear, deal and settle', () => {
  let s = rig(R.createGame(2, { rounds: 3, seed: 1 }), ['Qs', '2c', '6d', '3c', '4h']); // Banker 9 v 6
  assert.match(R.applyAction(s, 1, { type: 'bet', kind: 'banker', amount: 10 }).error, /not your turn/);
  s = act(s, 0, { type: 'bet', kind: 'banker', amount: 50 });
  s = act(s, 0, { type: 'bet', kind: 'banker', amount: 50 });
  assert.deepEqual(s.bets[0], { banker: 100 });
  s = act(s, 0, { type: 'bet', kind: 'tie', amount: 10 });
  s = act(s, 0, { type: 'clear' });
  assert.equal(s.chips[0], 1000);
  s = act(s, 0, { type: 'bet', kind: 'banker', amount: 100 });
  s = act(s, 0, { type: 'bet', kind: 'bpair', amount: 10 });
  s = act(s, 0, { type: 'deal' });
  assert.equal(s.turn, 1);
  s = act(s, 1, { type: 'bet', kind: 'player', amount: 40 });
  s = act(s, 1, { type: 'bet', kind: 'ppair', amount: 10 });
  s = act(s, 1, { type: 'deal' });
  assert.equal(s.round, 2);
  assert.equal(s.lastCoup.winner, 'banker');
  assert.deepEqual(s.lastCoup.banker, ['2c', '3c', '4h']);
  assert.deepEqual(s.chips, [1000 - 110 + 195, 1000 - 50]);
  assert.deepEqual(s.lastCoup.results[0].lines.map((l) => l.outcome), ['win', 'lose']);
  assert.equal(s.lastCoup.results[0].net, 85);
  assert.deepEqual(s.roads.at(-1), { w: 'B', p: 6, b: 9, pp: false, bp: false });
  assert.equal(s.turn, 0);
  assert.deepEqual(s.bets, [{}, {}]);
});

test('bad actions are refused; input is not mutated', () => {
  const s = R.createGame(2, { seed: 2 });
  const snap = structuredClone(s);
  for (const a of [
    { type: 'bet', kind: 'dragon', amount: 10 },
    { type: 'bet', kind: 'banker', amount: 7 },
    { type: 'bet', kind: 'banker', amount: 0 },
    { type: 'bet', kind: 'banker', amount: 5000 },
    { type: 'bet', kind: 'banker', amount: '10' },
    { type: 'clear' }, { type: 'hit' }, null,
  ]) assert.equal(R.applyAction(s, 0, a).ok, false);
  assert.equal(R.applyAction(s, 7, { type: 'deal' }).ok, false);
  act(s, 0, { type: 'bet', kind: 'tie', amount: 10 });
  act(s, 0, { type: 'deal' });
  act(s, 1, { type: 'resign' });
  assert.deepEqual(s, snap);
});

test('views hide the shoe and the seed', () => {
  const s = R.createGame(3, { seed: 3 });
  const v = JSON.parse(JSON.stringify(R.viewFor(s)));
  assert.equal(v.shoe, undefined);
  assert.equal(v.seed, undefined);
  assert.equal(v.shoeLeft, 8 * 52);
  assert.ok(!JSON.stringify(v).includes(s.shoe.slice(-6).join('","')));
});

test('the shoe is reshuffled past the cut card', () => {
  let s = R.createGame(1, { rounds: 5, seed: 4 });
  assert.equal(s.reshuffled, true);
  s.shoe = s.shoe.slice(0, R.CUT + 3);
  s = act(s, 0, { type: 'deal' });                    // deals 4-6 cards, leaving fewer than CUT
  assert.ok(s.reshuffled);
  assert.equal(s.shoe.length, 8 * 52);
  s = act(s, 0, { type: 'deal' });
  assert.equal(s.reshuffled, false);
});

test('leaving returns chips on the table; the game ends after the last round', () => {
  let s = R.createGame(2, { rounds: 2, seed: 5 });
  s = act(s, 0, { type: 'bet', kind: 'player', amount: 100 });
  s = act(s, 0, { type: 'resign' });
  assert.equal(s.chips[0], 1000);
  assert.equal(s.turn, 1);
  s = act(s, 1, { type: 'deal' });
  s = act(s, 1, { type: 'deal' });
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [1]);
  assert.deepEqual(s.result.ranking.map((r) => [r.seat, r.place]), [[1, 1], [0, 2]]);
  assert.equal(R.applyAction(s, 1, { type: 'deal' }).ok, false);
  // Everyone leaving ends it too.
  let t = R.createGame(2, { seed: 6 });
  t = act(t, 1, { type: 'resign' });
  t = act(t, 0, { type: 'resign' });
  assert.equal(t.phase, 'over');
  assert.deepEqual(t.result.winners, []);
});

test('a broke player sits out', () => {
  let s = rig(R.createGame(2, { rounds: 5, seed: 7, chips: 100 }), ['9s', '5d', 'Kc', '2h']); // Player wins
  s = act(s, 0, { type: 'bet', kind: 'banker', amount: 100 });
  s = act(s, 0, { type: 'deal' });
  s = act(s, 1, { type: 'deal' });
  assert.deepEqual(s.out, [true, false]);
  assert.equal(s.turn, 1);
});

test('bots play whole games legally at every table size', () => {
  const lv = ['easy', 'normal', 'high'];
  for (let g = 0; g < 24; g++) {
    const players = 1 + (g % 6);
    let s = R.createGame(players, { rounds: g % 3 ? 10 : 30, seed: 200 + g, chips: g % 4 ? 1000 : 100 });
    let n = 0;
    while (s.phase !== 'over') {
      const a = chooseAction(R.viewFor(s), s.turn, lv[(g + s.turn) % 3]);
      const r = R.applyAction(s, s.turn, a);
      assert.ok(r.ok, `${JSON.stringify(a)}: ${r.error}`);
      assert.equal(r.state.moves, s.moves + 1);
      s = r.state;
      assert.ok(++n < 5000);
      assert.ok(s.chips.every((c) => c >= 0 && Number.isInteger(c)));
    }
    const rk = s.result.ranking;
    assert.equal(rk.length, players);
    assert.deepEqual(rk.map((r) => r.seat).sort(), [...Array(players).keys()]);
    assert.ok(s.result.winners.every((w) => rk.find((r) => r.seat === w).place === 1));
  }
});
