# Storm V2 rollout

Conversation and coding replacement rollout, verified 2026-09-22. 25/25 published. Thunder Law, voice and experimental Grok remain unchanged.

Weights were downloaded, SHA256 checked and imported directly on Railway. No model weights were downloaded to the operator computer. Public IDs, permissions and conversations are preserved; each worker retains a storm-v1-rollback alias. The exact source revisions and hashes are in model-releases/storm-v2-candidates.json.

Each worker uses 16 vCPU, 24 GB RAM and its existing 50 GB volume. Tests used 8 inference threads and a 4096-token context. All 25 passed direct identity, arithmetic, conversation recall, generated Python and structured read_file tests. Generated functions are checked with five assertions. Advertised vision models additionally identified a red square. Full gateway checks are listed below. These focused checks are not a broad accuracy benchmark.

## Results

| Public model | Source | Quantization | Version | Gateway seconds |
|---|---|---|---|---|
| Firestorm (Code generation & debugging) | mradermacher/Qwen3-Coder-30B-A3B-Instruct-GGUF | Q4_K_M | 2.0 | 20.357 |
| Thunderstorm (Advanced general assistance) | bartowski/Qwen3.8-27B-GGUF | Q4_K_M | 2.0 | 113.282 |
| Sandstorm (Writing & conversation) | bartowski/Qwen_Qwen3.5-9B-GGUF | Q5_K_M | 2.0 | 38.319 |
| Hurricane (Coding & debugging) | bartowski/mistralai_Devstral-Small-2-24B-Instruct-2512-GGUF | Q4_K_M | 2.0 | 46.012 |
| Typhoon (Multilingual assistance) | mistralai/Ministral-3-14B-Instruct-2512-GGUF | Q5_K_M | 2.0 | 23.965 |
| Blizzard (Writing & explanations) | bartowski/Qwen_Qwen3.5-9B-GGUF | Q5_K_M | 2.0 | 41.18 |
| Avalanche (Summaries & instructions) | bartowski/Qwen_Qwen3.5-9B-GGUF | Q5_K_M | 2.0 | 37.738 |
| Wildfire (Ideas & conversation) | bartowski/Qwen_Qwen3.5-9B-GGUF | Q5_K_M | 2.0 | 37.552 |
| Maelstrom (Research & explanations) | bartowski/Qwen_Qwen3.5-9B-GGUF | Q5_K_M | 2.0 | 90.737 |
| Landslide (Learning & analysis) | bartowski/Qwen_Qwen3.5-9B-GGUF | Q5_K_M | 2.0 | 118.512 |
| Whiteout (Structured analysis) | bartowski/Qwen_Qwen3.5-9B-GGUF | Q5_K_M | 2.0 | 42.523 |
| Lightning (Quick answers) | google/gemma-4-E2B-it-qat-q4_0-gguf | q4_0 | 2.0 | 10.209 |
| Tremor (Simple questions) | google/gemma-4-E2B-it-qat-q4_0-gguf | q4_0 | 2.0 | 6.832 |
| Tempest (Short everyday answers) | google/gemma-4-E2B-it-qat-q4_0-gguf | q4_0 | 2.0 | 7.128 |
| Monsoon (Creative writing) | google/gemma-4-12B-it-qat-q4_0-gguf | q4_0 | 2.0 | 20.682 |
| Cyclone (Visual understanding) | google/gemma-4-12B-it-qat-q4_0-gguf | q4_0 | 2.0 | 25.808 |
| Thunder (Advanced assistance) | bartowski/Qwen3.8-27B-GGUF | Q4_K_M | 2.0 | 94.424 |
| Tsunami (Step-by-step reasoning) | bartowski/Qwen3.8-27B-GGUF | Q4_K_M | 2.0 | 92.336 |
| Earthquake (Analysis & explanations) | bartowski/Qwen3.8-27B-GGUF | Q4_K_M | 2.0 | 93.068 |
| Supercell (Planning & complex instructions) | bartowski/Qwen3.8-27B-GGUF | Q4_K_M | 2.0 | 161.858 |
| Volcano (Math & logical reasoning) | bartowski/Qwen3.8-27B-GGUF | Q4_K_M | 2.0 | 88.433 |
| Storm Surge (Detailed reasoning) | bartowski/Qwen3.8-27B-GGUF | Q4_K_M | 2.0 | 96.819 |
| Hailstorm (Structured tasks) | mistralai/Ministral-3-14B-Instruct-2512-GGUF | Q5_K_M | 2.0 | 131.541 |
| Waterspout (Multilingual questions) | mistralai/Ministral-3-14B-Instruct-2512-GGUF | Q5_K_M | 2.0 | 49.615 |
| Tornado (Everyday questions) | google/gemma-4-12B-it-qat-q4_0-gguf | q4_0 | 2.0 | 118.934 |

## Runtime corrections and limitations

Strict Mistral chat templates required normalization of adjacent user context messages without promoting their trust level or disturbing tool messages. Regression tests cover this.

Large Qwen models initially exceeded 300-second cold-load limits. Explicit mmap and LLAMA_ARG_REPACK=0 eliminated redundant CPU repacking; original failed test results remain archived on the Railway volumes. Successful tests do not eliminate cold-start latency: larger CPU models can take over a minute to begin a full-context reply. No GPU throughput or long-context performance is claimed.

Gateway source is deployed from deploy/storm-v2. Remote configuration pins revisions, filenames, hashes and projector files for repeatable imports. Version labels are owner-controlled and desktop coding catalogs must apply those presentation settings.

## Validation still required

Final authenticated member and desktop coding endpoint checks after the release configuration deployment.
