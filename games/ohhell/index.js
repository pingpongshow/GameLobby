// Oh Hell plug-in.
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'ohhell',
  name: 'Oh Hell',
  tagline: 'Bid exactly the tricks you will take: no more, no less.',
  minPlayers: 3,
  maxPlayers: 7,
  accent: '#8a3b12',
  rulesHtml: `
<p><b>Goal:</b> the highest total after the last round. You score only when you take <i>exactly</i> the tricks you bid.</p>
<ol>
  <li><b>Rounds.</b> The first round deals 1 card each, the next 2, and so on up to the most cards (at most 10; fewer with
  many players), then back down to 1. The short game goes up to 5 and back.</li>
  <li><b>Trumps.</b> After the deal the next card is turned face up; its suit is trumps for the round.</li>
  <li><b>Bidding.</b> Starting left of the dealer, everyone bids how many tricks they will take (0 is allowed). The dealer bids
  last and <b>may not</b> make the bids add up to the number of tricks, so at least one player will miss.</li>
  <li><b>Play.</b> The player left of the dealer leads. Follow suit if you can; otherwise play anything. The highest trump wins,
  else the highest card of the suit led; the winner leads next.</li>
  <li><b>Scoring.</b> Take exactly your bid: 10 points plus your bid. Any other number: 0.</li>
  <li><b>End.</b> After the last 1-card round the highest total wins (ties share the place).
  A player who leaves keeps their seat, played automatically, and places last.</li>
</ol>`,
  options: [
    { key: 'length', label: 'Game length', default: 'full',
      choices: [{ value: 'short', label: 'Short (up to 5 cards and back)' }, { value: 'full', label: 'Full (up to 10 cards and back)' }] },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n, o = {}) => rules.createGame(n, { length: o.length === 'short' ? 'short' : 'full' }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state, seat) => rules.viewFor(state, seat),
  autoAction: (state, seat) => rules.defaultAction(state, seat),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state, seat), seat, level),
};
