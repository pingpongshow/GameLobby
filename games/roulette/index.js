// Roulette plug-in (play chips only).
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'roulette',
  name: 'Roulette',
  tagline: 'Place your chips and spin the single-zero wheel. Play chips only.',
  minPlayers: 1,
  maxPlayers: 6,
  accent: '#a3262f',
  rulesHtml: `
<p><b>Goal:</b> have the most chips after the last spin. The chips are play chips with no value.</p>
<ol>
  <li><b>Betting.</b> Players bet in seat order. Pick a chip value, then tap the layout to put chips down (tap again to add more).
  <b>Clear</b> takes your chips back. Press <b>Done</b> when you're finished; when everyone is done, the wheel spins.</li>
  <li><b>The wheel</b> has 37 pockets: 1&ndash;36 (red or black) and a green 0.</li>
  <li><b>Payouts.</b> A single number pays 35 to 1. A dozen (1&ndash;12, 13&ndash;24, 25&ndash;36) or a column pays 2 to 1.
  Red, black, odd, even, 1&ndash;18 and 19&ndash;36 pay 1 to 1. Zero loses every bet except a bet on 0 itself.</li>
  <li><b>End.</b> After the chosen number of spins, most chips wins. A player who runs out of chips sits out the rest of the game.</li>
</ol>`,
  options: [
    { key: 'rounds', label: 'Spins', default: 10, choices: [5, 10, 20, 30].map((n) => ({ value: n, label: `${n} spins` })) },
    { key: 'chips', label: 'Starting chips', default: 1000, choices: [500, 1000, 5000].map((n) => ({ value: n, label: `${n}` })) },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Cautious' }, { value: 'normal', label: 'High roller' }],

  setup: (n, o = {}) => rules.createGame(n, { rounds: o.rounds ?? 10, chips: o.chips ?? 1000 }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state) => rules.viewFor(state),
  autoAction: () => ({ type: 'spin' }),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state), seat, level),
};
