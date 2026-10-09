# Build context = repository root:  docker build -f backend/Dockerfile .
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PYTHONPATH=/app

WORKDIR /app

# scikit-learn / shap / numba wheels are self-contained; libgomp is needed by scikit-learn's OpenMP threads
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 curl && rm -rf /var/lib/apt/lists/*

COPY backend/requirements.txt backend/requirements.txt
RUN pip install -r backend/requirements.txt

# Optional deep RUL model (GRU): build with  --build-arg WITH_TF=1
ARG WITH_TF=0
RUN if [ "$WITH_TF" = "1" ]; then pip install "tensorflow-cpu>=2.16,<2.21"; fi

COPY ml/ ml/
# Train the models while building (cached until ml/ changes), so a container starts instantly instead of training for
# 1-2 minutes on first start - needed on hosts like Render whose health check would otherwise time out.
# Docker Compose's empty `models` volume is initialised from this directory.
ARG BAKE_MODELS=1
RUN mkdir -p /app/models /app/data \
    && if [ "$BAKE_MODELS" = "1" ]; then python -m ml.training.train_anomaly_model --models-dir /app/models \
        && python -m ml.training.train_rul_model --models-dir /app/models; fi

COPY backend/ backend/
COPY database/ database/
COPY docker/backend-entrypoint.sh /usr/local/bin/backend-entrypoint.sh
RUN chmod +x /usr/local/bin/backend-entrypoint.sh \
    && useradd --system --uid 10001 predictivex && chown -R predictivex /app
USER predictivex

WORKDIR /app/backend
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --start-period=240s --retries=5 CMD curl -fsS http://localhost:8000/health || exit 1

ENTRYPOINT ["backend-entrypoint.sh"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
