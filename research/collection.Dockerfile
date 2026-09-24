FROM python:3.12-slim
WORKDIR /app
RUN pip install --no-cache-dir huggingface-hub==0.34.4 pyarrow==21.0.0
COPY research /app
ENV PYTHONUNBUFFERED=1 HF_HOME=/data/huggingface HF_HUB_DISABLE_TELEMETRY=1 HF_HUB_DOWNLOAD_TIMEOUT=120
CMD ["python", "collections_service.py"]
