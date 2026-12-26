// Pachisi plug-in.
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'pachisi',
  name: 'Pachisi',
  tagline: 'Roll, race your four pawns round the cross and send rivals back to the yard.',
  minPlayers: 2,
  maxPlayers: 4,
  accent: '#c0392b',
  rulesHtml: `
<p><b>Goal:</b> be the first to bring all your pawns (4, or 2 in a quick game) from your yard round the board and into the centre.</p>
<ol>
  <li><b>Rolling.</b> On your turn, roll the single die, then move one pawn that many squares clockwise.
  If no pawn can move, the roll is shown and your turn passes automatically.</li>
  <li><b>Coming out.</b> You need a 6 to bring a pawn out of your yard onto your start square (the coloured square beside your yard).</li>
  <li><b>Sixes.</b> A 6 gives you another roll after your move. A third 6 in a row is not played and your turn ends at once
  (moves already made stand).</li>
  <li><b>The route.</b> Each pawn goes once round the 52-square track, then turns up your own coloured home column:
  six steps to the centre. You need the exact number to reach the centre.</li>
  <li><b>Capturing.</b> Landing on a lone opponent pawn sends it back to its yard. Pawns are never captured on the
  marked safe squares (each start square, and the square with a ring eight steps after it), where pawns of any colour may share.</li>
  <li><b>Blocks.</b> Two of your pawns on one track square form a block. No pawn may pass it, not even your own, and
  opponents may not land on it. A block on a start square stops that player coming out.</li>
  <li><b>Winning.</b> First to get every pawn home wins. Everyone else ranks by pawns home, then by how far their pawns have got.</li>
  <li><b>Resigning</b> takes your pawns off the board; you place last and the others play on.</li>
</ol>`,
  options: [
    { key: 'pawns', label: 'Pawns each', default: 4, choices: [{ value: 4, label: '4 pawns' }, { value: 2, label: '2 pawns (quick)' }] },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n, o = {}) => rules.createGame(n, { pawns: o.pawns ?? 4 }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state, seat) => rules.viewFor(state, seat),
  autoAction: (state, seat) => chooseAction(rules.viewFor(state, seat), seat, 'normal'),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state, seat), seat, level),
};
