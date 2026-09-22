# Cataclysm 1.0 — genuine Grok-1 trial

Pinned community IQ1_S quantization of xAI Grok-1, Apache-2.0. This is the
original base model, not Grok's current commercial chat service. Low-bit quality
and task suitability remain unverified. See grok-manifest.json for all nine
SHA-256 digests, filenames, exact sizes and immutable Hugging Face revision.

Weights download directly inside Railway, never on the operator PC. Initial
staging uses 65,270,868,992 bytes of Railway ephemeral disk with a 4 GiB reserve.
The full checkpoint must be accessible to llama.cpp's coordinator. Splitting
storage alone does not solve inference memory. Nine private RPC workers with
8 GB (8,000,000,000 byte) limits are used for a bounded load-and-completion trial;
the coordinator also has an 8 GB limit. A real completion passed: cold load
390.14 seconds, 16 generated tokens at 0.325 tokens/second. Measured worker RSS
peaked at about 6.924 GB. This establishes execution, not chat quality.

Persistent archive support partitions the exact concatenation of all nine GGUF
files into fifteen slices of at most 4.4 GB, using ten trial volumes and five
overflow volumes in another Railway project/environment. The archive uploader
streams entirely within Railway, verifies each stored slice, and then reads
every slice back to verify the nine original publisher SHA-256 hashes. Completion
is verified by /data/grok-archive-final-status.json: all nine original file
hashes passed after reading every slice back from all fifteen volumes.
Restoration reconstructs the complete checkpoint on Railway temporary disk for
llama.cpp. Files are lost on redeployment unless the verified archive is restored.
Do not redeploy a downloading coordinator before this archive is complete.
RPC disk tensor caches stay disabled to avoid overflowing the 5 GB volumes.

Headers measured on Railway show the first eight layers each require
1,198,325,760 bytes and the remaining 56 each require 984,416,256 bytes. An equal
layer split would overflow early workers. The observed runtime counts its output
projection in `-ngl`: five early blocks stay on the CPU coordinator; workers
receive 6,7,7,7,7,7,7,6,5 blocks, with the output projection on the last worker.
The tensor split units are therefore 6,7,7,7,7,7,7,6,6. Their largest
weight allocation is below 6.9 GB, reserving runtime headroom. Batch 32,
microbatch 16, context 512, and disabled repacking bound the initial trial.

The pinned runtime uses `--load-mode none`; it no longer accepts `--no-mmap`.
Automatic fitting is disabled to preserve the measured allocation. RPC bridges
must retain idle connections while earlier workers load; a two-minute idle
disconnect caused a real full-model load failure and has regression coverage.
The original IQ1_S files also use legacy individual expert names such as
`blk.0.ffn_down.0.weight`, while the current loader requires a single 3D
`blk.0.ffn_down_exps.weight`. grok_convert.py packs experts in index order
without changing quantization or tensor bytes. It validates all groups before
writing and re-reads every output tensor to verify its SHA-256. The 2,114 source
tensors become 770 packed tensors with identical total tensor bytes.

Conversion releases an original temporary file only after all its tensors have
been written AND the original checkpoint has already passed full persistent
archive verification. This bounds temporary disk use instead of retaining two
65 GB working copies. The unchanged original remains recoverable from volumes.
The converted working checkpoint is rebuilt on Railway after restoration.

The coordinator exposes authenticated status and one fixed, one-shot /infer
operation. Inference has a 30-minute load deadline and a 10-minute completion
deadline, and terminates the model process afterward. Workers have no public
domains or TCP proxies. Experimental RPC is unauthenticated and stays inside
this isolated environment. The optional authenticated grok_backend.py adapter on
8083 exposes Ollama-compatible tags, load/status and text chat for the gateway.
It bounds requests, serializes generation, rejects tools/images, limits output
to 128 tokens, and unloads idle weights after ten minutes. Its native model port
8084 is loopback-only. Cold chat requests return a warmup response. The base
model has no official chat template; conversational quality remains experimental.

Cataclysm remains Coming soon and disabled in the main application. A successful
load is not sufficient for release: responsiveness, quality, persistence, error
recovery and gateway integration remain acceptance requirements.

Licenses: xAI Grok-1 and Arki05 GGUF are Apache-2.0; llama.cpp is MIT, with its
license retained in the image. No upstream source modifications. References:
https://huggingface.co/xai-org/grok-1
https://huggingface.co/Arki05/Grok-1-GGUF
https://github.com/ggml-org/llama.cpp
