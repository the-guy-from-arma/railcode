FROM python:3.13-slim-bookworm
COPY experiments/distributed-rpc/grok_storage.py /app/grok_storage.py
ENV PYTHONUNBUFFERED=1
WORKDIR /app
EXPOSE 8080
CMD ["python", "grok_storage.py"]
