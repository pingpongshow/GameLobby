// Baccarat (punto banco) plug-in (play chips only).
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'baccarat',
  name: 'Baccarat',
  tagline: 'Player or Banker: back the hand closest to nine. Play chips only.',
  minPlayers: 1,
  maxPlayers: 6,
  accent: '#7a1f3d',
  rulesHtml: `
<p><b>Goal:</b> have the most chips after the last round. The chips are play chips with no value; nothing is bought or paid out.</p>
<ol>
  <li><b>Betting.</b> Players bet in seat order: pick a chip, tap a betting area (tap again to add more), and press <b>Done</b>.
  When everyone is done, two hands are dealt: <b>Player</b> and <b>Banker</b>. You bet on which hand wins, not on your own cards.</li>
  <li><b>Counting.</b> Aces count 1, 2&ndash;9 their number, tens and pictures 0. Only the last digit of the total counts (7 + 8 = 5).
  The hand closer to 9 wins.</li>
  <li><b>Drawing</b> follows fixed rules; nobody chooses. If either hand has 8 or 9 on two cards (a natural), both stand.
  Otherwise the Player draws a third card on 0&ndash;5 and stands on 6&ndash;7. If the Player stood, the Banker draws on 0&ndash;5.
  If the Player drew, the Banker draws on 0&ndash;2; on 3 unless the Player's third card was an 8; on 4 if it was 2&ndash;7;
  on 5 if it was 4&ndash;7; on 6 if it was 6 or 7; and stands on 7.</li>
  <li><b>Payouts.</b> Player pays 1:1. Banker pays 1:1 less 5% commission (rounded down: bet in 20s to get it all).
  Tie pays 8:1, and on a tie Player and Banker bets are returned. Player Pair / Banker Pair pay 11:1 when that hand's first two
  cards are the same rank.</li>
  <li><b>The shoe</b> holds ${rules.DECKS} decks and is reshuffled once fewer than ${rules.CUT} cards are left. The road shows recent results.</li>
  <li><b>End.</b> After the chosen number of rounds, the most chips wins. A player who runs out of chips sits out the rest of the game.</li>
</ol>`,
  options: [
    { key: 'rounds', label: 'Rounds', default: 30, choices: [10, 30, 60].map((n) => ({ value: n, label: `${n} rounds` })) },
    { key: 'chips', label: 'Starting chips', default: 1000, choices: [500, 1000, 5000].map((n) => ({ value: n, label: `${n}` })) },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Cautious' }, { value: 'high', label: 'High roller' }],

  setup: (n, o = {}) => rules.createGame(n, { rounds: o.rounds ?? 30, chips: o.chips ?? 1000 }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state) => rules.viewFor(state),
  // A timed-out player keeps whatever is already on the table.
  autoAction: () => ({ type: 'deal' }),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state), seat, level),
};
