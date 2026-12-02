// Fastest Top-10 Word Counter — make.fun entry (node22, main.ts at repo root).
// Reads the single case file from /input/<id>.in, writes the 10 most frequent
// words with their counts to /output/<id>.out.
// A word is a maximal run of ASCII letters; all other bytes separate words.
// Words compare case-insensitively and print in lower case. Lines are sorted
// by count descending, ties by word in byte order ascending.
//
// Speed notes: one pass over the input bytes; words are counted in an
// open-addressing hash table keyed on the word's lowercased bytes (kept in a
// flat arena), so no string is built per word occurrence — strings are made
// only for the final top 10. The table grows as distinct words grow.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const names = readdirSync("/input");
let file = "";
for (const n of names) {
  if (n.endsWith(".in")) {
    file = n;
    break;
  }
}
if (file === "") file = names[0];
const id = file.endsWith(".in") ? file.slice(0, -3) : file;

const buf = readFileSync(join("/input", file));
const n = buf.length;

// Hash table: slot holds arena offset+1 (0 = empty), plus hash, length, count.
let cap = 1 << 19;
let mask = cap - 1;
let slots = new Int32Array(cap);
let hashes = new Uint32Array(cap);
let lens = new Int32Array(cap);
let cnts = new Int32Array(cap);
let used = 0;

let arena = Buffer.alloc(1 << 20);
let arenaLen = 0;

function growTable(): void {
  const ncap = cap * 2;
  const nmask = ncap - 1;
  const nslots = new Int32Array(ncap);
  const nhashes = new Uint32Array(ncap);
  const nlens = new Int32Array(ncap);
  const ncnts = new Int32Array(ncap);
  for (let s = 0; s < cap; s++) {
    if (slots[s] !== 0) {
      let p = hashes[s] & nmask;
      while (nslots[p] !== 0) p = (p + 1) & nmask;
      nslots[p] = slots[s];
      nhashes[p] = hashes[s];
      nlens[p] = lens[s];
      ncnts[p] = cnts[s];
    }
  }
  cap = ncap;
  mask = nmask;
  slots = nslots;
  hashes = nhashes;
  lens = nlens;
  cnts = ncnts;
}

let i = 0;
while (i < n) {
  // Skip separators.
  let b = buf[i];
  while (i < n) {
    b = buf[i];
    if ((b >= 65 && b <= 90) || (b >= 97 && b <= 122)) break;
    i++;
  }
  if (i >= n) break;
  const start = i;
  // Consume the word, lowercasing A-Z in place and hashing as we go (FNV-1a).
  let h = 2166136261;
  while (i < n) {
    b = buf[i];
    if (b >= 65 && b <= 90) {
      b |= 32;
      buf[i] = b;
      h = Math.imul(h ^ b, 16777619);
      i++;
    } else if (b >= 97 && b <= 122) {
      h = Math.imul(h ^ b, 16777619);
      i++;
    } else {
      break;
    }
  }
  h >>>= 0;
  const len = i - start;
  let p = h & mask;
  for (;;) {
    const off = slots[p];
    if (off === 0) {
      // New word: copy its bytes into the arena.
      if (arenaLen + len > arena.length) {
        let nl = arena.length;
        while (arenaLen + len > nl) nl *= 2;
        const nb = Buffer.alloc(nl);
        arena.copy(nb, 0, 0, arenaLen);
        arena = nb;
      }
      buf.copy(arena, arenaLen, start, i);
      slots[p] = arenaLen + 1;
      hashes[p] = h;
      lens[p] = len;
      cnts[p] = 1;
      arenaLen += len;
      if (++used * 10 > cap * 7) growTable();
      break;
    }
    if (hashes[p] === h && lens[p] === len) {
      const o = off - 1;
      let eq = true;
      for (let k = 0; k < len; k++) {
        if (arena[o + k] !== buf[start + k]) {
          eq = false;
          break;
        }
      }
      if (eq) {
        cnts[p]++;
        break;
      }
    }
    p = (p + 1) & mask;
  }
}

// Top 10 slots, best first. "Better" = higher count, tie = word bytes ascending.
function better(a: number, b: number): boolean {
  if (cnts[a] !== cnts[b]) return cnts[a] > cnts[b];
  const la = lens[a];
  const lb = lens[b];
  const oa = slots[a] - 1;
  const ob = slots[b] - 1;
  const m = la < lb ? la : lb;
  for (let k = 0; k < m; k++) {
    const x = arena[oa + k];
    const y = arena[ob + k];
    if (x !== y) return x < y;
  }
  return la < lb;
}

const top: number[] = [];
for (let s = 0; s < cap; s++) {
  if (slots[s] === 0) continue;
  if (top.length === 10 && !better(s, top[9])) continue;
  let pos = top.length;
  while (pos > 0 && better(s, top[pos - 1])) pos--;
  top.splice(pos, 0, s);
  if (top.length > 10) top.pop();
}

let out = "";
for (const s of top) {
  const o = slots[s] - 1;
  out += arena.toString("latin1", o, o + lens[s]) + " " + cnts[s] + "\n";
}
mkdirSync("/output", { recursive: true });
writeFileSync(join("/output", id + ".out"), out);
