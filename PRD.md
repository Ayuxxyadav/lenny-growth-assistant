# Product Requirements Document (PRD)
## The Lenny Growth Assistant

### 1. User & Problem Framing
* **Primary Persona:** Product Managers, Growth Leads, Founders, and Strategy Operators.
* **Core Problem:** Lenny's Podcast contains world-class tactical product advice across 260+ episodes, but extracting exact frameworks and converting them into execution-ready assets requires hours of manual searching.
* **JTBD:** "When facing product or growth bottlenecks, I want instant, transcript-grounded advice converted into structured atomic essays and rendered UI artifacts."

### 2. Success Metrics
* **Grounded Answer Precision:** >95% of factual claims backed by exact episode, guest, and timestamp citations.
* **Stream Latency:** Time-to-first-token < 1.2s on local Ollama (Llama 3.2).
* **Hallucination Rejection:** 100% rejection rate on out-of-scope non-podcast queries (GK, coding, mythology).

### 3. Core Assumptions & Scope Decisions
* **In-Scope:**
  * Local Qdrant vector retrieval on ~22,826 chunked transcript excerpts.
  * Local Ollama (offline mandatory) + Cloud provider fallback (Claude 3.5 / GPT-4o).
  * Sandboxed, draggable Claude-style Artifact Viewer for interactive UI preview & code inspection.
  * Ship 30 for 30 structured atomic essay writing skill.
* **Out-of-Scope:**
  * Live audio transcription of unpublished episodes (uses curated markdown archive).
  * Arbitrary web search (strictly restricted to Lenny's archive).

  ### 4. Risks & Mitigations
* **Risk (Model Hallucination):** Addressed via strict RAG context augmentation and direct out-of-scope refusals.
* **Risk (Untrusted Artifact Execution):** Addressed via isolated `<iframe>` sandbox (`allow-scripts allow-same-origin`) preventing parent window access.