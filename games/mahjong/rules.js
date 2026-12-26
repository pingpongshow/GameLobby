// Mahjong for 4 players (Hong Kong style, simplified). Pure functions shared by the server and the browser.
//
// 136 tiles: dots (d1-d9), bamboo (b1-b9), characters (c1-c9), winds (wE wS wW wN) and dragons (dR dG dW),
// four of each; no flowers or seasons. Tiles are plain strings; a hand is a multiset (an array, kept sorted).
// Each hand: 13 tiles each, the dealer (East) draws first. On your turn a tile is drawn for you; then you
// discard, declare a kong (four of a kind, concealed or added to an exposed pung) or declare a win.
// After a discard, the players who could claim it are asked one at a time in priority order (win, then
// pung/kong, then chow, which only the next player may make; ties in turn order) and the first to claim
// takes it. A kong draws a replacement from the far end of the wall. An empty wall is a drawn hand.
// A win is 4 sets and a pair, seven different pairs, or thirteen orphans; minimum 0 faan.
// Scoring picks the best way to read the hand; points = a table of faan; see rulesHtml in index.js.
import { newSeed, shuffle } from '../_lib/rng.js';

export const SUITS = ['d', 'b', 'c'];
export const WINDS = ['E', 'S', 'W', 'N'];
export const DRAGONS = ['R', 'G', 'W'];
export const TYPES = [...SUITS.flatMap((s) => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => s + n)), ...WINDS.map((w) => 'w' + w), ...DRAGONS.map((d) => 'd' + d)];
const INDEX = Object.fromEntries(TYPES.map((t, i) => [t, i]));
export const tileIndex = (t) => INDEX[t];
export const isTile = (t) => typeof t === 'string' && t in INDEX;
export const isSuited = (t) => t[1] >= '1' && t[1] <= '9';
export const isHonour = (t) => !isSuited(t);
export const isTerminal = (t) => isSuited(t) && (t[1] === '1' || t[1] === '9');
export const isDragon = (t) => t[0] === 'd' && !isSuited(t);
export const isWind = (t) => t[0] === 'w';
export const LIMIT = 10;
// Base points by faan (capped at the 10-faan limit).
export const POINTS = [1, 2, 4, 8, 16, 24, 32, 48, 64, 96, 128];
export const LENGTHS = { one: { rotations: 0, maxHands: 1 }, east: { rotations: 4, maxHands: 12 }, full: { rotations: 8, maxHands: 24 } };
const SUIT_NAME = { d: 'dots', b: 'bamboo', c: 'characters' };
const HONOUR_NAME = { wE: 'East wind', wS: 'South wind', wW: 'West wind', wN: 'North wind', dR: 'Red dragon', dG: 'Green dragon', dW: 'White dragon' };
export const tileName = (t) => (isSuited(t) ? `${t[1]} ${SUIT_NAME[t[0]]}` : HONOUR_NAME[t] ?? t);
export const sortTiles = (ts) => [...ts].sort((a, b) => INDEX[a] - INDEX[b]);
export const seatWind = (s, seat) => WINDS[(seat - s.dealer + 4) % 4];
export const roundWindOf = (s) => WINDS[s.roundWind];

export function counts(tiles) {
  const c = new Array(34).fill(0);
  for (const t of tiles) c[INDEX[t]]++;
  return c;
}
function removeTile(arr, t, n = 1) {
  for (let k = 0; k < n; k++) { const i = arr.indexOf(t); if (i < 0) return false; arr.splice(i, 1); }
  return true;
}
const countOf = (arr, t) => arr.reduce((a, x) => a + (x === t), 0);
const ORPHANS = TYPES.filter((t) => isHonour(t) || isTerminal(t)).map((t) => INDEX[t]);

// ---------- shape checks ----------

// Can these counts (a multiple of 3 tiles) be split into sets only?
function allSets(c, i = 0) {
  while (i < 34 && !c[i]) i++;
  if (i >= 34) return true;
  if (c[i] >= 3) { c[i] -= 3; const ok = allSets(c, i); c[i] += 3; if (ok) return true; }
  if (i < 27 && i % 9 <= 6 && c[i + 1] && c[i + 2]) {
    c[i]--; c[i + 1]--; c[i + 2]--;
    const ok = allSets(c, i);
    c[i]++; c[i + 1]++; c[i + 2]++;
    if (ok) return true;
  }
  return false;
}
const sevenPairs = (c) => c.filter((x) => x === 2).length === 7;
const thirteenOrphans = (c) => ORPHANS.every((i) => c[i] >= 1) && ORPHANS.some((i) => c[i] === 2) && c.reduce((a, b) => a + b, 0) === 14;

// Is this concealed hand (14 - 3 × exposed sets tiles) complete?
export function isWinning(tiles, nMelds = 0) {
  if (tiles.length !== 14 - 3 * nMelds) return false;
  const c = counts(tiles);
  if (!nMelds && (sevenPairs(c) || thirteenOrphans(c))) return true;
  for (let p = 0; p < 34; p++) {
    if (c[p] < 2) continue;
    c[p] -= 2;
    const ok = allSets(c);
    c[p] += 2;
    if (ok) return true;
  }
  return false;
}

// Every way to read the counts as a pair plus sets: [{ pair, sets: [{ type: 'pung'|'chow', t }] }].
export function decompositions(c) {
  const out = [];
  const sets = [];
  function rec(i) {
    while (i < 34 && !c[i]) i++;
    if (i >= 34) { out.push(sets.slice()); return; }
    if (c[i] >= 3) { c[i] -= 3; sets.push({ type: 'pung', t: i }); rec(i); sets.pop(); c[i] += 3; }
    if (i < 27 && i % 9 <= 6 && c[i + 1] && c[i + 2]) {
      c[i]--; c[i + 1]--; c[i + 2]--; sets.push({ type: 'chow', t: i });
      rec(i);
      sets.pop(); c[i]++; c[i + 1]++; c[i + 2]++;
    }
  }
  const res = [];
  for (let p = 0; p < 34; p++) {
    if (c[p] < 2) continue;
    c[p] -= 2;
    const before = out.length;
    rec(0);
    for (const s of out.slice(before)) res.push({ pair: p, sets: s });
    c[p] += 2;
  }
  return res;
}

// ---------- shanten (tiles away from ready, -1 = complete), used by bots ----------

const suitCache = new Map();
// Pareto set of [sets, partial sets, head pair] readings for one suit's 9 counts.
function suitOptions(a) {
  const key = a.join('');
  const hit = suitCache.get(key);
  if (hit) return hit;
  const found = new Set();
  const c = a.slice();
  (function rec(i, m, t, h) {
    while (i < 9 && !c[i]) i++;
    if (i >= 9) { found.add(m * 100 + t * 10 + h); return; }
    if (c[i] >= 3) { c[i] -= 3; rec(i, m + 1, t, h); c[i] += 3; }
    if (i <= 6 && c[i + 1] && c[i + 2]) { c[i]--; c[i + 1]--; c[i + 2]--; rec(i, m + 1, t, h); c[i]++; c[i + 1]++; c[i + 2]++; }
    if (c[i] >= 2) { c[i] -= 2; rec(i, m, t + 1, h); if (!h) rec(i, m, t, 1); c[i] += 2; }
    if (i <= 7 && c[i + 1]) { c[i]--; c[i + 1]--; rec(i, m, t + 1, h); c[i]++; c[i + 1]++; }
    if (i <= 6 && c[i + 2]) { c[i]--; c[i + 2]--; rec(i, m, t + 1, h); c[i]++; c[i + 2]++; }
    c[i]--; rec(i, m, t, h); c[i]++;
  })(0, 0, 0, 0);
  const opts = prune([...found].map((x) => [Math.floor(x / 100), Math.floor(x / 10) % 10, x % 10]));
  if (suitCache.size > 50000) suitCache.clear();
  suitCache.set(key, opts);
  return opts;
}
function prune(list) {
  return list.filter((x, i) => !list.some((y, j) => j !== i && y[0] >= x[0] && y[1] >= x[1] && y[2] >= x[2]
    && (y[0] > x[0] || y[1] > x[1] || y[2] > x[2] || j < i)));
}

export function shanten(c, nMelds = 0) {
  let combos = [[0, 0, 0]];
  const groups = [suitOptions(c.slice(0, 9)), suitOptions(c.slice(9, 18)), suitOptions(c.slice(18, 27))];
  let hm = 0, hp = 0;
  for (let i = 27; i < 34; i++) { if (c[i] >= 3) hm++; else if (c[i] === 2) hp++; }
  groups.push(hp ? [[hm, hp, 0], [hm, hp - 1, 1]] : [[hm, 0, 0]]);
  for (const g of groups) {
    const next = [];
    for (const a of combos) for (const b of g) if (a[2] + b[2] <= 1) next.push([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
    combos = prune(next);
  }
  let best = 8;
  for (const [m0, t, h] of combos) {
    const m = m0 + nMelds;
    best = Math.min(best, 8 - 2 * m - Math.min(t, 4 - m) - h);
  }
  if (!nMelds) {
    let pairs = 0, kinds = 0, okinds = 0, opair = 0;
    for (let i = 0; i < 34; i++) { if (c[i]) kinds++; if (c[i] >= 2) pairs++; }
    for (const i of ORPHANS) { if (c[i]) okinds++; if (c[i] >= 2) opair = 1; }
    best = Math.min(best, 6 - pairs + Math.max(0, 7 - kinds), 13 - okinds - opair);
  }
  return best;
}

// ---------- scoring ----------

// Score a complete hand: concealed tiles (including the winning tile) and exposed/declared melds.
// ctx: { selfDrawn, kongDraw, seatWind: 'E'.., roundWind: 'E'.. }. Returns the best reading
// { faan, raw, items: [[name, faan]], sets } or null when the hand is not complete.
export function scoreHand(concealed, melds, ctx = {}) {
  if (!isWinning(concealed, melds.length)) return null;
  const c = counts(concealed);
  const all = [...concealed, ...melds.flatMap((m) => m.tiles)];
  const open = melds.some((m) => !m.concealed);
  const suits = new Set(all.filter(isSuited).map((t) => t[0]));
  const honours = all.some(isHonour);
  const common = [];
  if (!suits.size) common.push(['All honours', LIMIT]);
  else if (suits.size === 1) common.push(honours ? ['Half flush (one suit and honours)', 3] : ['Full flush (one suit)', 7]);
  if (ctx.selfDrawn) common.push(['Self-drawn', 1]);
  if (ctx.selfDrawn && ctx.kongDraw) common.push(['Win on a kong replacement', 1]);
  let best = null;
  const consider = (items, sets) => {
    const raw = items.reduce((a, [, f]) => a + f, 0);
    if (!best || raw > best.raw) best = { faan: Math.min(raw, LIMIT), raw, items, sets };
  };
  if (!melds.length && thirteenOrphans(c)) consider([['Thirteen orphans', LIMIT], ...common.filter(([n]) => n === 'Self-drawn')], null);
  if (!melds.length && sevenPairs(c)) consider([['Seven pairs', 4], ...common], null);
  const exposed = melds.map((m) => ({ type: m.type === 'chow' ? 'chow' : 'pung', t: INDEX[m.tiles[0]] }));
  for (const d of decompositions(c)) {
    const sets = [...exposed, ...d.sets];
    const items = [];
    if (sets.every((x) => x.type === 'chow')) items.push(['All chows', 1]);
    if (sets.every((x) => x.type === 'pung')) items.push(['All pungs', 3]);
    for (const x of sets) {
      if (x.type !== 'pung') continue;
      const t = TYPES[x.t];
      if (isDragon(t)) items.push([`${tileName(t)} pung`, 1]);
      if (t === 'w' + ctx.seatWind) items.push(['Seat wind pung', 1]);
      if (t === 'w' + ctx.roundWind) items.push(['Round wind pung', 1]);
    }
    if (!open) items.push(['Concealed hand', 1]);
    items.push(...common);
    consider(items, { pair: TYPES[d.pair], sets: sets.map((x) => ({ type: x.type, tile: TYPES[x.t] })) });
  }
  if (!best.items.length) best.items.push(['Chicken hand', 0]);
  return best;
}

// ---------- game ----------

export function createGame(players = 4, { length = 'east', seed = newSeed() } = {}) {
  if (players !== 4) throw new Error('Mahjong is a 4-player game');
  if (!LENGTHS[length]) length = 'east';
  const s = { players, length, seed, handNo: 0, rotations: 0, roundWind: 0, dealer: 0, phase: 'play', turn: 0,
    wall: [], hands: [[], [], [], []], melds: [[], [], [], []], discards: [[], [], [], []], drawn: null, selfDraw: false,
    kongDraw: false, lastDiscard: null, claim: null, scores: [0, 0, 0, 0], history: [], lastHand: null, moves: 0, last: null,
    resigned: [false, false, false, false], result: null };
  startHand(s);
  return s;
}

function startHand(s) {
  s.handNo++;
  const wall = shuffle(s, TYPES.flatMap((t) => [t, t, t, t]));
  s.hands = [0, 1, 2, 3].map(() => sortTiles(wall.splice(0, 13)));
  s.wall = wall;
  s.melds = [[], [], [], []];
  s.discards = [[], [], [], []];
  s.lastDiscard = null;
  s.claim = null;
  s.phase = 'play';
  drawTile(s, s.dealer, false);
}

// Draw for a seat (from the far end after a kong). An empty wall ends the hand as a draw.
function drawTile(s, seat, replacement) {
  if (!s.wall.length) { endHand(s, null); return; }
  const t = replacement ? s.wall.pop() : s.wall.shift();
  s.hands[seat] = sortTiles([...s.hands[seat], t]);
  s.drawn = t; s.selfDraw = true; s.kongDraw = replacement;
  s.turn = seat; s.phase = 'play';
}

// Kongs this seat may declare on its turn: tiles held four times, or added to an exposed pung.
export function kongOptions(hand, melds) {
  const out = [];
  for (const t of new Set(hand)) {
    if (countOf(hand, t) === 4 || melds.some((m) => m.type === 'pung' && m.tiles[0] === t)) out.push(t);
  }
  return sortTiles(out);
}

// What this seat could do with another player's discard: { win, pung, kong, chows: [start tiles] }.
export function claimOptions(hand, melds, tile, seat, from) {
  const n = countOf(hand, tile);
  const chows = [];
  if (seat === (from + 1) % 4 && isSuited(tile)) {
    const v = +tile[1];
    for (let st = Math.max(1, v - 2); st <= Math.min(7, v); st++) {
      const others = [st, st + 1, st + 2].filter((x) => x !== v).map((x) => tile[0] + x);
      if (others.every((o) => hand.includes(o))) chows.push(tile[0] + st);
    }
  }
  return { win: isWinning([...hand, tile], melds.length), pung: n >= 2, kong: n >= 3, chows };
}
const hasClaim = (o) => o.win || o.pung || o.kong || o.chows.length > 0;

// Every legal action for this seat now (works on a view too).
export function legalActions(s, seat) {
  if (s.phase === 'over' || s.turn !== seat || !Array.isArray(s.hands[seat])) return [];
  const hand = s.hands[seat];
  if (s.phase === 'claim') {
    const o = claimOptions(hand, s.melds[seat], s.claim.tile, seat, s.claim.from);
    const out = [{ type: 'pass' }];
    if (o.win) out.push({ type: 'win' });
    if (o.kong) out.push({ type: 'kong' });
    if (o.pung) out.push({ type: 'pung' });
    for (const st of o.chows) out.push({ type: 'chow', start: st });
    return out;
  }
  const out = [...new Set(hand)].map((tile) => ({ type: 'discard', tile }));
  for (const tile of kongOptions(hand, s.melds[seat])) out.push({ type: 'kong', tile });
  if (s.selfDraw && isWinning(hand, s.melds[seat].length)) out.push({ type: 'win' });
  return out;
}

const fail = (error) => ({ ok: false, error });

export function applyAction(state, seat, action) {
  if (!action || typeof action !== 'object' || typeof action.type !== 'string') return fail('Bad action');
  if (!state || state.phase === 'over') return fail('The game is over');
  if (!Number.isInteger(seat) || seat < 0 || seat > 3) return fail('Not a seat at this table');
  const s = structuredClone(state);
  if (action.type === 'resign') {
    if (s.resigned[seat]) return fail('You have already left');
    s.resigned[seat] = true;
    s.moves++;
    s.last = { seat, type: 'resign' };
    if (s.resigned.every(Boolean)) finish(s);
    else autoplay(s);
    return { ok: true, state: s };
  }
  if (seat !== s.turn) return fail('It is not your turn');
  const err = act(s, seat, action);
  if (err) return fail(err);
  autoplay(s);
  return { ok: true, state: s };
}

// Apply one action in place; returns an error string or null.
function act(s, seat, a) {
  const hand = s.hands[seat];
  if (s.phase === 'play') {
    if (a.type === 'discard') {
      if (!isTile(a.tile) || !hand.includes(a.tile)) return 'That tile is not in your hand';
      removeTile(hand, a.tile);
      s.discards[seat].push(a.tile);
      s.moves++;
      s.last = { seat, type: 'discard', tile: a.tile };
      s.drawn = null; s.selfDraw = false; s.kongDraw = false;
      s.lastDiscard = { seat, tile: a.tile };
      openClaims(s, seat, a.tile);
      return null;
    }
    if (a.type === 'kong') {
      if (!isTile(a.tile) || !kongOptions(hand, s.melds[seat]).includes(a.tile)) return 'You cannot declare a kong with that tile';
      const pung = s.melds[seat].find((m) => m.type === 'pung' && m.tiles[0] === a.tile);
      if (pung) { removeTile(hand, a.tile); pung.type = 'kong'; pung.tiles.push(a.tile); }
      else { removeTile(hand, a.tile, 4); s.melds[seat].push({ type: 'kong', tiles: [a.tile, a.tile, a.tile, a.tile], concealed: true }); }
      s.moves++;
      s.last = { seat, type: 'kong', tile: a.tile, concealed: !pung };
      drawTile(s, seat, true);
      return null;
    }
    if (a.type === 'win') {
      if (!s.selfDraw) return 'You can only declare a win on a tile you drew';
      if (!isWinning(hand, s.melds[seat].length)) return 'That is not a winning hand';
      s.moves++;
      s.last = { seat, type: 'win', selfDrawn: true, tile: s.drawn };
      win(s, seat, null, s.drawn);
      return null;
    }
    if (['pass', 'pung', 'chow'].includes(a.type)) return 'There is no discard to claim: discard a tile';
    return 'Discard a tile';
  }
  // Claim window: this seat may take the discard or pass.
  const { tile, from } = s.claim;
  if (a.type === 'pass') { s.moves++; s.last = { seat, type: 'pass' }; nextClaim(s); return null; }
  const o = claimOptions(hand, s.melds[seat], tile, seat, from);
  let meld;
  if (a.type === 'win') {
    if (!o.win) return 'That tile does not complete your hand';
    s.discards[from].pop();
    hand.push(tile);
    s.hands[seat] = sortTiles(hand);
    s.moves++;
    s.last = { seat, type: 'win', from, tile };
    s.claim = null;
    win(s, seat, from, tile);
    return null;
  }
  if (a.type === 'pung' || a.type === 'kong') {
    if (a.type === 'pung' && !o.pung) return 'You need a pair of that tile to pung it';
    if (a.type === 'kong' && !o.kong) return 'You need three of that tile to kong it';
    const k = a.type === 'kong' ? 3 : 2;
    removeTile(hand, tile, k);
    meld = { type: a.type, tiles: Array(k + 1).fill(tile), concealed: false, from };
  } else if (a.type === 'chow') {
    if (seat !== (from + 1) % 4) return 'Only the next player may chow';
    if (!o.chows.includes(a.start)) return 'You cannot make that sequence';
    const st = +a.start[1];
    const seq = [0, 1, 2].map((k) => tile[0] + (st + k));
    for (const t of seq) if (t !== tile) removeTile(hand, t);
    meld = { type: 'chow', tiles: seq, concealed: false, from };
  } else if (a.type === 'discard') return 'Claim the discard or pass';
  else return 'Claim the discard or pass';
  s.discards[from].pop();
  s.melds[seat].push(meld);
  s.moves++;
  s.last = { seat, type: a.type, tile, from };
  s.claim = null;
  s.lastDiscard = null;
  if (a.type === 'kong') drawTile(s, seat, true);
  else { s.turn = seat; s.phase = 'play'; s.drawn = null; s.selfDraw = false; s.kongDraw = false; }
  return null;
}

// After a discard: queue the players with a legal claim (win first, then pung/kong, then chow;
// ties in turn order) and ask them one at a time. With nobody to ask, the next player draws.
function openClaims(s, from, tile) {
  const q = [];
  for (let k = 1; k < 4; k++) {
    const i = (from + k) % 4;
    if (s.resigned[i]) continue;
    const o = claimOptions(s.hands[i], s.melds[i], tile, i, from);
    if (!hasClaim(o)) continue;
    q.push({ seat: i, rank: o.win ? 0 : o.pung ? 1 : 2, k });
  }
  q.sort((a, b) => a.rank - b.rank || a.k - b.k);
  if (!q.length) { s.claim = null; drawTile(s, (from + 1) % 4, false); return; }
  s.claim = { tile, from, queue: q.map((x) => x.seat), idx: 0 };
  s.phase = 'claim';
  s.turn = q[0].seat;
}

function nextClaim(s) {
  const c = s.claim;
  do c.idx++; while (c.idx < c.queue.length && s.resigned[c.queue[c.idx]]);
  if (c.idx < c.queue.length) { s.turn = c.queue[c.idx]; return; }
  s.claim = null;
  drawTile(s, (c.from + 1) % 4, false);
}

function win(s, seat, from, tile) {
  const ctx = { selfDrawn: from === null, kongDraw: s.kongDraw, seatWind: seatWind(s, seat), roundWind: roundWindOf(s) };
  const sc = scoreHand(s.hands[seat], s.melds[seat], ctx);
  const base = POINTS[sc.faan];
  const deltas = [0, 0, 0, 0];
  if (from === null) for (let i = 0; i < 4; i++) { if (i !== seat) { deltas[i] -= base; deltas[seat] += base; } }
  else { deltas[from] -= 3 * base; deltas[seat] += 3 * base; }
  s.lastHand = { hand: s.handNo, draw: false, winner: seat, from, tile, dealer: s.dealer, roundWind: roundWindOf(s), seatWind: ctx.seatWind,
    tiles: s.hands[seat].slice(), melds: structuredClone(s.melds[seat]), faan: sc.faan, raw: sc.raw, items: sc.items, sets: sc.sets, base, deltas };
  endHand(s, seat);
}

function endHand(s, winner) {
  if (winner === null) s.lastHand = { hand: s.handNo, draw: true, dealer: s.dealer, roundWind: roundWindOf(s), deltas: [0, 0, 0, 0] };
  const d = s.lastHand.deltas;
  for (let i = 0; i < 4; i++) s.scores[i] += d[i];
  s.history.push(d.slice());
  s.claim = null; s.drawn = null; s.selfDraw = false; s.kongDraw = false;
  if (winner !== null && winner !== s.dealer) {
    s.dealer = (s.dealer + 1) % 4;
    s.rotations++;
    s.roundWind = Math.min(3, Math.floor(s.rotations / 4));
  }
  const L = LENGTHS[s.length];
  if (s.handNo >= L.maxHands || (L.rotations && s.rotations >= L.rotations)) finish(s);
  else startHand(s);
}

// Timer / leaver move: claim a win if possible (not for leavers), otherwise pass or discard the drawn tile.
export function defaultAction(s, seat) {
  const hand = s.hands[seat];
  if (s.phase === 'claim') {
    if (!s.resigned[seat] && claimOptions(hand, s.melds[seat], s.claim.tile, seat, s.claim.from).win) return { type: 'win' };
    return { type: 'pass' };
  }
  if (!s.resigned[seat] && s.selfDraw && isWinning(hand, s.melds[seat].length)) return { type: 'win' };
  return { type: 'discard', tile: s.drawn && hand.includes(s.drawn) ? s.drawn : hand[hand.length - 1] };
}

function autoplay(s) {
  for (let guard = 0; guard < 5000 && s.phase !== 'over' && s.resigned[s.turn]; guard++) {
    if (s.resigned.every(Boolean)) { finish(s); return; }
    act(s, s.turn, defaultAction(s, s.turn));
  }
}

function finish(s) {
  s.phase = 'over';
  s.turn = null;
  s.claim = null;
  const key = (i) => (s.resigned[i] ? -1e9 : s.scores[i]);
  const order = [0, 1, 2, 3].sort((a, b) => key(b) - key(a) || a - b);
  const ranking = order.map((seat) => ({ seat, place: 1 + order.filter((o) => key(o) > key(seat)).length, score: s.scores[seat],
    resigned: s.resigned[seat], detail: s.resigned[seat] ? `left (${s.scores[seat]} points)` : `${s.scores[seat]} points` }));
  s.result = { winners: ranking.filter((r) => r.place === 1 && !r.resigned).map((r) => r.seat), ranking, draw: false };
}

// You see your own concealed tiles (and the tile you just drew); others' as counts. The wall, its
// order, the seed and who else is queued to claim a discard stay on the server.
export function viewFor(s, seat) {
  const { seed, wall, ...rest } = s;
  return { ...rest, wallCount: wall.length,
    hands: s.hands.map((h, i) => (i === seat ? h.slice() : h.length)),
    drawn: s.phase === 'play' && s.turn === seat ? s.drawn : null,
    claim: s.claim ? { tile: s.claim.tile, from: s.claim.from } : null };
}
