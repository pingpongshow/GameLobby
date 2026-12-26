// Five in a Row plug-in.
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'fiveinarow',
  name: 'Five in a Row',
  tagline: 'Black and white stones on a grid: first to line up five wins.',
  minPlayers: 2,
  maxPlayers: 2,
  accent: '#b07a2a',
  rulesHtml: `
<p><b>Goal:</b> be the first to get five of your stones in an unbroken line.</p>
<ol>
  <li><b>Setup.</b> The board starts empty (15&times;15, or 19&times;19 by option). The first player to sit down plays
  <b>Black</b> and moves first.</li>
  <li><b>Placing.</b> Take turns putting one stone on any empty intersection. Stones never move and are never captured.</li>
  <li><b>Winning.</b> Five or more stones of your colour in a row &mdash; across, down or diagonally &mdash; wins at once.
  With the <b>exactly five</b> option, a line of six or more does not count.</li>
  <li><b>Draw.</b> If the board fills up with no winner, the game is drawn. Resigning loses.</li>
</ol>`,
  options: [
    { key: 'size', label: 'Board', default: rules.SIZE,
      choices: rules.SIZES.map((n) => ({ value: n, label: `${n}×${n}` + (n === rules.SIZE ? ' (standard)' : '') })) },
    { key: 'exact', label: 'Winning line', default: false,
      choices: [{ value: false, label: 'Five or more' }, { value: true, label: 'Exactly five' }] },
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
