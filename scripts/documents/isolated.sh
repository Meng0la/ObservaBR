#!/bin/sh
set -eu
# Recebe bytes em stdin, nunca um arquivo ou URL controlado pelo usuário.
test "$#" -eq 2
exec timeout -k 3 40 docker run --rm -i --network none --read-only --cap-drop ALL \
  --security-opt no-new-privileges --pids-limit 16 --cpus 1 --memory 448m --memory-swap 448m \
  --tmpfs /tmp:rw,noexec,nosuid,size=16m --log-driver none observabr-parser:local "$1" "$2"
