// Seven-Card Stud plug-in (play chips only).
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'sevencardstud',
  name: 'Seven-Card Stud',
  tagline: 'Seven cards each, four of them face up. Fixed-limit betting. Play chips only.',
  minPlayers: 2,
  maxPlayers: 7,
  accent: '#5a2d6b',
  rulesHtml: `
<p><b>Goal:</b> win everyone's chips (or have the most when the hand limit is reached). The chips are play chips with no value:
nothing is bought or paid out.</p>
<ol>
  <li><b>Stakes.</b> To start, the ante is 5, the bring-in 10, the small bet 20 and the big bet 40. They double every 10 hands
  unless you turn that off.</li>
  <li><b>Third street.</b> Everyone antes and gets two cards face down and one face up. The lowest up card (aces are high; for
  equal ranks clubs are lowest, then diamonds, hearts, spades) posts the <b>bring-in</b>. Starting on their left, players fold,
  call the bring-in, or <b>complete</b> it to the small bet.</li>
  <li><b>Fourth, fifth and sixth street.</b> Everyone still in gets another card face up, then a betting round. The best hand
  showing (pairs and better; straights and flushes don't count) bets first; on a tie, the first of them after the dealer button.</li>
  <li><b>Seventh street.</b> A last card face down, then a final betting round.</li>
  <li><b>Fixed limit.</b> Every bet and raise is one small bet on third and fourth street and one big bet from fifth on.
  A round allows a bet and three raises. If you can't cover a bet you can call or raise all in for what you have; you can
  then only win as much from each player as you put in yourself (the rest goes to side pots).</li>
  <li><b>Showdown.</b> The best five of your seven cards wins (ties split the pot). From the top: straight flush, four of a kind,
  full house, flush, straight, three of a kind, two pair, pair, high card. If everyone else folds, the last player wins
  without showing.</li>
  <li><b>Knocked out.</b> A player with no chips left is out. The game ends when one player has all the chips, or after the chosen
  number of hands.</li>
</ol>`,
  options: [
    { key: 'chips', label: 'Starting chips', default: 1000, choices: [{ value: 500, label: '500 (25 small bets)' }, { value: 1000, label: '1000 (50 small bets)' }, { value: 2000, label: '2000 (100 small bets)' }] },
    { key: 'stakesEvery', label: 'Stakes double', default: 10, choices: [{ value: 5, label: 'Every 5 hands' }, { value: 10, label: 'Every 10 hands' }, { value: 0, label: 'Never' }] },
    { key: 'hands', label: 'Game length', default: 0, choices: [{ value: 0, label: 'Until one player has every chip' }, { value: 20, label: '20 hands' }, { value: 50, label: '50 hands' }] },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n, o = {}) => rules.createGame(n, { chips: o.chips ?? 1000, stakesEvery: o.stakesEvery ?? 10, hands: o.hands ?? 0 }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.toAct),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state, seat) => rules.viewFor(state, seat),
  // A timed-out player checks if they can, otherwise folds.
  autoAction: (state, seat) => (state.currentBet > state.bet[seat] ? { type: 'fold' } : { type: 'check' }),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state, seat), seat, level),
};
