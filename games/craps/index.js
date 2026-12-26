// Craps plug-in (play chips only).
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'craps',
  name: 'Craps',
  tagline: 'Back the shooter or bet against the dice. Play chips only.',
  minPlayers: 1,
  maxPlayers: 6,
  accent: '#1f6b5c',
  rulesHtml: `
<p><b>Goal:</b> have the most chips after the last roll. The chips are play chips with no value; nothing is bought or paid out.</p>
<ol>
  <li><b>Each roll.</b> Players bet in seat order: pick a chip, tap the layout, and press <b>Done</b>. Then the <b>shooter</b> presses
  <b>Roll</b> (computer shooters roll by themselves). The shooter keeps the dice until they seven out; then the next player shoots.</li>
  <li><b>Come-out and point.</b> With the puck OFF, the roll is a come-out: 7 or 11 wins the Pass Line, 2, 3 or 12 (craps) loses it.
  Any other number becomes the <b>point</b> (puck ON). The Pass Line then wins if the point comes again before a 7, and loses on a 7 (seven out).</li>
  <li><b>Don't Pass</b> is the opposite: wins on 2 or 3, loses on 7 or 11, and a 12 is a standoff (the bet stays). With a point on it wins on the 7.</li>
  <li><b>Come / Don't Come</b> work like Pass / Don't Pass but can be made only while a point is on; the bet moves to the next number rolled.</li>
  <li><b>Odds</b> back a Pass Line or Come bet once it has a number: up to 3&times; the bet on 4 and 10, 4&times; on 5 and 9, 5&times; on 6 and 8.
  They pay true odds: 2:1 on 4/10, 3:2 on 5/9, 6:5 on 6/8. Odds on Come bets are off on the come-out (returned if that bet is decided).</li>
  <li><b>Place bets</b> on 4, 5, 6, 8, 9, 10 win when the number rolls before a 7: 9:5 on 4/10, 7:5 on 5/9, 7:6 on 6/8. They are off on
  the come-out and stay up after a win.</li>
  <li><b>One-roll bets:</b> <b>Field</b> wins on 3, 4, 9, 10, 11 (1:1) and on 2 or 12 (2:1). <b>Any 7</b> pays 4:1, <b>Any Craps</b> (2, 3, 12) 7:1.</li>
  <li><b>Taking bets down.</b> <b>Clear</b> returns everything except Pass/Don't Pass once a point is on and Come bets that have moved to a number.
  Payouts are rounded down to a whole chip (bet 6/8 in multiples of 6, odds on 5/9 in even amounts).</li>
  <li><b>End.</b> After the chosen number of rolls, standing bets are returned and the most chips wins. A player with no chips and no bets sits out.</li>
</ol>`,
  options: [
    { key: 'rolls', label: 'Rolls', default: 50, choices: [10, 20, 50, 100].map((n) => ({ value: n, label: `${n} rolls` })) },
    { key: 'chips', label: 'Starting chips', default: 1000, choices: [500, 1000, 5000].map((n) => ({ value: n, label: `${n}` })) },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Cautious' }, { value: 'normal', label: 'High roller' }],

  setup: (n, o = {}) => rules.createGame(n, { rolls: o.rolls ?? 50, chips: o.chips ?? 1000 }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state) => rules.viewFor(state),
  // A timed-out player keeps the bets they have; a timed-out shooter rolls.
  autoAction: (state) => (state.phase === 'roll' ? { type: 'roll' } : { type: 'done' }),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state), seat, level),
};
