// Bridge plug-in (Chicago: sets of four deals, duplicate scoring).
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'bridge',
  name: 'Bridge',
  tagline: 'Bid a contract with your partner, then make it: dummy goes face up.',
  minPlayers: 4,
  maxPlayers: 4,
  accent: '#1f4e79',
  rulesHtml: `
<p><b>Goal:</b> your partnership scores the most points. North &amp; South (seats 1 &amp; 3) play East &amp; West
(seats 2 &amp; 4); your partner sits opposite you. Computer players fill empty seats, so this is a good way to learn.</p>
<ol>
  <li><b>The deal.</b> 13 cards each. The game is played in sets of four deals (Chicago); the dealer moves round and
  vulnerability is fixed: deal 1 nobody, deals 2 and 3 the dealer's side, deal 4 both sides. Being vulnerable raises both
  the bonuses and the penalties.</li>
  <li><b>The auction.</b> Starting with the dealer, each player bids, passes, doubles or redoubles. A bid names a number of
  tricks over six (1 to 7) and a trump suit or notrumps (NT), ranking &clubs; &diams; &hearts; &spades; NT; each bid must be
  higher than the last. You may double the opponents' last bid, and redouble their double. Three passes in a row end the
  auction; if all four pass at the start, the deal is thrown in and scores nothing.</li>
  <li><b>The contract.</b> The last bid is the contract. Of the side that made it, the player who first named its suit
  (or NT) is the <b>declarer</b>, and their partner is <b>dummy</b>.</li>
  <li><b>The play.</b> The player left of the declarer leads; then dummy's cards are laid face up for everyone, and the
  declarer plays them as well as their own (dummy's owner just watches). Follow suit if you can; the highest trump wins,
  else the highest card of the suit led. The winner leads next.</li>
  <li><b>Scoring.</b> Made: each trick over six scores 20 in &clubs;/&diams;, 30 in &hearts;/&spades;, and in NT 40 for the first
  and 30 after (doubled ×2, redoubled ×4). 100+ for the contract is a game: +300 (vulnerable +500); less is a part score: +50.
  Slams: 6-level +500 (+750), 7-level +1000 (+1500). Overtricks score their trick value, or 100 each doubled (200
  vulnerable), twice that redoubled; making a doubled contract adds 50 (redoubled 100). Down: 50 a trick (100 vulnerable);
  doubled 100, 200, 200, then 300 each (vulnerable 200, then 300 each); redoubled twice that.</li>
  <li><b>End.</b> After the last deal the higher total wins; partners share the result. A player who leaves keeps their
  seat, played by the computer, and their side places last.</li>
</ol>
<p><b>How the computer bids</b> (a simple natural system, so you can read its bids): it counts high-card points (A 4,
K 3, Q 2, J 1) plus a point for each card over four in a suit, or shortness when it has a fit. It opens 1NT with 15-17
balanced, 2NT with 20-22 balanced, 2&clubs; with 22+ (artificial: partner replies 2&diams;, then opener bids 2NT with 22-24
balanced or names a suit), otherwise one of a suit with 12+: a 5-card major, or the longer minor (1&clubs; with 3-3,
1&diams; with 4-4); a weak two (2&diams;/2&hearts;/2&spades;) or a three-bid shows a good 6- or 7-card suit and 6-10.
Responses: raise a major with 3+ cards (2 = 6-9, 3 = 10-12, 4 = 13+); a new suit (6+ at the one-level, 10+ at the
two-level) is forcing for one round; 1NT 6-10, 2NT 11-12, 3NT 13-15. Over 1NT: 2&clubs; asks for a 4-card major
(Stayman), 2&diams;/2&hearts;/2&spades; are to play, 2NT invites, 3&hearts;/3&spades; show five cards and game values. Opener's
rebid describes the hand (1NT 12-14, 2NT 18-19, a jump 16-18, a higher new suit at the two-level 17+). After that it adds up the partnership's points: about 25
bids a game (a major with an 8-card fit, else 3NT), 33 a slam. In competition it overcalls with 8-16 and a good 5-card
suit, bids 1NT over their opening with 15-18 and a stopper, doubles for takeout with 12+ and shortness in their suit,
competes to the level of its fit and doubles when the defence looks strong. Easy computers only open, raise, bid
notrump games and pass.</p>`,
  options: [
    { key: 'deals', label: 'Deals', default: 4,
      choices: [{ value: 4, label: '4 (one Chicago)' }, { value: 8, label: '8' }, { value: 12, label: '12' }] },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n, o = {}) => rules.createGame(n, { deals: [4, 8, 12].includes(Number(o.deals)) ? Number(o.deals) : 4 }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state, seat) => rules.viewFor(state, seat),
  autoAction: (state, seat) => rules.defaultAction(state, seat),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state, seat), seat, level),
};
