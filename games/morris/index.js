// Nine Men's Morris plug-in.
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'morris',
  name: "Nine Men's Morris",
  tagline: 'Place, slide and form mills of three to pick off your opponent.',
  minPlayers: 2,
  maxPlayers: 2,
  accent: '#8a5a2b',
  rulesHtml: `
<p><b>Goal:</b> reduce your opponent to two pieces, or leave them with no legal move.</p>
<ol>
  <li><b>The board</b> has 24 points joined by lines. Each player has <b>9 pieces</b>. The first player to sit down plays
  <b>Light</b> and moves first.</li>
  <li><b>Placing.</b> Take turns putting one piece on any empty point until all 18 are on the board.</li>
  <li><b>Moving.</b> Then take turns sliding one of your pieces along a line to the next empty point.</li>
  <li><b>Mills.</b> Three of your pieces in a row along one line is a <b>mill</b>. Each time you place or move a piece to
  form a mill, remove one of your opponent's pieces. You may not take a piece that is in a mill unless all their pieces are
  in mills. Forming two mills at once still removes only one piece.</li>
  <li><b>Flying</b> (on by default). When you are down to 3 pieces you may move a piece to <i>any</i> empty point.</li>
  <li><b>Winning.</b> A player left with 2 pieces, or with no legal move on their turn, loses. Resigning loses.</li>
  <li><b>Draws.</b> Once all pieces are placed, the game is drawn after 50 moves in a row (both players' moves counted)
  with no mill, or if the same position comes up three times with the same player to move.</li>
  <li><b>Playing on a phone.</b> Tap a point to place. To move, tap your piece and then where it goes. After a mill, tap the
  piece to remove.</li>
</ol>`,
  options: [
    { key: 'fly', label: 'Flying with 3 pieces', default: true,
      choices: [{ value: true, label: 'On' }, { value: false, label: 'Off' }] },
    { key: 'drawMoves', label: 'Draw after moves without a mill', default: 50,
      choices: [{ value: 20, label: '20 (short)' }, { value: 50, label: '50' }, { value: 100, label: '100' }] },
    { key: 'repetition', label: 'Threefold repetition draws', default: true,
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
  // The repetition table is bookkeeping only; leave it out of what browsers get.
  view: (state, seat) => rules.viewFor(state, seat),
  autoAction: (state, seat) => chooseAction(state, seat, 'easy'),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state, seat), seat, level),
};
