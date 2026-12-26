// Euchre plug-in.
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'euchre',
  name: 'Euchre',
  tagline: 'Five cards, two bowers: call trumps and take three tricks.',
  minPlayers: 4,
  maxPlayers: 4,
  accent: '#2a5d8f',
  rulesHtml: `
<p><b>Goal:</b> your partnership reaches the target score first. Seats 1 &amp; 3 play together against seats 2 &amp; 4;
your partner sits opposite you.</p>
<ol>
  <li><b>The deal.</b> 24 cards (9 to ace). Five cards each; one card is turned face up.</li>
  <li><b>Making trumps, round 1.</b> Starting left of the dealer, each player may <b>order up</b> the turned card (its suit
  becomes trumps; the dealer adds it to their hand and discards one card) or pass.</li>
  <li><b>Round 2.</b> If everyone passed, the card is turned down and each player may name any other suit or pass.
  The dealer may not pass (<i>stick the dealer</i>). Whoever chooses trumps is the <b>maker</b>.</li>
  <li><b>Going alone.</b> The maker may play alone: their partner sits the hand out. (If that partner is the dealer, the
  turned card stays down.)</li>
  <li><b>Trumps.</b> Highest is the jack of trumps (<b>right bower</b>), then the other jack of the same colour (<b>left bower</b>,
  which counts as a trump, not its own suit), then A K Q 10 9.</li>
  <li><b>Play.</b> The player left of the dealer leads. Follow the suit led if you can; otherwise play anything. The highest
  trump wins, else the highest card of the suit led; the winner leads next.</li>
  <li><b>Scoring.</b> Makers who take 3 or 4 tricks score 1; all 5 score 2 (4 if alone). Makers who take fewer than 3 are
  <b>euchred</b>: the other side scores 2.</li>
  <li><b>End.</b> The first partnership to reach the target wins. A player who leaves keeps their seat, played automatically,
  and places last.</li>
</ol>`,
  options: [
    { key: 'target', label: 'Play to', default: 10, choices: [{ value: 5, label: '5 points (short)' }, { value: 10, label: '10 points' }] },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n, o = {}) => rules.createGame(n, { target: o.target ?? 10 }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state, seat) => rules.viewFor(state, seat),
  autoAction: (state, seat) => rules.defaultAction(state, seat),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state, seat), seat, level),
};
