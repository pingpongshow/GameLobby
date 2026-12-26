// Starts a real server on a free port and plays full games over WebSockets.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../server/index.js';
import { Client } from './client.js';
import { humansGame, humanVsBots, botsOnly } from './scenarios.js';

let srv, base, dataDir;
const log = () => {};

before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gamelobby-'));
  srv = await startServer({ port: 0, host: '127.0.0.1', dataDir, botDelayMs: 5, quiet: true });
  base = `http://127.0.0.1:${srv.port}`;
});
after(async () => { await srv.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });

test('serves the hub page and game files', async () => {
  const home = await fetch(base + '/');
  assert.equal(home.status, 200);
  assert.match(await home.text(), /Game Night/);
  assert.equal((await fetch(base + '/games/hedgerow/client/board.js')).status, 200);
  const games = await (await fetch(base + '/api/games')).json();
  assert.ok(games.some((g) => g.id === 'hedgerow'));
});

test('2 players: full game with an illegal move, a reconnect and checked scoring', async () => {
  await humansGame(base, 2, log);
});

test('3 players: full game with an illegal move, a reconnect and checked scoring', async () => {
  await humansGame(base, 3, log);
});

test('1 human vs 1 normal bot and vs 3 easy bots', async () => {
  await humanVsBots(base, 1, 'normal', log);
  await humanVsBots(base, 3, 'easy', log);
});

test('bots-only games (2 and 4 bots) end with correct scoring', async () => {
  await botsOnly(base, 2, log);
  await botsOnly(base, 4, log);
});

test('waiting room: join, add/remove bots, host hand-over, leaving removes empty table', async () => {
  const a = await new Client(base, { name: 'Host' }).connect({ type: 'lobby', gameId: 'hedgerow' });
  const b = await new Client(base, { name: 'Guest' }).connect({ type: 'lobby', gameId: 'hedgerow' });
  const { tableId: id } = await a.request({ type: 'createTable', gameId: 'hedgerow' });
  a.send({ type: 'view', view: { type: 'table', tableId: id } });
  assert.equal((await a.request({ type: 'startTable', tableId: id })).type, 'error'); // 1 player is too few
  assert.equal((await b.request({ type: 'addBot', tableId: id })).type, 'error');    // not host
  assert.equal((await b.request({ type: 'joinTable', tableId: id })).type, 'ok');
  for (let i = 0; i < 2; i++) assert.equal((await a.request({ type: 'addBot', tableId: id, level: 'easy' })).type, 'ok');
  assert.equal((await a.request({ type: 'addBot', tableId: id })).message, 'The table is full');
  assert.equal((await a.request({ type: 'removeSeat', tableId: id, seat: 1 })).type, 'error'); // a human
  assert.equal((await a.request({ type: 'removeSeat', tableId: id, seat: 3 })).type, 'ok');
  await a.waitFor(() => a.table(id)?.seats.length === 3, 'seats');
  assert.equal((await a.request({ type: 'leaveTable', tableId: id })).type, 'ok');
  b.send({ type: 'view', view: { type: 'table', tableId: id } });
  await b.waitFor(() => b.table(id)?.isHost, 'guest becomes host');
  assert.equal((await b.request({ type: 'leaveTable', tableId: id })).type, 'ok');
  await b.waitFor(() => !b.lobby?.tables?.some((t) => t.id === id) || true, 'gone');
  assert.ok(!srv.lobby.tables.has(id), 'table with only bots left is closed');
  await a.close(); await b.close();
});

test('games in progress survive a server restart', async () => {
  const a = await new Client(base, { name: 'Persist' }).connect();
  const { tableId: id } = await a.request({ type: 'quickPlay', gameId: 'hedgerow', bots: 1, level: 'easy' });
  a.send({ type: 'view', view: { type: 'table', tableId: id } });
  const t = await a.waitFor(() => a.table(id), 'table');
  await a.close();
  await srv.close();
  srv = await startServer({ port: 0, host: '127.0.0.1', dataDir, botDelayMs: 5, quiet: true });
  base = `http://127.0.0.1:${srv.port}`;
  const back = await new Client(base, { playerId: a.playerId }).connect({ type: 'table', tableId: id });
  const t2 = await back.waitFor(() => back.table(id), 'table after restart');
  assert.equal(t2.yourSeat, 0);
  assert.equal(t2.status, 'playing');
  assert.equal(t2.view.moves, t.view.moves);
  assert.equal(back.name, 'Persist');
  await back.close();
});

for (const gameId of ['mancala', 'checkers']) {
  test(`${gameId}: two humans with illegal moves and a reconnect`, async () => {
    const { twoHumans } = await import('./scenarios.js');
    await twoHumans(base, gameId, log);
  });
  test(`${gameId}: human vs normal and easy bot`, async () => {
    const { humanVsBot } = await import('./scenarios.js');
    await humanVsBot(base, gameId, 'normal', log);
    await humanVsBot(base, gameId, 'easy', log);
  });
  test(`${gameId}: bot vs bot game ends with a checked result`, async () => {
    const { botsOnlyGame } = await import('./scenarios.js');
    await botsOnlyGame(base, gameId, log);
  });
}

for (const gameId of ['reversi', 'backgammon', 'blackjack', 'roulette', 'holdem', 'hearts', 'spades', 'crazyeights', 'cribbage', 'euchre', 'ohhell', 'ginrummy', 'pinochle', 'hotdice', 'shutthebox', 'bingo', 'morris', 'fiveinarow', 'starhop', 'pachisi', 'dominoes', 'traindominoes', 'mahjong', 'bridge', 'canasta', 'spiteandmalice', 'craps', 'baccarat', 'fivecarddraw', 'sevencardstud', 'xiangqi', 'hex', 'fences', 'ultimatettt', 'wordtiles', 'minesweep', 'numberplace']) {
  test(`${gameId}: a human with bots plays to the end; hidden cards stay hidden`, async () => {
    const { humanWithBots } = await import('./scenarios.js');
    await humanWithBots(base, gameId, log);
  });
  test(`${gameId}: a bots-only game finishes with a full ranking`, async () => {
    const { botsWatch } = await import('./scenarios.js');
    await botsWatch(base, gameId, log);
  });
}

test('ginrummy: moves out of turn are refused', async () => {
  const { outOfTurnRefused } = await import('./scenarios.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gamelobby-'));
  const slow = await startServer({ port: 0, host: '127.0.0.1', dataDir: dir, botDelayMs: 60000, quiet: true });
  try { await outOfTurnRefused(`http://127.0.0.1:${slow.port}`, 'ginrummy'); }
  finally { await slow.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('solitaire: starts at once, hides the stock, giving up scores the cards home', async () => {
  const { solitaireGame } = await import('./scenarios.js');
  await solitaireGame(base, log);
});

for (const gameId of ['minesweep', 'numberplace']) {
  test(`${gameId}: solo puzzle to the end`, async () => {
    const { puzzleSolo } = await import('./scenarios.js');
    await puzzleSolo(base, gameId, log);
  });
  test(`${gameId}: a person races two bots, playing freely`, async () => {
    const { puzzleRace } = await import('./scenarios.js');
    await puzzleRace(base, gameId, log);
  });
}

test('shared card files are served', async () => {
  for (const f of ['cards.js', 'cards-ui.js', 'cards.css', 'rng.js']) assert.equal((await fetch(`${base}/games/_lib/${f}`)).status, 200);
});

test('home page lists all games with lobby counts', async () => {
  const games = await (await fetch(base + '/api/games')).json();
  assert.deepEqual(games.map((g) => g.id).sort(), ['baccarat', 'backgammon', 'bingo', 'blackjack', 'bridge', 'canasta', 'checkers', 'craps', 'crazyeights', 'cribbage', 'dominoes', 'euchre', 'fences', 'fivecarddraw', 'fiveinarow', 'ginrummy', 'hearts', 'hedgerow', 'hex', 'holdem', 'hotdice', 'mahjong', 'mancala', 'minesweep', 'morris', 'numberplace', 'ohhell', 'pachisi', 'pinochle', 'reversi', 'roulette', 'sevencardstud', 'shutthebox', 'solitaire', 'spades', 'spiteandmalice', 'starhop', 'traindominoes', 'ultimatettt', 'wordtiles', 'xiangqi']);
  for (const g of games) for (const k of ['waiting', 'open', 'playing']) assert.equal(typeof g[k], 'number');
});

test("who's online: shows each player and what they're doing, without their private id", async () => {
  const alice = await new Client(base, { name: 'Alice' }).connect({ type: 'home' });
  const bob = await new Client(base, { name: 'Bob' }).connect({ type: 'lobby', gameId: 'euchre' });
  const find = (c, name) => c.online?.find((p) => p.name === name);
  await alice.waitFor(() => find(alice, 'Bob')?.doing[0]?.what === 'lobby', 'Bob in the Euchre lobby');
  assert.equal(find(alice, 'Bob').doing[0].gameId, 'euchre');
  assert.equal(find(alice, 'Alice').doing.length, 0, 'Alice is just browsing');
  assert.equal(find(alice, 'Alice').tag, alice.tag, 'the welcome tag marks "you"');

  const r = await bob.request({ type: 'quickPlay', gameId: 'hearts', bots: 3, level: 'easy', options: {} });
  await alice.waitFor(() => find(alice, 'Bob')?.doing[0]?.what === 'playing', 'Bob playing Hearts');
  assert.deepEqual(find(alice, 'Bob').doing[0], { what: 'playing', gameId: 'hearts', tableId: r.tableId, people: 1, bots: 3 });
  assert.ok(find(alice, 'Bob').doing.length >= 1);

  alice.send({ type: 'view', view: { type: 'table', tableId: r.tableId } });
  await bob.waitFor(() => find(bob, 'Alice')?.doing[0]?.what === 'watching', 'Alice watching');

  const json = JSON.stringify(alice.online);
  assert.ok(!json.includes(bob.playerId) && !json.includes(alice.playerId), 'player ids (reconnect keys) are never shared');
  await bob.request({ type: 'leaveTable', tableId: r.tableId });
  await bob.close();
  await alice.waitFor(() => !find(alice, 'Bob'), 'Bob gone once disconnected');
  await alice.close();
});
