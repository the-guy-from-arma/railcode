FROM debian:bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates cmake build-essential && rm -rf /var/lib/apt/lists/*
ARG LLAMA_REVISION=c550d2f60bde72df19fcef1fef627895095b8ba8
RUN git init /src && cd /src && git remote add origin https://github.com/ggml-org/llama.cpp.git && git fetch --depth 1 origin ${LLAMA_REVISION} && git checkout --detach FETCH_HEAD
RUN cmake -S /src -B /build -DCMAKE_BUILD_TYPE=Release -DGGML_RPC=ON -DGGML_NATIVE=OFF -DGGML_OPENMP=OFF -DLLAMA_CURL=OFF -DLLAMA_OPENSSL=OFF -DLLAMA_BUILD_TESTS=OFF -DBUILD_SHARED_LIBS=OFF && cmake --build /build --target llama-server ggml-rpc-server -j 2
FROM python:3.13-slim-bookworm
RUN python -m pip install --no-cache-dir gguf==0.19.0 numpy==2.5.3
RUN apt-get update && apt-get install -y --no-install-recommends libstdc++6 ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=build /build/bin/llama-server /build/bin/ggml-rpc-server /usr/local/bin/
COPY --from=build /src/LICENSE /usr/share/licenses/llama.cpp/LICENSE
COPY experiments/distributed-rpc /app
ENV PYTHONUNBUFFERED=1 LLAMA_CACHE=/data/cache GGML_RPC_NO_RDMA=1
WORKDIR /app
EXPOSE 8080
CMD ["python", "saul_entry.py"]


