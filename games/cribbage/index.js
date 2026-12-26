// Cribbage plug-in.
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'cribbage',
  name: 'Cribbage',
  tagline: 'Fifteen two, fifteen four: peg your way to 121.',
  minPlayers: 2,
  maxPlayers: 2,
  accent: '#7a5230',
  rulesHtml: `
<p><b>Goal:</b> be first to 121 points. Points count the moment they're scored, so the game can end mid-deal.</p>
<ol>
  <li><b>Deal and crib.</b> 6 cards each. Both players put 2 cards in the <b>crib</b>, which belongs to the dealer. The deal alternates.</li>
  <li><b>Starter.</b> A card is cut and turned up. If it's a jack, the dealer scores 2 ("his heels").</li>
  <li><b>Pegging.</b> Starting with the non-dealer, take turns playing a card and announcing the running count (cards count their
  number; J, Q, K count 10; ace counts 1). Score 2 for making the count exactly 15 or 31, 2 for a pair with the card before
  (6 for three of a kind, 12 for four), and 1 per card for a run of 3 or more among the last cards played (in any order).
  The count can't pass 31. If you can't play, it's a "go": the other player keeps playing if they can, and the last player
  to play scores 1 (no extra at 31). Then the count restarts. The last card of all scores 1. Go is handled for you.</li>
  <li><b>The show.</b> Each hand is scored with the starter: 2 for each combination adding to 15, 2 for each pair, 1 per card in
  each run, 4 for a four-card flush in hand (5 if the starter matches; the crib only scores a five-card flush), and 1 for the
  jack of the starter's suit ("nobs"). The non-dealer counts first, then the dealer's hand, then the crib.</li>
  <li><b>Winning.</b> First to 121. Beating someone who has under 91 is a skunk, under 61 a double skunk (just for bragging).</li>
</ol>`,
  options: [
    { key: 'target', label: 'Play to', default: 121, choices: [{ value: 61, label: '61 (half game)' }, { value: 121, label: '121' }] },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n, o = {}) => rules.createGame(n, { target: o.target ?? 121 }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state, seat) => rules.viewFor(state, seat),
  autoAction: (state, seat) => chooseAction(rules.viewFor(state, seat), seat, 'easy'),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state, seat), seat, level),
};
