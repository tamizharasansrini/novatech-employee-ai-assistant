"""API route definitions for chat endpoints."""

import json
import logging
import threading
import uuid
from datetime import datetime, timezone
from typing import AsyncIterator

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage
from pydantic import BaseModel

from app.config import PROJECT_ROOT, settings
from app.graph.streaming import stream_graph
from app.graph.workflow import run_graph
from app.memory import get_rss_mb
from app.rag.indexing import is_indexing
from app.rag.vectorstore import count_indexed_chunks
from app.schemas.chat import ChatRequest, ChatResponse, FeedbackRequest, HealthResponse

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["chat"])

MAX_HISTORY_MESSAGES = 10
NO_INFO_PREFIX = "I don't have that information"
INDEXING_MESSAGE = "The knowledge base is still loading, please try again in a moment."

# Feedback lives next to (not inside) the company documents folder.
FEEDBACK_PATH = PROJECT_ROOT / "data" / "feedback.jsonl"
_feedback_lock = threading.Lock()

# In-memory history per session; guarded because request handlers may run in threads.
_sessions: dict[str, list[BaseMessage]] = {}
_sessions_lock = threading.Lock()


class ResetRequest(BaseModel):
    """Request body used to clear a single conversation session."""

    session_id: str


def _history_for_request(session_id: str, regenerate: bool) -> list[BaseMessage]:
    """Return a copy of the session history, dropping the last answered pair on regenerate."""
    with _sessions_lock:
        session = _sessions.get(session_id)
        if regenerate and session and len(session) >= 2:
            if isinstance(session[-1], AIMessage) and isinstance(session[-2], HumanMessage):
                del session[-2:]
        return list(session or [])


def save_feedback(feedback: FeedbackRequest) -> None:
    """Append one feedback record as JSONL; the file is created on first use."""
    record = {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "session_id": feedback.session_id,
        "message_id": feedback.message_id,
        "rating": feedback.rating,
        "question": feedback.question,
        "answer": feedback.answer,
        "sources": [str(source) for source in feedback.sources],
    }
    with _feedback_lock:
        FEEDBACK_PATH.parent.mkdir(parents=True, exist_ok=True)
        with FEEDBACK_PATH.open("a", encoding="utf-8") as handle:
            handle.write(json.dumps(record, ensure_ascii=False) + "\n")


def count_feedback() -> dict[str, int]:
    """Count stored ratings, ignoring any malformed lines."""
    counts = {"up": 0, "down": 0}
    with _feedback_lock:
        if not FEEDBACK_PATH.exists():
            return counts
        with FEEDBACK_PATH.open("r", encoding="utf-8") as handle:
            for line in handle:
                try:
                    rating = json.loads(line).get("rating")
                except (ValueError, AttributeError):
                    continue
                if rating in counts:
                    counts[rating] += 1
    return counts


@router.post("/chat", response_model=ChatResponse)
def chat(request: ChatRequest) -> ChatResponse:
    """Answer a message and remember only the last turns of the session."""
    message = request.message.strip()
    if not message:
        raise HTTPException(status_code=422, detail="Message must not be empty.")

    session_id = request.session_id or str(uuid.uuid4())

    if is_indexing():
        return ChatResponse(
            answer=INDEXING_MESSAGE,
            sources=[],
            session_id=session_id,
            intent="loading",
        )

    try:
        history = _history_for_request(session_id, request.regenerate)

        result = run_graph(message, history)
        answer = str(result.get("answer", ""))
        sources = [str(source) for source in result.get("sources", [])]
        intent = str(result.get("intent", ""))
        logger.info("Answer RSS_MB=%.1f", get_rss_mb())
    except Exception as exc:
        # Log the real failure, but expose only a friendly message to clients.
        logger.exception("Chat request failed for session %s", session_id)
        raise HTTPException(
            status_code=500,
            detail="Sorry, something went wrong. Please try again shortly.",
        ) from exc

    # An explicit "no information" answer must not advertise misleading sources.
    if answer.startswith(NO_INFO_PREFIX):
        sources = []

    with _sessions_lock:
        session = _sessions.setdefault(session_id, [])
        session.extend([HumanMessage(content=message), AIMessage(content=answer)])
        del session[:-MAX_HISTORY_MESSAGES]

    return ChatResponse(
        answer=answer,
        sources=sources,
        session_id=session_id,
        intent=intent,
    )


@router.post("/chat/stream")
async def chat_stream(request: Request, body: ChatRequest) -> StreamingResponse:
    """Stream an answer over SSE while reusing the chat session store."""

    message = body.message.strip()
    if not message:
        raise HTTPException(status_code=422, detail="Message must not be empty.")

    session_id = body.session_id or str(uuid.uuid4())

    history = _history_for_request(session_id, body.regenerate)

    async def event_stream() -> AsyncIterator[str]:
        # Announce the session first so the client can persist it immediately.
        yield f"data: {json.dumps({'type': 'session', 'session_id': session_id}, ensure_ascii=False)}\n\n"

        if is_indexing():
            loading_event = {"type": "token", "text": INDEXING_MESSAGE}
            yield f"data: {json.dumps(loading_event, ensure_ascii=False)}\n\n"
            done_event = {"type": "done", "sources": [], "intent": "loading"}
            yield f"data: {json.dumps(done_event, ensure_ascii=False)}\n\n"
            return

        answer_parts: list[str] = []
        final_sources: list[str] = []
        completed = False
        saw_error = False

        try:
            async for event in stream_graph(message, history):
                if await request.is_disconnected():
                    break

                if event.get("type") == "token":
                    text = str(event.get("text", ""))
                    if text:
                        answer_parts.append(text)
                elif event.get("type") == "done":
                    final_sources = [str(source) for source in event.get("sources", [])]
                    completed = True
                elif event.get("type") == "error":
                    saw_error = True

                yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"

                if completed or saw_error:
                    break
        except Exception:
            logger.exception("SSE stream failed for session %s", session_id)
            error_event = {
                "type": "error",
                "message": "Sorry, something went wrong. Please try again.",
            }
            yield f"data: {json.dumps(error_event, ensure_ascii=False)}\n\n"
            return

        logger.info("Answer RSS_MB=%.1f", get_rss_mb())

        # Save history only when a complete answer was delivered without interruption.
        if completed and not saw_error and not await request.is_disconnected():
            answer = "".join(answer_parts)
            if answer.startswith(NO_INFO_PREFIX):
                final_sources = []
            with _sessions_lock:
                session = _sessions.setdefault(session_id, [])
                session.extend([HumanMessage(content=message), AIMessage(content=answer)])
                del session[:-MAX_HISTORY_MESSAGES]

    headers = {
        "Cache-Control": "no-cache",
        "X-Accel-Buffering": "no",
    }
    return StreamingResponse(event_stream(), media_type="text/event-stream", headers=headers)


@router.post("/feedback")
def submit_feedback(feedback: FeedbackRequest) -> dict[str, str]:
    """Store an answer rating in the append-only JSONL feedback log."""
    save_feedback(feedback)
    return {"status": "saved"}


@router.get("/feedback/stats")
def feedback_stats() -> dict[str, int]:
    """Report the number of helpful and not-helpful ratings."""
    return count_feedback()


@router.post("/chat/reset")
def reset_chat(request: ResetRequest) -> dict[str, str]:
    """Remove all stored history for the given session id."""
    with _sessions_lock:
        _sessions.pop(request.session_id, None)
    return {"status": "cleared"}


@router.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    """Report service status, indexing state and indexed chunk count."""
    indexing = is_indexing()
    try:
        documents_indexed = 0 if indexing else count_indexed_chunks()
    except Exception:
        logger.exception("Unable to read the vectorstore chunk count")
        documents_indexed = 0

    return HealthResponse(
        status="ok",
        model=settings.GROQ_MODEL,
        documents_indexed=documents_indexed,
        indexing=indexing,
    )
