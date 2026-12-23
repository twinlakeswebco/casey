FROM python:3.11-slim
ARG TORCH_INDEX=https://download.pytorch.org/whl/cpu
ENV PYTHONUNBUFFERED=1 STUDIO_DATA=/data TORCH_HOME=/data/torch_cache HF_HOME=/data/hf_cache STUDIO_STATIC=/app/site
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg libsndfile1 && rm -rf /var/lib/apt/lists/*
COPY playpart-src/backend/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir torch==2.6.0 --index-url ${TORCH_INDEX} && pip install --no-cache-dir -r /app/requirements.txt
COPY playpart-src/backend /app/backend
COPY playpart /app/site
RUN python -c "import torch, demucs, librosa, soundfile; print('PlayPart audio engine available')"
EXPOSE 8766
VOLUME ["/data"]
CMD ["uvicorn","backend.server:app","--host","0.0.0.0","--port","8766"]
