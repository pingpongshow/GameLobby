// Blackjack plug-in (play chips only).
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'blackjack',
  name: 'Blackjack',
  tagline: 'Beat the dealer to 21 without going over. Play chips only.',
  minPlayers: 1,
  maxPlayers: 5,
  accent: '#1d6a43',
  rulesHtml: `
<p><b>Goal:</b> finish the last round with the most chips. Everyone plays against the dealer, not each other. The chips are
play chips with no value.</p>
<ol>
  <li><b>Betting.</b> Each round, every player bets in seat order (at least ${rules.MIN_BET}, in steps of ${rules.BET_STEP}). Then everyone
  gets two cards face up; the dealer gets one up and one down.</li>
  <li><b>Card values.</b> 2&ndash;10 count their number, J/Q/K count 10, an ace counts 11 or 1, whichever is better.</li>
  <li><b>Your turn.</b> <b>Hit</b> to take a card, <b>Stand</b> to stop. Over 21 is a bust and loses at once.
  <b>Double</b> doubles your bet on your first two cards and takes exactly one more card.
  <b>Split</b> a first pair of equal value into two hands with a second bet (once per round; split aces get one card each).</li>
  <li><b>Blackjack.</b> An ace and a ten-value card as your first two cards pays 3 to 2. If the dealer shows an ace or ten and has
  blackjack, the round ends straight away and everyone without blackjack loses.</li>
  <li><b>The dealer</b> turns over the hidden card and draws until 17 or more (standing on soft 17).
  Beat the dealer's total, or have the dealer bust, to win even money. A tie returns your bet.</li>
  <li><b>Shoe.</b> ${rules.DECKS} decks, reshuffled when it runs low.</li>
  <li><b>End.</b> After the chosen number of rounds, the most chips wins. A player who runs out of chips sits out the rest of the game.</li>
</ol>`,
  options: [
    { key: 'rounds', label: 'Rounds', default: 10, choices: [5, 10, 20, 30].map((n) => ({ value: n, label: `${n} rounds` })) },
    { key: 'chips', label: 'Starting chips', default: 1000, choices: [500, 1000, 5000].map((n) => ({ value: n, label: `${n}` })) },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n, o = {}) => rules.createGame(n, { rounds: o.rounds ?? 10, chips: o.chips ?? 1000 }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state) => rules.viewFor(state),
  // A timed-out player bets the minimum or stands.
  autoAction: (state, seat) => (state.phase === 'bet' ? { type: 'bet', amount: rules.MIN_BET } : { type: 'stand' }),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state), seat, level),
};
