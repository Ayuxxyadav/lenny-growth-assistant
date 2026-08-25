backend/Dockerfile
FROM python:3.11-slim

WORKDIR /app

# System level dependencies install
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Install uv package manager
COPY --from=ghcr.io/astral-sh/uv:latest /uv /bin/uv

# Copy project files & install dependencies
COPY pyproject.toml .
RUN uv venv && uv pip install -r pyproject.toml

# Copy backend source code and data files
COPY . .

# Expose backend API port
EXPOSE 8000

# Start FastAPI server via Uvicorn
CMD ["uv", "run", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
