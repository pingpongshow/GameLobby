// Hedgerow game plug-in: metadata, rules hooks and bot for the lobby server.
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'hedgerow',
  name: 'Hedgerow',
  tagline: 'Move your gardeners, plant hedges, claim the biggest garden.',
  minPlayers: 2,
  maxPlayers: 4,
  accent: '#3f7d3a',
  // Rules shown in the lobby and at the table (plain HTML).
  rulesHtml: `
<p><b>Goal:</b> fence off the largest garden for yourself.</p>
<ol>
  <li><b>Setup.</b> Each player has 2 gardeners on a square lawn: 7&times;7, or 9&times;9 or 11&times;11 if chosen when the table is made. Players place them one at a time in snake order
  (1&nbsp;2&nbsp;3&nbsp;3&nbsp;2&nbsp;1), on any empty square.</li>
  <li><b>Your turn.</b> Move one of your gardeners 0, 1 or 2 steps up, down, left or right (you may turn between steps).
  You cannot pass through hedges or other gardeners. Then you <b>must</b> plant a hedge on one side of the square where that
  gardener stopped. The board edge already counts as a hedge.</li>
  <li><b>Sealed in.</b> Once your gardeners share no garden with anyone else, you are done: your turns are skipped.</li>
  <li><b>End.</b> The game ends when no garden holds gardeners of two different players.</li>
  <li><b>Scoring.</b> Each garden that holds only your gardeners scores its number of squares for you. Gardens with no gardener
  score for nobody.</li>
  <li><b>Winner.</b> Most squares wins. Tie: the larger single garden wins. Still tied: shared victory.</li>
  <li><b>Resign</b> leaves your gardeners on the lawn as obstacles; you score 0 and place last.</li>
  <li><b>Turn timer</b> (optional, set when the table is made): if time runs out the computer plays a move for you.</li>
</ol>`,
  options: [
    { key: 'size', label: 'Lawn size', default: 7,
      choices: rules.SIZES.map((n) => ({ value: n, label: `${n}×${n}` + (n === rules.SIZE ? ' (standard)' : '') })) },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }, { value: 120, label: '2 min' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup(playerCount, options) {
    return rules.createGame(playerCount, options?.size ?? rules.SIZE);
  },
  // Returns { ok, state } or { ok:false, error }.
  applyAction(state, seat, action) {
    return rules.applyAction(state, seat, action);
  },
  // Seat expected to act, or null when the game is over.
  currentSeat(state) {
    return state.phase === 'over' ? null : state.turn;
  },
  isOver(state) {
    return state.phase === 'over';
  },
  result(state) {
    if (!state.result) return null;
    const { ranking, winners, reason } = state.result;
    return { ranking, winners, reason };
  },
  // Everything is public in Hedgerow, so every seat sees the same view.
  view(state) {
    return state;
  },
  // Used for timeouts: a safe, quick legal move.
  autoAction(state, seat) {
    return chooseAction(state, seat, 'easy');
  },
  bot(state, seat, level) {
    return chooseAction(state, seat, level);
  },
};
