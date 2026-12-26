// Klondike solitaire plug-in (one player).
import * as rules from './rules.js';

export default {
  id: 'solitaire',
  name: 'Solitaire',
  tagline: 'Klondike patience: build each suit from ace to king. Others can watch.',
  minPlayers: 1,
  maxPlayers: 1,
  accent: '#3f6b9a',
  rulesHtml: `
<p><b>Goal:</b> move all 52 cards onto the four foundations, one per suit, from ace up to king.</p>
<ol>
  <li><b>Layout.</b> Seven columns, with the top card of each face up. The rest of the deck is the stock (top left).</li>
  <li><b>Columns</b> are built down in alternating colours (a red 6 on a black 7). You can move a face-up card together with
  everything on top of it. Only a king (with its cards) can go into an empty column. When a column's face-up cards are all moved,
  the next card turns over.</li>
  <li><b>Stock.</b> Tap the stock to turn 1 card (or 3, if chosen) onto the waste pile. The top waste card can be played.
  When the stock runs out, tap it again to turn the waste back over. There is no limit on passes.</li>
  <li><b>Playing.</b> Tap a card to pick it up, then tap where it goes. Tap a picked-up card again (or double-click it) to send it to its
  foundation. <b>Auto</b> sends every card that can go home.</li>
  <li><b>End.</b> You win when all four foundations are complete. <b>Give up</b> ends the game and counts the cards you got home.</li>
</ol>`,
  options: [
    { key: 'draw', label: 'Draw', default: 1, choices: [{ value: 1, label: 'Turn 1 card' }, { value: 3, label: 'Turn 3 cards' }] },
  ],

  setup: (n, o = {}) => rules.createGame(n, { draw: o.draw ?? 1 }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : 0),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state) => rules.viewFor(state),
};
