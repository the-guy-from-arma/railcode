#!/bin/sh
set -eu
ollama serve &
OLLAMA_PID=$!
trap 'kill "$OLLAMA_PID"; exit' INT TERM EXIT
node /app/server.mjs &
SERVER_PID=$!
until ollama list >/dev/null 2>&1; do sleep 1; done
ollama pull "$MODEL"
wait "$SERVER_PID"
