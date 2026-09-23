FROM python:3.12-slim-bookworm
RUN pip install --no-cache-dir pyarrow==23.0.1
WORKDIR /app
COPY training /app/training
ENV TRAINING_DIR=/data/training PYTHONUNBUFFERED=1
EXPOSE 8080
CMD ["python", "training/server.py"]
