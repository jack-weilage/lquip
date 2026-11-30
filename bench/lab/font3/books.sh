#!/bin/bash
# Trains the codebooks behind the lab-font3-* methods (about 4 minutes each on one core; results in cache/books/).
# Needs the training thumbnails (fetch-train.sh) and the exported targets (bun export-targets.mjs).
cd "$(dirname "$0")"
./par.sh <<'JOBS'
python3 train.py b22-s10-c3g4 '{"bw":2,"bh":2,"lay":{"kind":"blur","sigma":1.0},"loss":{"cw":3,"grad":4}}'
python3 train.py b32-s12-c4g2 '{"bw":3,"bh":2,"lay":{"kind":"blur","sigma":1.2},"loss":{"cw":4,"grad":2}}'
python3 train.py b32-s085-c2g8 '{"bw":3,"bh":2,"lay":{"kind":"blur","sigma":0.85},"loss":{"cw":2,"grad":8}}'
python3 train.py nl11-c3g0 '{"bw":1,"bh":1,"lay":{"kind":"nodes","rampk":"linear"},"loss":{"cw":3,"grad":0}}'
python3 train.py nl21-c3g1 '{"bw":2,"bh":1,"lay":{"kind":"nodes","rampk":"linear"},"loss":{"cw":3,"grad":1}}'
JOBS
# Freeze them into decoders and encode both image sets (writes methods/*.json), then the harness method files.
R='"refine":{"cw":2,"grad":1}'
for n in 4 6 12 24; do
	python3 build.py s22-n$n "{\"book\":\"b22-s10-c3g4\",\"N\":$n,$R}" s32-n$n "{\"book\":\"b32-s12-c4g2\",\"N\":$n,$R}"
done
for n in 6 12 24; do python3 build.py g11-n$n "{\"book\":\"nl11-c3g0\",\"N\":$n,\"P\":0,$R}"; done
python3 build.py g21-n12 "{\"book\":\"nl21-c3g1\",\"N\":12,$R}" g21-n24 "{\"book\":\"nl21-c3g1\",\"N\":24,$R}" t32-n24 "{\"book\":\"b32-s085-c2g8\",\"N\":24,$R}"
bun method.mjs $(ls methods | sed 's/.json//')
