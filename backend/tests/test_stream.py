"""Offline tests for the streaming chat endpoint."""

import json
import os
from typing import Any, AsyncIterator

# Settings are read at import time; a harmless key keeps tests independent of .env.
os.environ.setdefault("GROQ_API_KEY", "test-key")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from langchain_core.messages import BaseMessage  # noqa: E402

import app.api.routes as routes  # noqa: E402
from app.main import app  # noqa: E402

client = TestClient(app)


def _parse_sse_events(text: str) -> list[dict[str, Any]]:
    """Parse a text/event-stream body into JSON event payloads."""
    events: list[dict[str, Any]] = []
    for block in text.split("\n\n"):
        block = block.strip()
        if not block:
            continue
        for line in block.splitlines():
            if line.startswith("data: "):
                events.append(json.loads(line[6:]))
    return events


def test_chat_stream_returns_sse_events_and_saves_history(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Streaming returns session/token/done events and persists the full answer."""

    async def fake_stream_graph(
        question: str, chat_history: list[BaseMessage] | None = None
    ) -> AsyncIterator[dict[str, Any]]:
        assert question == "How many leave days?"
        assert chat_history == []
        yield {"type": "token", "text": "Annual "}
        yield {"type": "token", "text": "leave is 12 days."}
        yield {"type": "done", "sources": ["leave_policy.md"], "intent": "company"}

    with routes._sessions_lock:
        routes._sessions.clear()
    monkeypatch.setattr(routes, "stream_graph", fake_stream_graph)

    response = client.post("/api/chat/stream", json={"message": "How many leave days?"})

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")

    events = _parse_sse_events(response.text)
    assert events[0]["type"] == "session"
    assert "session_id" in events[0]
    assert [event for event in events if event.get("type") == "token"] == [
        {"type": "token", "text": "Annual "},
        {"type": "token", "text": "leave is 12 days."},
    ]
    assert events[-1] == {
        "type": "done",
        "sources": ["leave_policy.md"],
        "intent": "company",
    }

    session_id = events[0]["session_id"]
    with routes._sessions_lock:
        history = list(routes._sessions.get(session_id, []))
    assert len(history) == 2
    assert history[0].content == "How many leave days?"
    assert history[1].content == "Annual leave is 12 days."


def test_chat_stream_rejects_empty_message(monkeypatch: pytest.MonkeyPatch) -> None:
    """Validation matches /api/chat for empty/whitespace-only messages."""
    response = client.post("/api/chat/stream", json={"message": "   "})
    assert response.status_code == 422


def test_chat_stream_returns_loading_message_while_indexing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Streaming sends the loading message instead of graph events while indexing."""

    async def fail_stream_graph(
        question: str, chat_history: list[BaseMessage] | None = None
    ) -> AsyncIterator[dict[str, Any]]:
        raise AssertionError("The graph must not run while indexing.")
        yield {}

    monkeypatch.setattr(routes, "stream_graph", fail_stream_graph)
    monkeypatch.setattr(routes, "is_indexing", lambda: True)

    response = client.post("/api/chat/stream", json={"message": "Any question?"})

    assert response.status_code == 200
    events = _parse_sse_events(response.text)
    assert events[0]["type"] == "session"
    assert {"type": "token", "text": routes.INDEXING_MESSAGE} in events
    assert events[-1] == {"type": "done", "sources": [], "intent": "loading"}
