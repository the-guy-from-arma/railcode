FROM ollama/ollama:latest AS ollama
FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl python3 python3-venv libgomp1 tini && rm -rf /var/lib/apt/lists/* \
    && python3 -m venv /opt/huggingface && /opt/huggingface/bin/pip install --no-cache-dir 'huggingface_hub[hf_xet]' 'pypdf==6.18.0' 'Pillow==12.3.0'
COPY --from=ollama /bin/ollama /usr/local/bin/ollama
COPY --from=ollama /usr/lib/ollama /usr/local/lib/ollama
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY chat-modes.mjs auto-router.mjs model-inventory.mjs provider-stream.mjs auto-chat.mjs profile.mjs identity.mjs agent-context.mjs agent-plan.mjs agent-research.mjs agent-compare.mjs agent-runtime.mjs agent-store.mjs agent-service.mjs mcp-client.mjs guest.mjs chat-runs.mjs server.mjs models.mjs accounts.mjs inference.mjs admin-store.mjs admin-api.mjs operations-store.mjs railway-monitor.mjs usage-meter.mjs voice-gateway.mjs model-budget.mjs ./
COPY media-publication.mjs ./
COPY files.mjs file-store.mjs file-extract.mjs ./
COPY memory.mjs memory-store.mjs workspace-library.mjs developer-access.mjs ./
COPY live-research.mjs model-research.mjs knowledge-client.mjs knowledge-relevance.mjs ./
COPY code-gateway.mjs code-protocol.mjs code-releases.mjs ./
COPY connection-network.mjs connection-store.mjs connections-api.mjs personal-mcp.mjs connection-validation.mjs ./
COPY deploy/extract-file.py /app/deploy/extract-file.py
ENV FILE_PYTHON=/opt/huggingface/bin/python
COPY ui ./ui
COPY deploy/start.sh /app/start.sh
COPY deploy/hf-import.py /app/deploy/hf-import.py
COPY deploy/preload.mjs /app/deploy/preload.mjs
RUN chmod +x /app/start.sh
ENV OLLAMA_HOST=127.0.0.1:11434 OLLAMA_MODELS=/data/models MODEL=qwen3:4b OLLAMA_NUM_PARALLEL=1 OLLAMA_MAX_LOADED_MODELS=1 HF_HOME=/data/huggingface PATH=/opt/huggingface/bin:$PATH
EXPOSE 8080
ENTRYPOINT ["/usr/bin/tini", "--", "/app/start.sh"]

COPY knowledge/catalog.json ./knowledge/catalog.json

COPY legal-models.mjs model-presentation.mjs ./
