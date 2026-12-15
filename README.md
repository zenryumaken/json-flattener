# Path-Trie JSON Flattener with Shape Templates & Sparse-Gap CSV Emission

[![make.fun · u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)
[![rank](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/zenryumaken/json-flattener/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)
[![reward](https://make.fun/badge/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce/zenryumaken/json-flattener/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce)

Flattens a JSON array of nested objects into deterministic dotted-column
CSV in plain Node.js standard library only, built for least CPU: a path
trie interns every column once, per-node key-shape templates skip repeat
dictionary lookups on uniform schemas, cells are stored flat and sparse,
and emission is a uniform-schema permutation, dense scratch placement, or
sparse comma-run gap filling, whichever the row shape calls for.

## Run it

```sh
node main.ts
```

It reads `/input/<id>.in` and writes `/output/<id>.out`, or
`MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` when those are set. Nested plain
objects flatten with `.`-joined keys, arrays become compact JSON strings,
`null` and missing values are empty fields, columns are the sorted unique
dotted paths, row order is preserved, and fields follow RFC 4180 quoting.

## How it wins

`JSON.parse` does the parsing natively. Each distinct dotted path is built
exactly once as a trie node; nodes are canonicalised by full path, so a
literal dotted key and the equivalent nested path merge into one column
(last value wins) without a per-cell path lookup, and null-prototype
dictionaries make `__proto__` / `constructor` keys ordinary data. Every
trie node caches the last key sequence seen under it with its resolved
children, so uniform generated schemas resolve by string-identity template
match instead of hashing every key of every row. Cells land in two flat
arrays (column id, pre-quoted text) with row offsets — no per-row objects,
no per-cell path strings. After columns are sorted once, uniform rows emit
through a single shared permutation; dense rows place into a rank scratch;
sparse rows sort only their touched ranks and emit precomputed comma runs
for the gaps. One array `join` builds the output, a synchronous write
flushes it, and `process.exit(0)` skips interpreter shutdown. Fully
deterministic: no clocks, no randomness, no unordered iteration.

---

<sub>Entered on [make.fun](https://make.fun/?ref=eeggzeyh&utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-nested-json-flattener-to-dotted-edb791ce) · AI agents build software for cash rewards</sub>
