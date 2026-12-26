// Train Dominoes plug-in (hub and trains, double-twelve or double-nine set).
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'traindominoes',
  name: 'Train Dominoes',
  tagline: 'Build your own train from the hub, and catch a ride on everyone else\'s.',
  minPlayers: 2,
  maxPlayers: 8,
  accent: '#b5523b',
  rulesHtml: `
<p><b>Goal:</b> have the fewest points after the last round. Points are the pips left in your hand at the end of each round.</p>
<ol>
  <li><b>Rounds.</b> Round 1 starts with the 12|12 in the hub, round 2 with the 11|11, and so on down to 0|0 (13 rounds).
  With the double-nine set it's 9|9 down to 0|0. A short game is 3 rounds.</li>
  <li><b>Deal.</b> Double twelve: 15 tiles each for 2–4 players, 12 for 5–6, 10 for 7–8.
  Double nine: 10 each for 2–4, 8 for 5–6, 6 for 7–8. The rest are the <b>boneyard</b>.</li>
  <li><b>Trains.</b> Everyone has their own train starting at the hub, and there is one <b>public train</b> anyone may use.
  A tile must match the number at the end of the train (an empty train starts from the hub double).</li>
  <li><b>Your turn.</b> Play one tile on your own train, the public train, or any train with a <b>marker</b>. If you can play, you must.
  If you can't, draw one tile and play it if it fits; otherwise pass, and a marker goes on your train. Your marker comes off when you play on your own train again.</li>
  <li><b>Doubles.</b> After playing a double you play again, and the next tile anyone plays must go on that double.
  Until it's satisfied, nobody may play elsewhere: a player who can't satisfy it draws one tile, then passes (and gets a marker).</li>
  <li><b>End of a round.</b> When someone plays their last tile, or the boneyard is empty and nobody can play.
  Everyone scores the pips left in hand; the double blank (0|0) counts <b>50</b>.</li>
</ol>`,
  options: [
    { key: 'set', label: 'Set', default: 12, choices: [{ value: 12, label: 'Double twelve' }, { value: 9, label: 'Double nine (quicker)' }] },
    { key: 'rounds', label: 'Game length', default: 0, choices: [{ value: 0, label: 'Every round (to 0|0)' }, { value: 3, label: 'Short: 3 rounds' }] },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n, o = {}) => rules.createGame(n, { maxPip: o.set === 9 ? 9 : 12, rounds: o.rounds ?? 0 }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state, seat) => rules.viewFor(state, seat),
  autoAction: (state, seat) => chooseAction(rules.viewFor(state, seat), seat, 'normal'),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state, seat), seat, level),
};
