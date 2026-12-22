#!/bin/bash
set -u
export PATH=/workspace/work/node/node-v22.14.0-linux-x64/bin:$PATH
cd "$(dirname "$0")/.." || exit 1
PORT=${PORT:-$((8143 + RANDOM % 400))}
mkdir -p test-out /workspace/tmp/cx-e2e
export TMPDIR=/workspace/tmp/cx-e2e
PORT="$PORT" node tests/dev-server.mjs > test-out/dev-server.log 2>&1 &
SRV=$!
trap 'kill $SRV 2>/dev/null' EXIT
READY=0
for _ in $(seq 1 60); do
  if curl -sf -o /dev/null "http://127.0.0.1:${PORT}/"; then READY=1; break; fi
  sleep 0.25
done
if [ "$READY" != "1" ]; then
  echo "dev server did not start on port ${PORT}" >&2
  cat test-out/dev-server.log >&2
  kill $SRV 2>/dev/null
  exit 1
fi
echo "dev server ready on ${PORT}"
LD_LIBRARY_PATH=/workspace/work/debs/libs/usr/lib/x86_64-linux-gnu:/workspace/.local/lib/python3.12/site-packages/nvidia/cuda_runtime/lib \
  CSSXRAY_CHROME="${CSSXRAY_CHROME:-$HOME/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome}" \
  BASE_URL="http://127.0.0.1:${PORT}" python3 -u "$@"
CODE=$?
kill $SRV 2>/dev/null
exit $CODE
