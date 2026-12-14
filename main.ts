// Top-10 word frequency, least-CPU oriented.
//
// Words are runs of a-z; everything else is a separator. The input is
// scanned once as bytes. A word of at most 11 letters is packed into an
// exact base-27 integer (digits 1..26, so 27^11 < 2^53) and counted in a
// custom open-addressing table keyed by that integer: no string is
// allocated and no bytes are compared for the common case. Words of
// 12..32 letters go to a second open-addressing table keyed by a sampled
// hash with an exact byte comparison on a hash hit. Longer words are
// counted in a Map keyed by the word itself, so hash collisions of any
// kind can never merge two different words.
//
// The answer is selected without sorting every distinct word: entries
// are kept in a sorted best-ten list, and once it is full most entries
// are rejected by a single count comparison against the current tenth.
// Ties break by ascending lexicographic order; for packed words that is
// the numeric order of the left-aligned packing (letters as base-27
// digits, zero padding after the last letter, so a word that begins
// another comes first).
//
// One shape defeats the byte scan: a text dominated by very long words,
// where scanning every byte in JavaScript costs more than the native
// regex engine. Three sampled chunks estimate the average word length;
// above 18 letters the words are taken with a native match and counted
// in a Map instead. Both paths are exact for every input, so the sample
// only chooses speed, never the answer.
const { readdirSync, readFileSync, writeFileSync } = require('node:fs');

const POW27 = [1, 27, 729, 19683, 531441, 14348907, 387420489, 10460353203,
  282429536481, 7625597484987, 205891132094649, 5559060566555523];

function decodePacked(v, len) {
  const ch = new Array(len);
  for (let i = len - 1; i >= 0; i--) {
    const d = v % 27;
    ch[i] = String.fromCharCode(96 + d);
    v = (v - d) / 27;
  }
  return ch.join('');
}

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const names = readdirSync(inDir);
let name = names[0];
for (let i = 0; i < names.length; i++) {
  if (names[i].endsWith('.in')) { name = names[i]; break; }
}
const buf = readFileSync(inDir + '/' + name);
const n = buf.length;

function sampledAvgLen() {
  const chunk = 8192;
  let letters = 0;
  let words = 0;
  const starts = [0, Math.max(0, (n >> 1) - chunk / 2),
    Math.max(0, n - chunk)];
  for (let s = 0; s < starts.length; s++) {
    const end = Math.min(n, starts[s] + chunk);
    let inWord = false;
    for (let i = starts[s]; i < end; i++) {
      const c = buf[i];
      if (c >= 97 && c <= 122) {
        letters++;
        if (!inWord) { words++; inWord = true; }
      } else {
        inWord = false;
      }
    }
  }
  return words ? letters / words : 0;
}

function solveLongDominated() {
  const parts = buf.toString('latin1').match(/[a-z]+/g) || [];
  const map = new Map();
  for (let i = 0; i < parts.length; i++) {
    const w = parts[i];
    map.set(w, (map.get(w) || 0) + 1);
  }
  const best = [];
  for (const [w, c] of map) {
    if (best.length === 10) {
      const worst = best[9];
      if (c < worst[1] || (c === worst[1] && w >= worst[0])) continue;
    }
    let pos = best.length;
    while (pos > 0) {
      const e = best[pos - 1];
      if (e[1] > c || (e[1] === c && e[0] < w)) break;
      pos--;
    }
    best.splice(pos, 0, [w, c]);
    if (best.length > 10) best.length = 10;
  }
  let out = '';
  for (const e of best) out += e[0] + ' ' + e[1] + '\n';
  return out;
}

let out;
if (n > 200000 && sampledAvgLen() > 18) {
  out = solveLongDominated();
} else {

// Packed-word table (length <= 11).
let cap = 1024;
while (cap < 131072 && cap * 6 < n) cap <<= 1;
let mask = cap - 1;
let keys = new Float64Array(cap);
let cnts = new Int32Array(cap);
let lens = new Uint8Array(cap);
let occ = new Int32Array(cap);
let distinct = 0;

// Medium-word table (length 12..32), allocated lazily.
let lcap = 0;
let lmask = 0;
let ldistinct = 0;
let loffs, llens, lcnts, lhash, locc;

// Long words (length > 32).
const longMap = new Map();

let i = 0;
while (i < n) {
  let c = buf[i];
  if (c < 97 || c > 122) { i++; continue; }
  const start = i;
  let v = 0;
  let len = 0;
  while (i < n && len < 11) {
    c = buf[i];
    if (c < 97 || c > 122) break;
    v = v * 27 + (c - 96);
    len++;
    i++;
  }
  if (len === 11 && i < n) {
    c = buf[i];
    if (c >= 97 && c <= 122) {
      i++;
      while (i < n) {
        c = buf[i];
        if (c < 97 || c > 122) break;
        i++;
      }
    }
  }
  len = i - start;
  if (len <= 11) {
    let idx = Math.imul((v | 0) ^ ((v * 2.3283064365386963e-10) | 0),
      2654435761) & mask;
    while (true) {
      const k = keys[idx];
      if (k === 0) {
        keys[idx] = v;
        cnts[idx] = 1;
        lens[idx] = len;
        occ[distinct++] = idx;
        break;
      }
      if (k === v) { cnts[idx]++; break; }
      idx = (idx + 1) & mask;
    }
    if (distinct > cap * 0.7) {
      const ok = keys, oc = cnts, ol = lens, oo = occ;
      cap <<= 1;
      mask = cap - 1;
      keys = new Float64Array(cap);
      cnts = new Int32Array(cap);
      lens = new Uint8Array(cap);
      occ = new Int32Array(cap);
      for (let j = 0; j < distinct; j++) {
        const oj = oo[j];
        const kv = ok[oj];
        let id2 = Math.imul((kv | 0) ^ ((kv * 2.3283064365386963e-10) | 0),
          2654435761) & mask;
        while (keys[id2] !== 0) id2 = (id2 + 1) & mask;
        keys[id2] = kv;
        cnts[id2] = oc[oj];
        lens[id2] = ol[oj];
        occ[j] = id2;
      }
    }
  } else if (len <= 32) {
    if (lcap === 0) {
      lcap = 1024;
      lmask = lcap - 1;
      loffs = new Int32Array(lcap);
      llens = new Int32Array(lcap);
      lcnts = new Int32Array(lcap);
      lhash = new Uint32Array(lcap);
      locc = new Int32Array(lcap);
    }
    let h = len;
    h = Math.imul(h ^ buf[start], 2654435761);
    h = Math.imul(h ^ buf[start + 1], 2654435761);
    h = Math.imul(h ^ buf[start + 2], 2654435761);
    h = Math.imul(h ^ buf[start + (len >> 2)], 2654435761);
    h = Math.imul(h ^ buf[start + (len >> 1)], 2654435761);
    h = Math.imul(h ^ buf[start + ((len * 3) >> 2)], 2654435761);
    h = Math.imul(h ^ buf[i - 3], 2654435761);
    h = Math.imul(h ^ buf[i - 2], 2654435761);
    h = Math.imul(h ^ buf[i - 1], 2654435761);
    const hu = h >>> 0;
    let idx = hu & lmask;
    while (true) {
      if (lcnts[idx] === 0) {
        loffs[idx] = start;
        llens[idx] = len;
        lcnts[idx] = 1;
        lhash[idx] = hu;
        locc[ldistinct++] = idx;
        break;
      }
      if (lhash[idx] === hu && llens[idx] === len &&
          buf.compare(buf, loffs[idx], loffs[idx] + len, start, i) === 0) {
        lcnts[idx]++;
        break;
      }
      idx = (idx + 1) & lmask;
    }
    if (ldistinct > lcap * 0.7) {
      const oo = loffs, ol = llens, oc = lcnts, oh = lhash, oc2 = locc;
      lcap <<= 1;
      lmask = lcap - 1;
      loffs = new Int32Array(lcap);
      llens = new Int32Array(lcap);
      lcnts = new Int32Array(lcap);
      lhash = new Uint32Array(lcap);
      locc = new Int32Array(lcap);
      for (let j = 0; j < ldistinct; j++) {
        const oj = oc2[j];
        let id2 = oh[oj] & lmask;
        while (lcnts[id2] !== 0) id2 = (id2 + 1) & lmask;
        loffs[id2] = oo[oj];
        llens[id2] = ol[oj];
        lcnts[id2] = oc[oj];
        lhash[id2] = oh[oj];
        locc[j] = id2;
      }
    }
  } else {
    const w = buf.toString('latin1', start, i);
    longMap.set(w, (longMap.get(w) || 0) + 1);
  }
}

// Best ten, sorted by count descending then word ascending. An entry is
// [count, leftAlignedKeyOrNull, wordOrNull, packedKey, length].
const best = [];
let worstCnt = -1;
let worstLeft = Infinity;
let worstWord = null;
function refreshWorst() {
  if (best.length === 10) {
    const w = best[9];
    worstCnt = w[0];
    worstLeft = w[1];
    worstWord = w[2];
  } else {
    worstCnt = -1;
    worstLeft = Infinity;
    worstWord = null;
  }
}
function consider(cnt, left, word, v, len) {
  const entry = [cnt, left, word, v, len];
  let pos = best.length;
  while (pos > 0) {
    const e = best[pos - 1];
    if (e[0] > cnt) break;
    if (e[0] === cnt) {
      if (left !== null && e[1] !== null) {
        if (e[1] < left) break;
      } else {
        const ws = word !== null ? word : decodePacked(v, len);
        const es = e[2] !== null ? e[2] : decodePacked(e[3], e[4]);
        if (es < ws) break;
      }
    }
    pos--;
  }
  best.splice(pos, 0, entry);
  if (best.length > 10) best.length = 10;
  refreshWorst();
}
for (let j = 0; j < distinct; j++) {
  const idx = occ[j];
  const cnt = cnts[idx];
  if (cnt < worstCnt) continue;
  const k = keys[idx];
  const left = k * POW27[11 - lens[idx]];
  if (cnt === worstCnt && worstLeft !== null && left >= worstLeft) continue;
  if (cnt === worstCnt && worstLeft === null &&
      decodePacked(k, lens[idx]) >= worstWord) continue;
  consider(cnt, left, null, k, lens[idx]);
}
for (let j = 0; j < ldistinct; j++) {
  const idx = locc[j];
  const c = lcnts[idx];
  if (c < worstCnt) continue;
  const w = buf.toString('latin1', loffs[idx], loffs[idx] + llens[idx]);
  if (c === worstCnt) {
    const bw = worstWord !== null ? worstWord
      : decodePacked(best[9][3], best[9][4]);
    if (w >= bw) continue;
  }
  consider(c, null, w, 0, llens[idx]);
}
for (const [w, c] of longMap) {
  if (c < worstCnt) continue;
  if (c === worstCnt) {
    const bw = worstWord !== null ? worstWord
      : decodePacked(best[9][3], best[9][4]);
    if (w >= bw) continue;
  }
  consider(c, null, w, 0, w.length);
}
out = '';
for (const e of best) {
  out += (e[2] !== null ? e[2] : decodePacked(e[3], e[4])) + ' ' + e[0] + '\n';
}
}
const id = name.endsWith('.in') ? name.slice(0, -3) : name;
writeFileSync(outDir + '/' + id + '.out', out);
