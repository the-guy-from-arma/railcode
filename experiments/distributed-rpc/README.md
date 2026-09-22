# ThunderLink distributed inference experiment

This isolated test compares Qwen2.5-0.5B-Instruct Q8_0 on one CPU service with
layer-split inference on two private RPC CPU workers. It does not claim Grok is
supported or that the coordinator can load a model spread across remote disks.
The coordinator retains the full 675,710,816-byte GGUF on its volume; workers
cache received tensors on their own volumes. Public model menus are unchanged.

Pinned llama.cpp revision: c550d2f60bde72df19fcef1fef627895095b8ba8.
Model revision: 9217f5db79a29953eb74d5343926648285ec7e67.
Downloads occur only inside Railway, with exact size and SHA-256 verification.

The experimental RPC protocol has no built-in authentication. Each RPC daemon
binds loopback; an IPv6 bridge exposes it only inside this isolated Railway
project/environment. Never add public TCP proxies or reuse production credentials.
Only the coordinator gets a public HTTP domain, with bearer authentication on
benchmark, status and metrics. Health reveals no credentials or test results.

Three fixed prompts, 48-token cap, 1,024-token context, two threads per worker,
equal layer allocation. Results include allocation logs, CPU-service memory,
worker tensor-cache sizes and prompt/generation timings. A successful HTTP
response alone is not evidence of distributed execution: inspect both worker
allocations and memory/cache changes before declaring success.

POST /benchmark starts the test; GET /status returns persisted-in-memory progress
and results. Results also live at /data/rpc-test/results.json. A restart does not
automatically run a benchmark. No user chats, credentials or private project data
are sent through the model. Unit tests use tiny synthetic files, not model weights.
