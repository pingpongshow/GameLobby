// Bingo computer players. With auto-daub the server marks every card, so a bot just calls the next ball on its turn.
// Daubing yourself, a bot acts on its own turn: it daubs the called numbers on its cards, claims bingo when a line is
// complete, and otherwise calls the next ball. Easy is a beat slower: it doesn't notice the latest ball until its next turn.
import { undaubed, claimable } from './rules.js';

export function chooseAction(v, seat, level = 'normal') {
  if (!v || v.phase === 'over' || v.turn !== seat || v.resigned?.[seat]) return null;
  if (!v.autoDaub) {
    const todo = undaubed(v, seat, level === 'easy' ? v.called.length - 1 : v.called.length);
    if (todo.length) return { type: 'daub', card: todo[0].card, nums: todo[0].nums };
    if (claimable(v, seat)) return { type: 'bingo' };
  }
  return { type: 'call' };
}
