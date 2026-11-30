#!/bin/bash
# The eleven tchigh methods that were not on the audit list, same procedure as rerun.sh.
cd /home/user/lquip
V=bench/lab/verify/tchigh-report
: > $V/rerun-rest-corpus.out; : > $V/rerun-rest-holdout.out
for m in s103-n8x6 s129-n9x6 s129-n12x8 s149-n10x7 f199-n10x7 f265-n10x7 f318-n12x8 s103-n8x6-blobs pcm222-n12x8-q4 s129-n10x7-cols s129-n10x7-poly; do
  bun bench/run.mjs lab-tchigh-$m 2>&1 | grep -E "dE|rror" >> $V/rerun-rest-corpus.out
  case $m in *-cols|*-poly) ;; *) bun bench/run.mjs lab-tchigh-$m --corpus holdout 2>&1 | grep -E "dE|rror" >> $V/rerun-rest-holdout.out;; esac
done
echo done >> $V/rerun-rest-holdout.out
