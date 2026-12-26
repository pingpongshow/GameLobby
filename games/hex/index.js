// Hex plug-in.
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'hex',
  name: 'Hex',
  tagline: 'Build an unbroken chain of hexagons between your two sides of the board.',
  minPlayers: 2,
  maxPlayers: 2,
  accent: '#c0392b',
  rulesHtml: `
<p><b>Goal:</b> join your two sides of the board with an unbroken chain of your stones.</p>
<ol>
  <li><b>The board</b> is a rhombus of hexagons (11&times;11, or 9&times;9 / 13&times;13 by option). The first player to
  sit down plays <b>Red</b> and owns the top and bottom edges; the other plays <b>Blue</b> and owns the left and right
  edges. The corner cells belong to both.</li>
  <li><b>Placing.</b> Red moves first. Take turns putting one stone on any empty cell. Stones never move and are never
  captured.</li>
  <li><b>Swap</b> (on by default). Straight after Red's first stone, Blue may <b>swap</b> instead of placing: Red's stone
  is replaced by a Blue stone at its mirror image across the long diagonal, and Red moves again. This stops Red from
  simply opening in the strong centre.</li>
  <li><b>Winning.</b> The first player to connect their two edges wins. There are no draws in Hex: a full board always
  has exactly one winner. Resigning loses.</li>
  <li><b>Tip.</b> Two of your stones with two empty cells between them (a <i>bridge</i>) are as good as connected: if
  the opponent takes one of the cells, take the other.</li>
  <li><b>Playing on a phone.</b> Tap an empty cell. With &ldquo;Tap twice to place&rdquo; on (the default on touch
  screens), tap it again or press <b>Place</b> to confirm.</li>
</ol>`,
  options: [
    { key: 'size', label: 'Board', default: rules.SIZE,
      choices: [{ value: 9, label: '9×9 (short)' }, { value: 11, label: '11×11 (standard)' }, { value: 13, label: '13×13' }] },
    { key: 'swap', label: 'Swap rule', default: true,
      choices: [{ value: true, label: 'On' }, { value: false, label: 'Off' }] },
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
  autoAction: (state, seat) => chooseAction(rules.viewFor(state, seat), seat, 'easy'),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state, seat), seat, level),
};
