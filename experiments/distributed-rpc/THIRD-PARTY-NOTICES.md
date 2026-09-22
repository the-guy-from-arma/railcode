# Third-party notices — distributed inference experiment

llama.cpp / GGML: MIT licence, https://github.com/ggml-org/llama.cpp .
The upstream LICENSE is retained at /usr/share/licenses/llama.cpp/LICENSE in the
built image. Source revision is pinned in Dockerfile. No upstream source has
been modified. This is a separate server experiment, not part of the Windows EXE.

Qwen2.5-0.5B-Instruct-GGUF: Qwen / Alibaba Cloud, Apache-2.0,
https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF .
The test downloads the published Q8_0 checkpoint without modifying its weights.
Python and Debian runtime packages retain their bundled notices and licences.

Grok trial: xAI Grok-1 weights (Apache-2.0), converted/quantized by Arki05
into GGUF IQ1_S (Apache-2.0). The immutable revision and published checksums
are recorded in grok-manifest.json. These are community-quantized original
Grok-1 base weights, not a current xAI hosted product or Thunder Buddies-trained
foundation checkpoint. Download occurs only on Railway.
https://huggingface.co/xai-org/grok-1
https://huggingface.co/Arki05/Grok-1-GGUF

Legacy GGUF conversion uses gguf 0.19.0 (llama.cpp project, MIT) and NumPy
2.5.3 (BSD-3-Clause), installed on Railway only. Their distributions retain
their license files. The independently implemented converter concatenates
expert tensors without dequantization or requantization, and verifies the
output tensor bytes. This changes file packaging, not numerical model weights.
