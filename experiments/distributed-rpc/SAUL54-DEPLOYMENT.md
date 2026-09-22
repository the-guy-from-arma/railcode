# SaulLM distributed legal model

Source: Equall/SaulLM-54B-Instruct, MIT license, quantized by mradermacher.
Pinned quantization revision: `80fb1eaf4929602349000c7d9dfa5606ff6c324a`.
File: SaulLM-54B-Instruct.Q4_K_M.gguf, 28,448,466,848 bytes.
SHA256: `434d9bdd756afd6a99a5e52e3207424f29485e8fef8010e687bdd4d76963e9d1`.

Seven private Railway services each download one exact byte range directly from
Hugging Face to a 5 GB persistent volume. Ranges differ by at most one byte.
No weights pass through the operator's computer. Coordinator restoration uses
ephemeral storage and validates the full publisher hash before inspecting GGUF.
Persistent slices survive replacement deployments. Each slice is rehashed at boot.

Each node is limited to 2 vCPU and 8 GB RAM. Six RPC nodes plus local CPU split
32 transformer blocks. Dynamic programming assigns contiguous blocks according
to actual tensor bytes, accounting for embeddings/output, with a 6 GB per-node
weight ceiling. KV cache/runtime headroom must be verified empirically.

The authenticated adapter exposes Ollama-compatible discovery and chat. It uses
Mixtral instruction formatting, combines all system context, preserves history,
limits context to 8,192 tokens, limits output to 512 tokens during this trial,
allows one generation, and terminates inference after a 300-second wall limit.
Idle inference unloads after ten minutes. RPC ports stay private.

Status: deployed, publisher checksum verified, balanced RPC inference loaded,
recovery validated, and 12 targeted tests passed. Full-context inference failed
readiness: first-token latency was about 107 seconds and the model repeated
paragraphs until the bounded execution watchdog stopped it. Keep Coming soon and
the gateway chat guard enabled. See SAUL54-VALIDATION.md for measured evidence.

Sources:
- https://huggingface.co/Equall/SaulLM-54B-Instruct
- https://huggingface.co/Equall/SaulLM-54B-Instruct/discussions/1
- https://huggingface.co/mistralai/Mixtral-8x7B-Instruct-v0.1/blob/main/tokenizer_config.json
- https://huggingface.co/mradermacher/SaulLM-54B-Instruct-GGUF

No external application source is copied. Existing RailCode RPC/archive/adapter
code is reused. llama.cpp is built from the same pinned MIT-licensed revision as
the Grok trial, with its license retained in the container. Python dependencies
retain installed package licenses. Model metadata declares MIT; retain publisher
model attribution in any redistributed model bundle.
