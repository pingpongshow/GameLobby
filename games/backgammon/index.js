// Backgammon plug-in.
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'backgammon',
  name: 'Backgammon',
  tagline: 'Race your 15 checkers home and off the board, hitting blots on the way.',
  minPlayers: 2,
  maxPlayers: 2,
  accent: '#8c3b2a',
  rulesHtml: `
<p><b>Goal:</b> be the first to move all 15 of your checkers into your home board and then off the board.</p>
<ol>
  <li><b>Setup.</b> The usual starting position. Each player rolls one die; the higher die moves first, playing both of those dice.
  After that the dice are rolled for you at the start of each turn.</li>
  <li><b>Moving.</b> Each die moves one checker that many points, towards your home board (bottom right on your screen).
  Tap a checker, then tap where it goes. Doubles are played four times.</li>
  <li><b>Blocked points.</b> You can't land on a point with two or more of your opponent's checkers.</li>
  <li><b>Hitting.</b> Landing on a single opposing checker (a <i>blot</i>) sends it to the bar. A player with a checker on the bar
  must bring it back in, on the opponent's home board, before moving anything else.</li>
  <li><b>Using the dice.</b> You must use both dice (all four for doubles) if you can. If only one die can be used, you must use the
  larger one if possible. If you can't move at all, your turn is skipped automatically. Each checker move is final once made.</li>
  <li><b>Bearing off.</b> Once all your checkers are in your home board, a die can take a checker off from the matching point.
  A higher die may bear off from your highest point when no checker sits further back.</li>
  <li><b>Winning.</b> Bear off all 15 first. If your opponent has borne off none, it's a <i>gammon</i> (2 points); if they still have a
  checker on the bar or in your home board, a <i>backgammon</i> (3 points). There is no doubling cube. Resigning loses a single game.</li>
</ol>`,
  options: [
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s per checker' }, { value: 60, label: '60 s per checker' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n) => rules.createGame(n),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state) => ({ ...state, seed: undefined }),
  autoAction: (state, seat) => chooseAction(state, seat, 'easy'),
  bot: (state, seat, level) => chooseAction(state, seat, level),
};
