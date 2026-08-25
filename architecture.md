# Architecture & Technical Topology

### 1. High-Level Flow

[React / Bun UI (Port 3000)] (Dual-Pane Chat + Draggable Artifact Viewer)
│
│ (SSE Token Stream / REST API)
▼
[FastAPI Backend (Port 8000)]
│
┌───────┴────────────────────────┐
▼                                ▼
[SQLite / SQLAlchemy DB]     [Local Qdrant Vector Engine]
(Sessions & History)         (22,826 Embeddings / MiniLM)
│                                │
└───────────────┬────────────────┘
▼
[LLM Router Engine]
┌───────────────┴───────────────┐
▼                               ▼
[Local Ollama (Llama 3.2)]   [Anthropic Claude / OpenAI]


### 2. Database Schema (`assistant.db`)
* **`sessions`:** `id` (VARCHAR PK), `title` (VARCHAR), `created_at` (DATETIME).
* **`messages`:** `id` (INTEGER PK), `session_id` (FK), `role` (VARCHAR), `content` (TEXT), `model_provider` (VARCHAR), `created_at` (DATETIME).

### 3. Vector Pipeline & Grounding
* **Embedder:** `sentence-transformers/all-MiniLM-L6-v2` (384 Dimensions).
* **Chunking Strategy:** Recursive Character Splitter (1500 chars, 250 overlap).
* **Metadata Schema:** Guest name, Episode title, YouTube URL, Publish Date, Source File.

### 4. Security & Artifact Isolation
* Rendered inside `<iframe sandbox="allow-scripts allow-same-origin allow-forms" srcDoc={content} />`.
* Prevents cookie extraction, DOM manipulation, or script execution in the parent dashboard context.
