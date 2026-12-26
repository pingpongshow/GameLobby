// Mine Sweep plug-in: a solo puzzle, or a race on identical fields (2-4 players, computers welcome).
import * as rules from './rules.js';
import { chooseAction, sureMove } from './bot.js';

export default {
  id: 'minesweep',
  name: 'Mine Sweep',
  tagline: 'Clear the minefield using the numbers. Play solo against the clock, or race others on the same field.',
  minPlayers: 1,
  maxPlayers: 4,
  accent: '#4a7a8c',
  rulesHtml: `
<p><b>Goal:</b> open every cell that has no mine under it.</p>
<ol>
  <li><b>Numbers.</b> An open cell shows how many of its (up to 8) neighbours hide a mine. A blank means none, and its
  neighbours open by themselves.</li>
  <li><b>Opening.</b> Tap a hidden cell to open it. Open a mine and you are out. In a solo game your first tap is always
  safe and opens an area.</li>
  <li><b>Flags.</b> Mark a cell you are sure is a mine: long-press it, right-click it, or switch on <b>Flag mode</b>
  and tap. Flags are only reminders for you.</li>
  <li><b>Quick open.</b> Tap an open number whose mines are all flagged to open the rest of its neighbours at once.
  If a flag was wrong, that can set off a mine.</li>
  <li><b>Solo</b> (1 player): clear the field as fast as you can. The clock starts at your first tap.</li>
  <li><b>Race</b> (2&ndash;4 players): everyone gets the same field on their own board, with the centre already open.
  Nobody takes turns: play as fast as you like. The first to clear their field wins. A mine puts you out of the race;
  everyone else ranks by cells cleared. You only see the other players' progress, not their boards.</li>
  <li><b>Idle helper</b> (solo, optional): if you sit still that long, the computer opens one cell it can prove is safe.</li>
</ol>`,
  options: [
    { key: 'size', label: 'Field', default: 'beginner',
      choices: Object.entries(rules.SIZES).map(([value, x]) => ({ value, label: x.label })) },
    { key: 'turnSeconds', label: 'Idle helper', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n, options) => rules.createGame(n, options),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => rules.currentSeat(state),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state, seat) => rules.viewFor(state, seat),
  // Timer ran out: open one cell that is certainly safe, if logic finds one; otherwise just pass.
  autoAction: (state, seat) => sureMove(rules.viewFor(state, seat)) ?? { type: 'think' },
  bot: (state, seat, level) => chooseAction(rules.viewFor(state, seat), seat, level),
};
