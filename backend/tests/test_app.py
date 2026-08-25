import pytest
import logging
from fastapi.testclient import TestClient

from app.main import app
from app.llm import search_transcripts

logging.basicConfig(level=logging.INFO)

# TEST CLIENT INITIALIZATION

client = TestClient(app)

# 1. HEALTH CHECK TEST

def test_health_check_endpoint():
    response = client.get("/health")
    assert response.status_code == 200
    
    payload = response.json()
    assert payload.get("status") == "ok"
    assert payload.get("service") == "lenny-growth-assistant"


# 2. SESSION LIFECYCLE & PERSISTENCE TEST

def test_session_creation_and_retrieval():
    # Step A: Create a test session
    create_payload = {"title": "Test PM Strategy Session"}
    create_response = client.post("/sessions", json=create_payload)
    assert create_response.status_code == 200
    
    created_data = create_response.json()
    assert "session_id" in created_data
    assert created_data["title"] == "Test PM Strategy Session"
    session_id = created_data["session_id"]

    # Step B: List all sessions and verify created ID exists
    list_response = client.get("/sessions")
    assert list_response.status_code == 200
    sessions_list = list_response.json()
    assert any(s["id"] == session_id for s in sessions_list)

    # Step C: Retrieve session message history (should be empty initially)
    messages_response = client.get(f"/sessions/{session_id}/messages")
    assert messages_response.status_code == 200
    assert isinstance(messages_response.json(), list)

# 3. VECTOR RETRIEVAL & GROUNDING TEST

def test_qdrant_vector_search_grounding():
    test_query = "product market fit Brian Chesky"
    retrieved_hits = search_transcripts(test_query, top_k=3)
    
    assert len(retrieved_hits) > 0, "Retrieval returned 0 chunks from Qdrant."
    top_hit = retrieved_hits[0]

    # Verify essential citation metadata fields exist
    assert "text" in top_hit, "Missing transcript chunk text."
    assert "guest" in top_hit, "Missing guest citation field."
    assert "title" in top_hit, "Missing episode title field."
    assert "youtube_url" in top_hit, "Missing YouTube source link."
    assert len(top_hit["text"].strip()) > 20, "Retrieved chunk text is too short."


# 4. SSE STREAMING API CONTRACT TEST

def test_chat_sse_stream_contract():
    request_data = {
        "message": "Give a 1-sentence growth takeaway",
        "provider": "ollama",
        "model": "llama3.2"
    }

    with client.stream("POST", "/chat/stream", json=request_data) as stream_response:
        assert stream_response.status_code == 200
        assert "text/event-stream" in stream_response.headers.get("content-type", "")

        # Verify stream chunk starts with standard SSE format
        stream_iterator = stream_response.iter_lines()
        first_line = next(stream_iterator)
        assert first_line.startswith("data: "), f"Unexpected SSE chunk format: {first_line}"