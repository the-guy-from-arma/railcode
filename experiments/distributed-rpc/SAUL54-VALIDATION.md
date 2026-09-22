# SaulLM Railway validation — 2026-09-22

Product entry: **Lahar 1.0 (Thunder Law)**, Coming soon; excluded from Auto and tools.
Model: mradermacher/SaulLM-54B-Instruct-GGUF, Q4_K_M.
Publisher revision: `80fb1eaf4929602349000c7d9dfa5606ff6c324a`.
Published checkpoint: 28,448,466,848 bytes.
Verified SHA-256: `434d9bdd756afd6a99a5e52e3207424f29485e8fef8010e687bdd4d76963e9d1`.

## Deployed infrastructure

Railway project: `9621b522-6e7e-473b-a98f-e50f07d901b2`.
Environment: `be1ccc5d-6c48-448c-9c81-986e44c2e761` (`saul-private`).
Seven services, each limited to 2 vCPU and 8 GB RAM with a 5 GB persistent volume.
All weights downloaded directly from the pinned publisher URL to Railway.
No model weights were downloaded to the operator's computer or committed to Git.

| Service | Persistent weight bytes | Transformer blocks | Assigned tensor bytes |
| --- | ---: | --- | ---: |
| saul54-coordinator | 4,064,066,692 | 0–3 plus embeddings | 3,849,256,960 |
| saul54-worker-1 | 4,064,066,693 | 4–8 | 4,234,969,088 |
| saul54-worker-2 | 4,064,066,692 | 9–12 | 3,533,307,904 |
| saul54-worker-3 | 4,064,066,693 | 13–17 | 4,234,969,088 |
| saul54-worker-4 | 4,064,066,692 | 18–22 | 4,356,079,616 |
| saul54-worker-5 | 4,064,066,693 | 23–27 | 4,356,079,616 |
| saul54-worker-6 | 4,064,066,693 | 28–31 plus output | 3,883,065,344 |

Persistent byte ranges cover the checkpoint without gaps or overlaps and differ
by at most one byte. Runtime blocks are balanced independently using measured
GGUF tensor sizes. The full GGUF is restored to coordinator ephemeral storage;
the persistent volumes remain the durable source for recovery.

## Verified behavior

- All seven deployments reached SUCCESS with `/data` mounted.
- Full publisher checksum matched after initial ingestion and subsequent updates.
- Updates reused existing slices; no publisher redownload was needed.
- Distributed inference loaded successfully in 158–166 seconds in measured runs.
- All seven containers reported `oom=0` and `oom_kill=0` during inference.
- Observed anonymous memory was approximately 3.76–4.61 GB per container.
  Container totals near 8 GB included reclaimable file cache, not only model RAM.
- Six storage/allocation/template tests, three Linux adapter tests, two existing
  archive tests, and one RPC idle-connection regression test passed: 12 total.
- Main ThunderLink inventory showed Lahar 1.0 (Thunder Law), Coming soon.
- The initial public-chat guard rejected a preview request in 289 ms with
  MODEL_PREVIEW_ONLY, avoiding a stalled user conversation during validation.

## Conversation trials

Tests preserved the complete runtime identity, a legal reference summary, and
conversation history. They did not bypass identity using a diagnostic marker.
The reference summary in these direct-backend trials is a test fixture; the main
gateway's live knowledge retrieval is a separate end-to-end check.

| Trial | First token | Total | Result |
| --- | ---: | ---: | --- |
| Initial, 96 output tokens | 121.211 s | 164.976 s | Output truncated; duplicate BOS warning; not accepted |
| Corrected BOS, larger batch, 128 output tokens | 106.925 s | 168.972 s | Output truncated; not accepted as a complete reply |
| Corrected BOS, 512-token ceiling | 106.977 s | 310.437 s | Repeated paragraphs; watchdog stopped inference; no natural completion |

The duplicate BOS was fixed by tokenizing the existing template with
`add_special=false, parse_special=true`, then sending explicit token IDs to
native completion. Batch/microbatch were increased from 128/32 to 512/128.
The preview output ceiling was subsequently raised to 512 tokens while retaining
a 300-second wall deadline followed by up to ten seconds of termination grace.
The final bounded conversation trial failed: the model repeated portions of its
answer and did not end naturally before the deadline. Observed generation was
approximately 2.04 tokens/second. It did not follow the requested two-sentence
format. No inference-quality acceptance or successful full gateway conversation
is claimed. The gateway conversation test was not enabled after this failure.

All seven containers still reported zero OOM/OOM-kill events after the final
trial. The watchdog released native inference and worker allocations. Clean file
cache was then released with POSIX_FADV_DONTNEED, without deleting any weights;
observed idle container memory was approximately 39–66 MB.

Final coordinator code commit: `30883b01de188acdc4146e16c63f0133d2101277`.
Coordinator deployment: `b560db06-4568-4713-ad52-8a25184d6a8c`.
Workers use `deploy/saul54`; coordinator uses `deploy/saul54-runtime`.
The main model registry remains Coming soon with an explicit fast chat guard.
Capacity and persistence validation passed; conversational readiness failed.

## Limitations

This is CPU-based experimental inference. A correct storage split and a loaded
model do not establish acceptable interactive latency or legal-answer accuracy.
Coming soon remains enabled. No claim of public production readiness is made.
The model supports text only in this adapter, one active generation, an 8,192-token
memory context, and a ten-minute idle unload. Large contexts may exceed the
execution deadline even though they fit in memory.
