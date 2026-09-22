# Grok experimental service dependencies

- xAI Grok-1 model weights: Apache License 2.0, https://huggingface.co/xai-org/grok-1. Community IQ1_S quantization from Arki05/Grok-1-GGUF, pinned in grok-manifest.json. Packing legacy expert tensors preserves their bytes; it does not retrain the model.
- llama.cpp: MIT, https://github.com/ggml-org/llama.cpp, revision c550d2f60bde72df19fcef1fef627895095b8ba8. The image retains the upstream LICENSE under /usr/share/licenses/llama.cpp/LICENSE.
- gguf 0.19.0: MIT, the llama.cpp Python GGUF reader/writer. Installed package license metadata is retained in the image.
- NumPy 2.5.3: BSD-3-Clause, https://numpy.org. Installed distribution retains its license and bundled-library notices.

The service uses these libraries and executables directly. The HTTP adapter, archive splitter, restoration logic and orchestration are ThunderLink code.
