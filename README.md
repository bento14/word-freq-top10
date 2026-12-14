[![make.fun](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/c/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/bento14/word-freq-top10/rank.svg)](https://make.fun/c/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/bento14/word-freq-top10/reward.svg)](https://make.fun/c/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

# Fastest Top-10 Word Frequency in Node

The ten most frequent words of a text, with counts — entry for the
[make.fun bounty](https://make.fun/c/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636),
where the least CPU time among exact entries wins.

`main.ts` (Node.js 22, standard library only) reads the text from the
single `.in` file in `MAKEFUN_INPUT_DIR` (fallback `/input`) and writes
one `word count` line per answer word to the matching `.out` file in
`MAKEFUN_OUTPUT_DIR` (fallback `/output`), highest count first and
equal counts in ascending lexicographic order.

## How it works

The input is scanned once as bytes; a word is a run of `a`–`z` and
everything else is a separator.

- **Words of at most 11 letters** are packed into an exact base-27
  integer (digits 1–26, so 27^11 < 2^53) while scanning and counted in
  a custom open-addressing table keyed by that integer. No string is
  allocated and no bytes are compared for the common case, and the
  left-aligned packing orders exactly like the word itself, which
  settles ties.
- **Words of 12–32 letters** go to a second open-addressing table keyed
  by a sampled hash, with an exact byte comparison on every hash hit.
- **Longer words** are counted in a `Map` keyed by the word itself, so
  no hash collision can ever merge two different words — including
  `constructor`, 3,000-letter words sharing a 2,999-letter prefix, and
  counts past 65,535.
- **Long-word-dominated texts** (sampled average word length above 18
  letters) switch to a native regex match plus `Map`, because scanning
  every byte in JavaScript loses to the native engine there. The sample
  only chooses speed; both paths are exact for every input.
- **Selection** never sorts every distinct word: a sorted best-ten list
  rejects most entries with one count comparison against the current
  tenth place.

## Verification

Checked against a naive reference (regex match, `Map`, full sort) on
all four public examples including the 1.37 MB practice test, on edge
cases from the rules (mixed whitespace, ties at the tenth place, fewer
than ten distinct words, `constructor`, counts of 65,537 and 131,074,
3,000-letter words, 12–32-letter families), and on randomized fuzz
inputs sliced by word length and vocabulary size — 88 checks, all
matching, and byte-identical across repeated runs.
