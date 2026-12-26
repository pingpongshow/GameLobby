// Bingo plug-in (75 balls).
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'bingo',
  name: 'Bingo',
  tagline: 'Take turns calling the balls. First to complete a line shouts Bingo!',
  minPlayers: 1,
  maxPlayers: 8,
  accent: '#7b3fa0',
  rulesHtml: `
<p><b>Goal:</b> be the first to complete the pattern on one of your cards: any full row, column or diagonal (or every square, for a
full house).</p>
<ol>
  <li><b>Cards.</b> Each player gets one card (or two). The columns are B 1&ndash;15, I 16&ndash;30, N 31&ndash;45, G 46&ndash;60 and
  O 61&ndash;75; the centre square is free. Everyone can see everyone's cards.</li>
  <li><b>Calling.</b> Players take turns to call: on your turn, press <b>Call next ball</b>. The 75 balls come out in a random order
  nobody can see in advance.</li>
  <li><b>Auto-daub on</b> (the default): every card is marked for you, and as soon as a call completes the pattern for anyone, they
  win. If one call completes it for several players at once, they share the win.</li>
  <li><b>Auto-daub off:</b> tap called numbers on your card to daub them (at any time, even when it isn't your turn), and press
  <b>Bingo!</b> once you have a daubed line. Only called numbers can be daubed, so a claim can't be false. A claim ends the game:
  everyone whose daubed card shows the pattern at that moment shares the win. Computer players daub and claim on their own turn.</li>
  <li><b>Places.</b> Everyone else is ranked by how few numbers they still needed.</li>
</ol>`,
  options: [
    { key: 'pattern', label: 'Win with', default: 'line', choices: [{ value: 'line', label: 'A line (short)' }, { value: 'full', label: 'Full house' }] },
    { key: 'cards', label: 'Cards each', default: 1, choices: [{ value: 1, label: '1 card' }, { value: 2, label: '2 cards' }] },
    { key: 'autoDaub', label: 'Auto-daub', default: true, choices: [{ value: true, label: 'On' }, { value: false, label: 'Off (daub yourself)' }] },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n, o = {}) => rules.createGame(n, { pattern: o.pattern ?? 'line', cards: o.cards ?? 1, autoDaub: o.autoDaub ?? true }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state) => rules.viewFor(state),
  // A timed-out caller claims if it has a daubed line, otherwise calls the next ball.
  autoAction: (state, seat) => (!state.autoDaub && rules.claimable(state, seat) ? { type: 'bingo' } : { type: 'call' }),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state), seat, level),
};
