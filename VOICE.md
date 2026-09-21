# ThunderLink AI voice fleet

The browser calls the main application's authenticated `/api/voice/*` gateway. Only the gateway knows the worker URLs and secret. Workers live in a separate Railway project and each has its own persistent `/data` volume. Cross-project calls use HTTPS and a bearer credential; Railway private DNS does not span projects.

## Deployment configuration

- Speech services: repository root `/speech`, Dockerfile `Dockerfile`, port 8080, health path `/health`.
- Set `SPEECH_ROLE` to `vad`, `stt`, `kokoro`, or `vibevoice` and a random `ACCESS_KEY` of at least 24 characters.
- Main application: `VOICE_SERVICES` is a JSON object mapping those four roles to HTTPS service URLs. `VOICE_ACCESS_KEY` is the worker key.
- Chat workers retain the existing Dockerfile. `MODEL_BACKENDS` maps public routing prefixes to URLs; `MODEL_BACKEND_KEYS` optionally overrides the credential for each prefix. Existing workers continue using `ACCESS_KEY`.
- Model weights download only on Railway. HF caches and Whisper weights persist under `/data`; browser clients install no models.

## Speech components

| Role | Upstream | License / source |
| --- | --- | --- |
| Speech detection | Silero VAD | MIT, https://github.com/snakers4/silero-vad |
| Transcription | Whisper large-v3-turbo through faster-whisper CPU int8 | MIT, https://github.com/SYSTRAN/faster-whisper |
| Default speech | Kokoro-82M | Apache-2.0 weights, https://huggingface.co/hexgrad/Kokoro-82M |
| Experimental speech | VibeVoice-Realtime-0.5B | MIT, https://huggingface.co/microsoft/VibeVoice-Realtime-0.5B |

VibeVoice upstream code is pinned in the Dockerfile. Only bundled upstream voice presets are used; no voice cloning or uploaded speaker references are accepted. VibeVoice is available as Aurora, an explicitly slower experimental voice. Its model card describes research/development use and limitations. The current minimal conversation UI uses Kokoro af_heart; voice selection is planned in Settings.

## Model fleet mapping

| Public label | Worker model |
| --- | --- |
| Monsoon (Creative writing) | gemma3:4b |
| Typhoon (Multilingual assistance) | ministral-3:3b |
| Hailstorm (Structured tasks) | granite4:3b |
| Wildfire (Ideas & conversation) | llama3.2:3b |
| Earthquake (Analysis & explanations) | qwen2.5:7b |
| Tempest (Short everyday answers) | smollm2:1.7b |

Public availability requires an installed model, inclusion in `PUBLIC_MODELS`, an unlocked model, and an allowed account role. All existing account and administrator controls apply. Labels describe intended uses, not benchmark guarantees.

## Runtime behavior

The microphone starts only after a user gesture and browser permission. Audio is resampled to mono 16 kHz WAV; silence detection proposes an utterance boundary and server Silero confirms speech before transcription. Dictation fills the composer for review. Conversation mode sends the recognized text through the ordinary account chat path. Replies use fixed synthetic voices and are played in speech segments as text arrives. The current UI exposes mute and end. Input pauses while a reply is generated/played; true barge-in is future work. End stops generation/playback. Closing voice, hiding the tab, or leaving the page stops microphone tracks, audio processing and requests.

Workers process audio in memory without saving recordings or logging text. Conversation transcripts follow the existing account history and administrator review policy. Requests require authenticated, non-suspended accounts and are rate limited. Each speech worker permits one inference at a time; uploads and output lengths are bounded. Health `ready:false` means downloading/warming up, and must not be treated as inference-ready. CPU hosting has variable latency and does not guarantee real-time performance.

Model licensing notices: Gemma is governed by Google's Gemma terms; Ministral, Granite, Qwen2.5-7B and SmolLM2 have their respective upstream notices. The Wildfire integration is built with Llama, subject to the Llama 3.2 Community License and Acceptable Use Policy: https://www.llama.com/llama3_2/license/ . Preserve upstream attribution and license files.
