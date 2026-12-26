// Checkers (American / English draughts) plug-in.
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'checkers',
  name: 'Checkers',
  tagline: 'Classic 8×8 draughts: forced captures, multi-jumps, kings.',
  minPlayers: 2,
  maxPlayers: 2,
  accent: '#a33b32',
  rulesHtml: `
<p><b>Goal:</b> leave your opponent with no legal move, by capturing all their pieces or blocking them in.</p>
<ol>
  <li><b>Setup.</b> 12 pieces each on the dark squares of an 8&times;8 board. The first player to sit down plays
  <b>Dark</b> and moves first; Light moves second. Your own pieces are always shown at the bottom.</li>
  <li><b>Moving.</b> A man moves one square diagonally forward onto an empty square. A king moves one square diagonally in any direction.</li>
  <li><b>Capturing.</b> Jump diagonally over an opponent's piece next to you onto the empty square beyond, and remove it.
  Men capture forward only; kings capture in any direction.</li>
  <li><b>Captures are compulsory.</b> If you can capture, you must. If after a jump the same piece can jump again, it must keep
  going until no jump is left. When there is more than one capture you may choose any of them (not necessarily the longest).</li>
  <li><b>Kings.</b> A man that reaches the far row is crowned. If that happens during a capture, the move ends there.</li>
  <li><b>Winning.</b> A player who has no legal move on their turn (no pieces, or all blocked) loses. Resigning loses.</li>
  <li><b>Draws.</b> The game is drawn if the same position (with the same player to move) occurs three times, or after
  40 moves by each side with no capture and no man moved.</li>
  <li><b>Playing on a phone.</b> Tap a piece, then tap each landing square in turn. A multi-jump is sent when it is complete.</li>
</ol>`,
  options: [
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }, { value: 120, label: '2 min' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n) => rules.createGame(n),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  // The repetition table is bookkeeping only; leave it out of what browsers get.
  view: (state) => ({ ...state, history: undefined }),
  autoAction: (state, seat) => chooseAction(state, seat, 'easy'),
  bot: (state, seat, level) => chooseAction(state, seat, level),
};
