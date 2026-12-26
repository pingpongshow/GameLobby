// Spades plug-in.
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'spades',
  name: 'Spades',
  tagline: 'Partners bid their tricks; spades are always trumps.',
  minPlayers: 4,
  maxPlayers: 4,
  accent: '#1d1d22',
  rulesHtml: `
<p><b>Goal:</b> your partnership reaches the target score first. Seats 1 &amp; 3 play together against seats 2 &amp; 4;
your partner sits opposite you.</p>
<ol>
  <li><b>Bidding.</b> After the deal, each player in turn (starting left of the dealer) bids how many tricks they expect to take.
  Partners' bids are added together. A bid of 0 is <b>nil</b>: you promise to take no tricks at all.</li>
  <li><b>Playing.</b> The player left of the dealer leads. Follow suit if you can; otherwise play anything. Spades are trumps:
  the highest spade wins, else the highest card of the suit led. You can't lead a spade until one has been played,
  unless you have only spades.</li>
  <li><b>Scoring.</b> Make your combined bid: 10 points per trick bid, plus 1 per extra trick (a <i>bag</i>). Fall short:
  lose 10 per trick bid. Nil: +100 if you take no tricks, -100 if you take any (those tricks count as bags).
  Every 10 bags a partnership collects costs 100 points.</li>
  <li><b>End.</b> When a partnership reaches the target at the end of a hand, the higher score wins (a tie plays another hand).
  A player who leaves keeps their seat, played automatically, and places last.</li>
</ol>`,
  options: [
    { key: 'target', label: 'Play to', default: 300, choices: [{ value: 200, label: '200 (short)' }, { value: 300, label: '300' }, { value: 500, label: '500 (long)' }] },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n, o = {}) => rules.createGame(n, { target: o.target ?? 300 }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state, seat) => rules.viewFor(state, seat),
  autoAction: (state, seat) => rules.defaultAction(state, seat),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state, seat), seat, level),
};
