// Chinese Chess (xiangqi) plug-in.
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'xiangqi',
  name: 'Chinese Chess',
  tagline: 'Generals, cannons and a river: checkmate the enemy general in its palace.',
  minPlayers: 2,
  maxPlayers: 2,
  accent: '#b8322a',
  rulesHtml: `
<p><b>Goal:</b> checkmate the other general &mdash; or leave the other side with no legal move at all.</p>
<ol>
  <li><b>The board</b> has 9&times;10 points. A <b>river</b> crosses the middle and each side has a <b>palace</b>
  (the 3&times;3 box with the diagonals). The first player to sit down plays <b>Red</b> and moves first; the other plays
  <b>Black</b>. Pieces stand on the points, not in the squares.</li>
  <li><b>General</b> (帥/將, <i>K</i>): one point along a line, never leaving its palace. The two generals may never face
  each other on an open file with nothing between them.</li>
  <li><b>Advisor</b> (仕/士, <i>A</i>): one point diagonally, inside the palace.</li>
  <li><b>Elephant</b> (相/象, <i>E</i>): exactly two points diagonally; it cannot cross the river and is blocked if the
  point in between (the &ldquo;eye&rdquo;) is occupied.</li>
  <li><b>Horse</b> (傌/馬, <i>H</i>): one point straight then one diagonally outward; it is blocked if the first point
  (the &ldquo;leg&rdquo;) is occupied.</li>
  <li><b>Chariot</b> (俥/車, <i>R</i>): any distance along a line, like a rook.</li>
  <li><b>Cannon</b> (炮/砲, <i>C</i>): moves like a chariot, but captures only by jumping over exactly one piece (the
  &ldquo;screen&rdquo;, of either colour) to the enemy piece beyond.</li>
  <li><b>Soldier</b> (兵/卒, <i>P</i>): one point forward; once across the river it may also step sideways. It never
  moves back.</li>
  <li><b>Check.</b> No move may leave your own general attacked (or facing the other general). If you have no legal
  move &mdash; checkmate <i>or</i> stalemate &mdash; you lose. Resigning loses.</li>
  <li><b>Draws.</b> The game is drawn after 60 moves each (by option 20 or 100) with no capture, or when the same
  position comes up for the third time with the same side to move. The tournament rules against perpetual check and
  perpetual chasing are <i>not</i> enforced: a perpetual check simply ends as a draw by repetition.</li>
  <li><b>Playing.</b> Tap one of your pieces, then a marked point. Under the board you can switch the pieces between
  Chinese characters and letters.</li>
</ol>`,
  options: [
    { key: 'drawMoves', label: 'Draw after this many moves each with no capture', default: rules.DEFAULTS.drawMoves,
      choices: [{ value: 20, label: '20 (short)' }, { value: 60, label: '60 (standard)' }, { value: 100, label: '100' }] },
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
