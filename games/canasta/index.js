// Canasta plug-in.
import * as rules from './rules.js';
import { chooseAction } from './bot.js';

export default {
  id: 'canasta',
  name: 'Canasta',
  tagline: 'Meld sevens of a kind with wild cards, freeze the pile and build canastas.',
  minPlayers: 2,
  maxPlayers: 4,
  accent: '#b0413e',
  rulesHtml: `
<p><b>Goal:</b> your side reaches the target score first. With four players, seats 1 &amp; 3 play together against
seats 2 &amp; 4 (partners sit opposite). With two or three players everyone plays alone.</p>
<ol>
  <li><b>Cards.</b> Two decks plus four jokers (108 cards). Jokers and 2s are <b>wild</b>. Deal 11 cards each with four
  players, 13 with three, 15 with two. One card is turned up to start the discard pile.</li>
  <li><b>Red threes</b> are laid down at once (yours are done for you) and replaced from the stock. Each is worth 100
  (all four: 800), but they count against your side if it has made no meld when the hand ends.</li>
  <li><b>Your turn.</b> Draw from the stock (two cards in the two-player game) <i>or</i> take the whole discard pile;
  then meld if you like; then discard one card.</li>
  <li><b>Melds</b> are 3 or more cards of one rank (4 up to ace), with at least 2 natural cards and at most 3 wild cards.
  Your side has one meld per rank; anyone on the side may add to it. A meld of 7 or more is a <b>canasta</b>:
  natural (no wild cards) 500 bonus, mixed 300.</li>
  <li><b>First meld.</b> Your side's first meld (one or more melds put down at once) must count at least 50 in card values
  (15 if your score is below 0, 90 from 1500, 120 from 3000). Card values: joker 50, 2 and ace 20, K to 8 10,
  7 to 4 and black 3s 5.</li>
  <li><b>Taking the pile.</b> You must use its top card at once: add it to one of your side's melds, or meld it with two
  matching cards (or one and a wild). The pile is <b>frozen</b> while it holds a wild card (discarding one freezes it),
  and for your side until it has melded: then you need two <i>natural</i> cards matching the top card, and before your
  first meld the cards you put down must reach your minimum. You can't take the pile when a wild card or a black three
  is on top. You get the rest of the pile in your hand.</li>
  <li><b>Black threes</b> can't be melded except as 3 or 4 of them when going out, with no wild cards.</li>
  <li><b>Going out.</b> Meld all your cards, or all but one and discard it. Your side needs a canasta first (two in the
  two-player game). Going out scores 100, or 200 if you meld your whole hand in one turn having made no melds before
  (and without taking the pile). You don't ask your partner's permission.</li>
  <li><b>Scoring.</b> Each side scores its canasta bonuses, red threes, the going-out bonus and the values of its melded
  cards, minus the values of the cards left in its players' hands. If the stock runs out, the hand ends when the next
  player can't or won't take the pile.</li>
  <li><b>End.</b> The first side to reach the target (5000, or 1500 for a short game; or a single hand) wins; highest
  score if more than one get there. A player who leaves has their seat played automatically and places last.</li>
</ol>`,
  options: [
    { key: 'target', label: 'Play to', default: 5000,
      choices: [{ value: 0, label: 'One hand' }, { value: 1500, label: '1500 (short)' }, { value: 5000, label: '5000' }] },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n, o = {}) => rules.createGame(n, { target: o.target ?? 5000 }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state, seat) => rules.viewFor(state, seat),
  autoAction: (state, seat) => rules.defaultAction(state, seat),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state, seat), seat, level),
};
