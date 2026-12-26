// Spite and Malice plug-in.
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'spiteandmalice',
  name: 'Spite and Malice',
  tagline: 'Race to empty your pay-off pile, building A to Q with kings wild.',
  minPlayers: 2,
  maxPlayers: 2,
  accent: '#7a4b9a',
  rulesHtml: `
<p><b>Goal:</b> be the first to get rid of every card in your <b>pay-off pile</b>.</p>
<ol>
  <li><b>Cards.</b> Two decks, no jokers. <b>Kings are wild</b>: a king can stand for any card from ace to queen.
  Each player gets a pay-off pile of 20 cards (13 or 26 by option) with its top card face up. The rest is the stock.
  The player whose pay-off card is higher goes first (a tie goes to the first seat).</li>
  <li><b>Building piles.</b> Up to four piles in the middle, shared by both players. Each starts with an ace (or a king)
  and goes up one at a time, any suit: A, 2, 3 … 10, J, Q. A pile that reaches the queen is set aside, and set-aside
  piles are shuffled into the stock when it runs out.</li>
  <li><b>Your turn.</b> Your hand is filled up to 5 cards. Play as many cards as you like onto the building piles: from
  your hand, the top of your pay-off pile, or the top card of one of your discard piles. If you play all five hand
  cards you draw five more.</li>
  <li><b>End of turn.</b> Put one card from your hand on any of your four discard piles (any card, any pile; only the
  top card can be played later). If your hand is empty and the stock can't refill it, you just end the turn.</li>
  <li><b>Winning.</b> The moment your last pay-off card is played you win. If the stock and set-aside piles are both
  empty and nobody has played a card for two rounds, the player with fewer pay-off cards left wins (equal is a draw).
  Leaving the game loses it.</li>
</ol>
<p><b>Tip:</b> tap a card (hand, pay-off or discard top), then tap a building pile to play it, or one of your
discard piles to end your turn.</p>`,
  options: [
    { key: 'payoff', label: 'Pay-off pile', default: 20,
      choices: [{ value: 13, label: '13 (short)' }, { value: 20, label: '20' }, { value: 26, label: '26' }] },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n, o = {}) => rules.createGame(n, { payoff: o.payoff ?? 20 }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state, seat) => rules.viewFor(state, seat),
  autoAction: (state, seat) => rules.defaultAction(state, seat),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state, seat), seat, level),
};
