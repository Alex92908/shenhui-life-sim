#!/bin/bash
# Run from the project root. Each retry uses the same car, collider and floor.
set -eu
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
runner=standalone/node_modules/.bin/tsx
unset TURN TURN_OUT SPEED LOOK ONLY
pids=()
for shard in 0 1 2 3; do
  "$runner" scripts/drive_tunnels.mts "$shard" 4 static >"$dir/base-$shard" &
  pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid"; done
ONLY=$(python3 - "$dir"/base-* <<'PY'
import json,sys
print(','.join(str(r['id']) for name in sys.argv[1:] for line in open(name)
               if (r:=json.loads(line))['result']!='pass'))
PY
)
export ONLY
if [ -n "$ONLY" ]; then
  for look in 4 5; do
    SPEED=4 LOOK=$look "$runner" scripts/drive_tunnels.mts 0 1 static >"$dir/slow-$look"
  done
  for look in 5 8; do
    SPEED=2.75 TURN=1 TURN_OUT=3 LOOK=$look "$runner" scripts/drive_tunnels.mts 0 1 static >"$dir/turn-$look"
  done
fi
python3 scripts/report_tunnel_drives.py "$dir"/*
