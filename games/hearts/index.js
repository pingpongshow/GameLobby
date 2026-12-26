// Hearts plug-in.
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'hearts',
  name: 'Hearts',
  tagline: 'Dodge the hearts and the queen of spades, or shoot the moon.',
  minPlayers: 4,
  maxPlayers: 4,
  accent: '#b3202c',
  rulesHtml: `
<p><b>Goal:</b> the lowest score when the game ends. Points are bad.</p>
<ol>
  <li><b>Passing.</b> Before each hand, choose 3 cards to pass: to the left, then right, then across, then no pass, in rotation.
  You see the cards you get once everyone has passed.</li>
  <li><b>Tricks.</b> Whoever holds the 2&clubs; leads it. Everyone plays one card in turn; you must follow the suit led if you can.
  The highest card of the suit led wins the trick, and the winner leads next. There are no trumps.</li>
  <li><b>First trick.</b> No hearts or Q&spades; on the first trick, unless you have nothing else.</li>
  <li><b>Breaking hearts.</b> You can't lead a heart until one has been played, unless you have only hearts.</li>
  <li><b>Points.</b> Each heart you take is 1 point, the Q&spades; is 13. Take all of them (26) to <b>shoot the moon</b>:
  you score 0 and everyone else scores 26.</li>
  <li><b>End.</b> When a player reaches the target at the end of a hand, the lowest score wins (ties share the win).
  A player who leaves keeps their seat, played automatically, and places last.</li>
</ol>`,
  options: [
    { key: 'target', label: 'Play to', default: 100, choices: [{ value: 50, label: '50 points (short)' }, { value: 100, label: '100 points' }] },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n, o = {}) => rules.createGame(n, { target: o.target ?? 100 }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state, seat) => rules.viewFor(state, seat),
  autoAction: (state, seat) => rules.defaultAction(state, seat),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state, seat), seat, level),
};
