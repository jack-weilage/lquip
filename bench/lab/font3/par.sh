#!/bin/bash
# runs each line of stdin as a shell command, 4 at a time
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1
xargs -d '\n' -P "${P:-4}" -I{} bash -c '{}'
