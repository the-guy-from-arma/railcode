# Image and video candidate selection

This is a Railway CPU feasibility selection, not a global quality leaderboard.
Actual Hugging Face file inventories and pinned revisions were checked before
deployment. No weights were downloaded to the operator's computer.

| Candidate | Selected published files | Decision |
| --- | ---: | --- |
| [FLUX.2 Klein 4B](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B) | 15.98 GB | Trial as Heatwave 0.5; exclude duplicate standalone weights |
| [Sana Sprint 1.6B](https://huggingface.co/Efficient-Large-Model/Sana_Sprint_1.6B_1024px_diffusers) | 9.74 GB | Trial as Duststorm 0.5; additional Gemma text-encoder terms |
| [Wan 2.1 T2V 1.3B](https://huggingface.co/Wan-AI/Wan2.1-T2V-1.3B-Diffusers) | 28.93 GB | Trial as Riptide 0.5; published float32 components load as BF16 except VAE |
| [Z-Image Turbo](https://huggingface.co/Tongyi-MAI/Z-Image-Turbo) | about 32.8 GB weights | Defer pending a separate memory qualification |
| [Qwen Image](https://huggingface.co/Qwen/Qwen-Image) | about 57.7 GB weights | Does not fit the present budget directly; needs separately validated quantization/offloading |
| [Wan 2.2 TI2V 5B](https://huggingface.co/Wan-AI/Wan2.2-TI2V-5B-Diffusers) | about 34.2 GB weights | Higher CPU/memory risk; defer until the smaller video baseline is understood |
| [LTX-2](https://huggingface.co/Lightricks/LTX-2) | large transformer plus substantial separate text encoder | Defer: custom licensing and memory/runtime qualification required |
| [LTX-Video](https://huggingface.co/Lightricks/LTX-Video) | multiple 2B/13B variants | Defer: artifact-specific licensing and runtime comparison required |

Disk bytes are not peak memory estimates. BF16 CPU support was tested on the
actual Railway worker. Model-card GPU timings do not describe these CPU trials.
See [Railway's use-case guidance](https://docs.railway.com/platform/use-cases)
for its infrastructure scope. Separate services prevent model-loading memory
from competing inside the chat gateway.

Each candidate has 24 vCPU, 24 GB memory and a 50 GB mounted volume. Downloads
are revision-pinned; all file sizes and available publisher SHA-256 hashes are
checked before accepting generation jobs. Credentials, addresses and deployment
identifiers are excluded from the public report.

Five fixed English prompts and a single seed evaluate simple subjects, counting,
spatial layout, exact lettering, landscapes and composition. These are initial
engineering probes, not a representative population study. Different image
resolutions prevent a controlled latency ranking. Visual grades are the coding
assistant's inspection, not independent human evaluation. Wider safety,
multilingual, concurrency, retention and production delivery testing remains.

Source and license details are retained in media/README.md and
THIRD-PARTY-NOTICES.md. Public results are generated from explicit fields, never
raw worker logs or infrastructure receipts.
