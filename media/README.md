# ThunderLink media laboratory

Private Railway-only feasibility trials. This is not a public generation release.
All dependencies install in the remote Docker build. All weights and generated
artifacts stay on mounted Railway storage. No local inference installation.

Candidates: Heatwave 0.5 (FLUX.2 Klein 4B), Duststorm 0.5 (Sana Sprint 1.6B),
Riptide 0.5 (Wan 2.1 T2V 1.3B). Each uses its own service, 24 vCPU, 24 GB RAM,
and 50 GB volume. GPU model-card timings are not Railway CPU predictions.
The manifest pins revisions and publisher file checksums. Duplicate standalone
weights and executable remote model code are excluded.

POST /jobs requires a service bearer credential; accepts prompt, seed and profile.
GET /status and /jobs/:id require the same credential. Only /health is public.
One active job per worker, 20-minute process timeout, bounded parameters, 2 GB
output reserve. Interrupted jobs remain recorded after service restart. The API
is for trusted operators, not direct untrusted public use. Public deployment
requires user authorization, quotas, moderation, retention and an approved media
delivery path. No automatic candidate promotion.

Standard images: FLUX 512 square / 4 steps; Sana 1024 square / 2 steps.
Standard video: 832x480 / 81 frames / 50 steps / 15 fps.
Diagnostic video: 256 square / 17 frames / 8 steps; never compare this reduced
quality probe as equivalent to standard video. Every job records process model-load time (not a controlled cold filesystem),
total duration, peak process RSS and exact generation parameters.

Benchmark gates: valid decoded output, prompt adherence, spatial/count/text
accuracy, visual artifacts, video motion/consistency, repeatability, timeout/OOM,
and actual user wait. Visual inspection is required; the initial report uses coding-assistant review, not an independent human panel; file creation is not a
quality pass. Initially test simple object, count/spatial relation, lettering,
landscape and difficult composition. Keep failures in published reporting.

Licenses and attribution:
- FLUX.2 Klein 4B: Apache-2.0, Black Forest Labs.
  https://huggingface.co/black-forest-labs/FLUX.2-klein-4B
- Sana Sprint: Apache-2.0, NVIDIA/MIT Han Lab. Its embedded Gemma-2-2B-IT
  text encoder also carries Gemma terms and prohibited-use policy:
  https://ai.google.dev/gemma/terms
  https://ai.google.dev/gemma/prohibited_use_policy
  https://huggingface.co/Efficient-Large-Model/Sana_Sprint_1.6B_1024px_diffusers
- Wan 2.1: Apache-2.0, Wan team, Alibaba.
  https://huggingface.co/Wan-AI/Wan2.1-T2V-1.3B-Diffusers
- Runtime libraries: PyTorch (BSD-style), Diffusers/Transformers/Accelerate/
  Hugging Face Hub/Safetensors/SentencePiece (Apache-2.0), Pillow (HPND),
  ImageIO (BSD-2-Clause), imageio-ffmpeg wrapper (BSD-2-Clause).
  FFmpeg binary has its own LGPL/GPL build license; this remote-only trial does
  not redistribute a desktop binary. Preserve installed package license files.

Model source LICENSE and README files are preserved alongside downloaded
weights when present. No third-party model/source files are copied into the PWA.
