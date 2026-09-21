# Third ThunderLink AI model fleet

This fleet lives in a separate Railway project and production environment. Every model has its own service and persistent /data volume. Only models that pass download and inference verification are added to the main public catalog. Cross-project routing uses authenticated HTTPS and a distinct server-side worker credential.

## Resource policy

- Persistent volume: 5 GB per service; selected GGUF must be below 4.65 GB with at least 200 MB of free headroom before import.
- Temporary Hugging Face downloads: /tmp/hf-import on ephemeral storage. Imported Ollama weights persist in /data/models. Scratch files are removed after import.
- Hugging Face repository revision is pinned per service with HF_MODEL_REVISION.
- One response at a time, one loaded model, four CPU inference threads.
- Railway enforces a maximum of four vCPUs and 8 GB RAM per service. These are ceilings, not reserved capacity or a promise of identical response times.
- New worker context: 4,096 tokens. Output cap: 1,024 tokens. Existing workers retain their original defaults.
- Model access still follows main application account roles and administrator locks. Worker access keys are never sent to the browser.

## Selected weights

| Public label | Upstream GGUF | Quantization | File size |
| --- | --- | --- | --- |
| Supercell (Planning & complex instructions) | bartowski/Qwen_Qwen3-4B-Instruct-2507-GGUF | Q5_K_M | 2.89 GB |
| Maelstrom (Research & explanations) | bartowski/HuggingFaceTB_SmolLM3-3B-GGUF | Q5_K_M | 2.21 GB |
| Volcano (Math & logical reasoning) | bartowski/microsoft_Phi-4-mini-reasoning-GGUF | Q4_K_M | 2.49 GB |
| Storm Surge (Detailed reasoning) | bartowski/deepseek-ai_DeepSeek-R1-0528-Qwen3-8B-GGUF | Q3_K_M | 4.12 GB |
| Thunderstorm (Advanced general assistance) | bartowski/Qwen_Qwen3-8B-GGUF | Q3_K_M | 4.12 GB |
| Firestorm (Code generation & debugging) | bartowski/OpenCoder-8B-Instruct-GGUF | Q3_K_M | 3.85 GB |
| Sandstorm (Writing & conversation) | bartowski/Mistral-7B-Instruct-v0.3-GGUF | Q4_K_M | 4.37 GB |
| Landslide (Learning & analysis) | bartowski/OLMo-2-1124-7B-Instruct-GGUF | Q4_K_M | 4.47 GB |
| Waterspout (Multilingual questions) | bartowski/Falcon3-3B-Instruct-GGUF | Q5_K_M | 2.32 GB |
| Whiteout (Structured analysis) | bartowski/ibm-granite_granite-3.3-8b-instruct-GGUF | Q3_K_M | 4.00 GB |

## Kimi constraints

Official Kimi weights do not fit this fleet's CPU/RAM/volume budget. Kimi Linear A3B has 48 billion total parameters, not three billion total; Kimi K2 has one trillion total parameters. Activated parameter count does not eliminate storage of the remaining experts. The compact models above are alternatives for reasoning and other tasks, not Kimi models or claims of Kimi-equivalent performance.

References: https://huggingface.co/moonshotai/Kimi-Linear-48B-A3B-Instruct and https://huggingface.co/moonshotai/Kimi-K2-Instruct . Preserve all upstream model licenses and attribution. Quantization reduces storage and can reduce output quality; user-facing purpose labels are intended use cases, not benchmark guarantees.

Firestorm uses OpenCoder rather than Qwen2.5-Coder-3B, whose standard research license is unsuitable for this public production deployment. OpenCoder's published model card supports commercial applications: https://huggingface.co/infly/OpenCoder-8B-Instruct . Falcon weights retain the TII Falcon license and acceptable-use terms linked from https://huggingface.co/tiiuae/Falcon3-3B-Instruct .

## Operations

Project: ThunderLink AI Advanced Models (`46e66960-efac-4ae9-8ec8-68f5bfa5a5f9`). Production environment: `f448977c-1a5f-480e-9d01-c1b5c8e644a5`.

Each service deploys this repository's root Dockerfile. `MODEL` selects the pinned Hugging Face download; `ACCESS_KEY` authenticates the worker. The main application's `MODEL_BACKENDS` maps public prefixes to worker HTTPS domains, `MODEL_BACKEND_KEYS` supplies their private credentials, and `PUBLIC_MODELS` lists the approved installed model IDs and purpose labels. Preserve existing entries when extending these maps. Credentials belong only in Railway variables.

Firestorm requires `OLLAMA_GO_TEMPLATE=false` so Ollama renders OpenCoder's embedded Hugging Face chat template. The automatically selected Go template produced repeated code fences; the native template passed completed-answer and short Python-function streaming checks. Preserve this variable when recreating the worker.

Before enabling a worker, verify a completed answer, streamed responses through the main application, and rejection of unauthenticated worker requests. Check Railway memory and persistent disk metrics after loading the model. A successful health check alone does not mean the weights have finished downloading.
