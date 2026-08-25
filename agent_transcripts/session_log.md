# Coding Agent Execution & Debugging Log

### Session Summary
* **Objective:** End-to-end development of "The Lenny Growth Assistant" with local Ollama RAG, multi-session persistence, and Claude-style artifacts.
* **Agent Framework:** Claude / Human-in-the-Loop Pair Programming.

---

### Challenge 1: Qdrant Vector Search Method Deprecation
* **Observed Error:** AttributeError in qdrant-client on search method.
* **Resolution:** Implemented dynamic method detection for query_points vs search in backend/app/llm.py.

### Challenge 2: Streaming CORS Headers
* **Observed Error:** Browser reported ERR_FAILED due to CORS credentials mismatch.
* **Resolution:** Replaced wildcard with explicit frontend origins (http://localhost:3000, 5173).

### Challenge 3: Artifact Code Block Rendering
* **Observed Issue:** Local Llama model returned markdown backticks causing blank iframe rendering.
* **Resolution:** Added dual regex parser in App.jsx and Tailwind CDN wrapper in ArtifactViewer.jsx with draggable split panel.
