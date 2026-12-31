# SPDX-License-Identifier: Apache-2.0
# Budowanie z katalogu głównego repozytorium: docker compose -f server/compose.yml build
FROM python:3.13-slim
RUN pip install --no-cache-dir "onnx-asr[cpu,hub]==0.13.0" "sherpa-onnx==2.0.4" numpy huggingface_hub "fastapi>=0.115" "uvicorn>=0.32"
RUN useradd --uid 10001 --user-group speech && mkdir /data && chown speech /data
COPY python/voice_addon /app/voice_addon
COPY server/app.py server/tts.py /app/
ENV PYTHONPATH=/app PYTHONDONTWRITEBYTECODE=1 HF_HOME=/data/hf
USER speech
WORKDIR /app
EXPOSE 8765
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request as u; u.urlopen('http://127.0.0.1:8765/healthz')"
CMD ["uvicorn", "--factory", "app:app_from_env", "--host", "0.0.0.0", "--port", "8765"]
