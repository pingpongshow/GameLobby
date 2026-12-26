// Shut the Box plug-in.
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'shutthebox',
  name: 'Shut the Box',
  tagline: 'Roll two dice and flip down tiles that add up. Lowest score left open wins.',
  minPlayers: 1,
  maxPlayers: 4,
  accent: '#7a4b22',
  rulesHtml: `
<p><b>Goal:</b> the lowest total of tiles left open. Shut them all to score 0.</p>
<ol>
  <li><b>Your turn.</b> You start with every tile open (1&ndash;9, or 1&ndash;12 if chosen). Roll two dice, then shut any open
  tiles that add up to the roll: one tile or several (a 9 could be 9, 8+1, 5+4, 6+2+1, &hellip;). Tap them, then press Shut.</li>
  <li><b>One die.</b> Once every tile from 7 up is shut, you may roll just one die instead of two.</li>
  <li><b>End of your turn.</b> Keep rolling until no set of open tiles adds up to the roll. Your score for the round is the sum
  of the tiles still open.</li>
  <li><b>Shut the box.</b> Shutting every tile scores 0 and wins the round on the spot: the round ends straight away, and anyone
  who hadn't played yet in that round scores a full box (45, or 78 with 12 tiles).</li>
  <li><b>Rounds.</b> Everyone plays one turn per round; the first player moves one seat each round. After the last round the
  lowest total wins (ties share the win).</li>
</ol>`,
  options: [
    { key: 'rounds', label: 'Rounds', default: 1, choices: [1, 3, 5].map((n) => ({ value: n, label: n === 1 ? '1 round' : `${n} rounds` })) },
    { key: 'tiles', label: 'Tiles', default: 9, choices: [{ value: 9, label: '1–9' }, { value: 12, label: '1–12' }] },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n, o = {}) => rules.createGame(n, { rounds: o.rounds ?? 1, tiles: o.tiles ?? 9 }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state) => rules.viewFor(state),
  // A timed-out player rolls two dice, or shuts the best set of tiles.
  autoAction: (state, seat) => chooseAction(rules.viewFor(state), seat, 'normal'),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state), seat, level),
};
