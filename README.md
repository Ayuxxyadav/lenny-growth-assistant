# The Lenny Growth Assistant 🎙️

An AI-powered conversational assistant and artifact generator strictly grounded in Lenny's Podcast transcripts.

## 🚀 Quick Start

### 1. Prerequisites
* Python 3.11+ & [`uv`](https://github.com/astral-sh/uv)
* [`Bun`](https://bun.sh) (or Node 18+)
* [Ollama](https://ollama.com) with model: `ollama pull llama3.2`

### 2. Ingestion & Database Setup
```bash
cd backend
uv run python app/scripts/ingest.py
uv run uvicorn app.main:app --port 8000 --reload

#Frontend Part
cd frontend
bun install
bun run dev


Open http://localhost:3000 (or http://localhost:5173).

# Docker One-Command Startup
docker compose up --build

# To Run Automated Tests
Bash
cd backend
uv run python -m pytest -v