FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HOST=0.0.0.0 \
    PORT=3200 \
    STORAGE_DIR=/data/storage \
    DATABASE_URL=/data/storage/voice_forge.db

RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app
COPY .env.example ./.env.example
COPY README.md ./README.md

RUN mkdir -p /data/storage

EXPOSE 3200

CMD ["sh", "-c", "uvicorn app.main:app --host ${HOST} --port ${PORT}"]

