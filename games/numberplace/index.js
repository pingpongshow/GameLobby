// Number Place plug-in: a 9x9 logic puzzle, solo or as a race on the same puzzle (2-4 players, computers welcome).
import * as rules from './rules.js';
import { chooseAction, helpMove } from './bot.js';

export default {
  id: 'numberplace',
  name: 'Number Place',
  tagline: 'Fill the grid so each row, column and box has 1 to 9. Solo against the clock, or race on the same puzzle.',
  minPlayers: 1,
  maxPlayers: 4,
  accent: '#5b5ea6',
  rulesHtml: `
<p><b>Goal:</b> fill every empty cell with a digit from 1 to 9 so that each row, each column and each of the nine
3&times;3 boxes contains every digit exactly once. Every puzzle has exactly one answer, and can be solved by logic alone.</p>
<ol>
  <li><b>Entering digits.</b> Tap a cell, then a digit on the pad (or type 1&ndash;9 on a keyboard). <b>Erase</b> empties
  the cell. The printed digits are part of the puzzle and can't be changed.</li>
  <li><b>Notes.</b> Switch on <b>Notes</b> to pencil small candidate digits into a cell. Notes stay on your device only.</li>
  <li><b>Help.</b> Digits that clash with another in the same row, column or box turn red. With the
  <b>Check mistakes</b> option, any digit that is not the answer is marked too.</li>
  <li><b>Levels.</b> Easy and Medium need only "this is the only place / the only digit left" reasoning; Hard needs
  more (for example, a digit confined to one line of a box, or two cells that share the same two candidates).</li>
  <li><b>Solo</b> (1 player): solve it as fast as you can.</li>
  <li><b>Race</b> (2&ndash;4 players): everyone gets the same puzzle on their own grid and plays at once, without turns.
  The first to complete a correct grid wins; the others rank by how many cells they had right. You see the others'
  progress (cells filled), not their grids.</li>
  <li><b>Idle helper</b> (solo, optional): if you sit still that long, the computer fills in one correct cell (or rubs out
  a wrong one).</li>
</ol>`,
  options: [
    { key: 'difficulty', label: 'Level', default: 'easy',
      choices: [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }] },
    { key: 'check', label: 'Check mistakes', default: false,
      choices: [{ value: false, label: 'Off (clashes only)' }, { value: true, label: 'On' }] },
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
  autoAction: (state, seat) => helpMove(rules.viewFor(state, seat)) ?? { type: 'think' },
  bot: (state, seat, level) => chooseAction(rules.viewFor(state, seat), seat, level),
};
