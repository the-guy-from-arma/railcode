# Railway Grok verification — 2026-09-22

Actual model: Arki05's IQ1_S quantization of the original xAI Grok-1 base model.
Product label: Cataclysm 1.0. Public status remains Coming soon.

## Verified execution

- Downloaded 65,270,868,992 bytes directly from the pinned Hugging Face revision to Railway. No weights were downloaded to the operator PC.
- Stored fifteen slices across fifteen 5 GB Railway volumes in two projects/environments. Re-read all slices and verified all nine original publisher SHA-256 hashes.
- Converted legacy expert tensor layout without changing quantized tensor bytes: 2,114 source tensors became 770 packed tensors. Verified all output tensor hashes.
- Loaded on a coordinator plus nine private RPC workers, each limited to 8 GB memory and two CPUs. Initial 512-token-context load took 390.14 seconds.
- Completed a real 16-token inference at 0.325 tokens/second. Largest measured worker RSS was 6.924 GB.
- Loaded the HTTP chat adapter with an 8,192-token context in 390.24 seconds. Measured worker RSS remained below 7.21 GB during loading.
- An authenticated HTTPS streaming chat asking “What is the capital of France?” returned “Paris” and a normal completion event in 41.932 seconds (13 input tokens, four output tokens including formatting).
- Unauthenticated model inventory returned HTTP 401; authenticated inventory returned grok-1.

See GROK-RESULTS.json for the original bounded-inference measurements.

## Limits

This is an extremely low-bit quantization of a base model, not the current commercial Grok assistant. One factual answer does not validate general reasoning, chat quality, safety, legal accuracy or task execution. CPU latency is unsuitable for ordinary interactive chat. Public release stays disabled.

The adapter permits one generation at a time, at most 128 output tokens, text only, with a ten-minute response timeout and automatic unloading after ten idle minutes. Long prompts can exceed practical latency limits even when they fit the context window. Persistent original weights can rebuild the ephemeral working copy on Railway; restoration and conversion add startup time after redeployment.
