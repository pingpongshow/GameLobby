// Mahjong plug-in (Hong Kong style, simplified).
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'mahjong',
  name: 'Mahjong',
  tagline: 'Draw, discard and claim tiles to build four sets and a pair.',
  minPlayers: 4,
  maxPlayers: 4,
  accent: '#1f6f54',
  rulesHtml: `
<p><b>Goal:</b> the most points at the end. Hong Kong style with simple scoring. 136 tiles: dots, bamboo and characters
1&ndash;9, four winds and three dragons, four of each (no flowers or seasons).</p>
<ol>
  <li><b>Deal.</b> 13 tiles each. The dealer is East and starts with a 14th tile.</li>
  <li><b>Your turn.</b> A tile is drawn for you. Discard one (tap it, then tap again or press Discard), or declare a
  <b>kong</b> (four of a kind, concealed or added to your exposed pung) or a <b>win</b>.</li>
  <li><b>Claiming a discard.</b> Players who could use it are asked one at a time, highest claim first:
  <b>win</b>, then <b>pung</b> (a pair in hand) or <b>kong</b> (three in hand), then <b>chow</b> (a run of three in one
  suit, only by the next player). Ties go in turn order, and the first to claim takes the tile. Claimed sets are shown
  face up; you then discard, and play carries on after you. A kong draws a replacement from the end of the wall.</li>
  <li><b>Winning.</b> Four sets (pungs, kongs or chows) and a pair; or seven different pairs; or thirteen orphans
  (one of each 1, 9, wind and dragon plus a pair). Any complete hand may win (minimum 0 faan).</li>
  <li><b>Faan.</b> Self-drawn 1 &middot; concealed hand 1 &middot; all chows 1 &middot; all pungs 3 &middot; each dragon pung 1
  &middot; seat wind pung 1 &middot; round wind pung 1 &middot; half flush (one suit + honours) 3 &middot; full flush 7 &middot;
  seven pairs 4 &middot; win on a kong replacement 1 &middot; all honours or thirteen orphans: the 10-faan limit.
  The best reading of the hand counts.</li>
  <li><b>Payment.</b> Base points 1, 2, 4, 8, 16, 24, 32, 48, 64, 96, 128 for 0&ndash;10 faan. Self-drawn: each other player
  pays the base. On a discard: the discarder pays three times the base.</li>
  <li><b>Hands and rounds.</b> If the dealer wins or the wall runs out (a drawn hand), the dealer deals again; otherwise
  the deal passes on. An East round ends after every player has dealt (at most 12 hands); a full game adds a South
  round (at most 24). A player who leaves has their seat played automatically and places last.</li>
</ol>`,
  options: [
    { key: 'length', label: 'Game length', default: 'east',
      choices: [{ value: 'one', label: 'One hand (quick)' }, { value: 'east', label: 'East round' }, { value: 'full', label: 'East + South rounds' }] },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n, o = {}) => rules.createGame(n, { length: o.length ?? 'east' }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state, seat) => rules.viewFor(state, seat),
  autoAction: (state, seat) => rules.defaultAction(state, seat),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state, seat), seat, level),
};
