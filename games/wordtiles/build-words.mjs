// Builds words.txt (one lowercase word per line, sorted) from the public-domain ENABLE word list
// (enable1.txt, e.g. https://raw.githubusercontent.com/dolph/dictionary/master/enable1.txt).
// Run: node games/wordtiles/build-words.mjs path/to/enable1.txt
// Keeps only all-lowercase a-z words of 2-15 letters. ENABLE already includes plurals and verb forms.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = process.argv[2];
if (!src) { console.error('usage: node build-words.mjs path/to/enable1.txt'); process.exit(1); }
const out = fileURLToPath(new URL('./words.txt', import.meta.url));
const words = [...new Set(readFileSync(src, 'utf8').split(/\r?\n/).map((w) => w.trim()).filter((w) => /^[a-z]{2,15}$/.test(w)))].sort();
writeFileSync(out, words.join('\n') + '\n');
console.log(`${words.length} words, ${(Buffer.byteLength(words.join('\n') + '\n') / 1024 / 1024).toFixed(2)} MB -> ${out}`);
