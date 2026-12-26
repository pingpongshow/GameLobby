// Texas Hold'em plug-in (play chips only).
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'holdem',
  name: "Texas Hold'em",
  tagline: 'No-limit poker: two cards each, five shared, bet it all. Play chips only.',
  minPlayers: 2,
  maxPlayers: 8,
  accent: '#2b5d8a',
  rulesHtml: `
<p><b>Goal:</b> win everyone's chips (or have the most when the hand limit is reached). The chips are play chips with no value.</p>
<ol>
  <li><b>Blinds.</b> The dealer button moves one seat each hand. The two players after it post the small and big blind
  (with two players, the button posts the small blind). Blinds double every 10 hands unless you turn that off.</li>
  <li><b>Cards.</b> Everyone gets two private cards. Five shared cards come face up: three (the flop), one (the turn), one (the river).</li>
  <li><b>Betting.</b> There is a round of betting before the flop and after each new card. On your turn you can <b>fold</b>,
  <b>check</b> (if nothing is owed), <b>call</b> the current bet, or <b>raise</b>. A raise must be at least the size of the last bet
  or raise, unless it puts you all in. There is no limit: you can bet everything (<b>all in</b>).</li>
  <li><b>All in.</b> A player who is all in can only win as much from each other player as they put in themselves; the extra goes to
  side pots for the players who could cover it.</li>
  <li><b>Showdown.</b> After the river, the players still in show their cards. The best five-card hand from their two cards and the
  five on the table wins (ties split the pot). From the top: straight flush, four of a kind, full house, flush, straight,
  three of a kind, two pair, pair, high card. If everyone else folds, the last player wins without showing.</li>
  <li><b>Knocked out.</b> A player with no chips left is out. The game ends when one player has all the chips, or after the chosen
  number of hands.</li>
</ol>`,
  options: [
    { key: 'chips', label: 'Starting chips', default: 1000, choices: [{ value: 500, label: '500 (25 big blinds)' }, { value: 1000, label: '1000 (50 big blinds)' }, { value: 2000, label: '2000 (100 big blinds)' }] },
    { key: 'blindsEvery', label: 'Blinds double', default: 10, choices: [{ value: 5, label: 'Every 5 hands' }, { value: 10, label: 'Every 10 hands' }, { value: 0, label: 'Never' }] },
    { key: 'hands', label: 'Game length', default: 0, choices: [{ value: 0, label: 'Until one player has every chip' }, { value: 20, label: '20 hands' }, { value: 50, label: '50 hands' }] },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n, o = {}) => rules.createGame(n, { chips: o.chips ?? 1000, blindsEvery: o.blindsEvery ?? 10, hands: o.hands ?? 0 }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.toAct),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state, seat) => rules.viewFor(state, seat),
  // A timed-out player checks if they can, otherwise folds.
  autoAction: (state, seat) => (state.currentBet > state.bet[seat] ? { type: 'fold' } : { type: 'check' }),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state, seat), seat, level),
};
