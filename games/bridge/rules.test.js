import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction } from './bot.js';
import { chooseCall, readAuction } from './bidding.js';
import { chooseCard } from './play.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const act = (s, seat, a) => ok(R.applyAction(s, seat, a));
const bid = (call) => R.callToAction(call);
const calls = (s, list) => { for (const c of list) s = act(s, s.turn, bid(c)); return s; };
const C = (level, strain, doubled = 0) => ({ level, strain, doubled });
const botMove = (s, level = 'normal', opts = {}) => { const seat = s.turn; return act(s, seat, chooseAction(R.viewFor(s, seat), seat, level, opts)); };

test('scoring: the standard examples', () => {
  assert.equal(R.scoreContract(C(4, 'S'), false, 10), 420);
  assert.equal(R.scoreContract(C(3, 'N'), true, 10), 630);
  assert.equal(R.scoreContract(C(1, 'N', 1), true, 5), -500);
  assert.equal(R.scoreContract(C(6, 'H'), false, 12), 980);
  assert.equal(R.scoreContract(C(7, 'N'), true, 13), 2220);
});

test('scoring: part scores, games, minors and overtricks', () => {
  assert.equal(R.scoreContract(C(1, 'C'), false, 7), 70);
  assert.equal(R.scoreContract(C(2, 'H'), false, 9), 140);
  assert.equal(R.scoreContract(C(1, 'N'), false, 7), 90);
  assert.equal(R.scoreContract(C(1, 'N'), true, 9), 150);
  assert.equal(R.scoreContract(C(3, 'N'), false, 9), 400);
  assert.equal(R.scoreContract(C(5, 'D'), false, 11), 400);
  assert.equal(R.scoreContract(C(5, 'C'), true, 12), 620);
  assert.equal(R.scoreContract(C(4, 'D'), false, 10), 130); // 80 is not a game
  assert.equal(R.scoreContract(C(4, 'H'), true, 12), 680);
  assert.equal(R.scoreContract(C(6, 'N'), true, 12), 1440);
  assert.equal(R.scoreContract(C(7, 'C'), false, 13), 1440);
  assert.equal(R.scoreContract(C(7, 'S'), true, 13), 2210);
  assert.equal(R.scoreContract(C(6, 'S'), false, 13), 1010);
});

test('scoring: doubled and redoubled contracts', () => {
  assert.equal(R.scoreContract(C(2, 'H', 1), false, 8), 470); // 120 trick score makes it a game, + insult 50
  assert.equal(R.scoreContract(C(1, 'C', 1), false, 7), 140); // 40 + 50 part score + 50 insult
  assert.equal(R.scoreContract(C(1, 'N', 1), false, 8), 280); // 80 + 50 + 50 + 100 overtrick
  assert.equal(R.scoreContract(C(1, 'N', 1), true, 8), 380);
  assert.equal(R.scoreContract(C(1, 'N', 2), false, 7), 560); // 160 + 300 + 100
  assert.equal(R.scoreContract(C(1, 'N', 2), true, 8), 1160); // 160 + 500 + 100 + 400
  assert.equal(R.scoreContract(C(4, 'S', 1), true, 10), 790);
  assert.equal(R.scoreContract(C(3, 'N', 1), false, 10), 650);
  assert.equal(R.scoreContract(C(7, 'N', 2), true, 13), 2980);
});

test('scoring: undertricks', () => {
  assert.equal(R.scoreContract(C(4, 'S'), false, 9), -50);
  assert.equal(R.scoreContract(C(4, 'S'), true, 7), -300);
  assert.equal(R.scoreContract(C(3, 'N', 1), false, 8), -100);
  assert.equal(R.scoreContract(C(3, 'N', 1), false, 7), -300);
  assert.equal(R.scoreContract(C(3, 'N', 1), false, 6), -500);
  assert.equal(R.scoreContract(C(3, 'N', 1), false, 5), -800);
  assert.equal(R.scoreContract(C(3, 'N', 1), false, 4), -1100);
  assert.equal(R.scoreContract(C(3, 'N', 1), true, 8), -200);
  assert.equal(R.scoreContract(C(3, 'N', 1), true, 6), -800);
  assert.equal(R.scoreContract(C(3, 'N', 2), false, 7), -600);
  assert.equal(R.scoreContract(C(3, 'N', 2), true, 7), -1000);
  assert.equal(R.scoreContract(C(7, 'N'), true, 0), -1300);
});

test('Chicago vulnerability and dealers', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(R.vulnerability), [[false, false], [false, true], [true, false], [true, true], [false, false], [false, true]]);
  let s = R.createGame(4, { seed: 1, deals: 8 });
  assert.equal(s.dealer, 0);
  s = calls(s, ['P', 'P', 'P', 'P']);
  assert.equal(s.dealNo, 2);
  assert.equal(s.dealer, 1);
  assert.deepEqual(s.vul, [false, true]);
  assert.equal(s.turn, 1);
  assert.deepEqual(s.history[0].points, [0, 0]);
  assert.equal(s.history[0].contract, null);
});

test('auction: legal calls, doubles, redoubles and the declarer', () => {
  let s = R.createGame(4, { seed: 2 });
  assert.deepEqual(R.legalCalls(s.auction, 0).slice(0, 3), ['P', '1C', '1D']);
  assert.match(R.applyAction(s, 0, { type: 'double' }).error, /double/);
  assert.match(R.applyAction(s, 1, { type: 'pass' }).error, /not your turn/);
  assert.match(R.applyAction(s, 0, { type: 'bid', level: 8, strain: 'S' }).error, /call/);
  assert.match(R.applyAction(s, 0, { type: 'bid', level: 1, strain: 'X' }).error, /call/);
  s = calls(s, ['1H']); // N
  assert.match(R.applyAction(s, 1, bid('1C')).error, /higher/);
  assert.match(R.applyAction(s, 1, bid('1H')).error, /higher/);
  assert.match(R.applyAction(s, 1, { type: 'redouble' }).error, /redouble/);
  s = calls(s, ['X']); // E doubles
  assert.match(R.applyAction(s, 2, { type: 'double' }).error, /double/);
  s = calls(s, ['XX']); // S redoubles
  assert.ok(!R.legalCalls(s.auction, 3).includes('X'));
  s = calls(s, ['P', 'P']);
  assert.equal(s.phase, 'auction');
  s = calls(s, ['2C', 'P', '2H', 'P', '4H', 'P', 'P', 'P']);
  assert.equal(s.phase, 'play');
  // Auction: N 1H, E X, S XX, W P, N P, E 2C, S P, W 2H, N P, E 4H, then passes. E/W's hearts were first named by W.
  assert.deepEqual(s.contract, { level: 4, strain: 'H', doubled: 0, declarer: 3 });
  assert.equal(s.dummy, 1);
  assert.equal(s.toPlay, 0, 'left of declarer leads');
  assert.equal(s.turn, 0);
});

test('auction info: doubled contract, and partners naming the strain first', () => {
  const a = [[0, '1S'], [1, 'P'], [2, '2S'], [3, 'X'], [0, 'P'], [1, 'P'], [2, 'P']].map(([seat, call]) => ({ seat, call }));
  assert.deepEqual(R.contractOf(a), { level: 2, strain: 'S', doubled: 1, declarer: 0 });
  const b = [[0, '1D'], [1, '1S'], [2, 'P'], [3, '3S'], [0, 'X'], [1, 'XX'], [2, 'P'], [3, 'P'], [0, 'P']].map(([seat, call]) => ({ seat, call }));
  assert.deepEqual(R.contractOf(b), { level: 3, strain: 'S', doubled: 2, declarer: 1 });
  assert.equal(R.contractOf(b.slice(0, 8)), null);
});

// A position after the auction 1NT by North, all pass: East leads.
function oneNT(seed = 3) {
  let s = R.createGame(4, { seed });
  s = calls(s, ['1N', 'P', 'P', 'P']);
  return s;
}

test('play: dummy is exposed after the lead and played by the declarer', () => {
  let s = oneNT();
  assert.equal(s.contract.declarer, 0);
  assert.equal(s.dummy, 2);
  assert.equal(s.turn, 1);
  assert.equal(R.viewFor(s, 1).dummyCards, null, 'dummy is hidden before the opening lead');
  s = act(s, 1, { type: 'play', card: s.hands[1][0] });
  assert.equal(s.toPlay, 2);
  assert.equal(s.turn, 0, 'the declarer plays for dummy');
  assert.match(R.applyAction(s, 2, { type: 'play', card: s.hands[2][0] }).error, /declarer/);
  for (const seat of [-1, 0, 1, 2, 3]) assert.deepEqual(R.viewFor(s, seat).dummyCards, s.hands[2]);
  assert.match(R.applyAction(s, 0, { type: 'play', card: s.hands[0][0] }).error, /dummy/);
  const led = s.trick[0].card[1];
  const dummyCard = R.playable(s, 0)[0];
  if (s.hands[2].some((c) => c[1] === led)) assert.equal(dummyCard[1], led);
  s = act(s, 0, { type: 'play', card: dummyCard });
  assert.equal(s.toPlay, 3);
  assert.equal(s.turn, 3);
  assert.equal(s.last.by, 0);
  assert.equal(s.last.seat, 2);
});

test('play: follow suit, trumps win, the winner leads', () => {
  let s = oneNT(4);
  s.contract.strain = 'S';
  s.hands = [['2h', 'As'], ['Kh', '3c'], ['5h', '4d'], ['2s', '7c']];
  const before = structuredClone(s);
  assert.match(R.applyAction(s, 1, { type: 'play', card: 'Ah' }).error, /not in your hand/);
  s = act(s, 1, { type: 'play', card: 'Kh' });
  assert.match(R.applyAction(s, 0, { type: 'play', card: '4d' }).error, /follow suit/);
  s = act(s, 0, { type: 'play', card: '5h' });
  s = act(s, 3, { type: 'play', card: '2s' }); // West ruffs
  s = act(s, 0, { type: 'play', card: '2h' });
  assert.equal(s.lastTrick.winner, 3);
  assert.equal(s.toPlay, 3);
  assert.deepEqual(s.won, [0, 1]);
  assert.deepEqual(before.trick, []);
  assert.equal(before.hands[1].length, 2, 'input not mutated');
});

test('a full deal is scored for the right side', () => {
  let s = R.createGame(4, { seed: 5 });
  s = calls(s, ['P', '3N', 'P', 'P', 'P']); // East declares 3NT, not vulnerable
  assert.equal(s.contract.declarer, 1);
  while (s.dealNo === 1) s = act(s, s.turn, { type: 'play', card: R.playable(s, s.turn)[0] });
  const h = s.history[0];
  const expect = R.scoreContract({ level: 3, strain: 'N', doubled: 0 }, false, h.tricks);
  if (expect > 0) assert.deepEqual(h.points, [0, expect]); else assert.deepEqual(h.points, [-expect, 0]);
  assert.deepEqual(s.totals, h.points);
  assert.equal(h.tricks + (13 - h.tricks), 13);
  assert.equal(s.lastDeal.hands.flat().length, 52);
});

test('views hide other hands, the seed and the deal', () => {
  const s = R.createGame(4, { seed: 6 });
  const v = R.viewFor(s, 2);
  assert.equal(v.seed, undefined);
  assert.equal(v.dealt, undefined);
  assert.deepEqual(v.hands.map((h) => (Array.isArray(h) ? 'cards' : h)), [13, 13, 'cards', 13]);
  assert.equal(v.dummyCards, null);
  assert.deepEqual(R.viewFor(s, -1).hands, [13, 13, 13, 13]);
  assert.ok(!JSON.stringify(R.viewFor(s, -1)).includes(s.hands[0].join('","')));
  assert.equal(R.applyAction(s, s.turn, { type: 'teleport' }).ok, false);
  assert.equal(R.applyAction(s, s.turn, null).ok, false);
});

test('a player who leaves is played by the computer and their side places last', () => {
  let s = R.createGame(4, { seed: 8, deals: 4 });
  s = act(s, 1, { type: 'resign' });
  assert.equal(R.applyAction(s, 1, { type: 'resign' }).ok, false);
  let n = 0;
  while (s.phase !== 'over') { assert.notEqual(s.turn, 1); s = botMove(s, 'normal', { samples: 12 }); assert.ok(++n < 2000); }
  const r = s.result;
  assert.deepEqual(r.ranking.filter((x) => x.place === 2).map((x) => x.seat).sort(), [1, 3]);
  assert.deepEqual(r.winners.sort(), [0, 2]);
  assert.ok(r.ranking.find((x) => x.seat === 1).resigned);
  // Everyone leaving ends the game at once.
  let t = R.createGame(4, { seed: 9 });
  for (const i of [0, 1, 2, 3]) t = act(t, i, { type: 'resign' });
  assert.equal(t.phase, 'over');
  assert.equal(t.result.ranking.length, 4);
});

test('the leaver\'s side places last even when ahead', () => {
  let s = R.createGame(4, { seed: 10, deals: 4 });
  s.totals = [5000, 0];
  s = act(s, 2, { type: 'resign' });
  while (s.phase !== 'over') s = botMove(s, 'easy');
  assert.ok(s.totals[0] > s.totals[1]);
  assert.deepEqual(s.result.winners.sort(), [1, 3]);
  assert.equal(s.result.ranking.find((x) => x.seat === 0).place, 2);
});

test('bidding: openings and responses follow the system', () => {
  const view = (hand, auction = [], seat = 0) => ({ phase: 'auction', turn: seat, hands: [0, 1, 2, 3].map((i) => (i === seat ? hand : 13)), auction, vul: [false, false], dealer: 0 });
  const H = (str) => str.split(' ');
  // 16 balanced: 1NT.
  assert.equal(chooseCall(view(H('As Ks Ts 9s Ah 4h 3h Kd 5d 6d Qc 7c 2c')), 0), '1N');
  // 13 with five spades: 1S.
  assert.equal(chooseCall(view(H('As Ks Qs 7s 6s Ah 4h 3h 5d 6d 7c 2c Jd')), 0), '1S');
  // 12, no five-card suit: the longer minor (1D), or 1C with 3-3.
  assert.equal(chooseCall(view(H('As Ks 7s 6s 4h 3h Ad 6d 7d 2d 7c 2c Jc')), 0), '1D');
  assert.equal(chooseCall(view(H('As Ks 7s 6s 4h 3h Ah 6d 7d 2d 7c 2c Jc')), 0), '1C');
  // 6 points: pass; weak two with a good six-card heart suit.
  assert.equal(chooseCall(view(H('2s 3s 4s 5d 6d 7d 8c 9c Tc Jc Qd 2h 3h')), 0), 'P');
  assert.equal(chooseCall(view(H('Ah Kh 9h 7h 6h 2h 3s 4s 5d 6d 8c 9c Tc')), 0), '2H');
  // Partner (N) opened 1S; South with 3 spades and 8 points raises to 2S; with 13 bids game.
  const after1S = [{ seat: 0, call: '1S' }, { seat: 1, call: 'P' }];
  assert.equal(chooseCall(view(H('Qs 7s 6s Kh 4h 3h 6d 7d 2d 7c 2c Jc 9c'), after1S, 2), 2), '2S');
  assert.equal(chooseCall(view(H('Qs 7s 6s Kh Ah 3h Ad 7d 2d 7c 2c Jc 9c'), after1S, 2), 2), '4S');
  // Partner opened 1NT; 10 balanced points: 3NT; a four-card heart suit and 9: Stayman.
  const after1N = [{ seat: 0, call: '1N' }, { seat: 1, call: 'P' }];
  assert.equal(chooseCall(view(H('Qs 7s 6s Kh 4h 3h Ad 7d 2d 7c 2c Jc 9c'), after1N, 2), 2), '3N');
  assert.equal(chooseCall(view(H('Qs 7s Kh 4h 3h 5h Ad 7d 2d 7c 2c 8c 9c'), after1N, 2), 2), '2C');
  // Opponent opened 1H: takeout double with shortness and support for the rest.
  const after1H = [{ seat: 0, call: '1H' }];
  assert.equal(chooseCall(view(H('As Ks 7s 6s 4h Ad Kd 7d 2d 7c 2c Jc 9c'), after1H, 1), 1), 'X');
  // ... overcall 1S with a good five-card suit and 9 points.
  assert.equal(chooseCall(view(H('As Ks Js 6s 5s 4h 3h 7d 2d 7c 2c Jc 9c'), after1H, 1), 1), '1S');
  // Easy only opens simply.
  assert.equal(chooseCall(view(H('Ah Kh 9h 7h 6h 2h 3s 4s 5d 6d 8c 9c Tc')), 0, 'easy'), 'P');
});

test('reading the auction: ranges shown by a 1NT opening and a raise', () => {
  const info = readAuction([{ seat: 0, call: '1N' }, { seat: 1, call: 'P' }, { seat: 2, call: '3N' }]);
  assert.deepEqual([info[0].min, info[0].max, info[0].bal], [15, 17, true]);
  assert.deepEqual([info[2].min, info[2].max], [10, 15]);
  const i2 = readAuction([{ seat: 0, call: '1H' }, { seat: 1, call: 'P' }, { seat: 2, call: '2H' }]);
  assert.equal(i2[0].len.H, 5);
  assert.deepEqual([i2[2].min, i2[2].max, i2[2].len.H], [6, 9, 3]);
});

test('bot bidding never goes absurdly high and finds most games', () => {
  let games = 0, bigHands = 0;
  for (let g = 0; g < 300; g++) {
    let s = R.createGame(4, { seed: 20000 + g, deals: 1 });
    const pts = [R.hcp(s.hands[0]) + R.hcp(s.hands[2]), R.hcp(s.hands[1]) + R.hcp(s.hands[3])];
    while (s.phase === 'auction') s = botMove(s);
    const c = s.contract;
    if (c) {
      const side = R.team(c.declarer);
      if (c.level >= 6) assert.ok(pts[side] >= 27, `slam with ${pts[side]} points (seed ${20000 + g})`);
      if (c.level >= 4 && !c.doubled) assert.ok(pts[side] >= 16, `${R.contractLabel(c)} with ${pts[side]} points (seed ${20000 + g})`);
    }
    for (const t of [0, 1]) {
      if (pts[t] < 27) continue;
      bigHands++;
      if (c && R.team(c.declarer) === t && (c.level >= 4 || (c.level === 3 && c.strain === 'N'))) games++;
    }
  }
  assert.ok(games >= bigHands * 0.75, `games bid on ${games} of ${bigHands} hands with 27+ points`);
});

test('bot card play: always a legal card, from the right hand, without errors', () => {
  for (let g = 0; g < 4; g++) {
    let s = R.createGame(4, { seed: 30000 + g, deals: 1 });
    while (s.phase === 'auction') s = botMove(s, 'normal');
    while (s.phase === 'play') {
      const seat = s.turn;
      const v = R.viewFor(s, seat);
      for (const lv of ['easy', 'normal']) {
        const card = chooseCard(v, seat, lv, { samples: 8 }); // no try/catch here: errors must surface
        assert.ok(R.playable(s, seat).includes(card), `${lv} chose ${card}`);
      }
      s = act(s, seat, { type: 'play', card: chooseCard(v, seat, 'normal', { samples: 8 }) });
    }
  }
});

test('bots play 24 whole games with only legal moves', () => {
  for (let g = 0; g < 24; g++) {
    let s = R.createGame(4, { seed: 100 + g, deals: g % 6 === 0 ? 8 : 4 });
    const lv = (i) => ((g + i) % 3 ? 'normal' : 'easy');
    let n = 0;
    while (s.phase !== 'over') {
      const seat = s.turn;
      const v = R.viewFor(s, seat);
      const a = chooseAction(v, seat, lv(seat), { samples: 12 });
      assert.ok(R.legalActions(s, seat).some((x) => x.type === a.type && x.card === a.card && x.level === a.level && x.strain === a.strain), JSON.stringify(a));
      const next = act(s, seat, a);
      assert.equal(next.moves, s.moves + 1);
      s = next;
      if (s.phase === 'play') assert.equal(s.hands.flat().length + s.trick.length + 4 * s.trickNo, 52);
      assert.ok(++n < 3000);
    }
    const r = s.result;
    assert.equal(s.history.length, s.deals);
    assert.equal(r.ranking.length, 4);
    assert.equal(Math.min(...r.ranking.map((x) => x.place)), 1);
    for (const w of r.winners) assert.equal(r.ranking.find((x) => x.seat === w).place, 1);
    // Partners share a place.
    assert.equal(r.ranking.find((x) => x.seat === 0).place, r.ranking.find((x) => x.seat === 2).place);
  }
});

test('normal partnerships beat easy ones (same cards both ways round)', () => {
  const run = (seed, normalSide) => {
    let s = R.createGame(4, { seed, deals: 4 });
    while (s.phase !== 'over') s = botMove(s, R.team(s.turn) === normalSide ? 'normal' : 'easy');
    return s.totals[normalSide] - s.totals[1 - normalSide];
  };
  let wins = 0;
  for (let g = 0; g < 16; g++) if (run(4000 + g, 0) + run(4000 + g, 1) > 0) wins++;
  assert.ok(wins >= 11, `normal won ${wins} of 16`); // about 95% over many sets
});
