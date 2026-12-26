// Seven-Card Stud computer player. Estimates its chance of winning by dealing out the unseen cards many
// times (Monte Carlo): its own cards to come, and each opponent's down cards and cards to come, drawn from
// what is left after every up card on the table (folded hands' too). Then it weighs that against the price
// of calling. It only sees what its seat may see.
import { newDeck } from '../_lib/cards.js';
import { score7 } from './eval7.js';
import { legalActions, potTotal } from './rules.js';

// view: a viewFor() state; seat: whose chances. Returns a share of the pot from 0 to 1.
export function equity(s, seat, sims = 120, rnd = Math.random) {
  const mine = [...s.down[seat], ...s.up[seat]];
  const known = new Set(mine);
  for (const u of s.up) if (u) for (const c of u) known.add(c);
  if (s.community) known.add(s.community);
  const rest = newDeck().filter((c) => !known.has(c));
  const opps = [...Array(s.players).keys()].filter((i) => i !== seat && s.inHand[i] && !s.folded[i]);
  let future = s.community ? 0 : 7 - mine.length;
  const shared = s.community ? [s.community] : [];
  let sharedNew = 0;
  const unknownDown = (i) => s.down[i].length; // shown to us as '??'
  let need = future + opps.reduce((a, i) => a + unknownDown(i) + future, 0);
  // Not enough cards left for everyone's seventh card: it will be one shared card.
  if (need > rest.length && future > 0) { future--; sharedNew = 1; need = sharedNew + future + opps.reduce((a, i) => a + unknownDown(i) + future, 0); }
  if (need > rest.length) return 1 / (opps.length + 1);
  let score = 0;
  for (let k = 0; k < sims; k++) {
    for (let i = 0; i < need; i++) { const j = i + Math.floor(rnd() * (rest.length - i)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
    let p = 0;
    const take = (n) => { const out = rest.slice(p, p + n); p += n; return out; };
    const common = shared.concat(take(sharedNew));
    const my = score7([...mine, ...take(future), ...common]);
    let ties = 0, beaten = false;
    for (const i of opps) {
      const theirs = score7([...s.up[i], ...take(unknownDown(i) + future), ...common]);
      if (theirs > my) { beaten = true; break; }
      if (theirs === my) ties++;
    }
    if (!beaten) score += 1 / (ties + 1);
  }
  return score / sims;
}

export function chooseAction(s, seat, level = 'normal', rnd = Math.random) {
  const acts = legalActions(s, seat);
  if (!acts.length) return null;
  const toCall = s.currentBet - s.bet[seat];
  const raise = acts.find((a) => a.type === 'raise');
  const opp = Math.max(1, s.inHand.filter((x, i) => x && !s.folded[i] && i !== seat).length);
  const eq = equity(s, seat, level === 'easy' ? 80 : 300, rnd);
  const pot = potTotal(s);
  const odds = toCall / (pot + toCall);
  const fair = 1 / (opp + 1);
  const passive = toCall > 0 ? { type: 'call' } : { type: 'check' };
  if (level === 'easy') {
    // Loose: plays most hands to the end, raises only with a big edge.
    if (raise && eq > 0.75 && rnd() < 0.4) return raise;
    if (toCall === 0) return { type: 'check' };
    if (eq > odds - 0.15 || rnd() < 0.35) return { type: 'call' };
    return { type: 'fold' };
  }
  const strong = eq > Math.min(0.75, fair * 1.8);
  const good = eq > Math.min(0.55, fair * 1.3);
  if (strong) return raise && rnd() < 0.85 ? raise : passive;
  if (toCall === 0) {
    if (good && raise && rnd() < 0.6) return raise;
    if (raise && rnd() < 0.08) return raise; // the odd bluff
    return { type: 'check' };
  }
  if (eq > odds + 0.02) return { type: 'call' };
  return { type: 'fold' };
}
