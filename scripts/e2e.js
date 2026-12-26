#!/usr/bin/env node
// Plays scripted games against a running server: node scripts/e2e.js http://localhost:8686
import { humansGame, humanVsBots, botsOnly, twoHumans, humanVsBot, botsOnlyGame, humanWithBots, botsWatch, solitaireGame } from '../test/scenarios.js';

const base = process.argv[2] || 'http://localhost:8686';
const started = Date.now();
console.log(`End-to-end games against ${base}`);
await humansGame(base, 2);
await humansGame(base, 3);
await humanVsBots(base, 2, 'normal');
await botsOnly(base, 3);
for (const g of ['mancala', 'checkers']) {
  await twoHumans(base, g);
  await humanVsBot(base, g, 'normal');
  await botsOnlyGame(base, g);
}
for (const g of ['reversi', 'backgammon', 'blackjack', 'roulette', 'holdem', 'hearts', 'spades', 'crazyeights', 'cribbage', 'euchre', 'ohhell', 'ginrummy', 'pinochle', 'hotdice', 'shutthebox', 'bingo', 'morris', 'fiveinarow', 'starhop', 'pachisi', 'dominoes', 'traindominoes', 'mahjong', 'bridge', 'canasta', 'spiteandmalice', 'craps', 'baccarat', 'fivecarddraw', 'sevencardstud', 'xiangqi', 'hex', 'fences', 'ultimatettt', 'wordtiles', 'minesweep', 'numberplace']) {
  await humanWithBots(base, g);
  await botsWatch(base, g);
}
await solitaireGame(base);
const games = await (await fetch(base.replace(/\/$/, '') + '/api/games')).json();
console.log('Home page games:', games.map((g) => `${g.name} (${g.waiting} waiting, ${g.open} open, ${g.playing} in progress)`).join('; '));
console.log(`All scenarios passed in ${((Date.now() - started) / 1000).toFixed(1)} s`);
process.exit(0);
