# Game Night

A small browser game hub for the home network. Players pick a display name, choose a game, and find each other in that game's lobby. They can create a table, join one, fill empty seats with computer players, and play in real time over WebSockets. There are no accounts. It is meant for a trusted LAN only.

Games:

- **Hedgerow**: a 2–4 player territory game played with gardeners and hedges (an original design).
- **Mancala**: Kalah rules, 6 pits per side with 4 seeds each. 2 players.
- **Checkers**: American/English draughts on an 8×8 board. 2 players.
- **Reversi**: 8×8, flip discs by outflanking them. 2 players.
- **Backgammon**: a single game with gammons and backgammons, no doubling cube. 2 players.
- **Texas Hold'em**: no-limit poker with side pots and rising blinds. 2–8 players.
- **Blackjack**: everyone against the dealer, 6-deck shoe, double and split. 1–5 players.
- **Roulette**: single-zero wheel; numbers, dozens, columns and even-money bets. 1–6 players.
- **Solitaire**: Klondike, turn 1 or 3. 1 player; others can watch.
- **Hearts**: pass three, avoid hearts and the queen of spades, or shoot the moon. 4 players.
- **Spades**: partnerships, bids and nil, spades are always trumps. 4 players.
- **Crazy Eights**: match the suit or rank; eights are wild. 2–6 players.
- **Cribbage**: discard to the crib, peg to 31, count the show. First to 61 or 121. 2 players.
- **Euchre**: five cards, two bowers, partnerships; call trumps and take three tricks. 4 players.
- **Oh Hell**: bid exactly how many tricks you'll take as the hands grow and shrink. 3–7 players.
- **Gin Rummy**: draw, discard, build melds and knock. 2 players.
- **Pinochle**: double deck, bidding, meld and tricks, in partnerships. 4 players.
- **Hot Dice**: push-your-luck with six dice. 1–6 players.
- **Shut the Box**: roll two dice and shut tiles that add up to the roll; lowest total wins. 1–4 players.
- **Bingo**: 75 balls, a line or a full house. 1–8 players.
- **Nine Men's Morris**: place, slide and fly pieces to make mills. 2 players.
- **Five in a Row**: five stones in a line on a 15×15 or 19×19 board. 2 players.
- **Star Hop**: hop your marbles across a six-pointed star (a Chinese-checkers-style race). 2–6 players.
- **Pachisi**: roll and race four pawns home round a cross-shaped board. 2–4 players.
- **Dominoes**: the draw (or block) game with a double-six set. 2–4 players.
- **Train Dominoes**: double-twelve hub-and-trains game, rounds counting down. 2–8 players.
- **Mahjong**: four players, simplified Hong Kong rules and scoring. 4 players.
- **Bridge**: contract bridge in partnerships, Chicago-style sets of four deals with duplicate scoring. 4 players.
- **Canasta**: two decks, wild cards, melds and canastas; partnerships with four. 2–4 players.
- **Spite and Malice**: race to empty your pay-off pile onto shared building piles. 2 players.
- **Craps**: Pass, Don't Pass, Come, odds, place bets and the Field. 1–6 players.
- **Baccarat**: punto banco; bet on Player, Banker, Tie or pairs. 1–6 players.
- **Five-Card Draw**: no-limit draw poker with blinds. 2–6 players.
- **Seven-Card Stud**: fixed-limit stud with antes and bring-ins. 2–7 players.
- **Chinese Chess**: generals, cannons and a river (xiangqi). 2 players.
- **Hex**: join your two sides of a rhombus board; no draws. 2 players.
- **Fences**: race your pawn across the board while walling others in. 2–4 players.
- **Nine-Board Noughts and Crosses**: noughts and crosses where each move picks your opponent's board. 2 players.
- **Word Tiles**: make words on a 15×15 board with letter tiles (our own layout and values). 2–4 players.
- **Mine Sweep**: clear the field without hitting a mine; alone or as a race. 1–4 players.
- **Number Place**: fill the 9×9 grid so every row, column and box has 1–9; alone or as a race. 1–4 players.

Every game except Solitaire can be played against computer players (Easy or Normal; Roulette calls them Cautious and High roller): play alone against them, or let them fill the empty seats.
The casino games use play chips only: nothing is bought, sold or paid out.

- Stack: Node 20+ with `express` and `ws`. The browser code is plain ES modules with no build step.
- The server is authoritative: every action goes through the game's rules on the server, and the browser only shows it.
- The top of the home page shows who's online and what each person is doing (playing, waiting at a table, watching, in a lobby or
  browsing); tap someone to watch their game or open that lobby. A game counts as being played while it's open on the player's
  screen or had a move in the last 10 minutes. Others see a one-way tag, never the player id.
- Each player keeps a random player id in `localStorage` (`gl.playerId`). Reloading or reconnecting puts you back in your seat. Tables are saved to `DATA_DIR/state.json`, so games in progress also survive a server restart.

## Run it locally

```bash
npm install
npm start                 # http://localhost:8686
npm test                  # rules unit tests + end-to-end games over WebSockets
node scripts/e2e.js http://localhost:8686   # scripted games against any running server
```

Environment variables:

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `8686` | HTTP and WebSocket port (the WebSocket is at `/ws`) |
| `DATA_DIR` | `./data` | Where `state.json` (tables, names) is kept |
| `BOT_DELAY_MS` | `900` | Pause before a computer player moves |

## Layout

```
server/index.js      HTTP server, static files, WebSocket endpoint
server/lobby.js      players, tables, seats, bots, turn timers, persistence, broadcasting
server/registry.js   loads every games/<id>/index.js as a plug-in
public/              hub UI (home, lobby, waiting room, table frame)
games/_lib/          shared helpers, not a game (served at /games/_lib/): seeded random numbers (rng.js), playing cards
                     (cards.js, cards-ui.js, cards.css), trick-taking rules (tricks.js) and the card-table UI:
                     your hand, name plates, the four-seat trick table (hand-ui.js), and dominoes:
                     tiles and their faces (dominoes.js, dominoes-ui.js, dominoes.css)
games/hedgerow/      the Hedgerow plug-in (every other game folder follows the same layout)
  index.js           plug-in definition for the server
  rules.js           pure rules, shared by the server and the browser
  bot.js             computer player
  rules.test.js      unit tests
  client/board.js    board UI (ES module loaded by the browser)
  client/board.css   board styles
  client/icon.svg    card icon on the home page
test/                end-to-end tests and the scripted WebSocket client
zerohour/            optional: Command & Conquer Generals: Zero Hour in the browser, in its own container
```

## Adding a game

Add one folder, `games/<id>/`, where `<id>` matches the plug-in's `id`. Restart the server and the game appears on the home page with its own lobby.

`games/<id>/index.js` default-exports:

```js
export default {
  id: 'mygame', name: 'My Game', tagline: 'One line for the home page', accent: '#336699',
  minPlayers: 2, maxPlayers: 4,
  rulesHtml: '<p>…</p>',                       // shown in the lobby and at the table
  options: [                                    // optional table options (select boxes)
    { key: 'turnSeconds', label: 'Turn timer', default: 0, choices: [{ value: 0, label: 'Off' }, { value: 60, label: '60 s' }] },
  ],
  setup(playerCount, options) { return state },          // plain JSON state
  applyAction(state, seat, action) { return { ok: true, state } /* or { ok: false, error } */ },
  currentSeat(state) { return seat /* or null when over */ },
  isOver(state) { return bool },
  result(state) { return { winners: [seat], ranking: [{ seat, place, score }] } },
  view(state, seat) { return whatThisSeatMaySee },        // seat is -1 for spectators
  // Optional:
  autoAction(state, seat) { return action },  // played when a turn timer runs out
  bot(state, seat, level) { return action },  // enables computer players
  botLevels: [{ value: 'easy', label: 'Easy' }, { value: 'normal', label: 'Normal' }],
};
```

Rules for plug-ins:

- `applyAction` must validate everything and must not mutate its input. Return a new state.
- `{ type: 'resign' }` must be accepted from any seat at any time while the game runs. Leaving a running game sends it.
- If an option is called `turnSeconds`, the lobby runs a turn timer and calls `autoAction` when time runs out.
- Bots move `BOT_DELAY_MS` after their turn starts. If a bot or timer move fails, that seat resigns, so a game never stalls.

The browser loads `games/<id>/client/board.js` and `client/board.css`. Anything in the folder is served at `/games/<id>/…`, so the board can import the shared rules (`import … from '../rules.js'`). The board module exports:

```js
export function mount(el, { act, toast }) {
  // act(action) sends an action and resolves to { ok, error }
  return {
    update(table) { /* table: { view, seats, yourSeat, currentSeat, status, result, … } */ },
    destroy() {},
  };
}
```

Boards can animate moves with the helpers in `public/anim.js` (`import … from '/anim.js'`):

- `isNextMove(prev, next)` says whether the new table state is exactly one move on from the previous one.
- `motionOK()` respects `prefers-reduced-motion`, the table's "Animations" toggle (stored as `gl.anim`), and hidden tabs.
- `createPlayer()` runs one animation at a time; a newer state or a tap cancels it and draws the real state.

Animate only from the previous state and `view.last`, and always finish by drawing the server's state.

For simple motion a board needs no code: the hub (`public/motion.js`) measures tagged elements just before each
`update()` and animates the difference just after it. It follows the same Animations toggle.

- `data-mk="key"`: an element with the same key in a new place slides there. Face-up cards from `cardHtml` and domino
  tiles from `tileHtml` are tagged with their card or tile, so a card slides from your hand to the trick or pile.
- `data-mk-from="key"`: a new element slides in from where the element with that key was, e.g. a marble from its old hole.
- `data-in`: how a new element appears: `pop` (the default), `fade`, `roll` (dice), `none`, or `top`/`bottom`/`left`/`right`
  to slide in from that side (trick cards come from the seat that played them).

The hub draws everything around the board: the header, the Rules dialog, the Resign button, the turn countdown and the final ranking.

Put unit tests next to the rules (`games/<id>/*.test.js`); `npm test` picks them up.

Games with dice or cards keep a random seed in their state (`games/_lib/rng.js`), so a saved game carries on after a restart and
tests can replay a deal. `view` must leave out the seed and anything else a seat may not see (the deck, other players' cards).
Computer players are given that same view, so they can't peek. A game with `maxPlayers: 1` starts as soon as the table is made,
and its lobby offers "Deal a new game" instead of open tables. A `result` with no winners shows "Game over", or `result.title` if set.

## Run it with Docker

```bash
docker build -t gamelobby .
mkdir -p data && sudo chown 1000:1000 data    # the container runs as user 1000
docker run -d --name gamelobby --restart unless-stopped \
  -p 8686:8686 -v "$PWD/data:/data" gamelobby
```

Then open `http://<server>:8686/` from any device on the network. Tables and saved games are kept in `data/`.

There are no accounts or passwords, so keep it on a home network and don't put it on the internet.

## Command & Conquer Generals: Zero Hour (optional)

`zerohour/` is a separate container that runs the open-source Zero Hour engine in the browser, with network play
between the people in the house. It needs your own copy of the game; no game files are included. When it runs on the
same server (port 8687), Game Night shows a tile for it with live counts. Set `ZEROHOUR_PORT` on the gamelobby
container to use another port, or to `0` to hide the tile. See [zerohour/README.md](zerohour/README.md).

## Mancala and Checkers rules

- **Mancala:**
  - The first seat moves first.
  - A capture needs seeds in the pit across. Landing in your own empty pit with nothing across captures nothing, and the seed stays.
  - A 13+ seed lap that ends in the emptied starting pit counts as landing in an empty pit.
  - When either side's pits are empty, each side's remaining seeds go to its owner.
  - Equal stores is a draw.
  - Bot: alpha-beta minimax on the store difference. Easy searches 2 plies and plays a random move 30% of the time. Normal searches 8 plies, and extra turns don't count against the depth.
- **Checkers:**
  - The first seat plays Dark and moves first.
  - Men move and capture forward only.
  - Captures are compulsory, and you may choose any capture sequence, not necessarily the longest.
  - A piece can't be jumped twice in one move, and captured pieces stay on the board until the move ends.
  - A man crowned during a capture stops there.
  - A player with no legal move loses.
  - Draws: threefold repetition with the same player to move, or 40 moves each with no capture and no man moved.
  - There are no draw offers.
  - Bot: negamax alpha-beta over material, advancement, centre and back row. It keeps searching through pending captures. Easy searches 2 plies and plays a random move 25% of the time; Normal searches 6 plies.

## Rules used for Reversi, Backgammon and the card games

- **Reversi:** Black (the first seat) moves first. A player with no legal square passes automatically; the game ends when neither can
  move. Bot: alpha-beta over corner-weighted squares and mobility; Easy searches 1 ply and plays at random 30% of the time, Normal
  searches 4 plies and solves the last 10 empty squares exactly.
- **Backgammon:** one game, no doubling cube. The opening roll is one die each (ties re-rolled), and the higher die plays both.
  Each checker move is sent on its own and is final. You must use as many dice as possible, and the larger die if only one can be
  used. A turn with no legal move is skipped automatically. Gammon 2 points, backgammon 3; resigning loses a single game.
  Bot: tries every way to play the roll and scores the result on pip count, made points, primes, blots in reach, the bar and
  checkers borne off. Easy goes by pip count with plenty of randomness.
- **Texas Hold'em:** no limit. Heads-up, the button posts the small blind and acts first before the flop. Blinds start at 10/20 and
  double every 5 or 10 hands (or never). The minimum raise is the last bet or raise; an all-in for less re-opens the betting
  (simpler than casino rules). Side pots come from what each player put in; odd chips go to the first winner after the button.
  The game ends when one player has every chip, or after 20 or 50 hands. Knocked-out players rank by how long they lasted.
  Leaving folds your hand and you place last. Bot: Monte Carlo estimate of its chance to win against the players still in,
  compared with the pot odds, plus the odd bluff.
- **Blackjack:** 6 decks, reshuffled below 75 cards. Dealer stands on soft 17 and checks for blackjack under an ace or ten.
  Blackjack pays 3:2 (rounded down). Double on any first two cards. Split once, any equal-value pair; split aces get one card
  each and a split 21 is not blackjack. No insurance or surrender. A player with fewer than 10 chips sits out. Leaving forfeits
  any bet on the table. Bot: Normal uses basic strategy and bets 5% of its stack; Easy hits below 15 and bets at random.
- **Roulette:** single zero. Bets on single numbers, dozens, columns, red/black, odd/even and 1–18/19–36. Players bet in seat order
  and press Done; the wheel spins when everyone is done. Leaving takes your chips back off the layout. Bots bet at random
  (Cautious: small even-money bets; High roller: bigger, with numbers and dozens).
- **Solitaire:** Klondike, unlimited passes through the stock, a king (or a run starting with one) may fill an empty column, and
  cards may come back down from a foundation. Giving up scores the cards you got home.

## Rules used for Hearts, Spades, Crazy Eights and Cribbage

In all four, other players' hands, the deck and the random seed never leave the server; computer players see only what a person
in their seat would see.

- **Hearts:** passing goes left, right, across, then no pass, in that order. The 2♣ leads the first trick, and no points may be
  played on it unless you have nothing else. Hearts cannot be led until one has been played (the Q♠ does not break hearts).
  Q♠ is 13, each heart 1; taking all 26 (shooting the moon) gives everyone else 26 instead. Play to 50 or 100; lowest wins.
  A player who leaves has their seat played automatically and places last. Bot: passes its most dangerous cards, ducks under
  the winning card when it can, and dumps the Q♠ and high hearts when void. Easy plays any legal card.
- **Spades:** seats 1 & 3 partner seats 2 & 4. Bids 0–13, where 0 is nil; no blind nil. Spades cannot be led until broken.
  A made contract scores 10 per trick bid plus 1 per overtrick (bag); a set loses 10 per trick bid. Nil is +100 or −100, and
  tricks a nil bidder takes count as bags for the partnership. Every 10 bags costs 100. Play to 200, 300 or 500; a tie plays
  another hand, with a stop after 40 hands. A player who leaves has their seat played automatically and places last. Bot:
  bids from high cards and spade length, bids nil on a very weak hand, ducks when its partner is winning and
  wins cheaply otherwise; a nil bidder keeps under every trick. Easy plays any legal card.
- **Crazy Eights:** 7 cards each with two players, 5 with more. Play a card matching the suit or rank of the top card, or an 8
  (choose the next suit). If you don't want to or can't, draw one card, then play or pass. The stock is rebuilt from the discards
  when it runs out; if no one can move, the lowest hand wins. The winner scores the cards left in the others' hands (8 = 50,
  pictures and tens 10, ace 1, others their pip value). One hand, or first to 100 or 200. Bot: keeps its 8s for when it is stuck
  and names the suit it holds most of. Easy plays a random matching card.
- **Cribbage:** six cards each; the non-dealer discards first. A jack cut as the starter gives the dealer 2 (his heels). Pegging
  scores fifteens, 31, pairs and runs; go and last card are scored automatically. The show counts fifteens, pairs, runs, flushes
  (4 in hand; 5 for the crib) and his nobs. The game ends the moment someone reaches 61 or 121. No muggins; a skunk at 121 is
  mentioned but changes nothing. Resigning ends the game. Bot: Normal keeps the four cards worth most over every possible
  starter (allowing for whose crib it is) and pegs for points while avoiding counts of 5 and 21; Easy plays at random.

## Rules used for Euchre, Oh Hell, Gin Rummy and Pinochle

- **Euchre:** seats 1 & 3 partner seats 2 & 4; a 24-card deck (9 to ace), five cards each and one turned up. In round 1 each player may order the dealer to pick up the turned card (the dealer then discards one) or pass; in round 2 any other suit may be named, and the dealer must name one (stick the dealer), so no hand is thrown in. The maker may go alone and their partner sits out; if that partner is the dealer, the turned card stays down. The jack of trumps is highest, then the other jack of the same colour, which counts as a trump for following suit. Makers taking 3–4 tricks score 1, all 5 score 2 (4 alone); euchred makers give the defenders 2. Play to 5 or 10. A player who leaves has their seat played automatically and places last. Bot: Normal values a hand by bowers, trumps, off-suit aces and voids, orders up or calls a strong suit, goes alone only with a near-certain hand, wins cheaply and doesn't overtake a partner who is winning. Easy bids on trump length and plays any legal card.
- **Oh Hell:** 3 to 7 players. Rounds deal 1 card each, then 2, and so on up to the most possible (at most 10; 8 with six players, 7 with seven) and back down to 1; the short game goes up to 5 and back. The next card after the deal is turned up for trumps. Bids start left of the dealer; the dealer bids last and may not make the bids add up to the number of tricks. Follow suit; the highest trump, else the highest card of the suit led, wins. Taking exactly your bid scores 10 plus the bid, otherwise 0; the highest total wins and ties share the place. A player who leaves has their seat played automatically and places last. Bot: Normal estimates its tricks from trumps and high cards, wins cheaply while it still needs tricks, and once it has made its bid sheds the highest card that still loses. Easy bids roughly and plays any legal card.
- **Gin Rummy:** the deal alternates. On the first turn the non-dealer, then the dealer, may take the upcard; if both pass, the non-dealer draws from the stock. You can't discard the card you just took from the discard pile. Melds and deadwood are worked out for you (ace low, pictures 10). Knock with 10 or less; gin scores 25 + the opponent's deadwood, with no layoffs. After a knock the defender's layoffs are made automatically and as well as possible. An undercut (equal or less) scores 25 + the difference. If the stock is down to 2 with no knock, the hand is a draw. Play to 100 or 50: the winner adds 100, and each player adds 25 per hand won. No big gin. Resigning ends the game. Bot: Normal takes the discard for a meld or a big deadwood cut, discards high deadwood that doesn't feed the opponent, and knocks early with 10 or less but later only with very little; Easy takes only for a meld and knocks at once.
- **Pinochle:** 48 cards (A 10 K Q J 9 ×2), seats 1 & 3 against 2 & 4. Bidding starts left of the dealer: minimum 250, steps of 10, a pass is final, and the dealer is stuck at 250 if all pass. The bidder names trumps and leads. Meld: run 150 (double 1500), royal marriage 40, marriage 20, dix 10, pinochle 40 (double 300), aces/kings/queens/jacks around 100/80/60/40 (all eight ×10). You must follow suit and beat the winning card if you can; if you can't follow, you must trump (over-trumping if you can); of two identical cards the first wins. A, 10 and K are 10 each and the last trick 10 (250 in all). A side's meld counts only if it takes a counter or the last trick. The bidding side must make its bid or loses it. Play to 1500 or 500; if both sides get there on the same hand, the bidding side wins. A player who leaves is played automatically and places last. Bot: Normal bids from meld plus expected counters, names the best suit, cashes aces, pulls trumps, wins cheaply and feeds counters to a winning partner; Easy bids only with 100+ meld and plays any legal card.

## Rules used for Hot Dice, Shut the Box and Bingo

- **Hot Dice:** six dice; each roll you set aside at least one scoring die (every die set aside must score), then roll the rest or bank. A single 1 is 100, a single 5 is 50, three of a kind is face × 100 (three 1s 1000), and four, five and six of a kind are 2×, 4× and 8× that. A 1–6 straight or three pairs is 1500. Dice only score with others set aside at the same time. A roll with nothing scoring busts the turn. Setting aside all six (hot dice) lets you roll all six again. Optionally your first bank must be at least 500. Play to 2,000, 5,000 or 10,000; when someone reaches it, everyone else gets one last turn; highest score wins. Solo plays to the target and reports how many turns it took. Leaving skips your turns and you place last. Bot: Normal banks according to how many dice are left and chases the leader on its last turn; Easy sets aside every scorer and banks at 300.
- **Shut the Box:** each player in turn gets a fresh box of tiles 1–9 (or 1–12), rolls two dice and shuts any set of open tiles adding up to the roll. Once every tile from 7 up is shut, you may roll one die instead. When no set of tiles matches, the turn ends and scores the sum still open. Shutting every tile scores 0 and ends the round at once; anyone who hadn't played yet that round scores a full box. Play 1, 3 or 5 rounds; the first player moves one seat each round, and the lowest total wins. A player who leaves is skipped and places last. Bot: Normal plays for the lowest expected score using an exact table over every set of open tiles (including when to roll one die); Easy rolls two and shuts the first matching set.
- **Bingo:** 75 balls; cards are B 1–15, I 16–30, N 31–45 (free centre), G 46–60, O 61–75, one or two cards each. Players take turns to call the next ball. Win with any row, column or diagonal, or with a full house. With auto-daub on (the default) the server marks every card, and everyone completed by the same call shares the win. With auto-daub off you daub called numbers yourself and press Bingo, both at any time, even out of turn; a claim with no complete line is refused with no penalty, and computer players claim only on their own turn, so people get the first chance. Everyone else ranks by how few numbers they still needed. Bot: with auto-daub it just calls; Easy doesn't notice the latest ball until its next turn.

## Rules used for Nine Men's Morris, Five in a Row, Star Hop and Pachisi

- **Nine Men's Morris:** Light (the first seat) places first. Each player places 9 pieces, then slides them along the lines; with 3 left a piece may fly to any empty point (option, on by default). A mill (three in a row on a line) removes one opposing piece, chosen with a second tap; pieces in a mill are safe unless every piece is in one, and two mills at once still take only one piece. Two pieces left, or no legal move, loses. Once all pieces are placed it is a draw after 50 moves in a row with no mill (both players' moves counted; 20 or 100 by option), or when the same position comes up three times (option, on by default). Bot: alpha-beta search over whole turns (a move plus its removal), scoring pieces, mills, open mills, blocked pieces and mobility; Normal looks 4 moves ahead within 300 ms, Easy 1 move with some randomness.
- **Five in a Row:** Black (the first seat) moves first on a 15×15 board (19×19 by option), with no opening restrictions. Five or more in a line across, down or diagonally wins; with the "exactly five" option a line of six or more doesn't count. A full board is a draw. On touch screens a stone is placed with two taps (a choice remembered on the device). Bot: scores every empty point near the stones for threats of both colours; Normal plays a win, blocks a five, takes an open four, then searches the best 8–10 candidates for 200 ms. Easy plays the one-move heuristic with randomness and sometimes misses a block.
- **Star Hop:** 2, 3, 4 or 6 players (5 also works, leaving one point empty), 10 marbles each, all heading for the opposite point. A move is one step to an adjacent hole, or a chain of hops over single marbles of any colour, stopping whenever you like; nothing is captured. A move may only end in the centre, your start point or your target point, and a marble that reaches its target point never leaves it. You win by filling your target point first; if an opponent's marbles are squatting there, you win once every other hole is yours, as long as at least 8 of the 10 are yours. A player with no move is skipped. After 30, 100 or 150 rounds the fewest steps still to go wins. Resigning takes your marbles off the board. Bot: Normal is greedy with one move of look-ahead, minimising each marble's distance to the target and bringing stragglers along; Easy often plays any forward move at random.
- **Pachisi:** 2–4 players (two sit opposite), one die, 4 pawns each (or 2 for a quick game). A 6 brings a pawn out onto your start square and gives another roll; a third 6 in a row is not played and ends the turn. Pawns go once round the 52-square track clockwise, then up their own home column to the centre, which needs an exact roll. If no pawn can move, the roll is shown and the turn passes automatically. Landing on a lone opponent pawn sends it back to its yard, except on the 8 safe squares (each start square and the square 8 beyond it). Two of your pawns on a track square make a block that no pawn may pass and opponents may not land on. The first to get every pawn home wins; the others rank by pawns home, then progress. Resigning removes your pawns and you place last. Bot: Normal scores each move for capturing, coming out, finishing, reaching safety and escaping danger; Easy moves a random legal pawn.

## Rules used for Dominoes, Train Dominoes and Mahjong

- **Dominoes:** double-six set; 7 tiles each with 2 players, 5 with 3–4. The highest double (or, with none dealt, the heaviest tile) leads the first hand; after that the last hand's winner leads (after a tied block, the lead passes to the left). Play on either open end; you must play if you can. Otherwise draw one tile at a time until you can or the boneyard is empty, then pass. The block variant has no drawing. A hand ends when someone dominoes, or when everyone passes in a row (blocked): the lowest pip count wins, and a tie for lowest scores nothing. The winner scores the pips left in the other hands, rounded to the nearest 5. One hand, or first to 50 or 100 (with a 60-hand safety stop). No spinner. A player who leaves puts their tiles under the boneyard and places last. Bot: Normal plays heavy tiles and doubles early, keeps ends it can follow, and leaves ends the next player has knocked on; Easy plays a random legal tile.
- **Train Dominoes:** double-twelve set (double nine for a quicker game). Tiles each: with double twelve, 15 for 2–4 players, 12 for 5–6, 10 for 7–8; with double nine, 10 / 8 / 6. Round 1 starts from the 12|12 in the hub and each round counts down to 0|0, or 3 rounds in a short game. Play one tile on your own train, the public train, or a train with a marker; you must play if you can. Otherwise draw one, play it if it fits, or pass, which puts a marker on your train (only you can take it off, by playing on it). After a double you play again, and the next tile anyone plays must go on that double: a player who can't draws one, then passes and gets a marker. A round ends when someone plays their last tile, or the boneyard is empty and everyone has passed. Everyone scores what's left in hand, with 0|0 = 50; lowest total wins. Not included: several tiles on your first turn, double-on-double. A player who leaves puts their tiles under the boneyard, their train stays open to all, and they place last. Bot: Normal saves its longest chain for its own train, plays a double only when it can follow it, and dumps heavy tiles on the public or open trains; Easy plays a random legal tile.
- **Mahjong:** Hong Kong style, simplified; 136 tiles with no flowers or seasons. The dealer (East) starts with 14 tiles, and a tile is drawn automatically at the start of each turn. After a discard, players who could claim it are asked one at a time, in priority order: win, then pung/kong, then chow (next player only); the first to claim takes the tile. No robbing a kong. A kong draws a replacement from the end of the wall; an empty wall is a drawn hand. A win is four sets and a pair, seven different pairs, or thirteen orphans, with a minimum of 0 faan. Faan: self-drawn, concealed, all chows, each dragon pung, seat-wind and round-wind pungs and a win on a kong replacement 1 each; all pungs 3; half flush 3; seven pairs 4; full flush 7; all honours and thirteen orphans the 10-faan limit. Base points run 1, 2, 4, 8, 16, 24, 32, 48, 64, 96, 128 for 0–10 faan; on a self-draw each other player pays the base, on a discard the discarder pays 3×. The dealer keeps the deal after winning or a drawn hand. One hand, the East round, or East + South; highest points wins. A player who leaves is played automatically, never claims, and places last. Bot: Normal discards to get closest to ready (fewest tiles away, then most ways to improve), always wins, pungs dragons and its winds, and claims other sets only when they bring it closer; Easy discards at random half the time and rarely claims anything but a win.

## Rules used for Bridge

- **Bridge:** seats 1 & 3 (North/South) partner seats 2 & 4 (East/West). Chicago: sets of four deals; the dealer moves round, and vulnerability is fixed (deal 1 none, deals 2 and 3 the dealer's side, deal 4 both). Play 4, 8 or 12 deals. The auction has bids 1♣ to 7NT, pass, double and redouble with the usual legality. Four opening passes throw the deal in for 0, and it still counts as one of the deals. The declarer is the first of the winning side to name the strain. The player left of the declarer leads; dummy is then shown to everyone and the declarer plays both hands. Each deal uses the duplicate scoring table: trick score, part score +50, game +300/+500, slams 500/750 and 1000/1500, 50/100 for making a doubled/redoubled contract, overtricks, and the standard undertrick penalties. The higher total wins and partners share the place. A player who leaves is played by the computer and their side places last. After each deal the board can show all four hands and the auction. Bot: Normal bids a simple natural system (1NT 15–17, 5-card majors, strong 2♣, Stayman, limit raises, overcalls and takeout doubles; game at about 25 combined points, slam at about 33; no Blackwood or transfers) and plays by sampling layouts that fit the bidding, which is sensible but not expert. Easy only opens, raises and passes, and plays simple legal cards.

## Rules used for Canasta, Spite and Malice, Craps and Baccarat

- **Canasta:** two decks plus 4 jokers; jokers and 2s are wild. With four players seats 1 & 3 partner seats 2 & 4 and are dealt 11 each; with two or three everyone plays alone (15 or 13 cards; with two you draw two and need two canastas to go out). Red threes are laid down and replaced automatically: 100 each, 800 for all four, counted against a side that never melded. Melds need at least 2 natural cards and at most 3 wild; canastas score 500 natural, 300 mixed. The first meld must reach 15/50/90/120 by side score, including when taking the pile. The pile is frozen by a wild card or red three, and for a side that hasn't melded; then you need a natural pair. A black three or wild card on top blocks it. You go out without asking your partner: 100, or 200 concealed. Play to 5000, 1500 or one hand. A player who leaves is played automatically and places last. Bot: Normal melds early, finishes canastas with wild cards, takes the pile when it's worth it and freezes big piles; Easy melds only natural sets and discards at random.
- **Spite and Malice:** two decks with no jokers; kings are wild. Pay-off piles are 20 cards (13 or 26), top card face up; the higher top card goes first. Four shared building piles go A up to Q in any suit; a finished pile is shuffled into the stock when it runs out. Your hand is filled to 5 at the start of your turn, and five more are drawn if you play them all. Play from your hand, your pay-off top or your discard-pile tops, then end by putting a hand card on one of your four discard piles. The last pay-off card wins at once; if play stalls, fewer pay-off cards left wins. Leaving loses. Bot: Normal looks for the cheapest chain of plays that frees its pay-off card, avoids setting up the opponent's next card and saves its kings; Easy plays its pay-off card when it fits and the rest at random.
- **Craps:** one shooter at a time; players bet in seat order and press Done, then the shooter rolls, and the dice pass on after a seven-out. Pass and Don't Pass go down only on the come-out, Come and Don't Come only while a point is on; the don'ts bar the 12. Odds go on Pass and Come bets only, up to 3×-4×-5×, paid at true odds. Place bets pay 9:5, 7:5 and 7:6 and are off on the come-out. Field pays 1:1 (2 and 12 pay 2:1), Any 7 4:1, Any Craps 7:1. No hardways, Big 6/8 or laying odds. After 10, 20, 50 or 100 rolls standing bets are returned and the most chips wins. Leaving takes your chips back off the layout. Bot: Cautious bets the Pass Line with odds; High roller also places 6 and 8 and plays the Field and the one-roll bets.
- **Baccarat:** punto banco from an 8-deck shoe, reshuffled when fewer than 16 cards remain; cards are drawn by the standard fixed table. Player pays 1:1, Banker 1:1 less 5% commission, Tie 8:1 (Player and Banker bets push on a tie), Player Pair and Banker Pair 11:1. You may bet both sides. 10, 30 or 60 rounds; the most chips wins. Leaving takes back your bets on the table. Bot: Cautious mostly backs the Banker with small bets; High roller bets bigger and sometimes adds a Tie or Pair; Easy places one random bet.

## Rules used for Five-Card Draw and Seven-Card Stud

- **Five-Card Draw:** no limit, with blinds rather than antes: 10/20, doubling every 5 or 10 hands (or never). One draw, starting left of the button: up to 3 cards, or 4 if the card you keep is an ace, which is shown to the table. If the deck runs out, earlier discards and folded hands are reshuffled. Raises, side pots and the odd chip work as in Hold'em. The game ends when one player has every chip, or after 20 or 50 hands. Leaving folds your hand and you place last. Bot: draws by rule (keeps pairs and better, draws to four-flushes and some open straights); Normal then simulates the draw many times and compares its chances with the pot odds, with the odd bluff; Easy calls a lot and rarely raises.
- **Seven-Card Stud:** fixed limit: ante 5, bring-in 10, small bet 20, big bet 40, doubling every 5 or 10 hands (or never). The lowest up card brings in (clubs lowest, then diamonds, hearts, spades). Small bets on third and fourth street, big bets from fifth on, with a bet and three raises per round. From fourth street the best hand showing acts first. If the deck can't give everyone a seventh card, one shared card is turned up for all. Leaving folds your hand and you place last. Bot: Normal plays out the unseen cards many times, treating every up card on the table as dead, and compares its chances with the pot odds; Easy calls most of the way.

## Rules used for Chinese Chess, Hex, Fences and Nine-Board Noughts and Crosses

- **Chinese Chess:** Red (the first seat) moves first. Full movement rules: the general and advisors stay in the palace and the generals may never face each other on an open file; elephants cannot cross the river and are blocked at the eye; horses are blocked at the leg; cannons capture by jumping exactly one piece; soldiers step sideways once across the river. No move may leave your general attacked, and having no legal move loses (checkmate or stalemate). Drawn after 60 moves each (or 20 or 100) without a capture, or when a position comes up a third time; the tournament rules against perpetual check and chasing aren't enforced, so a perpetual check ends as a draw by repetition. Pieces show Chinese characters, or letters with a switch under the board. Bot: alpha-beta search for about 0.4 s with capture ordering and piece-square tables; Easy looks one move ahead with noise.
- **Hex:** an 11×11 board (9×9 or 13×13). Red (the first seat) joins top and bottom and moves first; Blue joins left and right. With the swap rule (on by default) Blue may answer Red's first stone by swapping: the stone becomes Blue at its mirror point and Red moves again. There are no draws. On touch screens a stone is placed with two taps. Bot: Monte Carlo tree search for about 0.4 s that knows bridges and edge templates, takes a win at once and blocks a single winning threat; Easy compares how many stones each side still needs, with plenty of randomness.
- **Fences:** a race on a 9×9 board (7×7 for a short game). Each pawn starts in the middle of its edge and heads for the opposite edge. There are 20 walls in all (12 on the short board), shared out evenly. A turn is one orthogonal step or one two-square wall in the grooves; a wall may not overlap or cross another and must leave every pawn a way to its goal. You jump straight over an adjacent pawn, or step diagonally past it if something is behind it. The first pawn home wins; the others rank by steps still needed. After 100 turns each the closest pawn wins. Resigning removes your pawn but leaves its walls. Bot: Normal searches pawn moves and the walls that lengthen an opponent's path, three moves ahead; Easy walks its shortest path and sometimes drops a wall in the leader's way.
- **Nine-Board Noughts and Crosses:** X (the first seat) moves first, anywhere. The square you play in sends your opponent to the matching small board; if that board is claimed or full, they may play in any open board. Three in a row claims a small board; three claimed boards in a line wins. Otherwise it's a draw, unless the "most boards wins" option is on. Bot: Monte Carlo tree search (Normal 0.3 s; Easy shorter and sometimes random).

## Rules used for Word Tiles, Mine Sweep and Number Place

- **Word Tiles:** our own 15×15 board layout, letter values and 100-tile bag (98 letters + 2 blanks). Racks of 7; the first word covers the centre; later plays go in one row or column with no gaps, joined to tiles on the board. The main word and every cross-word score, premiums only under new tiles, +50 for using all 7. Words are checked against the public-domain ENABLE list (plurals and verb forms included, no proper nouns). A bad word is refused, naming it; no challenges. Exchange only while 7+ tiles are in the bag, or pass. The game ends when the bag is empty and someone plays out (they gain the others' rack values, the others lose their own), or after 6 scoreless turns. The short game uses a 50-tile bag. A player who leaves returns their tiles to the bag and places last. Bot: finds every legal play with anchor squares and cross-checks over a trie (under half a second); Normal plays the best score plus a small value for the tiles it keeps; Easy plays a random move from the lower-scoring half.
- **Mine Sweep:** Beginner 9×9 with 10 mines, Intermediate 16×16/40 or Expert 16×30/99. Alone, the mines are placed after your first tap, never next to it, so it opens an area; hitting a mine ends the game. Race (2–4 players, computers welcome): everyone gets the same field, the centre is opened for everyone at the start, and nobody takes turns; the first to clear every safe cell wins, a mine puts you out, and the rest rank by cells cleared. Tapping a number whose mines are all flagged opens its other neighbours. Fields may need the odd guess. Bot: a solver that opens proven-safe cells and otherwise guesses the lowest-risk cell, at about 2 seconds a cell (Easy is slower and sloppier).
- **Number Place:** puzzles are made fresh with exactly one solution; Easy and Medium need only simple deductions, Hard needs pairs, triples or locked candidates. Wrong digits are allowed; clashes in a row, column or box show red, and the "Check mistakes" option also marks digits that differ from the answer (the answer itself never reaches the browser). Notes stay on your device. Race (2–4 players, computers welcome): the same puzzle for everyone, no turns; the first correct full grid wins, the rest rank by correct cells. Bot: fills cells in the order a person would find them, about one every 5–9 seconds (Easy slower, and sometimes writes a wrong digit and fixes it later).

Word Tiles checks words against `games/wordtiles/words.txt`, the public-domain ENABLE word list (168,551 words of 2–15
letters), built from `enable1.txt` (for example https://raw.githubusercontent.com/dolph/dictionary/master/enable1.txt)
by `node games/wordtiles/build-words.mjs path/to/enable1.txt`.

Mine Sweep and Number Place races have no turns: each person plays freely and computer players pace themselves. The lobby
keeps a computer player's pending move when the turn hasn't moved on, so quick tapping by a person doesn't hold the bots up.
People watching a race can see every player's board.

## Hedgerow rules (short)

- Each player has 2 gardeners on a 7×7 lawn (9×9 or 11×11 can be chosen when the table is made). They are placed one at a time in snake order (1 2 3 3 2 1).
- On your turn, move one gardener 0–2 orthogonal steps (turning is allowed). It can't pass through hedges or other gardeners. Then plant a hedge on one side of the square where it stopped. The board edge already counts as a hedge.
- When your gardeners no longer share a garden with any other player, your turns are skipped.
- The game ends when no garden holds gardeners of two different players. Each garden that holds only your gardeners scores its squares for you.
- Most squares wins. If that's a tie, the larger single garden wins. If it's still tied, the win is shared.
- A player who resigns leaves their gardeners on the lawn as obstacles, scores 0 and places last.
- An optional turn timer (30 s, 60 s or 2 min) plays an automatic move when time runs out.
- Computer players come in two levels. Easy picks randomly among the better half of its moves. Normal tries every move plus hedge and keeps the one that leaves it the most territory: squares already sealed off count triple, plus the squares its gardeners can reach before anyone else's (a flood fill).
