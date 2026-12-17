#!/usr/bin/env bash
# Local MuJoCo bridge. It starts one allowlisted local model lazily on first use.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${PHONEBOT_LLAMA_SERVER:?Set path to the compatible llama-server executable}"
: "${PHONEBOT_PYTHON:=python3}"
test -x "$PHONEBOT_LLAMA_SERVER"
dir=.local/decision-engine
mkdir -p "$dir"
PHONEBOT_MODEL_KEY="$(openssl rand -hex 24)"
export PHONEBOT_MODEL_KEY
(umask 077; printf '%s\n' "$PHONEBOT_MODEL_KEY" > "$dir/model-key")
exec "$PHONEBOT_PYTHON" sim/video_decision.py
