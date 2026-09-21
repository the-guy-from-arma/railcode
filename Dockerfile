FROM ollama/ollama:latest AS ollama
FROM node:24-bookworm-slim
COPY --from=ollama /bin/ollama /usr/local/bin/ollama
COPY --from=ollama /usr/lib/ollama /usr/lib/ollama
WORKDIR /app
COPY server.mjs ./
COPY ui ./ui
COPY deploy/start.sh /app/start.sh
RUN chmod +x /app/start.sh
ENV OLLAMA_HOST=127.0.0.1:11434 OLLAMA_MODELS=/data/models MODEL=qwen3:8b OLLAMA_NUM_PARALLEL=1 OLLAMA_MAX_LOADED_MODELS=1
EXPOSE 8080
ENTRYPOINT ["/app/start.sh"]
