// Craps for 1-6 players with play chips. Pure functions shared by the server and the browser.
//
// One shooter at a time. Before every roll, players place or adjust bets in seat order and press
// Done; then the shooter presses Roll. The shooter keeps the dice until they seven out, then the
// dice pass to the next player still in. After the chosen number of rolls, most chips wins (any bets
// still standing are returned first).
//
// Bets (stored per seat as { kind, n?, amount, odds? }):
//   pass / dontpass   come-out only; 1:1. Don't Pass bars 12 (a standoff: the bet stays).
//   come / dontcome   point on only; 1:1. Without n the bet sits in the Come box; after its first roll
//                     it travels to that number (n). Don't Come also bars 12.
//   odds              on a Pass Line (n 0) or a Come bet's number (n 4..10); up to 3x-4x-5x the flat bet;
//                     pays true odds 2:1 (4, 10), 3:2 (5, 9), 6:5 (6, 8). Come odds are off on the come-out.
//   place n           4/5/6/8/9/10; 9:5, 7:5, 7:6. Off on the come-out. Stays up after a win.
//   field             one roll; 3 4 9 10 11 pay 1:1, 2 and 12 pay 2:1; 5 6 7 8 lose.
//   any7 / anycraps   one roll; 4:1 and 7:1.
// Fractional payouts are rounded down to a whole chip.
import { newSeed, randInt } from '../_lib/rng.js';

export const MIN_CHIP = 5;
export const POINTS = [4, 5, 6, 8, 9, 10];
export const ODDS_MULT = { 4: 3, 10: 3, 5: 4, 9: 4, 6: 5, 8: 5 };
const TRUE_ODDS = { 4: [2, 1], 10: [2, 1], 5: [3, 2], 9: [3, 2], 6: [6, 5], 8: [6, 5] };
const PLACE_PAY = { 4: [9, 5], 10: [9, 5], 5: [7, 5], 9: [7, 5], 6: [7, 6], 8: [7, 6] };
const pay = (amount, [a, b]) => Math.floor((amount * a) / b);
export const oddsWin = (n, amount) => pay(amount, TRUE_ODDS[n]);
export const placeWin = (n, amount) => pay(amount, PLACE_PAY[n]);
export const KINDS = ['pass', 'dontpass', 'come', 'dontcome', 'odds', 'place', 'field', 'any7', 'anycraps'];
export const LABELS = { pass: 'Pass Line', dontpass: "Don't Pass", come: 'Come', dontcome: "Don't Come", odds: 'Odds', place: 'Place', field: 'Field', any7: 'Any 7', anycraps: 'Any Craps' };

export const betKey = (b) => (b.n === undefined ? b.kind : `${b.kind}:${b.n}`);
export function betLabel(b) {
  if (b.kind === 'place') return `Place ${b.n}`;
  if ((b.kind === 'come' || b.kind === 'dontcome') && b.n) return `${LABELS[b.kind]} ${b.n}`;
  if (b.kind === 'odds') return b.n ? `Odds on ${b.n}` : 'Pass odds';
  return LABELS[b.kind];
}
export const staked = (bets) => bets.reduce((a, b) => a + b.amount + (b.odds ?? 0), 0);

export function createGame(players = 1, { rolls = 50, chips = 1000, seed = newSeed() } = {}) {
  if (players < 1 || players > 6) throw new Error('Craps takes 1-6 players');
  const s = {
    players, rolls, startChips: chips, chips: Array(players).fill(chips), seed,
    phase: 'bet', rollsDone: 0, turn: 0, shooter: 0, point: null,
    bets: Array.from({ length: players }, () => []), done: [],
    out: Array(players).fill(false), resigned: Array(players).fill(false),
    moves: 0, last: null, lastRoll: null, history: [], result: null,
  };
  startBetting(s);
  return s;
}

function startBetting(s) {
  s.phase = 'bet';
  s.done = s.out.slice();
  s.turn = s.done.findIndex((d) => !d);
}

// Whether a bet may be put down (or added to) right now, and the most it may hold.
// Returns an error string, or null when allowed.
export function betProblem(s, seat, bet) {
  const on = s.point !== null;
  const mine = s.bets[seat];
  switch (bet.kind) {
    case 'pass': case 'dontpass':
      return on ? `${LABELS[bet.kind]} bets go down on the come-out roll only` : null;
    case 'come': case 'dontcome':
      return on ? null : `${LABELS[bet.kind]} bets need a point (use the ${bet.kind === 'come' ? 'Pass Line' : "Don't Pass"} on the come-out)`;
    case 'odds': {
      const base = bet.n === 0 ? (on ? mine.find((b) => b.kind === 'pass') : null) : mine.find((b) => b.kind === 'come' && b.n === bet.n);
      if (!base) return bet.n === 0 ? 'Pass odds need a Pass Line bet and a point' : `You have no Come bet on ${bet.n}`;
      return null;
    }
    default: return null;
  }
}
export function oddsRoom(s, seat, n) {
  const base = n === 0 ? s.bets[seat].find((b) => b.kind === 'pass') : s.bets[seat].find((b) => b.kind === 'come' && b.n === n);
  if (!base) return 0;
  const pt = n === 0 ? s.point : n;
  if (!pt) return 0;
  return base.amount * ODDS_MULT[pt] - (base.odds ?? 0);
}

export function validBet(b) {
  if (!b || typeof b !== 'object' || !KINDS.includes(b.kind)) return null;
  if (b.kind === 'place') return POINTS.includes(b.n) ? { kind: 'place', n: b.n } : null;
  if (b.kind === 'odds') return b.n === 0 || POINTS.includes(b.n) ? { kind: 'odds', n: b.n } : null;
  if (b.n !== undefined) return null;
  return { kind: b.kind };
}

// Bets that are "contract" bets and can't be taken back: line bets once a point is on, and come
// bets that have travelled to a number.
export const locked = (s, b) => ((b.kind === 'pass' || b.kind === 'dontpass') && s.point !== null) || ((b.kind === 'come' || b.kind === 'dontcome') && b.n !== undefined);

export function legalActions(s, seat) {
  if (s.phase === 'bet' && s.turn === seat) {
    const out = [{ type: 'done' }];
    if (s.chips[seat] >= MIN_CHIP) out.push({ type: 'bet', bet: { kind: 'field' }, amount: MIN_CHIP });
    return out;
  }
  if (s.phase === 'roll' && s.turn === seat) return [{ type: 'roll' }];
  return [];
}

const fail = (error) => ({ ok: false, error });

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object') return fail('Bad action');
  if (state.phase === 'over') return fail('The game is over');
  if (!Number.isInteger(seat) || seat < 0 || seat >= state.players) return fail('Not a player');
  const s = structuredClone(state);
  if (action.type === 'resign') {
    if (s.resigned[seat]) return fail('You have already left');
    s.resigned[seat] = true;
    s.out[seat] = true;
    // Every chip on the layout comes back; the player just leaves.
    s.chips[seat] += staked(s.bets[seat]);
    s.bets[seat] = [];
    s.done[seat] = true;
    s.moves++;
    s.last = { seat, type: 'resign' };
    if (s.out.every(Boolean)) { finish(s); return { ok: true, state: s }; }
    if (s.shooter === seat) s.shooter = nextShooter(s, seat);
    if (s.phase === 'roll') s.turn = s.shooter;
    else advance(s);
    return { ok: true, state: s };
  }
  if (seat !== s.turn) return fail(s.phase === 'roll' ? 'Waiting for the shooter to roll' : 'It is not your turn to bet');
  if (s.phase === 'roll') {
    if (action.type !== 'roll') return fail('Betting is closed: the shooter rolls now');
    s.moves++;
    s.last = { seat, type: 'roll' };
    roll(s);
    return { ok: true, state: s };
  }
  switch (action.type) {
    case 'bet': {
      const b = validBet(action.bet);
      if (!b) return fail('Unknown bet');
      const a = action.amount;
      if (!Number.isInteger(a) || a < MIN_CHIP || a % MIN_CHIP) return fail(`Chips come in steps of ${MIN_CHIP}`);
      if (a > s.chips[seat]) return fail('You do not have that many chips');
      const why = betProblem(s, seat, b);
      if (why) return fail(why);
      const mine = s.bets[seat];
      if (b.kind === 'odds') {
        const room = oddsRoom(s, seat, b.n);
        if (a > room) return fail(room ? `Odds can be at most ${room} more here` : 'Your odds are already at the limit');
        const base = b.n === 0 ? mine.find((x) => x.kind === 'pass') : mine.find((x) => x.kind === 'come' && x.n === b.n);
        base.odds = (base.odds ?? 0) + a;
      } else {
        const have = mine.find((x) => betKey(x) === betKey(b));
        if (have) have.amount += a; else mine.push({ ...b, amount: a });
      }
      s.chips[seat] -= a;
      s.moves++;
      s.last = { seat, type: 'bet', bet: b, amount: a };
      return { ok: true, state: s };
    }
    case 'clear': {
      let back = 0;
      const keep = [];
      for (const b of s.bets[seat]) {
        if (locked(s, b)) { back += b.odds ?? 0; if (b.odds) b.odds = 0; keep.push(b); } else back += b.amount + (b.odds ?? 0);
      }
      if (!back) return fail('Nothing you can take down');
      s.bets[seat] = keep;
      s.chips[seat] += back;
      s.moves++;
      s.last = { seat, type: 'clear', amount: back };
      return { ok: true, state: s };
    }
    case 'done':
      s.done[seat] = true;
      s.moves++;
      s.last = { seat, type: 'done' };
      advance(s);
      return { ok: true, state: s };
    case 'roll': return fail('The shooter rolls once everyone has pressed Done');
    default: return fail('Unknown action');
  }
}

function advance(s) {
  if (s.phase !== 'bet') return;
  const next = s.done.findIndex((d) => !d);
  if (next >= 0) { s.turn = next; return; }
  if (s.out.every(Boolean)) return finish(s);
  s.phase = 'roll';
  s.turn = s.shooter;
}

function nextShooter(s, from) {
  for (let k = 1; k <= s.players; k++) {
    const i = (from + k) % s.players;
    if (!s.out[i]) return i;
  }
  return from;
}

// Settle one roll for one seat's bets. Pure: returns the bets left standing, chips paid back to the
// stack (stakes included), and a line per bet for the results panel.
export function resolveRoll(bets, total, point) {
  const comeOut = point === null;
  const keep = [], lines = [];
  let back = 0;
  const line = (b, outcome, paid, stake = b.amount + (b.odds ?? 0)) => lines.push({ label: betLabel(b), amount: stake, outcome, net: paid - stake });
  for (const b0 of bets) {
    const b = { ...b0 };
    const odds = b.odds ?? 0;
    switch (b.kind) {
      case 'pass': {
        if (comeOut) {
          if (total === 7 || total === 11) { back += b.amount * 2; line(b, 'win', b.amount * 2); }
          else if (total === 2 || total === 3 || total === 12) line(b, 'lose', 0);
          else keep.push(b);
        } else if (total === point) {
          const p = b.amount * 2 + odds + oddsWin(point, odds);
          back += p; line(b, 'win', p);
        } else if (total === 7) line(b, 'lose', 0);
        else keep.push(b);
        break;
      }
      case 'dontpass': {
        if (comeOut) {
          if (total === 2 || total === 3) { back += b.amount * 2; line(b, 'win', b.amount * 2); }
          else if (total === 7 || total === 11) line(b, 'lose', 0);
          else { if (total === 12) line(b, 'push', b.amount); keep.push(b); }
        } else if (total === 7) { back += b.amount * 2; line(b, 'win', b.amount * 2); }
        else if (total === point) line(b, 'lose', 0);
        else keep.push(b);
        break;
      }
      case 'come': {
        if (b.n === undefined) {
          if (total === 7 || total === 11) { back += b.amount * 2; line(b, 'win', b.amount * 2); }
          else if (total === 2 || total === 3 || total === 12) line(b, 'lose', 0);
          else { b.n = total; keep.push(b); lines.push({ label: `Come → ${total}`, amount: b.amount, outcome: 'moved', net: 0 }); }
        } else if (total === b.n) {
          // Odds are off on the come-out: they come back unpaid.
          const p = b.amount * 2 + odds + (comeOut ? 0 : oddsWin(b.n, odds));
          back += p; line(b, 'win', p);
        } else if (total === 7) {
          if (comeOut && odds) { back += odds; line(b, 'lose', odds); } else line(b, 'lose', 0);
        } else keep.push(b);
        break;
      }
      case 'dontcome': {
        if (b.n === undefined) {
          if (total === 2 || total === 3) { back += b.amount * 2; line(b, 'win', b.amount * 2); }
          else if (total === 7 || total === 11) line(b, 'lose', 0);
          else if (total === 12) { line(b, 'push', b.amount); keep.push(b); }
          else { b.n = total; keep.push(b); lines.push({ label: `Don't Come → ${total}`, amount: b.amount, outcome: 'moved', net: 0 }); }
        } else if (total === 7) { back += b.amount * 2; line(b, 'win', b.amount * 2); }
        else if (total === b.n) line(b, 'lose', 0);
        else keep.push(b);
        break;
      }
      case 'place': {
        if (comeOut) keep.push(b); // off on the come-out
        else if (total === b.n) { const w = placeWin(b.n, b.amount); back += w; keep.push(b); line(b, 'win', b.amount + w); }
        else if (total === 7) line(b, 'lose', 0);
        else keep.push(b);
        break;
      }
      case 'field': {
        const m = total === 2 || total === 12 ? 3 : [3, 4, 9, 10, 11].includes(total) ? 2 : 0;
        back += b.amount * m; line(b, m ? 'win' : 'lose', b.amount * m);
        break;
      }
      case 'any7': {
        const p = total === 7 ? b.amount * 5 : 0;
        back += p; line(b, p ? 'win' : 'lose', p);
        break;
      }
      case 'anycraps': {
        const p = total === 2 || total === 3 || total === 12 ? b.amount * 8 : 0;
        back += p; line(b, p ? 'win' : 'lose', p);
        break;
      }
      default: keep.push(b);
    }
  }
  // Two come bets on the same number from one seat merge into one.
  const merged = [];
  for (const b of keep) {
    const twin = (b.kind === 'come' || b.kind === 'dontcome') && b.n !== undefined && merged.find((x) => x.kind === b.kind && x.n === b.n);
    if (twin) { twin.amount += b.amount; if (b.odds) twin.odds = (twin.odds ?? 0) + b.odds; } else merged.push(b);
  }
  return { keep: merged, back, lines };
}

export function describeRoll(total, point) {
  if (point === null) {
    if (total === 7 || total === 11) return 'natural: Pass wins';
    if (total === 2 || total === 3) return 'craps: Pass loses';
    if (total === 12) return "craps: Pass loses, Don't Pass pushes";
    return `point is ${total}`;
  }
  if (total === point) return 'point made: Pass wins';
  if (total === 7) return 'seven out';
  return 'no decision';
}

function roll(s) {
  const d = [1 + randInt(s, 6), 1 + randInt(s, 6)];
  const total = d[0] + d[1];
  const point = s.point;
  const shooter = s.shooter;
  const results = s.bets.map((bets, seat) => {
    const r = resolveRoll(bets, total, point);
    s.bets[seat] = r.keep;
    s.chips[seat] += r.back;
    return { seat, lines: r.lines, net: r.lines.reduce((a, l) => a + l.net, 0) };
  });
  let sevenOut = false;
  if (point === null) { if (POINTS.includes(total)) s.point = total; }
  else if (total === point) s.point = null;
  else if (total === 7) { s.point = null; sevenOut = true; }
  s.rollsDone++;
  s.lastRoll = { roll: s.rollsDone, dice: d, total, shooter, pointBefore: point, point: s.point, text: describeRoll(total, point), sevenOut, results };
  s.history = [{ dice: d, total, sevenOut }, ...s.history].slice(0, 15);
  for (let i = 0; i < s.players; i++) if (!s.out[i] && s.chips[i] < MIN_CHIP && !s.bets[i].length) s.out[i] = true;
  if (s.rollsDone >= s.rolls || s.out.every(Boolean)) return finish(s);
  if (sevenOut || s.out[s.shooter]) s.shooter = nextShooter(s, s.shooter);
  startBetting(s);
}

function finish(s) {
  s.phase = 'over';
  s.turn = null;
  // Bets still standing go back to their owners.
  for (let i = 0; i < s.players; i++) { s.chips[i] += staked(s.bets[i]); s.bets[i] = []; }
  const seats = [...Array(s.players).keys()];
  const score = (i) => (s.resigned[i] ? -1 : s.chips[i]);
  const best = Math.max(...seats.map(score));
  const winners = seats.filter((i) => !s.resigned[i] && s.chips[i] === best);
  const order = seats.sort((a, b) => score(b) - score(a) || a - b);
  const ranking = order.map((seat) => ({
    seat, place: 1 + order.filter((o) => score(o) > score(seat)).length, score: s.chips[seat], resigned: s.resigned[seat],
    detail: s.resigned[seat] ? 'left the table' : `${s.chips[seat]} chips (${s.chips[seat] >= s.startChips ? '+' : ''}${s.chips[seat] - s.startChips})`,
  }));
  s.result = { winners, ranking, draw: winners.length > 1 && winners.length === s.players, reason: 'rolls' };
}

export const viewFor = (s) => ({ ...s, seed: undefined });
