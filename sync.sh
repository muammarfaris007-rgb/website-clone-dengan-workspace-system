#!/usr/bin/env bash
# Sinkron otomatis (macOS/Linux): jalankan server lokal dan ambil perubahan dari GitHub tiap 10 detik.
cd "$(dirname "$0")" || exit 1
PORT="${PORT:-8000}"
PY=python3; command -v python3 >/dev/null || PY=python
$PY -m http.server "$PORT" >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT INT TERM
echo "Ruang Tulis berjalan di http://localhost:$PORT"
echo "Perubahan dari GitHub diambil tiap 10 detik; browser memuat ulang sendiri. Tekan Ctrl+C untuk berhenti."
while true; do
  OLD=$(git rev-parse HEAD)
  if git pull --ff-only -q origin main 2>/tmp/ruangtulis-sync.err; then
    NEW=$(git rev-parse HEAD)
    [ "$OLD" != "$NEW" ] && echo "$(date +%H:%M:%S) diperbarui: $(git log --oneline -1)"
  else
    echo "$(date +%H:%M:%S) gagal mengambil perubahan:"; cat /tmp/ruangtulis-sync.err
  fi
  sleep 10
done
