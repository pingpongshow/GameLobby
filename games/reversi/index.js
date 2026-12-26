// Reversi plug-in.
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'reversi',
  name: 'Reversi',
  tagline: 'Outflank and flip: the board can turn in a single move.',
  minPlayers: 2,
  maxPlayers: 2,
  accent: '#1f6b4a',
  rulesHtml: `
<p><b>Goal:</b> have more discs of your colour on the board when the game ends.</p>
<ol>
  <li><b>Setup.</b> Four discs start in the centre, two of each colour. The first player to sit down plays <b>Black</b> and moves first.</li>
  <li><b>Placing.</b> Put a disc on an empty square so that it traps one or more straight lines of your opponent's discs
  (across, down or diagonally) between it and another of your discs. Every trapped disc flips to your colour.</li>
  <li><b>Every move must flip something.</b> The squares you can play are marked. If you have no legal square, your turn is skipped
  automatically.</li>
  <li><b>End.</b> The game ends when neither player can move (usually a full board). Most discs wins; equal counts is a draw. Resigning loses.</li>
</ol>`,
  options: [
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }, { value: 120, label: '2 min' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n) => rules.createGame(n),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state) => state,
  autoAction: (state, seat) => chooseAction(state, seat, 'easy'),
  bot: (state, seat, level) => chooseAction(state, seat, level),
};
