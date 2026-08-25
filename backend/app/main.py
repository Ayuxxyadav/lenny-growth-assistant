import os
import json
import uuid
import logging
from typing import List, Optional, Dict, Any

from fastapi import FastAPI, Depends, Request, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.models import init_db, SessionLocal, SessionModel, MessageModel
from app.llm import search_transcripts, stream_completion

logging.basicConfig(level=logging.INFO)

# APP INITIALIZATION & CORS CONFIGURATION

app = FastAPI(title="The Lenny Growth Assistant Backend API")

origins = [
    "http://localhost:3000",
    "http://localhost:5173",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:5173"
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_origin_regex=r"http://localhost:\d+",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Global exception fallback ensuring valid CORS headers
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logging.error(f"Internal server error: {exc}")
    return JSONResponse(
        status_code=500,
        content={"detail": str(exc)},
        headers={
            "Access-Control-Allow-Origin": request.headers.get("origin", "*"),
            "Access-Control-Allow-Credentials": "true",
        }
    )

try:
    init_db()
    logging.info("Database schemas verified and initialized.")
except Exception as e:
    logging.error(f"Database initialization error: {e}")



# DATABASE DEPENDENCY

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# REQUEST / RESPONSE SCHEMAS

class SessionCreate(BaseModel):
    title: Optional[str] = "New Conversation"


class SessionResponse(BaseModel):
    id: str
    title: str
    created_at: str


class ChatRequest(BaseModel):
    session_id: Optional[str] = None
    message: str
    provider: Optional[str] = "ollama"
    model: Optional[str] = "llama3.2"


# API ROUTES

@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "service": "lenny-growth-assistant"
    }


@app.post("/sessions")
def create_session_endpoint(data: SessionCreate, db: Session = Depends(get_db)):
    new_id = str(uuid.uuid4())
    session_record = SessionModel(id=new_id, title=data.title)
    db.add(session_record)
    db.commit()
    logging.info(f"Created new session #{new_id}")
    return {"session_id": new_id, "title": data.title}


@app.get("/sessions")
def list_sessions_endpoint(db: Session = Depends(get_db)):
    records = db.query(SessionModel).order_by(SessionModel.created_at.desc()).all()
    return [
        {
            "id": s.id,
            "title": s.title,
            "created_at": s.created_at.isoformat()
        }
        for s in records
    ]


@app.get("/sessions/{session_id}/messages")
def get_session_messages_endpoint(session_id: str, db: Session = Depends(get_db)):
    messages = (
        db.query(MessageModel)
        .filter(MessageModel.session_id == session_id)
        .order_by(MessageModel.created_at.asc())
        .all()
    )
    return [
        {
            "id": m.id,
            "role": m.role,
            "content": m.content,
            "created_at": m.created_at.isoformat()
        }
        for m in messages
    ]


@app.post("/chat/stream")
async def chat_stream_endpoint(request: ChatRequest, db: Session = Depends(get_db)):
    active_session_id = request.session_id

    # Create new session automatically if not provided
    if not active_session_id:
        active_session_id = str(uuid.uuid4())
        session_title = request.message[:35] + "..."
        db.add(SessionModel(id=active_session_id, title=session_title))
        db.commit()

    # Retrieve grounded transcript context
    matched_contexts = search_transcripts(request.message, top_k=4)
    formatted_context = "\n\n".join([
        f"--- Source: {c.get('guest')} ({c.get('title')}) [URL: {c.get('youtube_url')}] ---\n{c.get('text')}"
        for c in matched_contexts
    ])

    # Fetch conversation history
    history_records = (
        db.query(MessageModel)
        .filter(MessageModel.session_id == active_session_id)
        .order_by(MessageModel.created_at.asc())
        .all()
    )
    msg_history = [{"role": m.role, "content": m.content} for m in history_records]
    msg_history.append({"role": "user", "content": request.message})

    # Persist user message immediately
    user_record = MessageModel(
        session_id=active_session_id,
        role="user",
        content=request.message,
        model_provider=request.provider
    )
    db.add(user_record)
    db.commit()

    sources_metadata = [
        {
            "guest": c.get("guest"),
            "title": c.get("title"),
            "youtube_url": c.get("youtube_url")
        }
        for c in matched_contexts
    ]

    async def sse_event_generator():
        # Step 1: Emit metadata event (Session ID + Citations)
        yield f"data: {json.dumps({'type': 'metadata', 'session_id': active_session_id, 'sources': sources_metadata})}\n\n"

        accumulated_response: List[str] = []

        # Step 2: Stream tokens from LLM
        async for token in stream_completion(
            provider=request.provider,
            model_name=request.model,
            messages=msg_history,
            context=formatted_context
        ):
            accumulated_response.append(token)
            yield f"data: {json.dumps({'type': 'token', 'token': token})}\n\n"

        # Step 3: Emit completion event
        yield f"data: {json.dumps({'type': 'done'})}\n\n"

        # Step 4: Persist full assistant response
        final_answer = "".join(accumulated_response)
        save_db = SessionLocal()
        try:
            bot_record = MessageModel(
                session_id=active_session_id,
                role="assistant",
                content=final_answer,
                model_provider=request.provider
            )
            save_db.add(bot_record)
            save_db.commit()
            logging.info(f"Persisted assistant answer for session #{active_session_id}")
        except Exception as err:
            logging.error(f"Failed to persist assistant message: {err}")
        finally:
            save_db.close()

    return StreamingResponse(sse_event_generator(), media_type="text/event-stream")