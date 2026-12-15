'use strict';
// Fastest nested-JSON flattener: path-trie column interning with per-node
// key-shape templates, flat sparse cell storage, hybrid sparse-gap / dense
// CSV emission, and a uniform-schema fast path. Original implementation.
const fs = require('node:fs');
const NEEDS_QUOTE = /[",\r\n]/;
const QUOTE = /"/g;
const CMP = (a, b) => a - b;

function quoteStr(s) {
  return NEEDS_QUOTE.test(s) ? '"' + s.replace(QUOTE, '""') + '"' : s;
}
function quoteArr(v) {
  const s = JSON.stringify(v);
  return s.indexOf(',') < 0 && s.indexOf('"') < 0
    ? s
    : '"' + s.replace(QUOTE, '""') + '"';
}

function solve(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  let rows = JSON.parse(text);
  if (!Array.isArray(rows)) rows = [rows];
  const R = rows.length;
  const cols = [];       // column id -> dotted path
  const cellC = [];      // flat cells: column id per cell
  const cellV = [];      // flat cells: pre-quoted CSV text per cell
  const starts = new Array(R + 1);
  // Canonical trie nodes keyed by full dotted path, so a literal dotted key
  // ({"a.b":1}) and a nested path ({"a":{"b":2}}) merge into one column,
  // last value in the row winning. Registry is consulted only when a node
  // is first created, never per cell.
  const registry = Object.create(null);
  const root = { c: Object.create(null), p: null, col: -1, tk: null, tc: null };

  function walk(o, n) {
    const ks = Object.keys(o);
    let tc = n.tc;
    let ok = tc !== null && ks.length === n.tk.length;
    if (ok) {
      const tk = n.tk;
      for (let i = 0; i < ks.length; i++) {
        if (ks[i] !== tk[i]) { ok = false; break; }
      }
    }
    if (!ok) {
      tc = new Array(ks.length);
      for (let i = 0; i < ks.length; i++) {
        const k = ks[i];
        let ch = n.c[k];
        if (ch === undefined) {
          const p = n.p === null ? k : n.p + '.' + k;
          ch = registry[p];
          if (ch === undefined) {
            ch = { c: Object.create(null), p, col: -1, tk: null, tc: null };
            registry[p] = ch;
          }
          n.c[k] = ch;
        }
        tc[i] = ch;
      }
      n.tk = ks;
      n.tc = tc;
    }
    for (let i = 0; i < ks.length; i++) {
      const v = o[ks[i]];
      const ch = tc[i];
      if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
        walk(v, ch);
      } else {
        if (ch.col < 0) { ch.col = cols.length; cols.push(ch.p); }
        cellC.push(ch.col);
        cellV.push(
          v === null ? ''
            : typeof v === 'string' ? quoteStr(v)
            : typeof v === 'object' ? quoteArr(v)
            : '' + v
        );
      }
    }
  }

  for (let r = 0; r < R; r++) {
    starts[r] = cellC.length;
    const row = rows[r];
    if (row !== null && typeof row === 'object' && !Array.isArray(row)) {
      walk(row, root);
    }
  }
  starts[R] = cellC.length;

  const C = cols.length;
  const ids = new Array(C);
  for (let i = 0; i < C; i++) ids[i] = i;
  ids.sort((a, b) => (cols[a] < cols[b] ? -1 : cols[a] > cols[b] ? 1 : 0));
  const rank = new Int32Array(C);
  const head = new Array(C);
  for (let i = 0; i < C; i++) { rank[ids[i]] = i; head[i] = quoteStr(cols[ids[i]]); }
  // Resolve every cell's output rank once, so emission never pays the
  // rank[cellC[i]] double lookup per cell.
  const cellR = new Int32Array(cellC.length);
  for (let i = 0; i < cellC.length; i++) cellR[i] = rank[cellC[i]];
  const parts = [head.join(','), '\n'];

  if (C === 0) {
    if (R > 0) parts.push('\n'.repeat(R));
    return parts.join('');
  }

  // Uniform-schema fast path: every row carries the same columns in the
  // same traversal order (the common generated-data shape). One permutation
  // then serves all rows; no per-row sort or scratch placement.
  let uniform = R > 0 && starts[1] - starts[0] === C;
  if (uniform) {
    outer: for (let r = 1; r < R; r++) {
      const s = starts[r];
      if (starts[r + 1] - s !== C) { uniform = false; break; }
      for (let i = 0; i < C; i++) {
        if (cellC[s + i] !== cellC[i]) { uniform = false; break outer; }
      }
    }
  }
  if (uniform) {
    const ord = new Array(C);
    for (let i = 0; i < C; i++) ord[i] = i;
    ord.sort((a, b) => cellR[a] - cellR[b]);
    for (let r = 0; r < R; r++) {
      const s = starts[r];
      for (let j = 0; j < C; j++) {
        if (j > 0) parts.push(',');
        const v = cellV[s + ord[j]];
        if (v) parts.push(v);
      }
      parts.push('\n');
    }
    return parts.join('');
  }

  // General path. Dense rows place cells into a scratch row by rank
  // (duplicate dotted keys overwrite, last wins); sparse rows sort only
  // their touched ranks and emit comma runs for the gaps, so emission cost
  // tracks cells + output runs rather than rows x columns.
  const scratch = new Array(C);
  const stamp = new Int32Array(C);
  const touched = [];
  const commas = ','.repeat(C);
  let token = 0;
  for (let r = 0; r < R; r++) {
    const s = starts[r];
    const e = starts[r + 1];
    const k = e - s;
    if (k * 2 >= C) {
      for (let i = s; i < e; i++) scratch[cellR[i]] = cellV[i];
      for (let c = 0; c < C; c++) {
        if (c > 0) parts.push(',');
        const v = scratch[c];
        if (v) parts.push(v);
        scratch[c] = undefined;
      }
    } else if (k === 0) {
      if (C > 1) parts.push(commas.slice(0, C - 1));
    } else {
      token++;
      touched.length = 0;
      for (let i = s; i < e; i++) {
        const rk = cellR[i];
        if (stamp[rk] !== token) { stamp[rk] = token; touched.push(rk); }
        scratch[rk] = cellV[i];
      }
      touched.sort(CMP);
      let prev = -1;
      for (let i = 0; i < touched.length; i++) {
        const rk = touched[i];
        const gap = prev < 0 ? rk : rk - prev;
        if (gap > 0) parts.push(commas.slice(0, gap));
        const v = scratch[rk];
        if (v) parts.push(v);
        scratch[rk] = undefined;
        prev = rk;
      }
      const tail = C - 1 - prev;
      if (tail > 0) parts.push(commas.slice(0, tail));
    }
    parts.push('\n');
  }
  return parts.join('');
}

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const all = fs.readdirSync(inDir);
let names = all.filter((n) => n.endsWith('.in'));
if (names.length === 0) names = all;
for (const name of names) {
  const out = name.endsWith('.in') ? name.slice(0, -3) + '.out' : name + '.out';
  fs.writeFileSync(outDir + '/' + out, solve(fs.readFileSync(inDir + '/' + name, 'utf8')));
}
process.exit(0);
