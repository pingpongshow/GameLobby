// Hot Dice plug-in.
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'hotdice',
  name: 'Hot Dice',
  tagline: 'Roll six dice, set aside the scorers, and know when to stop before you bust.',
  minPlayers: 1,
  maxPlayers: 6,
  accent: '#c2571a',
  rulesHtml: `
<p><b>Goal:</b> the highest score once someone reaches the target. Play alone to see how few turns you need.</p>
<ol>
  <li><b>Your turn.</b> Roll all six dice. Set aside at least one scoring die (tap the dice), then either roll the rest again or
  <b>bank</b> the points you've built up this turn.</li>
  <li><b>Scoring</b> (only dice set aside together count as a set): a single 1 is 100, a single 5 is 50. Three of a kind is the face
  &times; 100 (three 1s are 1000). Four, five and six of a kind are 2&times;, 4&times; and 8&times; the three-of-a-kind value.
  A straight 1&ndash;6 or three pairs is 1500. Every die you set aside must score.</li>
  <li><b>Bust.</b> A roll with no scoring dice loses everything from this turn, and the turn passes.</li>
  <li><b>Hot dice.</b> Once all six dice have been set aside, you may roll all six again and keep adding to the turn.</li>
  <li><b>Getting on the board</b> (if switched on): your first bank must be at least ${rules.ENTRY} points in one turn.</li>
  <li><b>End.</b> When a player banks to the target, everyone else gets one last turn. Highest score wins; ties share the win.</li>
</ol>`,
  options: [
    { key: 'target', label: 'Play to', default: 10000,
      choices: [{ value: 2000, label: '2,000 (short)' }, { value: 5000, label: '5,000' }, { value: 10000, label: '10,000' }] },
    { key: 'entry', label: `${rules.ENTRY} to get on the board`, default: true, choices: [{ value: true, label: 'On' }, { value: false, label: 'Off' }] },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n, o = {}) => rules.createGame(n, { target: o.target ?? 10000, entry: o.entry ?? true }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state) => rules.viewFor(state),
  // A timed-out player sets aside every scoring die, then banks if allowed (otherwise rolls on).
  autoAction: (state, seat) => (state.phase === 'roll' && rules.canBank(state, seat) ? { type: 'bank' } : chooseAction(rules.viewFor(state), seat, 'easy')),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state), seat, level),
};
