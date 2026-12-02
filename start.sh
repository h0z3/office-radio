#!/usr/bin/env sh
# Start office-radio on macOS / Linux and open the player page.
cd "$(dirname "$0")" || exit 1
PATH="$(pwd)/bin:$PATH"
export PATH
PORT="${PORT:-3240}"
(
  sleep 2
  if command -v open >/dev/null 2>&1; then open "http://localhost:$PORT/player"
  elif command -v xdg-open >/dev/null 2>&1; then xdg-open "http://localhost:$PORT/player" >/dev/null 2>&1
  fi
) &
exec node server.js
