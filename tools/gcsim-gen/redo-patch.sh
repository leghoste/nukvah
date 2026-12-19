#!/bin/bash
# Rewrites tools/gcsim-patches/<patch> from the edits in .cache/gcsim, whose HEAD must be cc50429 + the patches before it
# committed as one local commit (see docs/GCSIM-ANASTASYA-DANICA.md), then rebuilds the wasm.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
P="$ROOT/tools/gcsim-patches/${1:-0013-anastasya-danica.patch}"
cd "$ROOT/.cache/gcsim"
GOTOOLCHAIN=go1.27.0 gofmt -l internal/characters | xargs -r GOTOOLCHAIN=go1.27.0 gofmt -w
git add -A
git diff --cached HEAD > "$P"
git reset -q
(cd cmd/wasm && GOOS=js GOARCH=wasm GOTOOLCHAIN=go1.27.0 go build -trimpath -o "$ROOT/web/public/gcsim/main.wasm" .)
gzip -9 -f "$ROOT/web/public/gcsim/main.wasm"
echo "patch $(wc -l < "$P") lines; wasm rebuilt"
