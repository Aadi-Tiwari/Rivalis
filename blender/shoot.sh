#!/bin/sh
# Renders shots in three processes at once. sh shoot.sh OUT_DIR [--small] shot ...
OUT=$1; shift; FLAG=""; [ "$1" = "--small" ] && { FLAG="--small"; shift; }
cd "$(dirname "$0")"
for lane in 0 1 2; do
  mine=$(i=0; for s in "$@"; do [ $((i % 3)) = $lane ] && printf '%s ' "$s"; i=$((i + 1)); done)
  [ -n "$mine" ] && ./.venv/Scripts/python.exe filmset.py -- "$OUT" $mine $FLAG 2>&1 | grep -E "^SHOT|Error|error|line " &
done
wait
