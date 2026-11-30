#!/bin/bash
# Fetches the training thumbnails (Lorem Picsum ids 0..1084 at 96x64; about 990 exist) into bench/lab/codec/train
# and moves the ones that are corpus photographs out of the way. The folder is git-ignored.
cd "$(dirname "$0")/../codec" && mkdir -p train trainp && cd train
seq 0 1084 | xargs -P 12 -I{} sh -c 'f=$(printf "%04d" {}).jpg; [ -s $f ] || curl -sS -L -m 40 --retry 2 -f -o $f "https://picsum.photos/id/{}/96/64" 2>/dev/null || rm -f $f'
cd ../../../.. && bun bench/lab/codec/e00-dedupe.mjs | tail -2
