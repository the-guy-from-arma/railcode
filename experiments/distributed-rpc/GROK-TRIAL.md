# Cataclysm 1.0 — genuine Grok-1 trial

Pinned community IQ1_S quantization of xAI Grok-1, Apache-2.0. This is the
original base model, not Grok's current commercial chat service. Low-bit quality
and task suitability remain unverified. See grok-manifest.json for all nine
SHA-256 digests, filenames, exact sizes and immutable Hugging Face revision.

Weights download directly inside Railway, never on the operator PC. Initial
staging uses 65,270,868,992 bytes of Railway ephemeral disk with a 4 GiB reserve.
The full checkpoint must be accessible to llama.cpp's coordinator. Splitting
storage alone does not solve inference memory. Nine private RPC workers with
8 GiB limits are planned for a bounded load-and-completion trial; the coordinator
also has an 8 GiB limit. Actual fit and throughput require measurement.

This initial trial is NOT persistent sharded weight storage. Ephemeral files
are lost on redeployment. /data preserves results. Never redeploy a downloading
or staged coordinator unnecessarily. Weight caches on 5 GB worker volumes must
not be enabled for this checkpoint: they can overflow during load.

The coordinator exposes authenticated status and one fixed, one-shot /infer
operation. Inference has a 30-minute load deadline and a 10-minute completion
deadline, and terminates the model process afterward. Workers have no public
domains or TCP proxies. Experimental RPC is unauthenticated and stays inside
this isolated environment. No production credentials or conversations enter it.

Cataclysm remains Coming soon and disabled in the main application. A successful
load is not sufficient for release: responsiveness, quality, persistence, error
recovery and gateway integration remain acceptance requirements.

Licenses: xAI Grok-1 and Arki05 GGUF are Apache-2.0; llama.cpp is MIT, with its
license retained in the image. No upstream source modifications. References:
https://huggingface.co/xai-org/grok-1
https://huggingface.co/Arki05/Grok-1-GGUF
https://github.com/ggml-org/llama.cpp
