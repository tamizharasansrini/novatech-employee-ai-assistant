"""Tests for the FastAPI chat API."""

import os
from typing import Any

# Settings are read at import time; a harmless key keeps tests independent of .env.
os.environ.setdefault("GROQ_API_KEY", "test-key")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from langchain_core.messages import BaseMessage  # noqa: E402

import app.api.routes as routes  # noqa: E402
from app.main import app  # noqa: E402

client = TestClient(app)


def test_health_endpoint_returns_200() -> None:
    """The health endpoint reports a healthy service."""
    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_chat_endpoint_returns_answer_and_session_id(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The chat endpoint answers without invoking the real LLM."""

    def fake_run_graph(
        question: str, history: list[BaseMessage] | None = None
    ) -> dict[str, Any]:
        return {
            "answer": "Annual leave is 12 days.",
            "sources": ["leave_policy.md"],
            "intent": "company",
        }

    monkeypatch.setattr(routes, "run_graph", fake_run_graph)

    response = client.post(
        "/api/chat", json={"message": "How many annual leave days do I get?"}
    )

    assert response.status_code == 200
    data = response.json()
    assert "answer" in data
    assert "session_id" in data
    assert data["answer"] == "Annual leave is 12 days."


def test_empty_message_returns_422() -> None:
    """Pydantic rejects an empty message before the graph is called."""
    response = client.post("/api/chat", json={"message": ""})

    assert response.status_code == 422


def test_health_reports_indexing_state(monkeypatch: pytest.MonkeyPatch) -> None:
    """Health reports indexing and suppresses the chunk count while indexing."""
    monkeypatch.setattr(routes, "is_indexing", lambda: True)

    response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json()["indexing"] is True
    assert response.json()["documents_indexed"] == 0


def test_chat_returns_loading_message_while_indexing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Chat requests get a friendly message instead of calling the graph while indexing."""

    def fail_run_graph(*args: object, **kwargs: object) -> dict[str, object]:
        raise AssertionError("The graph must not run while indexing.")

    monkeypatch.setattr(routes, "run_graph", fail_run_graph)
    monkeypatch.setattr(routes, "is_indexing", lambda: True)

    response = client.post("/api/chat", json={"message": "Any question?"})

    assert response.status_code == 200
    assert response.json()["answer"] == routes.INDEXING_MESSAGE
    assert response.json()["sources"] == []
