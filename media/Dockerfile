FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 HF_HOME=/data/huggingface HF_HUB_DISABLE_TELEMETRY=1 DO_NOT_TRACK=1 TOKENIZERS_PARALLELISM=false
WORKDIR /app
RUN pip install --no-cache-dir torch==2.14.0 --index-url https://download.pytorch.org/whl/cpu && pip install --no-cache-dir diffusers==0.40.0 transformers==5.17.0 accelerate==1.15.0 huggingface-hub==1.32.0 safetensors==0.8.0 sentencepiece==0.2.1 pillow==12.1.1 imageio==2.37.2 imageio-ffmpeg==0.6.0
COPY media/ /app/
EXPOSE 8080
CMD ["python", "service.py"]
