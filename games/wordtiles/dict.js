// Server-only: loads words.txt once (the public-domain ENABLE list, via build-words.mjs)
// and registers the word checker with rules.js. The bot's trie is built lazily on first use.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isWordIn, setWordChecker } from './rules.js';

const file = fileURLToPath(new URL('./words.txt', import.meta.url));
export const WORDS = readFileSync(file, 'utf8').split('\n').filter(Boolean);
const SET = new Set(WORDS);
const has = (w) => SET.has(w);

export const isWord = (word) => isWordIn(has, word);
setWordChecker(isWord);

// A trie over every word in the list, in flat typed arrays:
// children of a node are a linked list (first child, next sibling); letters are 0..25.
let TRIE = null;
export function getTrie() {
  if (TRIE) return TRIE;
  let cap = 1 << 20;
  let first = new Int32Array(cap), next = new Int32Array(cap), letter = new Uint8Array(cap), term = new Uint8Array(cap);
  let count = 1; // node 0 is the root
  const grow = () => {
    cap *= 2;
    const g = (a, T) => { const b = new T(cap); b.set(a); return b; };
    first = g(first, Int32Array); next = g(next, Int32Array); letter = g(letter, Uint8Array); term = g(term, Uint8Array);
  };
  const child = (n, l, make) => {
    let prev = 0;
    for (let k = first[n]; k; k = next[k]) {
      if (letter[k] === l) return k;
      prev = k;
    }
    if (!make) return 0;
    if (count >= cap) grow();
    const k = count++;
    letter[k] = l;
    if (prev) next[prev] = k; else first[n] = k;
    return k;
  };
  const insert = (w, from = 0, node = 0) => {
    for (let i = from; i < w.length; i++) node = child(node, w.charCodeAt(i) - 97, true);
    term[node] = 1;
    return node;
  };
  for (const w of WORDS) insert(w);
  TRIE = { first: first.subarray(0, count), next: next.subarray(0, count), letter: letter.subarray(0, count),
    term: term.subarray(0, count), nodes: count, child: (n, l) => child(n, l, false) };
  return TRIE;
}
