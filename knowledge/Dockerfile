FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv ca-certificates tini && rm -rf /var/lib/apt/lists/* \
 && python3 -m venv /opt/knowledge && /opt/knowledge/bin/pip install --no-cache-dir 'defusedxml==0.7.1' 'libzim==3.7.0'
WORKDIR /app
COPY knowledge ./knowledge
COPY connection-network.mjs ./
ENV KNOWLEDGE_DIR=/data/knowledge KNOWLEDGE_PYTHON=/opt/knowledge/bin/python
EXPOSE 8080
ENTRYPOINT ["/usr/bin/tini", "--", "node", "knowledge/server.mjs"]
