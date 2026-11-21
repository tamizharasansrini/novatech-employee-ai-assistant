"""Offline tests for answer feedback and regenerated chat turns."""

import json
import os
from pathlib import Path
from typing import Any, AsyncIterator

# Settings are read at import time; a harmless key keeps tests independent of .env.
os.environ.setdefault("GROQ_API_KEY", "test-key")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from langchain_core.messages import AIMessage, HumanMessage  # noqa: E402

import app.api.routes as routes  # noqa: E402
from app.config import settings  # noqa: E402
from app.main import app  # noqa: E402

client = TestClient(app)


@pytest.fixture
def feedback_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Redirect feedback storage to a temporary file and clear chat sessions."""
    path = tmp_path / "feedback.jsonl"
    monkeypatch.setattr(routes, "FEEDBACK_PATH", path)
    with routes._sessions_lock:
        routes._sessions.clear()
    return path


def _feedback_payload(rating: str = "up") -> dict[str, Any]:
    return {
        "session_id": "session-1",
        "message_id": "message-1",
        "rating": rating,
        "question": "How many leave days do I get?",
        "answer": "Twelve days.",
        "sources": ["leave_policy.md"],
    }


def test_feedback_is_saved_and_stats_are_counted(feedback_file: Path) -> None:
    """Each accepted rating is appended once and included in the stats."""
    response = client.post("/api/feedback", json=_feedback_payload("up"))

    assert response.status_code == 200
    assert response.json() == {"status": "saved"}

    lines = feedback_file.read_text(encoding="utf-8").splitlines()
    assert len(lines) == 1
    record = json.loads(lines[0])
    assert record["rating"] == "up"
    assert record["message_id"] == "message-1"
    assert record["sources"] == ["leave_policy.md"]
    assert "timestamp" in record
    assert not str(feedback_file).startswith(settings.DOCS_DIR)

    assert client.post("/api/feedback", json=_feedback_payload("down")).status_code == 200
    assert client.get("/api/feedback/stats").json() == {"up": 1, "down": 1}


def test_feedback_stats_are_zero_when_file_is_missing(feedback_file: Path) -> None:
    """Missing feedback storage yields a zeroed response."""
    assert not feedback_file.exists()
    assert client.get("/api/feedback/stats").json() == {"up": 0, "down": 0}


def test_invalid_rating_is_rejected(feedback_file: Path) -> None:
    """Only up and down ratings are accepted."""
    response = client.post("/api/feedback", json=_feedback_payload("sideways"))

    assert response.status_code == 422
    assert not feedback_file.exists()


def test_regenerate_removes_last_pair_for_chat(
    feedback_file: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The non-streaming endpoint replaces the last answered turn in memory."""
    seen: list[list[str]] = []

    def fake_run_graph(
        question: str, history: list[Any] | None = None
    ) -> dict[str, Any]:
        seen.append([message.content for message in (history or [])])
        return {"answer": "New answer", "sources": [], "intent": "company"}

    monkeypatch.setattr(routes, "run_graph", fake_run_graph)
    with routes._sessions_lock:
        routes._sessions["session-1"] = [
            HumanMessage(content="Old question"),
            AIMessage(content="Old answer"),
        ]

    response = client.post(
        "/api/chat",
        json={
            "message": "Old question",
            "session_id": "session-1",
            "regenerate": True,
        },
    )

    assert response.status_code == 200
    assert seen == [[]]
    with routes._sessions_lock:
        history = list(routes._sessions["session-1"])
    assert [message.content for message in history] == ["Old question", "New answer"]


def test_regenerate_removes_last_pair_for_stream(
    feedback_file: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The streaming endpoint drops only the final user and AI messages."""
    seen: list[list[str]] = []

    async def fake_stream_graph(
        question: str, history: list[Any] | None = None
    ) -> AsyncIterator[dict[str, Any]]:
        seen.append([message.content for message in (history or [])])
        yield {"type": "token", "text": "New answer"}
        yield {"type": "done", "sources": [], "intent": "company"}

    monkeypatch.setattr(routes, "stream_graph", fake_stream_graph)
    with routes._sessions_lock:
        routes._sessions["session-2"] = [
            HumanMessage(content="First question"),
            AIMessage(content="First answer"),
            HumanMessage(content="Second question"),
            AIMessage(content="Second answer"),
        ]

    response = client.post(
        "/api/chat/stream",
        json={
            "message": "Second question",
            "session_id": "session-2",
            "regenerate": True,
        },
    )

    assert response.status_code == 200
    assert seen == [["First question", "First answer"]]
    with routes._sessions_lock:
        history = list(routes._sessions["session-2"])
    assert [message.content for message in history] == [
        "First question",
        "First answer",
        "Second question",
        "New answer",
    ]
