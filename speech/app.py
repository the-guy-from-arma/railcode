"""Isolated, authenticated speech worker. Audio exists in memory only."""
import asyncio
import copy
import io
import os
import secrets
import threading
import time
from contextlib import asynccontextmanager
from pathlib import Path

import numpy as np
import soundfile as sf
import torch
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse, Response
from starlette.concurrency import run_in_threadpool

ROLE = os.environ.get('SPEECH_ROLE', 'vad')
KEY = os.environ.get('ACCESS_KEY', '')
if len(KEY) < 24:
    raise RuntimeError('ACCESS_KEY is required')
torch.set_num_threads(int(os.environ.get('OMP_NUM_THREADS', '4')))
state = {'ready': False, 'failed': False}
lock = threading.Lock()
engine = None
processor = None
preset = None

def initialize():
    global engine, processor, preset
    try:
        if ROLE == 'vad':
            from silero_vad import load_silero_vad
            engine = load_silero_vad(onnx=False)
        elif ROLE == 'stt':
            from faster_whisper import WhisperModel
            engine = WhisperModel('turbo', device='cpu', compute_type='int8', cpu_threads=4, download_root='/data/whisper')
        elif ROLE == 'kokoro':
            from kokoro import KPipeline
            engine = KPipeline(lang_code='a', repo_id='hexgrad/Kokoro-82M', device='cpu')
            # Warm up and populate the persistent voice cache before reporting ready.
            for voice in ['af_heart', 'am_michael']:
                list(engine('Hello.', voice=voice))
        elif ROLE == 'vibevoice':
            from vibevoice.modular.modeling_vibevoice_streaming_inference import VibeVoiceStreamingForConditionalGenerationInference
            from vibevoice.processor.vibevoice_streaming_processor import VibeVoiceStreamingProcessor
            from transformers.cache_utils import DynamicCache
            from transformers.modeling_outputs import BaseModelOutputWithPast
            model_id = 'microsoft/VibeVoice-Realtime-0.5B'
            processor = VibeVoiceStreamingProcessor.from_pretrained(model_id)
            engine = VibeVoiceStreamingForConditionalGenerationInference.from_pretrained(model_id, torch_dtype=torch.float32, device_map='cpu', attn_implementation='sdpa')
            engine.eval()
            engine.set_ddpm_inference_steps(num_steps=5)
            choices = sorted(Path('/opt/vibevoice/demo/voices/streaming_model').rglob('*Wayne*.pt'))
            if not choices:
                choices = sorted(Path('/opt/vibevoice/demo/voices/streaming_model').rglob('*.pt'))
            with torch.serialization.safe_globals([BaseModelOutputWithPast, DynamicCache]):
                preset = torch.load(choices[0], map_location='cpu', weights_only=True)
        else:
            raise RuntimeError('Unknown speech role')
        state['ready'] = True
        print('Speech worker ready:', ROLE, flush=True)
    except Exception as exc:
        state['failed'] = True
        print('Speech initialization failed:', type(exc).__name__, str(exc)[:400], flush=True)

@asynccontextmanager
async def lifespan(app):
    threading.Thread(target=initialize, daemon=True).start()
    yield

app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

@app.middleware('http')
async def authorize(request, call_next):
    if request.url.path != '/health' and not secrets.compare_digest(request.headers.get('authorization', ''), 'Bearer ' + KEY):
        return JSONResponse({'error': 'Unauthorized'}, status_code=401)
    response = await call_next(request)
    response.headers['Cache-Control'] = 'no-store'
    return response

@app.get('/health')
def health():
    return {'status': 'ok', 'ready': state['ready'], 'failed': state['failed']}

async def bounded_body(request, maximum):
    chunks = bytearray()
    async for chunk in request.stream():
        chunks.extend(chunk)
        if len(chunks) > maximum:
            raise HTTPException(413, 'Audio is too large')
    return bytes(chunks)

def infer_audio(raw):
    try:
        audio, rate = sf.read(io.BytesIO(raw), dtype='float32')
    except Exception:
        raise HTTPException(400, 'Send a mono 16 kHz WAV recording')
    if rate != 16000 or audio.ndim != 1 or not 512 <= len(audio) <= 16000 * 45 or not np.isfinite(audio).all():
        raise HTTPException(400, 'Send up to 45 seconds of mono 16 kHz audio')
    if ROLE == 'vad':
        from silero_vad import get_speech_timestamps
        spans = get_speech_timestamps(torch.from_numpy(audio), engine, sampling_rate=16000, return_seconds=True)
        return {'speech': bool(spans), 'segments': spans}
    segments, info = engine.transcribe(audio, beam_size=1, vad_filter=True, condition_on_previous_text=False)
    return {'text': ''.join(s.text for s in segments).strip(), 'language': info.language}

def infer_speech(data):
    text = data.get('text')
    if not isinstance(text, str) or not text.strip() or len(text) > 600:
        raise HTTPException(400, 'Use 1–600 characters per speech segment')
    if ROLE == 'kokoro':
        voice = data.get('voice', 'af_heart')
        if voice not in ['af_heart', 'am_michael']:
            raise HTTPException(400, 'Unknown voice')
        audio = np.concatenate([a.detach().cpu().numpy() for _, _, a in engine(text, voice=voice)])
    else:
        inputs = processor.process_input_with_cached_prompt(text=text, cached_prompt=preset, padding=True, return_tensors='pt', return_attention_mask=True)
        with torch.inference_mode():
            result = engine.generate(**inputs, max_new_tokens=1600, cfg_scale=1.5, tokenizer=processor.tokenizer, generation_config={'do_sample': False}, verbose=False, all_prefilled_outputs=copy.deepcopy(preset))
        audio = result.speech_outputs[0].detach().cpu().float().numpy().reshape(-1)
    output = io.BytesIO()
    sf.write(output, audio, 24000, format='WAV', subtype='PCM_16')
    return output.getvalue()

@app.post('/infer')
async def inference(request: Request):
    if not state['ready']:
        raise HTTPException(503, 'Speech service is warming up')
    # The lock is held by the worker thread until computation actually finishes,
    # including when a caller disconnects. Never pile up CPU inference jobs.
    if not lock.acquire(blocking=False):
        raise HTTPException(429, 'Speech service is busy')
    handed_off = False
    try:
        raw = await bounded_body(request, 1500000 if ROLE in ['vad', 'stt'] else 5000)
        if ROLE in ['kokoro', 'vibevoice']:
            import json
            try:
                data = json.loads(raw)
                if not isinstance(data, dict):
                    raise ValueError()
            except (ValueError, TypeError):
                raise HTTPException(400, 'Invalid speech request')
        def work():
            started = time.monotonic()
            try:
                result = infer_audio(raw) if ROLE in ['vad', 'stt'] else infer_speech(data)
                print('Inference complete:', ROLE, round(time.monotonic() - started, 2), flush=True)
                return result
            finally:
                lock.release()
        handed_off = True
        result = await run_in_threadpool(work)
        return result if isinstance(result, dict) else Response(result, media_type='audio/wav')
    finally:
        if not handed_off:
            lock.release()
