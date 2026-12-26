// Dominoes plug-in (draw or block game, double-six set).
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'dominoes',
  name: 'Dominoes',
  tagline: 'Match the open ends and be first to play out your tiles.',
  minPlayers: 2,
  maxPlayers: 4,
  accent: '#3d6b8f',
  rulesHtml: `
<p><b>Goal:</b> be first to play all your tiles, and score the pips left in everyone else's hands.</p>
<ol>
  <li><b>Deal.</b> A double-six set (28 tiles). 7 tiles each with 2 players, 5 each with 3 or 4. The rest are face down in the <b>boneyard</b>.</li>
  <li><b>Lead.</b> In the first hand, the player with the highest double goes first (if nobody has a double, the heaviest tile) and may play any tile.
  After that, the winner of the last hand leads.</li>
  <li><b>Your turn.</b> Play a tile with a number that matches one of the two open ends of the line. If you can play, you must.
  If you can't, draw from the boneyard one tile at a time until you can, or until it's empty; then pass.
  In the <b>block</b> game there is no drawing: if you can't play, you pass.</li>
  <li><b>End of a hand.</b> The hand ends when someone plays their last tile ("dominoes"), or when nobody can play (blocked).
  In a blocked hand the lowest pip count wins; if two or more tie for lowest, nobody scores.</li>
  <li><b>Scoring.</b> The winner scores the total pips left in the other hands, rounded to the nearest 5 (12 scores 10, 13 scores 15).</li>
  <li><b>Game length.</b> First to 100 (or 50), or a single hand.</li>
</ol>`,
  options: [
    { key: 'target', label: 'Game length', default: 100, choices: [{ value: 0, label: 'One hand' }, { value: 50, label: 'First to 50' }, { value: 100, label: 'First to 100' }] },
    { key: 'variant', label: 'Variant', default: 'draw', choices: [{ value: 'draw', label: 'Draw game' }, { value: 'block', label: 'Block game (no drawing)' }] },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n, o = {}) => rules.createGame(n, { target: o.target ?? 100, block: o.variant === 'block' }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state, seat) => rules.viewFor(state, seat),
  autoAction: (state, seat) => chooseAction(rules.viewFor(state, seat), seat, 'normal'),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state, seat), seat, level),
};
