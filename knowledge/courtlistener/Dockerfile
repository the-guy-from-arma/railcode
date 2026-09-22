FROM python:3.13-slim
WORKDIR /app
COPY knowledge/courtlistener /app/courtlistener
ENV PYTHONUNBUFFERED=1 COURT_DIR=/data/courtlistener
EXPOSE 8080
CMD ["python", "-m", "courtlistener.service"]
