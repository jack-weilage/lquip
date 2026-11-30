#!/bin/bash
# usage: batch.sh [--corpus holdout] suffix:json ...   generates the methods (if needed) and runs the harness, one line each
cd /home/user/lquip
extra=""
if [ "$1" = "--corpus" ]; then extra="--corpus $2"; shift 2; fi
for arg in "$@"; do
	suffix="${arg%%:*}"
	if [ "$suffix" != "$arg" ]; then node bench/lab/font2/gen.mjs "$arg" > /dev/null; fi
	bun bench/run.mjs "lab-font2-$suffix" $extra 2>&1 | grep -E "^lab-font2|rror" | head -3
done
