// Gin Rummy plug-in.
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'ginrummy',
  name: 'Gin Rummy',
  tagline: 'Draw, discard and build melds. Knock low, or go gin.',
  minPlayers: 2,
  maxPlayers: 2,
  accent: '#2e7d6b',
  rulesHtml: `
<p><b>Goal:</b> be first to the target score (100, or 50 for a short game) by forming melds and cutting your deadwood.</p>
<ol>
  <li><b>Deal.</b> 10 cards each. The next card is turned up to start the discard pile. The deal alternates.</li>
  <li><b>The upcard.</b> On the first turn the non-dealer may take the upcard or pass; then the dealer may take it.
  If both pass, the non-dealer draws from the stock.</li>
  <li><b>Your turn.</b> Draw one card, from the stock or the top of the discard pile, then discard one card.
  You can't discard the card you just took from the discard pile.</li>
  <li><b>Melds.</b> A <b>set</b> is 3 or 4 cards of the same rank; a <b>run</b> is 3 or more in a row in one suit (ace is low:
  A-2-3, never Q-K-A). Cards not in a meld are <b>deadwood</b>: ace 1, 2-10 their number, J Q K 10.
  Your best arrangement is worked out for you.</li>
  <li><b>Knocking.</b> With 10 or less deadwood you may <b>knock</b> instead of discarding normally. With no deadwood
  that's <b>gin</b>: you score 25 plus your opponent's deadwood.</li>
  <li><b>After a knock</b> the other player's melds are laid out and any of their deadwood that fits the knocker's melds is
  laid off (done for them, as well as possible; not after gin). The knocker scores the difference in deadwood. If the other
  player has the same or less, it's an <b>undercut</b>: they score 25 plus the difference.</li>
  <li><b>Draw.</b> If only 2 cards are left in the stock and the player who drew doesn't knock, the hand is a draw.</li>
  <li><b>End.</b> The first to the target wins and adds a 100 game bonus. Each player then adds 25 for every hand they won.</li>
</ol>`,
  options: [
    { key: 'target', label: 'Play to', default: 100, choices: [{ value: 50, label: '50 (short)' }, { value: 100, label: '100' }] },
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
