FROM python:3.12-slim-trixie
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/*
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app
COPY services/financial-analytics/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt && pip check && groupadd -r app && useradd -r -g app app
COPY --chown=app:app services/financial-analytics/app ./app
USER app
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
