// Star Hop plug-in.
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'starhop',
  name: 'Star Hop',
  tagline: 'Hop your ten marbles across the star into the opposite point.',
  minPlayers: 2,
  maxPlayers: 6,
  accent: '#3a5bb8',
  rulesHtml: `
<p><b>Goal:</b> be the first to move all 10 of your marbles into the point of the star opposite the one you start in.
Best with 2, 3, 4 or 6 players.</p>
<ol>
  <li><b>Setup.</b> With 2 players you start in opposite points; with 3, in every other point (so each target is empty);
  with 4, in two pairs of opposite points; with 6, in all of them. With 5, one point is left empty.</li>
  <li><b>Your turn.</b> Move one marble, either one <i>step</i> to an adjacent empty hole, or a <i>hop</i> over one adjacent marble
  (any colour) into the empty hole straight beyond it. Hops can be chained, in any directions, and you may stop after any hop.
  Nothing is captured. Tap a marble, then tap a highlighted hole; the route is worked out for you.</li>
  <li><b>Points.</b> You may hop through any point, but a move may only end in the centre, your own start point or your target point.
  A marble that has reached its target point stays in it (it may still move about inside).</li>
  <li><b>Winning.</b> Fill your target point first. If an opponent's marbles are still sitting in it, you win once every other
  hole there is yours, provided at least 8 of the 10 holes are yours.</li>
  <li><b>No move?</b> A player who can't move is skipped.</li>
  <li><b>Round limit.</b> If nobody has won after the chosen number of rounds, the player with the fewest steps still to go
  (each marble's distance into the target point) wins.</li>
  <li><b>Resigning</b> takes your marbles off the board; you place last. The others play on.</li>
</ol>`,
  options: [
    { key: 'maxRounds', label: 'Round limit', default: rules.DEFAULT_ROUNDS,
      choices: [{ value: 30, label: '30 rounds (quick)' }, { value: 100, label: '100 rounds' }, { value: 150, label: '150 rounds' }] },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n, o = {}) => rules.createGame(n, { maxRounds: o.maxRounds ?? rules.DEFAULT_ROUNDS }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state, seat) => rules.viewFor(state, seat),
  autoAction: (state, seat) => chooseAction(rules.viewFor(state, seat), seat, 'normal'),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state, seat), seat, level),
};
