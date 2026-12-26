// Nine-Board Noughts and Crosses plug-in.
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'ultimatettt',
  name: 'Nine-Board Noughts and Crosses',
  tagline: 'Noughts and crosses on nine boards at once: where you play decides where they play.',
  minPlayers: 2,
  maxPlayers: 2,
  accent: '#6a4fb3',
  rulesHtml: `
<p><b>Goal:</b> claim three small boards in a row &mdash; across, down or diagonally.</p>
<ol>
  <li><b>The board</b> is a 3&times;3 grid of small 3&times;3 noughts-and-crosses boards. The first player to sit down plays
  <b>X</b> and moves first, anywhere.</li>
  <li><b>Where you play sends your opponent.</b> The square you pick inside a small board decides which small board your
  opponent must play in next: play in the top-right square and they must play in the top-right board.
  The board you must play in is highlighted.</li>
  <li><b>Free choice.</b> If that board is already claimed or full, you may play in any board that is still open.</li>
  <li><b>Claiming.</b> Three of your marks in a row inside a small board claims it. A claimed or full board takes no more marks.</li>
  <li><b>Winning.</b> Three claimed boards in a row wins the game. If every board is claimed or full with no such line, the game
  is a draw &mdash; unless the table chose <b>most boards wins</b>, in which case whoever claimed more boards wins (equal: draw).</li>
  <li><b>Resigning</b> loses.</li>
</ol>`,
  options: [
    { key: 'countBoards', label: 'No line at the end', default: false,
      choices: [{ value: false, label: 'Draw (standard)' }, { value: true, label: 'Most boards wins' }] },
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
