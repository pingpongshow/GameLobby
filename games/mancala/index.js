// Mancala (Kalah) plug-in.
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'mancala',
  name: 'Mancala',
  tagline: 'Sow seeds around the board, capture across, fill your store.',
  minPlayers: 2,
  maxPlayers: 2,
  accent: '#b06a2c',
  rulesHtml: `
<p><b>Goal:</b> have more seeds in your store (the big pit on your right) at the end.</p>
<ol>
  <li><b>Setup.</b> Each side has 6 pits with 4 seeds each, and an empty store. The first player to sit down moves first.</li>
  <li><b>Sowing.</b> Pick one of your non-empty pits. Take all its seeds and drop them one at a time into the following pits,
  counter-clockwise: along your row, into your store, then along your opponent's row. Skip your opponent's store.</li>
  <li><b>Extra turn.</b> If your last seed lands in your own store, you move again.</li>
  <li><b>Capture.</b> If your last seed lands in an empty pit on your side and the pit straight across has seeds,
  you take that seed and everything across into your store. If the pit across is empty, nothing is captured.</li>
  <li><b>End.</b> When either side's six pits are all empty, the game ends. Seeds left on each side go to that side's owner.</li>
  <li><b>Winner.</b> More seeds in the store wins; equal stores is a draw. Resigning loses.</li>
</ol>`,
  options: [
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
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
