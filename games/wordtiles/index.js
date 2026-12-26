// Word Tiles plug-in: a crossword-style letter tile game.
import * as rules from './rules.js';
import { isWord } from './dict.js'; // server-only: loads words.txt and registers the checker
import { chooseAction } from './bot.js';

const COUNT_LIST = (len) => Object.entries(rules.COUNTS[len]).filter(([l, n]) => n && l !== '?')
  .map(([l, n]) => `${l}&nbsp;${n}`).join(', ');
const VALUE_LIST = () => {
  const by = {};
  for (const [l, v] of Object.entries(rules.VALUES)) if (l !== '?') (by[v] ||= []).push(l);
  return Object.entries(by).map(([v, ls]) => `<b>${v}</b>: ${ls.join(' ')}`).join(' &middot; ');
};

export default {
  id: 'wordtiles',
  name: 'Word Tiles',
  tagline: 'Build crossing words from your rack of letter tiles.',
  minPlayers: 2,
  maxPlayers: 4,
  accent: '#2f7d6d',
  rulesHtml: `
<p><b>Goal:</b> score the most points by making words on a shared 15&times;15 grid, crossword style.</p>
<ol>
  <li><b>Tiles.</b> Each player has a rack of 7 letter tiles, refilled from the bag after each play.
  Blank tiles (shown as <b>?</b>) can be any letter you choose and are worth 0.</li>
  <li><b>Playing.</b> Put one or more tiles in a single row or column, with no gaps (tiles already on the board can fill the gaps).
  The first word must cover the centre &#9733; square; every later play must join the tiles already on the board.
  Every run of two or more letters you make, across and down, must be a word in the list; a play with a bad word is
  refused and you can try again.</li>
  <li><b>Scoring.</b> You score the main word and every crossing word you made. Premium squares count only for tiles placed
  this turn: <b>2&times; letter</b> and <b>3&times; letter</b> multiply that tile, <b>2&times; word</b> (and the centre) and
  <b>3&times; word</b> multiply the whole word. Using all 7 tiles in one play earns <b>+50</b>.</li>
  <li><b>Instead of playing</b> you may exchange any of your tiles (only while 7 or more are left in the bag) or pass; both score 0.</li>
  <li><b>The end.</b> When the bag is empty and someone plays their last tile, they add the value of everyone else's
  remaining tiles, and each other player loses their own. The game also ends after 6 scoreless turns in a row
  (everyone loses what is left on their rack). Highest score wins.</li>
  <li><b>Words.</b> Words are checked against the public-domain ENABLE word list (about 173,000 words, plurals and
  verb forms included, no proper nouns or abbreviations).</li>
  <li><b>Short game.</b> Uses a half-size bag of 50 tiles (one blank, no J, Q, V, X or Z).</li>
</ol>
<p><b>Letter values:</b> ${VALUE_LIST()}.<br><b>Full bag (100):</b> ${COUNT_LIST('full')}, 2 blanks.</p>`,
  options: [
    { key: 'length', label: 'Game length', default: 'full',
      choices: [{ value: 'full', label: 'Full bag (100 tiles)' }, { value: 'short', label: 'Short (50 tiles)' }] },
    { key: 'turnSeconds', label: 'Turn timer', default: 0,
      choices: [{ value: 0, label: 'Off' }, { value: 30, label: '30 s' }, { value: 60, label: '60 s' }] },
  ],
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],

  setup: (n, options = {}) => rules.createGame(n, { length: options.length }),
  applyAction: (state, seat, action) => rules.applyAction(state, seat, action, isWord),
  currentSeat: (state) => (state.phase === 'over' ? null : state.turn),
  isOver: (state) => state.phase === 'over',
  result: (state) => state.result,
  view: (state, seat) => rules.viewFor(state, seat),
  autoAction: () => ({ type: 'pass' }),
  bot: (state, seat, level) => chooseAction(rules.viewFor(state, seat), seat, level),
};
