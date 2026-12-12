#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

echo "=================================================="
echo "  Estudio Local de Assets y Animaciones 3D"
echo "=================================================="

if [ ! -d "node_modules" ]; then
  echo "Instalando dependencias por primera vez..."
  npm install
fi

VITE_PID=""
cleanup() {
  echo ""
  echo "Deteniendo Estudio 3D..."
  if [ -n "$VITE_PID" ] && kill -0 "$VITE_PID" 2>/dev/null; then
    kill "$VITE_PID" 2>/dev/null || true
    wait "$VITE_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

npm run dev -- --port 5173 &
VITE_PID=$!

sleep 3
URL="http://localhost:5173"
if command -v open >/dev/null 2>&1; then
  open "$URL"
elif command -v xdg-open >/dev/null 2>&1; then
  xdg-open "$URL"
else
  echo "Abre manualmente: $URL"
fi

wait "$VITE_PID"
