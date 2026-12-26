// Pinochle plug-in.
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'pinochle',
  name: 'Pinochle',
  tagline: 'Bid, name trumps, meld, then take the counters with your partner.',
  minPlayers: 4,
  maxPlayers: 4,
  accent: '#6b3fa0',
  rulesHtml: `
<p><b>Goal:</b> your partnership reaches the target score first. Seats 1 &amp; 3 play together against seats 2 &amp; 4;
your partner sits opposite you.</p>
<ol>
  <li><b>Deck and deal.</b> 48 cards: two each of A, 10, K, Q, J, 9 in every suit, ranking in that order (the 10 beats the king).
  12 cards each.</li>
  <li><b>Bidding.</b> Starting left of the dealer, bid what your side will score this hand (meld + counters), at least 250 and
  in steps of 10, or pass. A pass is final. When three have passed, the last bidder wins. If everyone passes, the dealer is
  stuck with 250.</li>
  <li><b>Trumps and meld.</b> The high bidder names trumps. Every hand's meld is then counted and shown:
  run A-10-K-Q-J of trumps 150 (double 1500); royal marriage (K-Q of trumps) 40; marriage (K-Q of another suit) 20;
  dix (9 of trumps) 10; pinochle (Q&spades; + J&diams;) 40, double pinochle 300; aces around (one of each suit) 100,
  kings 80, queens 60, jacks 40; all eight of a rank 10 times that. A card can count in different kinds of meld but not twice
  in the same kind (a run's K-Q isn't also a royal marriage).</li>
  <li><b>Play.</b> The bidder leads. You must follow suit, and must play higher than the winning card if you can. If you can't
  follow you must trump (higher than any trump already played, if you can); otherwise play anything. The highest trump wins,
  else the highest card of the suit led. Of two identical cards, the first one played wins.</li>
  <li><b>Counters.</b> Each A, 10 and K taken is 10; the last trick is 10 more (250 in all).</li>
  <li><b>Scoring.</b> A side's meld counts only if it takes at least one counter (or the last trick). The bidding side scores
  meld + counters if that reaches the bid; otherwise it loses the bid. The other side always scores its meld + counters.</li>
  <li><b>End.</b> The first side to reach the target wins. If both reach it on the same hand, the bidding side wins.
  A player who leaves keeps their seat, played automatically, and places last.</li>
</ol>`,
  options: [
    { key: 'target', label: 'Play to', default: 1500, choices: [{ value: 500, label: '500 (short)' }, { value: 1500, label: '1500' }] },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n, o = {}) => rules.createGame(n, { target: o.target ?? 1500 }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state, seat) => rules.viewFor(state, seat),
  autoAction: (state, seat) => rules.defaultAction(state, seat),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state, seat), seat, level),
};
