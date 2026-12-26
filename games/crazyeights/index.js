// Crazy Eights plug-in.
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'crazyeights',
  name: 'Crazy Eights',
  tagline: 'Match the suit or the rank, and eights are wild. First to empty their hand wins.',
  minPlayers: 2,
  maxPlayers: 6,
  accent: '#d9822b',
  rulesHtml: `
<p><b>Goal:</b> be the first to get rid of all your cards.</p>
<ol>
  <li><b>Deal.</b> 7 cards each with 2 players, 5 each with more. One card is turned up to start the discard pile.</li>
  <li><b>Your turn.</b> Play a card that matches the top card's <b>suit</b> or <b>rank</b>. Any <b>8</b> can be played at any time,
  and you name the suit the next player must follow.</li>
  <li><b>Drawing.</b> Instead of playing, draw one card from the stock. After drawing you may play a matching card or pass.
  When the stock runs out, the discards (except the top card) are shuffled into a new stock.</li>
  <li><b>Winning a hand.</b> The first player with no cards wins the hand and scores the cards left in everyone else's hands:
  8s are 50, kings, queens, jacks and 10s are 10, aces 1, other cards their number. If nobody can play or draw, the lowest hand wins and scores the difference.</li>
  <li><b>Game length.</b> Play a single hand, or play hands until someone reaches the target.</li>
</ol>`,
  options: [
    { key: 'target', label: 'Game length', default: 0, choices: [{ value: 0, label: 'One hand' }, { value: 100, label: 'First to 100' }, { value: 200, label: 'First to 200' }] },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n, o = {}) => rules.createGame(n, { target: o.target ?? 0 }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state, seat) => rules.viewFor(state, seat),
  autoAction: (state, seat) => chooseAction(rules.viewFor(state, seat), seat, 'easy'),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state, seat), seat, level),
};
