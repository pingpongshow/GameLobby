// Bridge computer player: bidding in bidding.js, card play in play.js. Works on what the seat may see
// (rules.viewFor), so it never peeks; when the declarer plays for dummy it is given the declarer's view.
import { chooseCall } from './bidding.js';
import { chooseCard } from './play.js';
import { legalCalls, legalCards } from './core.js';

const toAction = (call) => (call === 'P' ? { type: 'pass' } : call === 'X' ? { type: 'double' } : call === 'XX' ? { type: 'redouble' }
  : { type: 'bid', level: Number(call[0]), strain: call[1] });

// opts: { samples, timeMs } for the card-play search.
export function chooseAction(view, seat, level = 'normal', opts = {}) {
  if (!view || view.phase === 'over' || view.turn !== seat) return null;
  if (view.phase === 'auction') {
    let call = 'P';
    try { call = chooseCall(view, seat, level); } catch { call = 'P'; }
    if (!legalCalls(view.auction, seat).includes(call)) call = 'P';
    return toAction(call);
  }
  const hand = view.toPlay === seat ? view.hands[seat] : view.dummyCards;
  if (!Array.isArray(hand) || !hand.length) return null;
  const legal = legalCards(hand, view.trick);
  let card = null;
  try { card = chooseCard(view, seat, level, opts); } catch { card = null; }
  if (!legal.includes(card)) card = legal[0];
  return { type: 'play', card };
}
