#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "Starting GetMeAJob Backend (FastAPI on :8000)..."
(
  cd "$ROOT_DIR/backend"
  exec "$ROOT_DIR/.venv/bin/uvicorn" app.main:app --host 127.0.0.1 --port 8000
) &
BACKEND_PID=$!

echo "Starting GetMeAJob Frontend (Vite on :5173)..."
(
  cd "$ROOT_DIR/frontend"
  exec npm run dev
) &
FRONTEND_PID=$!

trap 'kill "$BACKEND_PID" "$FRONTEND_PID" 2>/dev/null || true' EXIT

echo "GetMeAJob is live at http://localhost:5173 (API docs: http://127.0.0.1:8000/docs)"
wait
