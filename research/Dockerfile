FROM python:3.12-slim
WORKDIR /app
RUN pip install --no-cache-dir trafilatura==2.0.0 huggingface-hub==0.34.4
COPY research /app
ENV PYTHONUNBUFFERED=1 HF_HOME=/data/huggingface HF_HUB_DISABLE_TELEMETRY=1
CMD ["python", "service.py"]
