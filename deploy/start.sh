#!/bin/sh
set -eu
ollama serve &
OLLAMA_PID=$!
trap 'kill "$OLLAMA_PID" "${SERVER_PID:-}" 2>/dev/null || true' INT TERM EXIT
node /app/server.mjs &
SERVER_PID=$!
until ollama list >/dev/null 2>&1; do sleep 1; done
ollama pull "$MODEL" || echo 'Initial model download failed; retry from Models in the app.'
wait "$SERVER_PID"
