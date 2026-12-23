#!/bin/sh
set -eu
test "$#" -eq 1
exec timeout -k 3 45 docker run --rm -i --network none --read-only --cap-drop ALL \
  --security-opt no-new-privileges --pids-limit 48 --cpus 1 --memory 768m --memory-swap 768m \
  --tmpfs /tmp:rw,noexec,nosuid,nodev,size=16m --log-driver none observabr-ocr:local "$1"
