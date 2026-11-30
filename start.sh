#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [ -f .env ]; then
  set -a
  source .env
  set +a
fi
export PYTHONPATH="$(pwd)"
exec "$(pwd)/.venv/bin/uvicorn" backend.main:app --host "${TLAB_HOST:-0.0.0.0}" --port "${TLAB_PORT:-8000}"
