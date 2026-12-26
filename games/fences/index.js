// Fences plug-in: race your pawn across the board while blocking the others with walls.
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'fences',
  name: 'Fences',
  tagline: 'Race your pawn across the board and fence in your rivals.',
  minPlayers: 2,
  maxPlayers: 4,
  accent: '#4a7a8c',
  rulesHtml: `
<p><b>Goal:</b> be the first to get your pawn to the far side of the board.</p>
<ol>
  <li><b>Setup.</b> A 9&times;9 board (7&times;7 for a short game). Each pawn starts in the middle of its own edge and races to
  the opposite edge. Best with 2 or 4 players (with 3, the fourth edge stays empty). There are 20 walls in all (12 on the
  short board), shared out evenly: 10 each with 2 players, 5 each with 4.</li>
  <li><b>Your turn:</b> either <b>move</b> your pawn one square up, down, left or right (not through a wall), or <b>place a
  wall</b>.</li>
  <li><b>Walls</b> are two squares long and go in the grooves between squares, across or upright. They may not overlap or cross
  another wall, and a wall may never cut any pawn off completely from its goal: there must always be a way through.</li>
  <li><b>Jumping.</b> If a pawn is right next to you, jump straight over it. If a wall, the edge or another pawn is behind it,
  you may step diagonally to either side of it instead.</li>
  <li><b>Winning.</b> The first pawn to reach any square of its goal edge wins and the game ends. The others are ranked by how
  many steps they still need.</li>
  <li><b>Long games.</b> After 100 turns each the game stops and the pawn closest to its goal wins (equal distance: shared).</li>
  <li><b>Resigning</b> takes your pawn off the board (your walls stay) and places you last. With one player left, they win.</li>
  <li><b>On a phone.</b> Tap a highlighted square to move. To place a wall, tap a groove between squares: a preview appears;
  use <b>Rotate</b> to turn it and <b>Place wall</b> to confirm.</li>
</ol>`,
  options: [
    { key: 'size', label: 'Board', default: rules.SIZE,
      choices: [{ value: 9, label: '9×9, 20 walls (standard)' }, { value: 7, label: '7×7, 12 walls (short)' }] },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n, options) => rules.createGame(n, options),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state, seat) => rules.viewFor(state, seat),
  // Timer ran out: take a step along the shortest path (no walls, no randomness).
  autoAction: (state, seat) => chooseAction(rules.viewFor(state, seat), seat, 'auto'),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state, seat), seat, level),
};
