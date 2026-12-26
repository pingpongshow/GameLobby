// End-to-end scenarios against a running server (local in tests, or the deployed one).
// Each takes the base URL and a log function, and throws on any failure.
import assert from 'node:assert/strict';
import { Client } from './client.js';
import { legalActions } from '../games/hedgerow/rules.js';
import { chooseAction } from '../games/hedgerow/bot.js';
import * as mancalaBot from '../games/mancala/bot.js';
import * as checkersBot from '../games/checkers/bot.js';
import * as checkersRules from '../games/checkers/rules.js';
import * as reversiBot from '../games/reversi/bot.js';
import * as backgammonBot from '../games/backgammon/bot.js';
import * as blackjackBot from '../games/blackjack/bot.js';
import * as rouletteBot from '../games/roulette/bot.js';
import * as holdemBot from '../games/holdem/bot.js';
import * as heartsBot from '../games/hearts/bot.js';
import * as spadesBot from '../games/spades/bot.js';
import * as crazyeightsBot from '../games/crazyeights/bot.js';
import * as cribbageBot from '../games/cribbage/bot.js';
import * as euchreBot from '../games/euchre/bot.js';
import * as ohhellBot from '../games/ohhell/bot.js';
import * as ginrummyBot from '../games/ginrummy/bot.js';
import * as pinochleBot from '../games/pinochle/bot.js';
import * as hotdiceBot from '../games/hotdice/bot.js';
import * as shuttheboxBot from '../games/shutthebox/bot.js';
import * as bingoBot from '../games/bingo/bot.js';
import * as morrisBot from '../games/morris/bot.js';
import * as fiveinarowBot from '../games/fiveinarow/bot.js';
import * as starhopBot from '../games/starhop/bot.js';
import * as pachisiBot from '../games/pachisi/bot.js';
import * as dominoesBot from '../games/dominoes/bot.js';
import * as traindominoesBot from '../games/traindominoes/bot.js';
import * as mahjongBot from '../games/mahjong/bot.js';
import * as bridgeBot from '../games/bridge/bot.js';
import * as canastaBot from '../games/canasta/bot.js';
import * as spiteandmaliceBot from '../games/spiteandmalice/bot.js';
import * as crapsBot from '../games/craps/bot.js';
import * as baccaratBot from '../games/baccarat/bot.js';
import * as fivecarddrawBot from '../games/fivecarddraw/bot.js';
import * as sevencardstudBot from '../games/sevencardstud/bot.js';
import * as xiangqiBot from '../games/xiangqi/bot.js';
import * as hexBot from '../games/hex/bot.js';
import * as fencesBot from '../games/fences/bot.js';
import * as ultimatetttBot from '../games/ultimatettt/bot.js';
import * as wordtilesBot from '../games/wordtiles/bot.js';
import * as minesweepBot from '../games/minesweep/bot.js';
import * as numberplaceBot from '../games/numberplace/bot.js';
import * as solitaireRules from '../games/solitaire/rules.js';

// Scoring written independently of rules.js: flood fill over the walls map.
export function independentScore(view) {
  const n = view.size;
  const blocked = (r, c, dr, dc) => {
    const r2 = r + dr, c2 = c + dc;
    if (r2 < 0 || c2 < 0 || r2 >= n || c2 >= n) return true;
    const key = dr === 1 ? `${r},${c},S` : dr === -1 ? `${r2},${c2},S` : dc === 1 ? `${r},${c},E` : `${r2},${c2},E`;
    return key in view.walls;
  };
  const at = {};
  view.pieces.forEach((ps, seat) => ps.forEach((q) => { if (q && !view.resigned[seat]) at[`${q.r},${q.c}`] = seat; }));
  const seen = new Set();
  const scores = Array(view.players).fill(0);
  const largest = Array(view.players).fill(0);
  let contested = 0;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (seen.has(`${r},${c}`)) continue;
    const queue = [[r, c]]; seen.add(`${r},${c}`);
    const owners = new Set(); let size = 0;
    while (queue.length) {
      const [a, b] = queue.shift(); size++;
      if (`${a},${b}` in at) owners.add(at[`${a},${b}`]);
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = `${a + dr},${b + dc}`;
        if (!blocked(a, b, dr, dc) && !seen.has(k)) { seen.add(k); queue.push([a + dr, b + dc]); }
      }
    }
    if (owners.size > 1) contested++;
    if (owners.size === 1) { const [p] = owners; scores[p] += size; largest[p] = Math.max(largest[p], size); }
  }
  const best = Math.max(...scores.map((s, p) => (view.resigned[p] ? -1 : s)));
  const tops = scores.map((s, p) => p).filter((p) => !view.resigned[p] && scores[p] === best);
  const bestLargest = Math.max(...tops.map((p) => largest[p]));
  const winners = tops.filter((p) => largest[p] === bestLargest);
  return { scores, largest, winners, contested };
}

function checkFinalScore(t, log) {
  assert.equal(t.status, 'over');
  const mine = independentScore(t.view);
  assert.equal(mine.contested, 0, 'no region may still hold two players');
  const got = t.seats.map((_, seat) => t.result.ranking.find((x) => x.seat === seat).score);
  assert.deepEqual(got, mine.scores, 'server scores match an independent flood fill');
  assert.deepEqual([...t.result.winners].sort(), mine.winners.sort(), 'winners match');
  log(`  final: ${t.seats.map((s, i) => `${s.name}=${got[i]}`).join(', ')}; winner(s): ${t.result.winners.map((w) => t.seats[w].name).join(' & ')}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Plays humans in turn until the game ends. hooks.beforeMove(ctx) can inject checks.
async function playOut(clients, tableId, hooks = {}, pick = (view, seat) => chooseAction(view, seat, 'easy')) {
  const watcher = () => clients.find((c) => c.ws.readyState === 1 && c.table(tableId));
  let guard = 0;
  for (;;) {
    const t = watcher().table(tableId);
    if (t.status === 'over') return t;
    const seat = t.currentSeat;
    const actor = clients.find((c) => c.table(tableId)?.yourSeat === seat && c.ws.readyState === 1);
    const moves = t.view.moves;
    if (!actor) { // a bot (or a disconnected human the hook will bring back) is on turn
      await Promise.all(clients.filter((c) => c.ws.readyState === 1 && c.table(tableId)).map((c) =>
        c.waitFor(() => { const x = c.table(tableId); return x.view.moves !== moves || x.status === 'over'; }, 'bot move')));
      continue;
    }
    if (hooks.beforeMove) {
      const replaced = await hooks.beforeMove({ t, seat, actor, clients });
      if (replaced) { clients = replaced; continue; }
    }
    const view = t.view;
    const action = pick(view, seat);
    const r = await actor.request({ type: 'action', tableId, action });
    assert.equal(r.type, 'ok', `move rejected: ${r.message}`);
    // Every connected client must see the move before the next turn is read (they can lag over a network).
    await Promise.all(clients.filter((c) => c.ws.readyState === 1 && c.table(tableId)).map((c) =>
      c.waitFor(() => { const x = c.table(tableId); return x.view.moves > moves || x.status === 'over'; }, 'move applied')));
    if (++guard > 1500) throw new Error('game did not end');
  }
}

export async function humansGame(base, n, log = console.log) {
  log(`${n}-player human game`);
  const names = ['Ada', 'Bo', 'Cy', 'Di'].slice(0, n).map((x) => `${x}-${Math.random().toString(36).slice(2, 5)}`);
  let clients = await Promise.all(names.map((name) => new Client(base, { name }).connect({ type: 'lobby', gameId: 'hedgerow' })));
  const [host, ...others] = clients;

  // Lobby presence counts.
  await host.waitFor(() => host.games.find((g) => g.id === 'hedgerow')?.waiting >= n, 'lobby count');
  const created = await host.request({ type: 'createTable', gameId: 'hedgerow', options: { turnSeconds: 0 } });
  assert.equal(created.type, 'tableCreated');
  const id = created.tableId;
  for (const c of others) c.send({ type: 'joinTable', tableId: id });
  await host.waitFor(() => host.lobby?.tables.find((t) => t.id === id)?.seats.length === n, 'everyone seated (lobby list)');
  log(`  table ${id} has ${n} seats in the lobby list`);

  for (const c of clients) c.send({ type: 'view', view: { type: 'table', tableId: id } });
  await Promise.all(clients.map((c) => c.waitFor(() => c.table(id), 'table view')));
  const notHost = await others[0].request({ type: 'startTable', tableId: id });
  assert.equal(notHost.type, 'error', 'only the host may start');
  const started = await host.request({ type: 'startTable', tableId: id });
  assert.equal(started.type, 'ok');
  await host.waitFor(() => host.table(id)?.status === 'playing', 'game started');
  await host.waitFor(() => host.games.find((g) => g.id === 'hedgerow')?.playing >= 1, 'in-progress count');
  log('  started; home page counts it as in progress');

  let illegalDone = false, reconnectDone = false;
  const t = await playOut(clients, id, {
    async beforeMove({ t, seat, actor, clients: cs }) {
      // Illegal moves, once the move phase starts: out of turn, too far, hedge on the board edge.
      if (!illegalDone && t.view.phase === 'move') {
        illegalDone = true;
        const other = cs.find((c) => c !== actor);
        const moves = t.view.moves;
        const outOfTurn = await other.request({ type: 'action', tableId: id, action: legalActions(t.view, seat)[0] });
        assert.equal(outOfTurn.type, 'error'); assert.match(outOfTurn.message, /not your turn/);
        const p = t.view.pieces[seat][0];
        const far = { type: 'move', piece: 0, to: { r: (p.r + 3) % 7, c: p.c }, wall: 'N' };
        const tooFar = await actor.request({ type: 'action', tableId: id, action: far });
        assert.equal(tooFar.type, 'error'); assert.match(tooFar.message, /cannot reach/);
        const edgeSide = p.r === 0 ? 'N' : p.r === 6 ? 'S' : p.c === 0 ? 'W' : p.c === 6 ? 'E' : null;
        if (edgeSide) {
          const edge = await actor.request({ type: 'action', tableId: id, action: { type: 'move', piece: 0, to: p, wall: edgeSide } });
          assert.equal(edge.type, 'error');
        }
        const garbage = await actor.request({ type: 'action', tableId: id, action: { type: 'teleport' } });
        assert.equal(garbage.type, 'error');
        await sleep(50);
        assert.equal(actor.table(id).view.moves, moves, 'rejected moves change nothing');
        log(`  illegal moves rejected: "${outOfTurn.message}", "${tooFar.message}"`);
      }
      // Reconnect: once 10 moves in, the player on turn drops and comes back with the same id.
      if (!reconnectDone && t.view.moves >= 10) {
        reconnectDone = true;
        const watcher = cs.find((c) => c !== actor);
        await actor.close();
        await watcher.waitFor(() => watcher.table(id).seats[seat].online === false, 'seat shows offline');
        const back = new Client(base, { playerId: actor.playerId, label: `${actor.label}-again` });
        await back.connect({ type: 'table', tableId: id });
        const bt = await back.waitFor(() => back.table(id), 'table after reconnect');
        assert.equal(bt.yourSeat, seat, 'same seat after reconnect');
        assert.equal(bt.view.moves, t.view.moves, 'game state kept');
        assert.equal(back.name, actor.name, 'name kept');
        await watcher.waitFor(() => watcher.table(id).seats[seat].online === true, 'seat back online');
        log(`  ${actor.name} disconnected at move ${t.view.moves} and rejoined seat ${seat + 1}`);
        return cs.map((c) => (c === actor ? back : c));
      }
      return null;
    },
  });
  assert.ok(illegalDone && reconnectDone, 'checks ran');
  log(`  game over after ${t.view.moves} moves (${t.result.reason})`);
  checkFinalScore(t, log);
  const all = [...clients];
  await Promise.all(all.map((c) => c.close().catch(() => {})));
  return t;
}

export async function humanVsBots(base, bots, level, log = console.log) {
  log(`1 human vs ${bots} ${level} bot(s)`);
  const me = await new Client(base, { name: `Solo-${Math.random().toString(36).slice(2, 5)}` }).connect({ type: 'lobby', gameId: 'hedgerow' });
  const r = await me.request({ type: 'quickPlay', gameId: 'hedgerow', bots, level });
  assert.equal(r.type, 'tableCreated');
  me.send({ type: 'view', view: { type: 'table', tableId: r.tableId } });
  const t0 = await me.waitFor(() => me.table(r.tableId), 'table');
  assert.equal(t0.seats.length, bots + 1);
  assert.equal(t0.seats.filter((s) => s.bot).length, bots);
  const t = await playOut([me], r.tableId);
  log(`  game over after ${t.view.moves} moves`);
  checkFinalScore(t, log);
  await me.close();
  return t;
}

export async function botsOnly(base, bots, log = console.log) {
  log(`${bots} bots only (watching)`);
  const me = await new Client(base, { name: `Watcher-${Math.random().toString(36).slice(2, 5)}` }).connect({ type: 'lobby', gameId: 'hedgerow' });
  const r = await me.request({ type: 'quickPlay', gameId: 'hedgerow', bots, level: 'normal', watch: true });
  assert.equal(r.type, 'tableCreated');
  me.send({ type: 'view', view: { type: 'table', tableId: r.tableId } });
  const t = await me.waitFor(() => me.table(r.tableId)?.status === 'over' && me.table(r.tableId), 'bots finish', 120000);
  assert.equal(t.yourSeat, -1);
  assert.ok(t.seats.every((s) => s.bot));
  log(`  game over after ${t.view.moves} moves`);
  checkFinalScore(t, log);
  await me.close();
  return t;
}

// ---------- Mancala and Checkers ----------

const sumStores = (v) => v.pits[6] + v.pits[13];

export const TWO_PLAYER = {
  mancala: {
    pick: (view, seat) => mancalaBot.chooseAction(view, seat, 'easy'),
    // Sowing an opponent's pit and an empty pit must both be refused.
    illegal: (view, seat) => [{ type: 'sow', pit: seat === 0 ? 8 : 1 }, { type: 'sow', pit: seat === 0 ? 6 : 13 }],
    check(t, log) {
      const v = t.view;
      assert.equal(v.pits.filter((n, i) => i !== 6 && i !== 13).reduce((a, b) => a + b, 0), 0, 'all pits swept');
      assert.equal(sumStores(v), 48, 'every seed accounted for');
      const stores = [v.pits[6], v.pits[13]];
      const want = stores[0] === stores[1] ? [0, 1] : [stores[0] > stores[1] ? 0 : 1];
      assert.deepEqual([...t.result.winners].sort(), want);
      for (const x of t.result.ranking) assert.equal(x.score, stores[x.seat]);
      log(`  final stores ${stores.join(' : ')}; ${t.result.draw ? 'draw' : `winner ${t.seats[want[0]].name}`}`);
    },
  },
  checkers: {
    pick: (view, seat) => checkersBot.chooseAction(view, seat, 'easy'),
    // Moving a man backwards / sideways onto an occupied or light square.
    illegal: (view, seat) => {
      const from = checkersRules.legalMoves(view.board, seat)[0].path[0];
      return [{ type: 'move', path: [from, [from[0], from[1] + 2]] }, { type: 'move', path: [[0, 0], [1, 1]] }];
    },
    check(t, log) {
      const v = t.view;
      const r = t.result;
      if (r.draw) {
        assert.ok(['repetition', 'forty-moves'].includes(r.reason));
        assert.deepEqual([...r.winners].sort(), [0, 1]);
      } else {
        assert.equal(r.reason, 'no-moves');
        const loser = 1 - r.winners[0];
        assert.equal(checkersRules.legalMoves(v.board, loser).length, 0, 'loser has no legal move');
        assert.ok(checkersRules.legalMoves(v.board, r.winners[0]).length >= 0);
      }
      log(`  ${r.draw ? `draw (${r.reason})` : `${t.seats[r.winners[0]].name} wins (${r.reason})`} after ${v.moves} moves; ${r.ranking.map((x) => `${t.seats[x.seat].name}: ${x.detail}`).join(', ')}`);
    },
  },
};

// Two scripted humans: lobby, create, join, start, an illegal move, a reconnect, play to the end.
export async function twoHumans(base, gameId, log = console.log) {
  const G = TWO_PLAYER[gameId];
  log(`${gameId}: 2 humans`);
  const tag = Math.random().toString(36).slice(2, 5);
  let clients = await Promise.all(['Eve', 'Fin'].map((n) => new Client(base, { name: `${n}-${tag}` }).connect({ type: 'lobby', gameId })));
  const [host, guest] = clients;
  await host.waitFor(() => host.games.find((g) => g.id === gameId)?.waiting >= 2, 'lobby count');
  const { tableId: id } = await host.request({ type: 'createTable', gameId });
  assert.equal((await guest.request({ type: 'joinTable', tableId: id })).type, 'ok');
  for (const c of clients) c.send({ type: 'view', view: { type: 'table', tableId: id } });
  await Promise.all(clients.map((c) => c.waitFor(() => c.table(id)?.seats.length === 2, 'seated')));
  assert.equal((await host.request({ type: 'startTable', tableId: id })).type, 'ok');
  await host.waitFor(() => host.table(id)?.status === 'playing', 'started');

  let illegalDone = false, reconnectDone = false;
  const t = await playOut(clients, id, {
    async beforeMove({ t, seat, actor, clients: cs }) {
      if (!illegalDone && t.view.moves >= 1) {
        illegalDone = true;
        const moves = t.view.moves;
        const other = cs.find((c) => c !== actor);
        const outOfTurn = await other.request({ type: 'action', tableId: id, action: G.pick(t.view, seat) });
        assert.equal(outOfTurn.type, 'error');
        const msgs = [outOfTurn.message];
        for (const a of G.illegal(t.view, seat)) {
          const r = await actor.request({ type: 'action', tableId: id, action: a });
          assert.equal(r.type, 'error', `illegal ${JSON.stringify(a)} must be refused`);
          msgs.push(r.message);
        }
        await sleep(50);
        assert.equal(actor.table(id).view.moves, moves, 'rejected moves change nothing');
        log(`  illegal moves rejected: ${msgs.map((m) => `"${m}"`).join(', ')}`);
      }
      if (!reconnectDone && t.view.moves >= 6) {
        reconnectDone = true;
        await actor.close();
        const back = await new Client(base, { playerId: actor.playerId, label: 'again' }).connect({ type: 'table', tableId: id });
        const bt = await back.waitFor(() => back.table(id), 'table after reconnect');
        assert.equal(bt.yourSeat, seat);
        assert.equal(bt.view.moves, t.view.moves);
        log(`  ${actor.name} reconnected at move ${t.view.moves}`);
        return cs.map((c) => (c === actor ? back : c));
      }
      return null;
    },
  }, G.pick);
  assert.ok(illegalDone && reconnectDone);
  G.check(t, log);
  await Promise.all(clients.map((c) => c.close().catch(() => {})));
}

export async function humanVsBot(base, gameId, level, log = console.log) {
  log(`${gameId}: human vs ${level} bot`);
  const me = await new Client(base, { name: `Solo-${Math.random().toString(36).slice(2, 5)}` }).connect({ type: 'lobby', gameId });
  const r = await me.request({ type: 'quickPlay', gameId, bots: 1, level });
  assert.equal(r.type, 'tableCreated');
  me.send({ type: 'view', view: { type: 'table', tableId: r.tableId } });
  await me.waitFor(() => me.table(r.tableId), 'table');
  const t = await playOut([me], r.tableId, {}, TWO_PLAYER[gameId].pick);
  TWO_PLAYER[gameId].check(t, log);
  await me.close();
}

export async function botsOnlyGame(base, gameId, log = console.log) {
  log(`${gameId}: bot vs bot`);
  const me = await new Client(base, { name: 'Watcher' }).connect({ type: 'lobby', gameId });
  const r = await me.request({ type: 'quickPlay', gameId, bots: 2, level: 'normal', watch: true });
  me.send({ type: 'view', view: { type: 'table', tableId: r.tableId } });
  const t = await me.waitFor(() => me.table(r.tableId)?.status === 'over' && me.table(r.tableId), 'bots finish', 300000);
  assert.ok(t.seats.every((s) => s.bot));
  TWO_PLAYER[gameId].check(t, log);
  await me.close();
}

// ---------- Reversi, Backgammon and the card and casino games ----------

export const MORE_GAMES = {
  reversi: { pick: (v, seat) => reversiBot.chooseAction(v, seat, 'easy'), bots: 1, watchBots: 2, options: {} },
  backgammon: { pick: (v, seat) => backgammonBot.chooseAction(v, seat, 'easy'), bots: 1, watchBots: 2, options: {} },
  blackjack: { pick: (v, seat) => blackjackBot.chooseAction(v, seat, 'normal'), bots: 2, watchBots: 3, options: { rounds: 5 } },
  roulette: { pick: (v, seat) => rouletteBot.chooseAction(v, seat, 'easy'), bots: 2, watchBots: 4, options: { rounds: 5 } },
  holdem: { pick: (v, seat) => holdemBot.chooseAction(v, seat, 'easy'), bots: 2, watchBots: 4, options: { chips: 500, blindsEvery: 5, hands: 20 } },
  hearts: { pick: (v, seat) => heartsBot.chooseAction(v, seat, 'easy'), bots: 3, watchBots: 4, options: { target: 50 } },
  spades: { pick: (v, seat) => spadesBot.chooseAction(v, seat, 'easy'), bots: 3, watchBots: 4, options: { target: 200 } },
  crazyeights: { pick: (v, seat) => crazyeightsBot.chooseAction(v, seat, 'easy'), bots: 2, watchBots: 4, options: { target: 0 } },
  cribbage: { pick: (v, seat) => cribbageBot.chooseAction(v, seat, 'easy'), bots: 1, watchBots: 2, options: { target: 61 } },
  euchre: { pick: (v, seat) => euchreBot.chooseAction(v, seat, 'easy'), bots: 3, watchBots: 4, options: { target: 5 } },
  ohhell: { pick: (v, seat) => ohhellBot.chooseAction(v, seat, 'easy'), bots: 2, watchBots: 5, options: { length: 'short' } },
  ginrummy: { pick: (v, seat) => ginrummyBot.chooseAction(v, seat, 'easy'), bots: 1, watchBots: 2, options: { target: 50 } },
  pinochle: { pick: (v, seat) => pinochleBot.chooseAction(v, seat, 'easy'), bots: 3, watchBots: 4, options: { target: 500 } },
  hotdice: { pick: (v, seat) => hotdiceBot.chooseAction(v, seat, 'easy'), bots: 1, watchBots: 3, options: { target: 2000 } },
  shutthebox: { pick: (v, seat) => shuttheboxBot.chooseAction(v, seat, 'easy'), bots: 1, watchBots: 4, options: { rounds: 1 } },
  bingo: { pick: (v, seat) => bingoBot.chooseAction(v, seat, 'easy'), bots: 3, watchBots: 6, options: { pattern: 'line' } },
  morris: { pick: (v, seat) => morrisBot.chooseAction(v, seat, 'easy'), bots: 1, watchBots: 2, options: {} },
  fiveinarow: { pick: (v, seat) => fiveinarowBot.chooseAction(v, seat, 'easy'), bots: 1, watchBots: 2, options: {} },
  starhop: { pick: (v, seat) => starhopBot.chooseAction(v, seat, 'easy'), bots: 2, watchBots: 3, options: { maxRounds: 30 } },
  pachisi: { pick: (v, seat) => pachisiBot.chooseAction(v, seat, 'easy'), bots: 1, watchBots: 4, options: { pawns: 2 } },
  dominoes: { pick: (v, seat) => dominoesBot.chooseAction(v, seat, 'easy'), bots: 2, watchBots: 4, options: { target: 0 } },
  traindominoes: { pick: (v, seat) => traindominoesBot.chooseAction(v, seat, 'easy'), bots: 2, watchBots: 4, options: { set: 9, rounds: 3 } },
  mahjong: { pick: (v, seat) => mahjongBot.chooseAction(v, seat, 'easy'), bots: 3, watchBots: 4, options: { length: 'one' } },
  bridge: { pick: (v, seat) => bridgeBot.chooseAction(v, seat, 'easy'), bots: 3, watchBots: 4, options: { deals: 4 } },
  canasta: { pick: (v, seat) => canastaBot.chooseAction(v, seat, 'easy'), bots: 3, watchBots: 4, options: { target: 0 } },
  spiteandmalice: { pick: (v, seat) => spiteandmaliceBot.chooseAction(v, seat, 'easy'), bots: 1, watchBots: 2, options: { payoff: 13 } },
  craps: { pick: (v, seat) => crapsBot.chooseAction(v, seat, 'easy'), bots: 2, watchBots: 3, options: { rolls: 10 } },
  baccarat: { pick: (v, seat) => baccaratBot.chooseAction(v, seat, 'easy'), bots: 2, watchBots: 3, options: { rounds: 10 } },
  fivecarddraw: { pick: (v, seat) => fivecarddrawBot.chooseAction(v, seat, 'easy'), bots: 2, watchBots: 4, options: { chips: 500, blindsEvery: 5, hands: 20 } },
  sevencardstud: { pick: (v, seat) => sevencardstudBot.chooseAction(v, seat, 'easy'), bots: 2, watchBots: 4, options: { chips: 500, stakesEvery: 5, hands: 20 } },
  xiangqi: { pick: (v, seat) => xiangqiBot.chooseAction(v, seat, 'easy'), bots: 1, watchBots: 2, options: { drawMoves: 20 } },
  hex: { pick: (v, seat) => hexBot.chooseAction(v, seat, 'easy'), bots: 1, watchBots: 2, options: { size: 9 } },
  fences: { pick: (v, seat) => fencesBot.chooseAction(v, seat, 'easy'), bots: 1, watchBots: 4, options: { size: 7 } },
  ultimatettt: { pick: (v, seat) => ultimatetttBot.chooseAction(v, seat, 'easy'), bots: 1, watchBots: 2, options: {} },
  wordtiles: { pick: (v, seat) => wordtilesBot.chooseAction(v, seat, 'easy'), bots: 1, watchBots: 3, options: { length: 'short' } },
  minesweep: { pick: (v, seat) => minesweepBot.chooseAction(v, seat, 'normal'), bots: 2, watchBots: 4, options: { size: 'beginner' } },
  numberplace: { pick: (v, seat) => numberplaceBot.chooseAction(v, seat, 'normal'), bots: 2, watchBots: 3, options: { difficulty: 'easy' } },
};

// Every finished game: one ranking entry per seat, places from 1, winners placed first.
function checkRanking(t, log) {
  assert.equal(t.status, 'over');
  const r = t.result;
  assert.deepEqual(r.ranking.map((x) => x.seat).sort(), t.seats.map((_, i) => i));
  assert.equal(Math.min(...r.ranking.map((x) => x.place)), 1);
  for (const w of r.winners) assert.equal(r.ranking.find((x) => x.seat === w).place, 1);
  log(`  ${r.ranking.map((x) => `${x.place}. ${t.seats[x.seat].name} (${x.detail})`).join('; ')}`);
}

// What a seat sees must not give away hidden cards.
function checkHidden(gameId, t) {
  const v = t.view;
  assert.equal(v.seed, undefined, 'the random seed stays on the server');
  if (gameId === 'holdem' && v.phase === 'play') {
    v.hole.forEach((h, i) => { if (h && i !== t.yourSeat) assert.deepEqual(h, ['??', '??']); });
    assert.equal(v.deck, undefined);
  }
  if (gameId === 'blackjack' && v.phase === 'play') assert.equal(v.dealer[1], '??');
  if (['hearts', 'spades', 'crazyeights', 'cribbage', 'euchre', 'ohhell', 'ginrummy', 'pinochle', 'dominoes', 'traindominoes', 'mahjong'].includes(gameId) && Array.isArray(v.hands)) {
    v.hands.forEach((h, i) => { if (i !== t.yourSeat) assert.ok(!Array.isArray(h) || v.phase === 'over', `seat ${i}'s hand is hidden`); });
    for (const k of ['deck', 'stock', 'kitty', 'boneyard', 'wall']) assert.equal(v[k], undefined, `${k} is hidden`);
  }
  if (['canasta', 'spiteandmalice', 'wordtiles'].includes(gameId) && Array.isArray(v.hands ?? v.racks)) {
    (v.hands ?? v.racks).forEach((h, i) => { if (i !== t.yourSeat) assert.ok(!Array.isArray(h) || v.phase === 'over', `seat ${i}'s hand is hidden`); });
    for (const k of ['stock', 'pile', 'bag', 'payoff', 'completed']) assert.equal(v[k], undefined, `${k} is hidden`);
  }
  if (gameId === 'baccarat') assert.equal(v.shoe, undefined, 'the shoe is hidden');
  if (gameId === 'fivecarddraw' && v.phase === 'play') {
    v.cards.forEach((h, i) => { if (h && i !== t.yourSeat) assert.ok(h.every((c) => c === '??')); });
    assert.equal(v.deck, undefined);
  }
  if (gameId === 'sevencardstud' && v.phase !== 'over') {
    (v.down ?? []).forEach((h, i) => { if (h && i !== t.yourSeat) assert.ok(h.every((c) => c === '??')); });
    assert.equal(v.deck, undefined);
  }
  if (gameId === 'minesweep' && v.phase !== 'over') { assert.equal(v.layout, undefined); assert.equal(v.mineCells, undefined); }
  if (gameId === 'numberplace') assert.equal(v.solution, undefined);
  if (gameId === 'bridge' && Array.isArray(v.hands)) {
    v.hands.forEach((h, i) => { if (i !== t.yourSeat) assert.equal(typeof h, 'number', `seat ${i}'s hand is hidden`); });
    assert.equal(v.dealt, undefined, 'the deal stays on the server');
    if (v.phase !== 'play' || (v.trickNo === 0 && !v.trick?.length)) assert.equal(v.dummyCards, null, 'dummy is shown only after the opening lead');
  }
  if (gameId === 'bingo') {
    assert.equal(v.deck, undefined, 'the ball order is hidden');
    assert.equal(v.called.length + v.left, 75);
  }
}

export async function humanWithBots(base, gameId, log = console.log) {
  const G = MORE_GAMES[gameId];
  log(`${gameId}: human vs ${G.bots} bot(s)`);
  const me = await new Client(base, { name: `Solo-${Math.random().toString(36).slice(2, 5)}` }).connect({ type: 'lobby', gameId });
  const r = await me.request({ type: 'quickPlay', gameId, bots: G.bots, level: 'normal', options: G.options });
  assert.equal(r.type, 'tableCreated');
  let hadTurn = false; // has the server told us it's our turn?
  me.ws.on('message', () => { const t = me.table(r.tableId); if (t && t.currentSeat === t.yourSeat) hadTurn = true; });
  me.send({ type: 'view', view: { type: 'table', tableId: r.tableId } });
  const t0 = await me.waitFor(() => me.table(r.tableId), 'table');
  checkHidden(gameId, t0);
  // Out of turn and junk are refused. A quick computer player can finish its turn before our move arrives, which makes
  // the move a fair one; the server sends the new table state before its reply, so we can tell.
  if (t0.currentSeat !== t0.yourSeat) {
    const bad = await me.request({ type: 'action', tableId: r.tableId, action: { type: 'pass' } });
    if (bad.type !== 'error') assert.ok(hadTurn, 'a move was accepted out of turn');
  }
  const junk = await me.request({ type: 'action', tableId: r.tableId, action: { type: 'teleport' } });
  assert.equal(junk.type, 'error');
  const t = await playOut([me], r.tableId, {
    async beforeMove({ t }) { checkHidden(gameId, t); return null; },
  }, G.pick);
  checkRanking(t, log);
  await me.close();
  return t;
}

// Needs a server whose computer players are slow to move, so the turn can't change while we try.
export async function outOfTurnRefused(base, gameId) {
  const G = MORE_GAMES[gameId];
  const me = await new Client(base, { name: 'Hasty' }).connect({ type: 'lobby', gameId });
  const r = await me.request({ type: 'quickPlay', gameId, bots: G.bots, level: 'normal', options: G.options });
  me.send({ type: 'view', view: { type: 'table', tableId: r.tableId } });
  const t = await me.waitFor(() => me.table(r.tableId), 'table');
  assert.notEqual(t.currentSeat, t.yourSeat, 'a computer player starts');
  for (const action of [{ type: 'pass' }, { type: 'draw', from: 'discard' }, { type: 'draw', from: 'stock' }]) {
    const bad = await me.request({ type: 'action', tableId: r.tableId, action });
    assert.equal(bad.type, 'error', `${action.type} out of turn`);
    assert.match(bad.message, /not your turn/i);
  }
  assert.equal(me.table(r.tableId).view.moves, t.view.moves, 'nothing changed');
  await me.close();
}

export async function botsWatch(base, gameId, log = console.log) {
  const G = MORE_GAMES[gameId];
  log(`${gameId}: ${G.watchBots} bots`);
  const me = await new Client(base, { name: 'Watcher' }).connect({ type: 'lobby', gameId });
  const r = await me.request({ type: 'quickPlay', gameId, bots: G.watchBots, level: 'normal', watch: true, options: G.options });
  me.send({ type: 'view', view: { type: 'table', tableId: r.tableId } });
  const t = await me.waitFor(() => me.table(r.tableId)?.status === 'over' && me.table(r.tableId), 'bots finish', 300000);
  assert.ok(t.seats.every((s) => s.bot));
  assert.equal(t.seats.length, G.watchBots);
  checkRanking(t, log);
  await me.close();
  return t;
}

// Solitaire starts as soon as the table is made; play a few moves, then give up.
export async function solitaireGame(base, log = console.log) {
  log('solitaire: deal, play, give up');
  const me = await new Client(base, { name: 'Patience' }).connect({ type: 'lobby', gameId: 'solitaire' });
  const r = await me.request({ type: 'createTable', gameId: 'solitaire', options: { draw: 3 } });
  me.send({ type: 'view', view: { type: 'table', tableId: r.tableId } });
  const t0 = await me.waitFor(() => me.table(r.tableId)?.status === 'playing' && me.table(r.tableId), 'dealt');
  assert.equal(t0.view.stock, undefined, 'the stock order is hidden');
  assert.equal(t0.view.stockLeft, 24);
  assert.equal(t0.view.draw, 3);
  assert.deepEqual(t0.view.tableau.map((c) => c.down), [0, 1, 2, 3, 4, 5, 6]);
  for (let i = 0; i < 5; i++) assert.equal((await me.request({ type: 'action', tableId: r.tableId, action: { type: 'draw' } })).type, 'ok');
  await me.waitFor(() => me.table(r.tableId).view.moves === 5, 'draws applied');
  const v = me.table(r.tableId).view;
  assert.equal(v.waste.length, 15);
  const bad = await me.request({ type: 'action', tableId: r.tableId, action: { type: 'move', from: 't0', to: 't0' } });
  assert.equal(bad.type, 'error');
  const moves = solitaireRules.foundationMoves(v);
  if (moves.length) assert.equal((await me.request({ type: 'action', tableId: r.tableId, action: moves[0] })).type, 'ok');
  assert.equal((await me.request({ type: 'leaveTable', tableId: r.tableId })).type, 'ok');
  const t = await me.waitFor(() => me.table(r.tableId)?.status === 'over' && me.table(r.tableId), 'given up');
  assert.deepEqual(t.result.winners, []);
  assert.match(t.result.title, /of 52 cards home/);
  log(`  ${t.result.title}`);
  await me.close();
}

// ---------- Mine Sweep and Number Place: solo, and a race where the person plays freely while bots race ----------
const PUZZLES = {
  minesweep: { bot: minesweepBot, options: { size: 'beginner' }, hidden(v) {
    assert.equal(v.seed, undefined); assert.equal(v.layout, undefined); assert.equal(typeof v.mines, 'number');
    if (v.phase === 'play') { assert.equal(v.mineCells, undefined); if (v.you >= 0) assert.equal(v.boards, null); } } },
  numberplace: { bot: numberplaceBot, options: { difficulty: 'easy', check: true }, hidden(v) {
    assert.equal(v.seed, undefined); assert.equal(v.solution, undefined);
    if (v.phase === 'play' && v.you >= 0) assert.equal(v.grids, null); } },
};

// Solo: a 1–4 player game, so the table waits and the host starts it alone.
export async function puzzleSolo(base, gameId, log = console.log) {
  const G = PUZZLES[gameId];
  log(`${gameId}: solo`);
  const me = await new Client(base, { name: `Solo-${Math.random().toString(36).slice(2, 5)}` }).connect({ type: 'lobby', gameId });
  const r = await me.request({ type: 'createTable', gameId, options: G.options });
  me.send({ type: 'view', view: { type: 'table', tableId: r.tableId } });
  await me.waitFor(() => me.table(r.tableId)?.status === 'waiting', 'waiting table');
  assert.equal((await me.request({ type: 'startTable', tableId: r.tableId })).type, 'ok');
  await me.waitFor(() => me.table(r.tableId)?.status === 'playing', 'started');
  const t = await playOut([me], r.tableId, { async beforeMove({ t }) { G.hidden(t.view); return null; } },
    (v, seat) => G.bot.chooseAction(v, seat, 'normal'));
  checkRanking(t, log);
  assert.equal(t.result.ranking.length, 1);
  await me.close();
}

// Race: the person says 'ready' (as the board does) and then plays freely while two bots race.
export async function puzzleRace(base, gameId, log = console.log) {
  const G = PUZZLES[gameId];
  log(`${gameId}: free-running human vs 2 bots`);
  const me = await new Client(base, { name: `Racer-${Math.random().toString(36).slice(2, 5)}` }).connect({ type: 'lobby', gameId });
  const r = await me.request({ type: 'quickPlay', gameId, bots: 2, level: 'normal', options: G.options });
  const id = r.tableId;
  me.send({ type: 'view', view: { type: 'table', tableId: id } });
  const t0 = await me.waitFor(() => me.table(id)?.status === 'playing' && me.table(id), 'started');
  G.hidden(t0.view);
  assert.equal((await me.request({ type: 'action', tableId: id, action: { type: 'teleport' } })).type, 'error');
  assert.equal((await me.request({ type: 'action', tableId: id, action: { type: 'ready' } })).type, 'ok');
  const t1 = await me.waitFor(() => { const t = me.table(id); return (t.status === 'over' || t.view.progress[t.yourSeat].free) && t; }, 'ready noted');
  if (t1.status === 'playing') assert.notEqual(t1.currentSeat, t1.yourSeat, 'bots never wait for a ready human');
  let n = 0;
  for (;;) {
    const t = me.table(id);
    if (t.status === 'over') break;
    G.hidden(t.view);
    if (t.view.progress[t.yourSeat].status !== 'racing') { // hit a mine: the bots finish the race
      await me.waitFor(() => me.table(id).status === 'over', 'bots finish', 120000);
      break;
    }
    const moves = t.view.moves;
    const reply = await me.request({ type: 'action', tableId: id, action: G.bot.chooseAction(t.view, t.yourSeat, 'normal') });
    if (reply.type !== 'ok') assert.match(reply.message, /over|no longer|finished/); // a bot may have just won
    await me.waitFor(() => me.table(id).view.moves > moves || me.table(id).status === 'over', 'move applied');
    if (++n > 1500) throw new Error('race did not end');
  }
  const t = me.table(id);
  checkRanking(t, log);
  assert.ok(t.view.progress.some((p, i) => i !== t.yourSeat && (p.revealed ?? p.filled) > 0), 'bots raced alongside');
  await me.close();
}
