#!/bin/bash
# Re-run the ten listed tchigh methods in the harness (corpus, then holdout). Encodes come from the lab's disk cache;
# nocache.mjs re-encodes a subset without it.
cd /home/user/lquip
V=bench/lab/verify/tchigh-report
: > $V/rerun-corpus.out; : > $V/rerun-holdout.out
for m in s96-n8x6 s103-n10x7 s129-n10x7 s149-n12x8 s149-n12x8-blobs f199-n12x8 f265-n12x8 pcm126-n8x6-q4 pcm170-n10x7-q4 pcm211-n10x7-q6; do
  bun bench/run.mjs lab-tchigh-$m 2>&1 | grep -E "dE|rror" >> $V/rerun-corpus.out
  bun bench/run.mjs lab-tchigh-$m --corpus holdout 2>&1 | grep -E "dE|rror" >> $V/rerun-holdout.out
done
echo done >> $V/rerun-holdout.out
